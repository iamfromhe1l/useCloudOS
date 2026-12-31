//go:build linux

package main

import (
	"bufio"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"mime"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"os/signal"
	"path"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"syscall"
	"time"

	"golang.org/x/sys/unix"
)

const maxSource = 1 << 30

const directorySource = "directory"

type backupReceipt struct {
	ID     string
	Digest string
}

type job struct {
	Part          int       `json:"part,omitempty"`
	ContentSHA256 *string   `json:"contentSHA256,omitempty"`
	Kind          string    `json:"kind"`
	Status        string    `json:"status"`
	Time          time.Time `json:"time"`
	Snapshot      string    `json:"snapshot,omitempty"`
	Error         string    `json:"error,omitempty"`
	Scheduled     bool      `json:"scheduled,omitempty"`
}

type state struct {
	Name        string          `json:"name,omitempty"`
	Source      string          `json:"source"`
	SourceKind  string          `json:"sourceKind,omitempty"`
	Destination string          `json:"destination,omitempty"`
	MediaID     string          `json:"mediaId,omitempty"`
	Trials      []trialAttempt  `json:"trials,omitempty"`
	Jobs        []job           `json:"jobs"`
	KeepLast    int             `json:"keepLast,omitempty"`
	Schedule    *backupSchedule `json:"schedule,omitempty"`
}

type service struct {
	id                            string
	root, data, engine, mediaPath string
	mu                            sync.Mutex
	state                         state
	cancel                        context.CancelFunc
	limits                        *operationLimits
	lifetime                      context.Context
	scheduleError                 string
	copyProgress                  *copyProgress
	retentionEpoch                string
}

func (s *service) openSource(name, kind string) (*os.File, error) {
	if name == "" || name == "." || !filepath.IsLocal(name) || filepath.Clean(name) != name {
		return nil, errors.New("select a shared-storage source using its relative path")
	}
	root, err := unix.Open(s.root, unix.O_PATH|unix.O_DIRECTORY|unix.O_NOFOLLOW|unix.O_CLOEXEC, 0)
	if err != nil {
		return nil, err
	}
	defer unix.Close(root)
	file, err := openBackupEntry(root, name)
	if err != nil {
		return nil, errors.New("the source is unavailable or outside shared storage")
	}
	info, err := file.Stat()
	if err != nil {
		file.Close()
		return nil, err
	}
	if kind == directorySource && !info.IsDir() || kind != directorySource && (!info.Mode().IsRegular() || info.Size() > maxSource) {
		file.Close()
		return nil, errors.New("choose a directory or regular file up to 1 GiB matching the source type")
	}
	return file, nil
}

func (s *service) save(next state) error {
	f, err := os.CreateTemp(s.data, ".state-")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	err = json.NewEncoder(f).Encode(next)
	if err == nil {
		err = f.Sync()
	}
	if closeErr := f.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}
	if err := os.Rename(f.Name(), filepath.Join(s.data, "state.json")); err != nil {
		return err
	}
	s.state = next
	return nil
}

func (s *service) command(ctx context.Context, media *os.File, args ...string) *exec.Cmd {
	repo := filepath.Join(s.data, "repository")
	if media != nil {
		repo = "/proc/self/fd/3"
	}
	cmd := exec.CommandContext(ctx, s.engine, append([]string{
		"--no-cache", "--repo", repo,
		"--password-file", filepath.Join(s.data, "recovery"),
	}, args...)...)
	if media != nil {
		cmd.ExtraFiles = []*os.File{media}
	}
	cmd.Env = []string{"PATH=/usr/bin:/bin", "HOME=" + s.data}
	return cmd
}

func (s *service) initRepository(ctx context.Context, media *os.File, hasSnapshot bool) error {
	keyPath := filepath.Join(s.data, "recovery")
	_, err := os.Stat(s.repositoryConfig(media))
	if err == nil {
		_, err = os.Stat(keyPath)
		return err
	}
	if !os.IsNotExist(err) {
		return err
	}
	if media != nil && hasSnapshot {
		return errMediaUnavailable
	}
	if _, err := os.Stat(keyPath); os.IsNotExist(err) {
		secret, err := os.CreateTemp(s.data, ".key-")
		if err != nil {
			return err
		}
		defer os.Remove(secret.Name())
		_, err = fmt.Fprintln(secret, rand.Text()+rand.Text())
		if err == nil {
			err = secret.Sync()
		}
		if closeErr := secret.Close(); err == nil {
			err = closeErr
		}
		if err != nil {
			return err
		}
		if err := os.Rename(secret.Name(), keyPath); err != nil {
			return err
		}
	} else if err != nil {
		return err
	}
	cmd := s.command(ctx, media, "init")
	var diagnostics resticDiagnostic
	cmd.Stderr = &diagnostics
	return diagnostics.classify(cmd.Run())
}

