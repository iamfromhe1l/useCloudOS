//go:build linux

package main

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"sync"
	"time"
)

const legacyPlanID = "default"
const maxPlans = 32

var planIDPattern = regexp.MustCompile("^[A-Z2-7]{26}$")

type operationSlot chan struct{}

func (slot operationSlot) acquire() bool {
	select {
	case slot <- struct{}{}:
		return true
	default:
		return false
	}
}

func (slot operationSlot) release() { <-slot }

type operationLimits struct {
	repository operationSlot
	download   operationSlot
}

func newOperationLimits() *operationLimits {
	return &operationLimits{make(operationSlot, 1), make(operationSlot, 1)}
}

// Only saved observations, never a repository probe. A missed window can
// survive advancing Next, while the newest trial may test an older version.
type protectionSummary struct {
	SnapshotTrial     *trialAttempt `json:"snapshotTrial,omitempty"`
	SkippedAt         *time.Time    `json:"skippedAt,omitempty"`
	DriveFailureAt    *time.Time    `json:"driveFailureAt,omitempty"`
	DriveUnconfigured bool          `json:"driveUnconfigured,omitempty"`
	ScheduleUnknown   bool          `json:"scheduleUnknown,omitempty"`
	LastBackupFailed  bool          `json:"lastBackupFailed,omitempty"`
}

type planSummary struct {
	Protection   *protectionSummary `json:"protection,omitempty"`
	ID           string             `json:"id"`
	Name         string             `json:"name"`
	Source       string             `json:"source"`
	LatestBackup *job               `json:"latestBackup,omitempty"`
	LatestTrial  *trialAttempt      `json:"latestTrial,omitempty"`
	Schedule     *backupSchedule    `json:"schedule,omitempty"`
}

type planRegistry struct {
	mu     sync.RWMutex
	legacy *service
	root   string
	plans  map[string]*service
}

func (p *planRegistry) service(data string) *service {
	return &service{
		root: p.legacy.root, data: data, engine: p.legacy.engine,
		mediaPath: p.legacy.mediaPath, lifetime: p.legacy.lifetime, limits: p.legacy.limits,
	}
}

func loadPlans(legacy *service) (*planRegistry, error) {
	if err := legacy.load(); err != nil {
		return nil, err
	}
	root := filepath.Join(legacy.data, "plans")
	if err := os.Mkdir(root, 0700); err != nil && !os.IsExist(err) {
		return nil, err
	}
	info, err := os.Lstat(root)
	if err != nil || !info.IsDir() {
		return nil, errors.New("backup plan storage is not a directory")
	}
	entries, err := os.ReadDir(root)
	if err != nil {
		return nil, err
	}
	registry := &planRegistry{legacy: legacy, root: root, plans: make(map[string]*service)}
	for _, entry := range entries {
		if !entry.IsDir() || !planIDPattern.MatchString(entry.Name()) {
			continue
		}
		plan := registry.service(filepath.Join(root, entry.Name()))
		plan.id = entry.Name()
		if err := plan.load(); err != nil {
			return nil, fmt.Errorf("load backup plan %s: %w", entry.Name(), err)
		}
		// An interrupted creation may leave an empty directory.
		if plan.state.Source != "" {
			registry.plans[entry.Name()] = plan
		}
	}
	return registry, nil
}

