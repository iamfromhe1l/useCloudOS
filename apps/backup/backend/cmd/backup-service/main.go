//go:build linux

package main

import (
	"bufio"
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"mime"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path"
	"path/filepath"
	"strings"
	"sync"
	"syscall"
	"time"

	"golang.org/x/sys/unix"
)

const maxSource = 1 << 30

type job struct {
	Kind     string    `json:"kind"`
	Status   string    `json:"status"`
	Time     time.Time `json:"time"`
	Snapshot string    `json:"snapshot,omitempty"`
}

type state struct {
	Source string `json:"source"`
	Jobs   []job  `json:"jobs"`
}

type service struct {
	root, data, engine string
	mu                 sync.Mutex
	state              state
	cancel             context.CancelFunc
	restoring          bool
	lifetime           context.Context
}

func (s *service) openSource(name string) (*os.File, error) {
	if name == "" || name == "." || !filepath.IsLocal(name) || filepath.Clean(name) != name {
		return nil, errors.New("select a shared-storage file using its relative path")
	}
	root, err := unix.Open(s.root, unix.O_PATH|unix.O_DIRECTORY|unix.O_NOFOLLOW|unix.O_CLOEXEC, 0)
	if err != nil {
		return nil, err
	}
	defer unix.Close(root)
	fd, err := unix.Openat2(root, name, &unix.OpenHow{
		Flags:   unix.O_RDONLY | unix.O_NONBLOCK | unix.O_CLOEXEC,
		Resolve: unix.RESOLVE_BENEATH | unix.RESOLVE_NO_SYMLINKS | unix.RESOLVE_NO_XDEV,
	})
	if err != nil {
		return nil, errors.New("the file is unavailable or outside shared storage")
	}
	file := os.NewFile(uintptr(fd), name)
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() || info.Size() > maxSource {
		file.Close()
		return nil, errors.New("choose a regular file up to 1 GiB")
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

func (s *service) command(ctx context.Context, args ...string) *exec.Cmd {
	cmd := exec.CommandContext(ctx, s.engine, append([]string{
		"--no-cache", "--repo", filepath.Join(s.data, "repository"),
		"--password-file", filepath.Join(s.data, "recovery"),
	}, args...)...)
	cmd.Env = []string{"PATH=/usr/bin:/bin", "HOME=" + s.data}
	return cmd
}

func (s *service) initRepository(ctx context.Context) error {
	keyPath := filepath.Join(s.data, "recovery")
	_, err := os.Stat(filepath.Join(s.data, "repository", "config"))
	if err == nil {
		_, err = os.Stat(keyPath)
		return err
	}
	if !os.IsNotExist(err) {
		return err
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
	return s.command(ctx, "init").Run()
}

func (s *service) backup(ctx context.Context, name string) (string, error) {
	file, err := s.openSource(name)
	if err != nil {
		return "", err
	}
	defer file.Close()
	if err := s.initRepository(ctx); err != nil {
		return "", err
	}
	cmd := s.command(ctx, "backup", "--json", "--stdin", "--stdin-filename", "protected-file")
	// Stage before invoking restic so a source read error cannot commit a truncated snapshot.
	staged, err := os.CreateTemp(s.data, ".source-")
	if err != nil {
		return "", err
	}
	defer staged.Close()
	if err := os.Remove(staged.Name()); err != nil {
		return "", err
	}
	if _, err := io.Copy(staged, &boundedInput{ctx: ctx, reader: file, remaining: maxSource}); err != nil {
		return "", err
	}
	if _, err := staged.Seek(0, io.SeekStart); err != nil {
		return "", err
	}
	cmd.Stdin = staged
	output, err := cmd.StdoutPipe()
	if err != nil {
		return "", err
	}
	if err := cmd.Start(); err != nil {
		return "", err
	}
	scanner := bufio.NewScanner(output)
	var snapshot string
	for scanner.Scan() {
		var item struct {
			Type string `json:"message_type"`
			ID   string `json:"snapshot_id"`
		}
		if json.Unmarshal(scanner.Bytes(), &item) == nil && item.Type == "summary" {
			snapshot = item.ID
		}
	}
	if scanner.Err() != nil {
		cmd.Process.Kill()
	}
	if err := cmd.Wait(); err != nil {
		return "", err
	}
	if scanner.Err() != nil || snapshot == "" {
		return "", errors.New("no confirmed snapshot")
	}
	return snapshot, nil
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
	if s.cancel != nil || s.restoring {
		return errors.New("another operation is running")
	}
	if s.state.Source == "" {
		return errors.New("save a backup plan first")
	}
	next := s.state
	next.Jobs = append([]job{{Kind: kind, Status: "running", Time: time.Now().UTC()}}, next.Jobs...)
	if err := s.save(next); err != nil {
		return errors.New("could not save operation")
	}
	source := next.Source
	ctx, cancel := context.WithCancel(s.lifetime)
	s.cancel = cancel
	go func() {
		defer cancel()
		var snapshot string
		var err error
		if kind == "backup" {
			snapshot, err = s.backup(ctx, source)
		} else {
			err = s.command(ctx, "check", "--read-data").Run()
		}
		s.mu.Lock()
		defer s.mu.Unlock()
		next := s.state
		next.Jobs = append([]job(nil), next.Jobs...)
		j := &next.Jobs[0]
		switch {
		case err == nil:
			j.Status, j.Snapshot = "succeeded", snapshot
		case s.lifetime.Err() != nil:
			j.Status = "interrupted"
		case ctx.Err() != nil:
			j.Status = "cancelled"
		default:
			j.Status = "failed"
		}
		if err := s.save(next); err != nil {
			log.Print("backup operation result could not be persisted")
			j.Status, j.Snapshot = "failed", ""
			s.state = next
		}
		s.cancel = nil
	}()
	return nil
}

func (s *service) prepareRestore(ctx context.Context, snapshot string) (*os.File, string, int, error) {
	s.mu.Lock()
	if s.cancel != nil || s.restoring {
		s.mu.Unlock()
		return nil, "", http.StatusConflict, errors.New("wait for the current operation to finish")
	}
	found := false
	for _, j := range s.state.Jobs {
		if j.Snapshot != "" && j.Snapshot == snapshot {
			found = true
			break
		}
	}
	if !found {
		s.mu.Unlock()
		return nil, "", http.StatusNotFound, errors.New("restore point not found")
	}
	filename := path.Base(s.state.Source)
	s.restoring = true
	s.mu.Unlock()
	defer func() {
		s.mu.Lock()
		s.restoring = false
		s.mu.Unlock()
	}()

	f, err := os.CreateTemp(s.data, ".restore-")
	if err != nil {
		return nil, "", http.StatusInternalServerError, errors.New("could not allocate restore space")
	}
	if err := os.Remove(f.Name()); err != nil {
		f.Close()
		return nil, "", http.StatusInternalServerError, errors.New("could not secure restore space")
	}
	ctx, cancel := context.WithTimeout(ctx, 35*time.Second)
	defer cancel()
	cmd := s.command(ctx, "dump", snapshot, "/protected-file")
	cmd.Stdout = f
	if err := cmd.Run(); err != nil {
		f.Close()
		return nil, "", http.StatusInternalServerError, errors.New("could not read this restore point; check the repository and try again")
	}
	if _, err := f.Seek(0, io.SeekStart); err != nil {
		f.Close()
		return nil, "", http.StatusInternalServerError, errors.New("could not reopen restored file")
	}
	return f, filename, http.StatusOK, nil
}

func (s *service) restore(w http.ResponseWriter, r *http.Request) {
	f, filename, status, err := s.prepareRestore(r.Context(), r.URL.Query().Get("snapshot"))
	if err != nil {
		http.Error(w, err.Error(), status)
		return
	}
	defer f.Close()
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": filename}))
	http.ServeContent(w, r, "", time.Time{}, f)
}

func (s *service) handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(200) })
	mux.HandleFunc("GET /restore", s.restore)
	mux.HandleFunc("GET /recovery", func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		defer s.mu.Unlock()
		key, err := os.ReadFile(filepath.Join(s.data, "recovery"))
		if err != nil {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/octet-stream")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Disposition", `attachment; filename="backup-recovery.txt"`)
		w.Write(key)
	})
	mux.HandleFunc("GET /state", func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		defer s.mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		json.NewEncoder(w).Encode(s.state)
	})
	mux.HandleFunc("POST /plan", func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		defer s.mu.Unlock()
		var input struct {
			Source string `json:"source"`
		}
		decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192))
		decoder.DisallowUnknownFields()
		if decoder.Decode(&input) != nil {
			http.Error(w, "Invalid plan.", 400)
			return
		}
		if s.state.Source != "" {
			http.Error(w, "A plan is already configured.", 409)
			return
		}
		f, err := s.openSource(input.Source)
		if err != nil {
			http.Error(w, err.Error(), 400)
			return
		}
		f.Close()
		if err := s.save(state{Source: input.Source}); err != nil {
			http.Error(w, "Could not save plan.", 500)
			return
		}
		w.WriteHeader(204)
	})
	for _, kind := range []string{"backup", "check"} {
		mux.HandleFunc("POST /"+kind, func(w http.ResponseWriter, r *http.Request) {
			s.mu.Lock()
			defer s.mu.Unlock()
			if err := s.start(kind); err != nil {
				http.Error(w, err.Error(), 409)
				return
			}
			w.WriteHeader(204)
		})
	}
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

func (s *service) load() error {
	f, err := os.Open(filepath.Join(s.data, "state.json"))
	if err == nil {
		err = json.NewDecoder(f).Decode(&s.state)
		f.Close()
		if err != nil {
			return err
		}
		if len(s.state.Jobs) > 0 && s.state.Jobs[0].Status == "running" {
			s.state.Jobs[0].Status = "interrupted"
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
	s := service{root: os.Getenv("USECLOUD_STORAGE_ROOT"), data: os.Getenv("USECLOUD_APP_DATA"), engine: "/usr/local/bin/restic", lifetime: ctx}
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
	if err := s.load(); err != nil {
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
	server := &http.Server{Handler: s.handler(), ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 60 * time.Second, BaseContext: func(net.Listener) context.Context { return ctx }}
	done := make(chan error, 1)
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