func (s *service) backup(ctx context.Context, name, kind string, media *os.File, hasSnapshot bool) (backupReceipt, error) {
	file, err := s.openSource(name, kind)
	if err != nil {
		return backupReceipt{}, err
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		return backupReceipt{}, err
	}
	size := info.Size()
	storedName := "protected-file"
	if kind == directorySource {
		storedName = "protected-directory.tar"
		size, err = archiveDirectorySize(ctx, file)
		if err != nil {
			return backupReceipt{}, err
		}
	}
	if err := s.checkBackupSpace(media, size); err != nil {
		return backupReceipt{}, err
	}
	if err := s.initRepository(ctx, media, hasSnapshot); err != nil {
		return backupReceipt{}, asCapacityError(err, errStagingSpace)
	}
	cmd := s.command(ctx, media, "backup", "--json", "--stdin", "--stdin-filename", storedName)
	// Stage before invoking restic so a source read error cannot commit a truncated snapshot.
	staged, err := os.CreateTemp(s.data, ".source-")
	if err != nil {
		return backupReceipt{}, asCapacityError(err, errStagingSpace)
	}
	defer staged.Close()
	if err := os.Remove(staged.Name()); err != nil {
		return backupReceipt{}, err
	}
	// Hash exactly the bytes staged for Restic, including TAR padding and terminator.
	digest := sha256.New()
	payload := io.MultiWriter(staged, digest)
	if kind == directorySource {
		err = archiveDirectory(ctx, &limitedStage{Writer: payload, remaining: maxSource}, file)
	} else {
		_, err = io.Copy(payload, &boundedInput{ctx: ctx, reader: file, remaining: maxSource})
	}
	if err != nil {
		return backupReceipt{}, asCapacityError(err, errStagingSpace)
	}
	actual, err := staged.Stat()
	if err != nil {
		return backupReceipt{}, err
	} else if space, err := s.repositorySpace(media); err != nil {
		return backupReceipt{}, err
	} else if !space.fits(actual.Size() + repositoryWriteAllowance) {
		return backupReceipt{}, errRepositorySpace
	}
	if _, err := staged.Seek(0, io.SeekStart); err != nil {
		return backupReceipt{}, err
	}
	if total := actual.Size(); total > 0 {
		s.publishCopyProgress(copyProgress{Phase: "sending", Total: total})
		cmd.Stdin = &copyInput{
			reader: staged, total: total, last: time.Now(), now: time.Now, publish: s.publishCopyProgress,
		}
	} else {
		s.publishCopyProgress(copyProgress{Phase: "finalizing"})
		cmd.Stdin = staged
	}
	var diagnostics resticDiagnostic
	cmd.Stderr = &diagnostics
	output, err := cmd.StdoutPipe()
	if err != nil {
		return backupReceipt{}, err
	}
	if err := cmd.Start(); err != nil {
		return backupReceipt{}, err
	}
	scanner := bufio.NewScanner(output)
	var snapshot string
	var jsonSpaceError bool
	for scanner.Scan() {
		var item struct {
			Type  string `json:"message_type"`
			ID    string `json:"snapshot_id"`
			Error struct {
				Message string `json:"message"`
			} `json:"error"`
		}
		if json.Unmarshal(scanner.Bytes(), &item) == nil {
			switch item.Type {
			case "summary":
				snapshot = item.ID
			case "error":
				jsonSpaceError = jsonSpaceError || isResticSpaceError(item.Error.Message)
			}
		}
	}
	if scanner.Err() != nil {
		cmd.Process.Kill()
	}
	if err := cmd.Wait(); err != nil {
		if jsonSpaceError {
			return backupReceipt{}, errRepositorySpace
		}
		return backupReceipt{}, diagnostics.classify(err)
	}
	if scanner.Err() != nil || snapshot == "" {
		return backupReceipt{}, errors.New("no confirmed snapshot")
	}
	return backupReceipt{ID: snapshot, Digest: hex.EncodeToString(digest.Sum(nil))}, nil
}

type boundedInput struct {
	ctx       context.Context
	reader    io.Reader
	remaining int64
}

func (b *boundedInput) Read(p []byte) (int, error) {
	if err := b.ctx.Err(); err != nil {
		return 0, err
	}
	if int64(len(p)) > b.remaining+1 {
		p = p[:b.remaining+1]
	}
	n, err := b.reader.Read(p)
	if int64(n) > b.remaining {
		return 0, errors.New("source grew beyond the backup limit")
	}
	b.remaining -= int64(n)
	return n, err
}