func (p *planRegistry) summaries(w http.ResponseWriter) {
	p.mu.RLock()
	items := make([]planSummary, 0, len(p.plans)+1)
	appendPlan := func(id string, plan *service) {
		plan.mu.Lock()
		defer plan.mu.Unlock()
		if plan.state.Source == "" {
			return
		}
		name := plan.state.Name
		if name == "" {
			name = plan.state.Source
		}
		item := planSummary{ID: id, Name: name, Source: plan.state.Source, Schedule: plan.state.Schedule}
		evidence := &protectionSummary{
			DriveUnconfigured: plan.state.Destination == "media" && plan.mediaPath == "",
			ScheduleUnknown:   plan.scheduleError != "",
		}
		item.Protection = evidence
		active := item.Schedule != nil && !item.Schedule.Paused && cadenceDuration(item.Schedule.Cadence) > 0
		seenAttempt := false
		for _, candidate := range plan.state.Jobs {
			if candidate.Status == "failed" && candidate.Error == errMediaUnavailable.Error() && evidence.DriveFailureAt == nil {
				t := candidate.Time
				evidence.DriveFailureAt = &t
			}
			if candidate.Kind != "backup" {
				continue
			}
			if active && candidate.Scheduled && candidate.Status == "skipped" && evidence.SkippedAt == nil {
				t := candidate.Time
				evidence.SkippedAt = &t
			}
			if !seenAttempt && candidate.Status != "skipped" {
				switch candidate.Status {
				case "failed", "interrupted", "cancelled":
					evidence.LastBackupFailed = true
				}
				seenAttempt = true
			}
			if candidate.Status == "succeeded" && candidate.Snapshot != "" {
				candidate.ContentSHA256 = nil
				item.LatestBackup = &candidate
				break
			}
		}
		if len(plan.state.Trials) > 0 {
			project := plan.state.trialProjection(time.Now())
			latest := project(plan.state.Trials[0])
			item.LatestTrial = &latest
			if item.LatestBackup != nil {
				for _, trial := range plan.state.Trials {
					if trial.Snapshot == item.LatestBackup.Snapshot {
						match := project(trial)
						evidence.SnapshotTrial = &match
						break
					}
				}
			}
		}
		items = append(items, item)
	}
	appendPlan(legacyPlanID, p.legacy)
	for id, plan := range p.plans {
		appendPlan(id, plan)
	}
	p.mu.RUnlock()
	sort.Slice(items, func(i, j int) bool {
		if items[i].Name == items[j].Name {
			return items[i].ID < items[j].ID
		}
		return items[i].Name < items[j].Name
	})
	writeJSON(w, http.StatusOK, struct {
		Plans           []planSummary `json:"plans"`
		MediaConfigured bool          `json:"mediaConfigured"`
	}{items, p.legacy.mediaPath != ""})
}

func (p *planRegistry) create(w http.ResponseWriter, r *http.Request) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.legacy.mu.Lock()
	count := len(p.plans)
	if p.legacy.state.Source != "" {
		count++
	}
	p.legacy.mu.Unlock()
	if count >= maxPlans {
		http.Error(w, "The plan limit has been reached.", http.StatusConflict)
		return
	}
	id := rand.Text()
	data := filepath.Join(p.root, id)
	if err := os.Mkdir(data, 0700); err != nil {
		http.Error(w, "Could not allocate plan storage.", http.StatusInternalServerError)
		return
	}
	plan := p.service(data)
	plan.id = id
	if !plan.configure(w, r) {
		_ = os.Remove(data)
		return
	}
	p.plans[id] = plan
	writeJSON(w, http.StatusCreated, planSummary{ID: id, Name: plan.state.Name, Source: plan.state.Source})
}

func (p *planRegistry) handler() http.Handler {
	legacy := p.legacy.handler()
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		query := r.URL.Query()
		if r.Method == "GET" && r.URL.Path == "/state" && query.Get("plans") == "1" {
			p.summaries(w)
			return
		}
		if r.Method == "POST" && r.URL.Path == "/plan" && query.Get("schedule") != "1" && query.Get("retention") != "1" && query.Get("manage") != "1" {
			if query.Get("create") == "1" {
				p.create(w, r)
				return
			}
			if query.Get("plan") != "" && query.Get("plan") != legacyPlanID {
				http.Error(w, "Existing plans cannot be changed.", http.StatusConflict)
				return
			}
			// Preserve the original single-plan API without letting it exceed the
			// same limit as the new creation route.
			p.mu.Lock()
			defer p.mu.Unlock()
			if len(p.plans) >= maxPlans {
				http.Error(w, "The plan limit has been reached.", http.StatusConflict)
				return
			}
			legacy.ServeHTTP(w, r)
			return
		}
		id := query.Get("plan")
		if id == "" || id == legacyPlanID {
			legacy.ServeHTTP(w, r)
			return
		}
		p.mu.RLock()
		plan := p.plans[id]
		p.mu.RUnlock()
		if plan == nil {
			http.NotFound(w, r)
			return
		}
		plan.handler().ServeHTTP(w, r)
	})
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