func (s *service) start(kind string) error {
	return s.startJob(kind, time.Now().UTC(), nil)
}

func (s *service) startJob(kind string, now time.Time, schedule *backupSchedule) error {
	return s.startOperation(kind, now, schedule, 0, 0)
}

func (s *service) startOperation(kind string, now time.Time, schedule *backupSchedule, part int, timeout time.Duration) error {
	if kind == subsetKind {
		if part < 1 || part > 8 || schedule != nil {
			return errors.New("invalid check group")
		}
	} else if part != 0 || (kind != "backup" && kind != "check") {
		return errors.New("unknown operation")
	}
	if s.state.Source == "" {
		return errors.New("save a backup plan first")
	}
	if !s.limits.repository.acquire() {
		return errRepositoryBusy
	}
	next := s.state
	if schedule != nil {
		next.Schedule = schedule
	}
	next.Jobs = append([]job{{Kind: kind, Part: part, Status: "running", Time: now, Scheduled: schedule != nil}}, next.Jobs...)
	if err := s.save(next); err != nil {
		s.limits.repository.release()
		if isCapacityError(err) {
			return errStagingSpace
		}
		return errors.New("could not save operation")
	}
	source, sourceKind, mediaID := next.Source, next.SourceKind, next.MediaID
	hasSnapshot := false
	for _, j := range next.Jobs {
		if j.Snapshot != "" {
			hasSnapshot = true
			break
		}
	}
	var ctx context.Context
	var cancel context.CancelFunc
	if kind == subsetKind {
		ctx, cancel = context.WithTimeout(s.lifetime, timeout)
	} else {
		ctx, cancel = context.WithCancel(s.lifetime)
	}
	s.cancel = cancel
	if kind == "backup" {
		s.copyProgress = &copyProgress{Phase: "preparing"}
	}
	go func() {
		defer cancel()
		var receipt backupReceipt
		media, err := s.openRepository(mediaID)
		if err == nil {
			if kind == "backup" {
				receipt, err = s.backup(ctx, source, sourceKind, media, hasSnapshot)
			} else {
				flag := "--read-data"
				if kind == subsetKind {
					flag = fmt.Sprintf("--read-data-subset=%d/8", part)
				}
				cmd := s.command(ctx, media, "check", flag)
				var diagnostics resticDiagnostic
				cmd.Stderr = &diagnostics
				err = diagnostics.classify(cmd.Run())
			}
		}
		if media != nil {
			media.Close()
		}
		s.mu.Lock()
		defer s.mu.Unlock()
		defer s.limits.repository.release()
		next := s.state
		next.Jobs = append([]job(nil), next.Jobs...)
		j := &next.Jobs[0]
		switch {
		case kind == subsetKind && errors.Is(ctx.Err(), context.DeadlineExceeded) && s.lifetime.Err() == nil:
			j.Status, j.Error = "failed", "Partial check timed out."
		case err == nil:
			j.Status, j.Snapshot = "succeeded", receipt.ID
			if receipt.ID != "" {
				j.ContentSHA256 = &receipt.Digest
			}
		case s.lifetime.Err() != nil:
			j.Status = "interrupted"
		case ctx.Err() != nil:
			j.Status = "cancelled"
		default:
			j.Status = "failed"
			if errors.Is(err, errMediaUnavailable) || errors.Is(err, errStagingSpace) || errors.Is(err, errRepositorySpace) {
				j.Error = err.Error()
			} else if j.Scheduled {
				j.Error = "Scheduled backup failed. Check the source and destination, then retry manually."
			}
		}
		if err := s.save(next); err != nil {
			log.Print("backup operation result could not be persisted")
			j.Status, j.Snapshot, j.ContentSHA256 = "failed", "", nil
			if j.Error == "" && isCapacityError(err) {
				j.Error = errStagingSpace.Error()
			}
			s.state = next
		}
		s.copyProgress = nil
		s.cancel = nil
	}()
	return nil
}

func (s *service) prepareRestore(ctx context.Context, snapshot string, archiveOnly bool, trial *trialRestoreResult, record bool, copySource string, entryQuery url.Values) (staged *os.File, filename string, status int, err error) {
	return s.prepareRestoreBounded(ctx, snapshot, archiveOnly, trial, record, copySource, entryQuery, nil)
}

func (s *service) prepareRestoreBounded(ctx context.Context, snapshot string, archiveOnly bool, trial *trialRestoreResult, record bool, copySource string, entryQuery url.Values, remaining *int64) (staged *os.File, filename string, status int, err error) {
	s.mu.Lock()
	if entryQuery != nil && !s.currentEntryCopy(entryQuery) {
		s.mu.Unlock()
		return nil, "", http.StatusConflict, errors.New("selected folder copy is no longer available")
	}
	var expected *string
	found := false
	for _, j := range s.state.Jobs {
		if j.Snapshot != "" && j.Snapshot == snapshot {
			if entryQuery == nil && copySource != "" && (s.state.Source != copySource || !copyEligible(j, s.state.SourceKind)) {
				s.mu.Unlock()
				return nil, "", http.StatusConflict, errors.New("selected file is not available for a verified copy")
			}
			expected = j.ContentSHA256
			found = true
			break
		}
	}
	if !found {
		s.mu.Unlock()
		return nil, "", http.StatusNotFound, errors.New("restore point not found")
	}
	if archiveOnly && s.state.SourceKind != directorySource {
		s.mu.Unlock()
		return nil, "", http.StatusBadRequest, errors.New("this restore point is a single file")
	}
	mediaID := s.state.MediaID
	filename = path.Base(s.state.Source)
	storedPath := "/protected-file"
	folderSnapshot := s.state.SourceKind == directorySource
	if folderSnapshot {
		filename += ".tar"
		storedPath = "/protected-directory.tar"
	}
	s.mu.Unlock()
	if !s.limits.repository.acquire() {
		return nil, "", http.StatusConflict, errors.New("wait for the current operation to finish")
	}
	defer s.limits.repository.release()

	if trial != nil {
		attempt := trialAttempt{Snapshot: snapshot, Status: "running", Time: time.Now().UTC()}
		if record {
			if saveErr := s.saveTrial(attempt); saveErr != nil {
				status, err := trialHistoryError(saveErr)
				return nil, "", status, err
			}
		}
		defer func() {
			// Record the real outcome before deciding whether it can be presented.
			completed := completedTrial(ctx, attempt, trial, err)
			if record {
				if saveErr := s.saveTrial(completed); saveErr != nil {
					status, err = trialHistoryError(saveErr)
				}
			}
			if err == nil {
				s.mu.Lock()
				project := s.state.trialProjection(time.Now())
				confirmed := project(completed).Result != nil
				s.mu.Unlock()
				if completed.Status == "interrupted" {
					status, err = http.StatusServiceUnavailable, errors.New("trial restore interrupted")
				} else if !confirmed {
					status, err = http.StatusServiceUnavailable, errors.New("trial evidence is inconsistent; check the server clock and try again")
				}
			}
			if err != nil && staged != nil {
				staged.Close()
				staged = nil
			}
		}()
	}
	media, err := s.openRepository(mediaID)
	if err != nil {
		return nil, "", http.StatusServiceUnavailable, err
	}
	if media != nil {
		defer media.Close()
	}
	size, err := s.snapshotSize(ctx, media, snapshot, storedPath, trial != nil)
	if (entryQuery.Has("search") || entryQuery.Has("folderPlan")) && errors.Is(err, errSnapshotTooLarge) {
		return nil, "", 413, errSnapshotTooLarge
	}
	if err != nil {
		status, cause := restoreFailure(err, "could not read this restore point. Check the repository and try again")
		return nil, "", status, cause
	}
	// Charge the real repository size before any space check, allocation or dump.
	if remaining != nil {
		if size < 0 || size > *remaining {
			return nil, "", 413, errDiffLimit
		}
		*remaining -= size
	}
	if entryQuery == nil && copySource != "" && size > copyLimit {
		return nil, "", http.StatusRequestEntityTooLarge, errors.New("restore as copy supports files up to 8 MiB")
	}
	if err := s.checkRestoreSpace(size); err != nil {
		status, cause := restoreFailure(err, "could not check restore space")
		return nil, "", status, cause
	}
	f, err := os.CreateTemp(s.data, ".restore-")
	if err != nil {
		status, cause := restoreFailure(asCapacityError(err, errStagingSpace), "could not allocate restore space")
		return nil, "", status, cause
	}
	if err := os.Remove(f.Name()); err != nil {
		f.Close()
		return nil, "", http.StatusInternalServerError, errors.New("could not secure restore space")
	}
	args := []string{"dump", snapshot, storedPath}
	if trial != nil {
		args = append(args, "--no-lock")
	}
	cmd := s.command(ctx, media, args...)
	limit := int64(maxSource)
	if copySource != "" {
		limit = size
	}
	output := &limitedStage{Writer: f, remaining: limit}
	var diagnostics resticDiagnostic
	cmd.Stdout = output
	cmd.Stderr = &diagnostics
	if err := cmd.Run(); err != nil {
		f.Close()
		cause := diagnostics.classify(err)
		if isCapacityError(output.writeErr) {
			cause = errStagingSpace
		}
		status, publicErr := restoreFailure(cause, "could not read this restore point. Check the repository and try again")
		return nil, "", status, publicErr
	}
	if limit-output.remaining != size {
		f.Close()
		return nil, "", http.StatusUnprocessableEntity, errors.New("restored data does not match the snapshot size")
	}
	if _, err := f.Seek(0, io.SeekStart); err != nil {
		f.Close()
		return nil, "", http.StatusInternalServerError, errors.New("could not reopen restored file")
	}
	if trial != nil || expected != nil {
		result, err := checkStagedBounded(ctx, f, size, folderSnapshot, trial != nil || entryQuery != nil, expected, remaining != nil)
		if err != nil {
			f.Close()
			if (entryQuery.Has("search") || entryQuery.Has("folderPlan")) && errors.Is(err, errTreeLimit) {
				return nil, "", 413, errTreeLimit
			}
			if errors.Is(err, errDiffLimit) {
				return nil, "", 413, errDiffLimit
			}
			if errors.Is(err, errContentMismatch) {
				return nil, "", http.StatusUnprocessableEntity, errContentMismatch
			}
			if errors.Is(err, errInvalidArchive) {
				return nil, "", http.StatusUnprocessableEntity, errors.New("the stored folder archive is invalid or exceeds the trial restore limits")
			}
			if ctx.Err() != nil {
				return nil, "", http.StatusServiceUnavailable, errors.New("trial restore did not finish within the restore time limit")
			}
			return nil, "", http.StatusInternalServerError, errors.New("could not finish reading the staged data")
		}
		if trial != nil {
			*trial = result
		} else if _, err := f.Seek(0, io.SeekStart); err != nil {
			f.Close()
			return nil, "", http.StatusInternalServerError, errors.New("could not reopen verified data")
		}
	}
	return f, filename, http.StatusOK, nil
}

func (s *service) restore(w http.ResponseWriter, r *http.Request) {
	query, parseErr := url.ParseQuery(r.URL.RawQuery)
	for key := range query {
		if folderPlanKey(key) || strings.EqualFold(strings.TrimSpace(key), "subtree") || strings.EqualFold(strings.TrimSpace(key), "diff") || strings.EqualFold(strings.TrimSpace(key), "search") || strings.EqualFold(strings.TrimSpace(key), "q") {
			http.Error(w, "Unsupported restore mode.", 400)
			return
		}
	}
	browse, selected := query.Has("browse"), query.Get("file")
	folder, after := query.Get("folder"), query.Get("after")
	trial := query.Has("trial")
	selection := query.Has("pick")
	copySource := ""
	var entryQuery url.Values
	compare := query.Has("compare")
	if compare != (r.URL.Path == compareInternal) || query.Has("verify") && !compare {
		http.Error(w, "Unsupported restore mode.", 400)
		return
	}
	if compare {
		if parseErr != nil || !s.validCompare(r, query) {
			http.Error(w, "Invalid comparison request.", 400)
			return
		}
		if !comparisonAllowed(r) {
			http.Error(w, "Comparison permissions required.", 403)
			return
		}
		entryQuery = query
		copySource = query.Get("source")
	} else if query.Has("copy") || query.Has("entry") {
		if !s.validCopyRequest(r, query) {
			http.Error(w, "Invalid copy request.", http.StatusBadRequest)
			return
		}
		copySource = query.Get("source")
		if query.Get("copy") == "entry" {
			// /restore requires background.run. A cached /state revision
			// cannot substitute for the gateway's current Shared read grant.
			grants := r.Header.Values("X-Usecloud-Permissions")
			if len(grants) != 1 || !slices.Contains(strings.Split(grants[0], ","), "storage.shared.read") {
				http.Error(w, "Shared read permission required.", http.StatusForbidden)
				return
			}
			entryQuery = query
			selected = query.Get("entry")
		}
	}
	if selection && (len(r.URL.RawQuery) > maxSelectionQuery || !validSelection(query)) {
		http.Error(w, "Invalid file selection.", http.StatusBadRequest)
		return
	}
	if parseErr != nil || r.Method == http.MethodPost && !trial || trial && (query.Get("trial") != "1" || browse || query.Has("file") || query.Has("folder") || query.Has("after")) || browse && (query.Get("browse") != "1" || query.Has("file") ||
		folder != "" && !validSnapshotPath(folder) ||
		after != "" && (!validSnapshotPath(after) || path.Base(after) != after)) ||
		!selection && query.Has("file") && !validSnapshotPath(selected) {
		http.Error(w, "Invalid snapshot entry.", http.StatusBadRequest)
		return
	}
	if !s.limits.download.acquire() {
		http.Error(w, "A download is already in progress.", http.StatusConflict)
		return
	}
	defer s.limits.download.release()
	ctx, cancel := context.WithTimeout(r.Context(), 35*time.Second)
	defer cancel()
	var result *trialRestoreResult
	if trial {
		result = &trialRestoreResult{}
	}
	f, filename, status, err := s.prepareRestore(ctx, query.Get("snapshot"), browse || selected != "", result, r.Method == http.MethodPost, copySource, entryQuery)
	if err != nil {
		if compare && comparisonCancelled(ctx, w) {
			return
		}
		http.Error(w, err.Error(), status)
		return
	}
	defer f.Close()
	if result != nil {
		writeJSON(w, http.StatusOK, result)
		return
	}
	if browse {
		page, err := listSnapshot(ctx, f, folder, after)
		if compare && comparisonCancelled(ctx, w) {
			return
		}
		if err != nil {
			writeSnapshotError(w, err)
			return
		}
		if compare {
			if query.Has("verify") {
				s.verifyPageFile(ctx, w, r, query, page, f)
				return
			}
			s.comparePage(ctx, w, r, query, page)
			return
		}
		writeJSON(w, http.StatusOK, page)
		return
	}
	var body io.ReadSeeker = f
	if selection {
		archive, err := selectedArchive(ctx, f, query["pick"])
		if err != nil {
			if errors.Is(err, errInvalidArchive) {
				http.Error(w, "Invalid selection or folder archive. Select up to 8 MiB of regular files.", http.StatusUnprocessableEntity)
				return
			}
			writeSnapshotError(w, err)
			return
		}
		body = archive
		filename = "selected-files.tar"
	} else if selected != "" {
		file, err := snapshotFile(ctx, f, selected, entryQuery != nil)
		if entryQuery != nil && errors.Is(err, errInvalidArchive) {
			http.Error(w, "Ambiguous or invalid snapshot entry.", http.StatusUnprocessableEntity)
			return
		}
		if err != nil {
			writeSnapshotError(w, err)
			return
		}
		if entryQuery != nil {
			size := file.Size()
			if size > copyLimit {
				http.Error(w, "Restore as copy supports files up to 8 MiB.", http.StatusRequestEntityTooLarge)
				return
			}
			if fmt.Sprint(size) != entryQuery.Get("size") {
				http.Error(w, "Snapshot entry size changed.", http.StatusConflict)
				return
			}
		}
		body = file
		filename = path.Base(selected)
	}
	if copySource != "" {
		if err := copyHeaders(ctx, w, body); err != nil {
			http.Error(w, "Could not prepare verified copy.", http.StatusInternalServerError)
			return
		}
		if entryQuery != nil {
			s.mu.Lock()
			current := s.currentEntryCopy(entryQuery)
			s.mu.Unlock()
			if !current || ctx.Err() != nil {
				w.Header().Del("X-Usecloud-Copy-SHA256")
				http.Error(w, "Snapshot selection is stale.", http.StatusConflict)
				return
			}
		}
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": filename}))
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(2 * time.Minute))
	http.ServeContent(w, r, "", time.Time{}, body)
}

func writeSnapshotError(w http.ResponseWriter, err error) {
	if errors.Is(err, errArchiveMissing) {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	http.Error(w, "Snapshot contents are unavailable. Retry or download the complete archive.", http.StatusInternalServerError)
}

func (s *service) handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(200) })
	mux.HandleFunc("GET /restore", s.restore)
	mux.HandleFunc("GET "+compareInternal, s.restore)
	mux.HandleFunc("GET "+subtreeInternal, s.restoreSubtree)
	mux.HandleFunc("GET "+folderPlanInternal, s.restoreFolderPlan)
	mux.HandleFunc("GET "+diffInternal, s.restoreDiff)
	mux.HandleFunc("GET "+searchInternal, s.restoreSearch)
	mux.HandleFunc("POST /restore", s.restore)
	mux.HandleFunc("GET /recovery-kit", s.recoveryKit)
	mux.HandleFunc("GET /recovery", func(w http.ResponseWriter, r *http.Request) {
		query, err := url.ParseQuery(r.URL.RawQuery)
		if err != nil || len(query) > 0 && (len(query) != 1 || len(query["plan"]) != 1) {
			http.Error(w, "Invalid recovery password request.", http.StatusBadRequest)
			return
		}
		s.mu.Lock()
		defer s.mu.Unlock()
		key, err := os.ReadFile(filepath.Join(s.data, "recovery"))
		if err != nil {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/octet-stream")
		w.Header().Set("Cache-Control", "no-store")
		filename := "backup-recovery.txt"
		if s.id != "" {
			filename = "backup-recovery-" + s.id + ".txt"
		}
		w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": filename}))
		w.Write(key)
	})
	mux.HandleFunc("GET /state", func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		defer s.mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		public := s.state
		public.MediaID = ""
		if len(public.Trials) > 0 {
			project := s.state.trialProjection(time.Now())
			public.Trials = slices.Clone(public.Trials)
			for i, a := range public.Trials {
				public.Trials[i] = project(a)
			}
		}
		public.Jobs = slices.Clone(s.state.Jobs)
		var eligible []string
		for i := range public.Jobs {
			if copyEligible(public.Jobs[i], public.SourceKind) {
				eligible = append(eligible, public.Jobs[i].Snapshot)
			}
			public.Jobs[i].ContentSHA256 = nil
		}
		points := previewRetention(public.Jobs, public.KeepLast)
		json.NewEncoder(w).Encode(struct {
			state
			EntryCopyPoints   []entryCopyPoint  `json:"entryCopyPoints,omitempty"`
			CopySnapshots     []string          `json:"copySnapshots,omitempty"`
			MediaConfigured   bool              `json:"mediaConfigured"`
			ScheduleError     string            `json:"scheduleError,omitempty"`
			RetentionPreview  []retentionPoint  `json:"retentionPreview"`
			RetentionRevision string            `json:"retentionRevision"`
			CopyProgress      *copyProgress     `json:"copyProgress,omitempty"`
			LatestOperation   *operationSummary `json:"latestOperation,omitempty"`
		}{
			state: public, EntryCopyPoints: s.entryCopyPoints(), CopySnapshots: eligible, MediaConfigured: s.mediaPath != "", ScheduleError: s.scheduleError,
			RetentionPreview: points, RetentionRevision: s.retentionRevision(points),
			CopyProgress: s.copyProgress, LatestOperation: latestOperationSummary(public.Jobs, s.cancel != nil),
		})
	})
	mux.HandleFunc("POST /plan", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("manage") == "1" {
			s.managePlan(w, r, time.Now())
			return
		}
		if r.URL.Query().Get("retention") == "1" {
			s.configureRetention(w, r)
			return
		}
		if r.URL.Query().Get("schedule") == "1" {
			s.configureSchedule(w, r, time.Now())
			return
		}
		s.mu.Lock()
		defer s.mu.Unlock()
		if s.configure(w, r) {
			w.WriteHeader(http.StatusNoContent)
		}
	})

	for _, kind := range []string{"backup", "check"} {
		mux.HandleFunc("POST /"+kind, func(w http.ResponseWriter, r *http.Request) {
			if kind == "check" && r.URL.Query().Get("retention") == "1" {
				s.validateRetention(w, r)
				return
			}
			s.mu.Lock()
			defer s.mu.Unlock()
			if err := s.start(kind); err != nil {
				if isCapacityError(err) {
					http.Error(w, err.Error(), http.StatusInsufficientStorage)
					return
				}
				http.Error(w, err.Error(), 409)
				return
			}
			w.WriteHeader(204)
		})
	}
	mux.HandleFunc("POST /check-subset", s.checkSubset)
	mux.HandleFunc("POST /cancel", func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		defer s.mu.Unlock()
		if s.cancel != nil {
			s.cancel()
		}
		w.WriteHeader(204)
	})
	return mux
}

func (s *service) configure(w http.ResponseWriter, r *http.Request) bool {
	var input struct {
		Name        string `json:"name"`
		Source      string `json:"source"`
		SourceKind  string `json:"sourceKind"`
		Destination string `json:"destination"`
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192))
	decoder.DisallowUnknownFields()
	if decoder.Decode(&input) != nil || input.SourceKind != "" && input.SourceKind != "file" && input.SourceKind != directorySource {
		http.Error(w, "Invalid plan.", 400)
		return false
	}
	if s.state.Source != "" {
		http.Error(w, "A plan is already configured.", 409)
		return false
	}
	f, err := s.openSource(input.Source, input.SourceKind)
	if err != nil {
		http.Error(w, err.Error(), 400)
		return false
	}
	f.Close()
	name := strings.TrimSpace(input.Name)
	if len(name) > 120 {
		http.Error(w, "Plan name is too long.", http.StatusBadRequest)
		return false
	}
	next := state{Name: name, Source: input.Source, SourceKind: input.SourceKind, Destination: input.Destination}
	switch input.Destination {
	case "media":
		if err := s.reserveMedia(next); err != nil {
			if isCapacityError(err) {
				http.Error(w, err.Error(), http.StatusInsufficientStorage)
				return false
			}
			http.Error(w, err.Error(), http.StatusServiceUnavailable)
			return false
		}
	case "", "local":
		if err := s.save(next); err != nil {
			if isCapacityError(err) {
				http.Error(w, errStagingSpace.Error(), http.StatusInsufficientStorage)
				return false
			}
			http.Error(w, "Could not save plan.", 500)
			return false
		}
	default:
		http.Error(w, "Invalid backup destination.", http.StatusBadRequest)
		return false
	}
	return true
}

func (s *service) load() error {
	f, err := os.Open(filepath.Join(s.data, "state.json"))
	if err == nil {
		err = json.NewDecoder(f).Decode(&s.state)
		f.Close()
		if err != nil {
			return err
		}
		if s.state.KeepLast < 0 || s.state.KeepLast > maxKeepLast {
			return errors.New("invalid stored retention policy")
		}
		if schedule := s.state.Schedule; schedule != nil && (cadenceDuration(schedule.Cadence) == 0 || !validScheduleTime(schedule.Next) || s.state.Source == "") {
			return errors.New("invalid stored backup schedule")
		}
		if s.state.Destination == "media" && s.state.MediaID == "" {
			return errors.New("configured backup drive repository is missing from plan state")
		}
		interrupted := false
		if len(s.state.Jobs) > 0 && s.state.Jobs[0].Status == "running" {
			s.state.Jobs[0].Status = "interrupted"
			interrupted = true
		}
		for i := range s.state.Trials {
			if s.state.Trials[i].Status == "running" {
				s.state.Trials[i].Status = "interrupted"
				interrupted = true
			}
		}
		if interrupted {
			if err := s.save(s.state); err != nil {
				return err
			}
		}
	} else if !os.IsNotExist(err) {
		return err
	}
	return nil
}

func run(ctx context.Context) error {
	s := service{root: os.Getenv("USECLOUD_STORAGE_ROOT"), data: os.Getenv("USECLOUD_APP_DATA"), engine: "/usr/local/bin/restic", mediaPath: os.Getenv("USECLOUD_BACKUP_MEDIA"), lifetime: ctx, limits: newOperationLimits()}
	socket := os.Getenv("USECLOUD_APP_SOCKET")
	if !filepath.IsAbs(s.root) || !filepath.IsAbs(s.data) || !filepath.IsAbs(socket) {
		return errors.New("platform storage, data and socket paths are required")
	}
	if relative, _ := filepath.Rel(s.root, s.data); filepath.IsLocal(relative) || s.root == "/" {
		return errors.New("app data must be outside shared storage")
	}
	version, err := exec.Command(s.engine, "version").Output()
	if err != nil || !strings.HasPrefix(string(version), "restic 0.20.0 ") {
		return errors.New("install restic 0.20.0 at /usr/local/bin/restic")
	}
	plans, err := loadPlans(&s)
	if err != nil {
		return err
	}
	if active, err := net.DialTimeout("unix", socket, time.Second); err == nil {
		active.Close()
		return errors.New("socket already active")
	}
	if err := os.Remove(socket); err != nil && !os.IsNotExist(err) {
		return err
	}
	listener, err := net.Listen("unix", socket)
	if err != nil {
		return err
	}
	defer listener.Close()
	defer os.Remove(socket)
	if err := os.Chmod(socket, 0660); err != nil {
		return err
	}
	server := &http.Server{Handler: plans.handler(), ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 60 * time.Second, BaseContext: func(net.Listener) context.Context { return ctx }}
	done := make(chan error, 1)
	scheduleCtx, stopSchedules := context.WithCancel(ctx)
	defer stopSchedules()
	go plans.runSchedules(scheduleCtx)
	go func() { done <- server.Serve(listener) }()
	select {
	case err := <-done:
		return err
	case <-ctx.Done():
		stop, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		return server.Shutdown(stop)
	}
}

func main() {
	ctx, cancel := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer cancel()
	if err := run(ctx); err != nil {
		log.Fatal(err)
	}
}
