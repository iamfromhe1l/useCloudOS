//go:build linux

package main

import (
	"archive/tar"
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func serveBackup(handler http.Handler, method, target, body string) *httptest.ResponseRecorder {
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest(method, target, bytes.NewBufferString(body)))
	return response
}

func createTestPlan(t *testing.T, handler http.Handler, body string) string {
	t.Helper()
	response := serveBackup(handler, "POST", "/plan?create=1", body)
	if response.Code != http.StatusCreated {
		t.Fatalf("create plan: %d %s", response.Code, response.Body)
	}
	var created planSummary
	if err := json.Unmarshal(response.Body.Bytes(), &created); err != nil || !planIDPattern.MatchString(created.ID) {
		t.Fatalf("invalid created plan: %v", err)
	}
	return created.ID
}

func waitForSnapshot(t *testing.T, handler http.Handler, id string) string {
	t.Helper()
	query := "?" + url.Values{"plan": {id}}.Encode()
	if response := serveBackup(handler, "POST", "/backup"+query, ""); response.Code != http.StatusNoContent {
		t.Fatalf("start backup: %d %s", response.Code, response.Body)
	}
	deadline := time.Now().Add(20 * time.Second)
	for time.Now().Before(deadline) {
		response := serveBackup(handler, "GET", "/state"+query, "")
		var current state
		if err := json.Unmarshal(response.Body.Bytes(), &current); err != nil || response.Code != http.StatusOK {
			t.Fatalf("read plan: %d %v", response.Code, err)
		}
		if len(current.Jobs) > 0 && current.Jobs[0].Status != "running" {
			if current.Jobs[0].Status != "succeeded" || current.Jobs[0].Snapshot == "" {
				t.Fatalf("backup did not succeed: %+v", current.Jobs[0])
			}
			return current.Jobs[0].Snapshot
		}
		time.Sleep(25 * time.Millisecond)
	}
	t.Fatal("backup timed out")
	return ""
}

func TestPlanRegistryPersistsAndSharesOperationLimits(t *testing.T) {
	s := newFixture(t)
	if err := os.WriteFile(filepath.Join(s.root, "test.txt"), []byte("test"), 0600); err != nil {
		t.Fatal(err)
	}
	registry, err := loadPlans(s)
	if err != nil {
		t.Fatal(err)
	}
	handler := registry.handler()
	first := createTestPlan(t, handler, `{"name":"First","source":"test.txt"}`)
	second := createTestPlan(t, handler, `{"name":"Second","source":"test.txt"}`)
	if first == second {
		t.Fatal("plans do not have distinct IDs")
	}
	if got := serveBackup(handler, "POST", "/plan?plan="+first, `{"source":"test.txt"}`); got.Code != 409 {
		t.Fatalf("replacing a plan returned %d", got.Code)
	}
	if got := serveBackup(handler, "GET", "/state?plan=..%2F..%2Frecovery", ""); got.Code != 404 {
		t.Fatalf("invalid plan returned %d", got.Code)
	}
	if !s.limits.repository.acquire() {
		t.Fatal("repository slot unexpectedly busy")
	}
	for _, id := range []string{first, second} {
		if got := serveBackup(handler, "POST", "/backup?plan="+id, ""); got.Code != 409 {
			t.Errorf("repository limit bypassed for plan %s: %d", id, got.Code)
		}
	}
	s.limits.repository.release()
	if !s.limits.download.acquire() {
		t.Fatal("download slot unexpectedly busy")
	}
	if got := serveBackup(handler, "GET", "/restore?plan="+second+"&snapshot=anything", ""); got.Code != 409 {
		t.Errorf("download limit bypassed: %d", got.Code)
	}
	s.limits.download.release()

	reloaded, err := loadPlans(s)
	if err != nil {
		t.Fatal(err)
	}
	response := serveBackup(reloaded.handler(), "GET", "/state?plans=1", "")
	var catalog struct{ Plans []planSummary }
	if err := json.Unmarshal(response.Body.Bytes(), &catalog); err != nil || len(catalog.Plans) != 2 {
		t.Fatalf("plans not persisted: %v", err)
	}
	if catalog.Plans[0].ID != first || catalog.Plans[1].ID != second {
		t.Fatalf("unexpected plan IDs after restart: %+v", catalog.Plans)
	}
}

func TestLegacyRestorePointsAndNewRepositoryIsolation(t *testing.T) {
	for _, version := range []string{"0.1", "0.2"} {
		t.Run(version, func(t *testing.T) {
			s := newFixture(t)
			if s.engine == "" {
				t.Skip("set USECLOUD_TEST_RESTIC to a verified restic binary")
			}
			source, kind := "legacy.txt", ""
			legacyPath := filepath.Join(s.root, source)
			if version == "0.2" {
				source, kind = "legacy-folder", directorySource
				if err := os.Mkdir(filepath.Join(s.root, source), 0700); err != nil {
					t.Fatal(err)
				}
				legacyPath = filepath.Join(s.root, source, "legacy.txt")
			}
			if err := os.WriteFile(legacyPath, []byte("old contents"), 0600); err != nil {
				t.Fatal(err)
			}
			receipt, err := s.backup(context.Background(), source, kind, nil, false)
			snapshot := receipt.ID
			if err != nil {
				t.Fatal(err)
			}
			// Serialize the previous release's state with its original fields.
			old := map[string]any{
				"source": source, "jobs": []job{{Kind: "backup", Status: "succeeded", Snapshot: snapshot}},
			}
			if kind != "" {
				old["sourceKind"] = kind
				old["destination"] = "local"
			}
			data, err := json.Marshal(old)
			if err != nil {
				t.Fatal(err)
			}
			statePath := filepath.Join(s.data, "state.json")
			if err := os.WriteFile(statePath, data, 0600); err != nil {
				t.Fatal(err)
			}
			registry, err := loadPlans(s)
			if err != nil {
				t.Fatal(err)
			}
			handler := registry.handler()
			oldDownload := "/restore?snapshot=" + snapshot
			first := serveBackup(handler, "GET", oldDownload+"&plan=default", "")
			if first.Code != http.StatusOK {
				t.Fatalf("restore legacy %s: %d %s", version, first.Code, first.Body)
			}
			if kind == directorySource {
				archive := tar.NewReader(first.Body)
				entry, err := archive.Next()
				if err != nil || entry.Name != "legacy.txt" {
					t.Fatalf("legacy archive entry: %v", err)
				}
				got, err := io.ReadAll(archive)
				if err != nil || string(got) != "old contents" {
					t.Fatalf("legacy archive payload: %v", err)
				}
			} else if first.Body.String() != "old contents" {
				t.Fatal("legacy file was altered")
			}
			if fallback := serveBackup(handler, "GET", oldDownload, ""); fallback.Code != http.StatusOK {
				t.Fatalf("legacy route returned %d", fallback.Code)
			}

			if err := os.WriteFile(filepath.Join(s.root, "new.txt"), []byte("new contents"), 0600); err != nil {
				t.Fatal(err)
			}
			newID := createTestPlan(t, handler, `{"name":"New plan","source":"new.txt","sourceKind":"file","destination":"local"}`)
			newSnapshot := waitForSnapshot(t, handler, newID)
			newRoute := "/restore?plan=" + newID + "&snapshot="
			download := serveBackup(handler, "GET", newRoute+newSnapshot, "")
			if download.Code != 200 || download.Body.String() != "new contents" {
				t.Fatalf("new plan restore: %d %q", download.Code, download.Body)
			}
			if got := serveBackup(handler, "GET", newRoute+snapshot, ""); got.Code != 404 {
				t.Fatalf("new plan exposed a legacy snapshot: %d", got.Code)
			}
			if got := serveBackup(handler, "GET", "/restore?plan=default&snapshot="+newSnapshot, ""); got.Code != 404 {
				t.Fatalf("legacy plan exposed a new snapshot: %d", got.Code)
			}
			oldKey := serveBackup(handler, "GET", "/recovery", "")
			newKey := serveBackup(handler, "GET", "/recovery?plan="+newID, "")
			if oldKey.Code != 200 || newKey.Code != 200 || bytes.Equal(oldKey.Body.Bytes(), newKey.Body.Bytes()) {
				t.Fatal("plans did not export distinct credentials")
			}
			after, err := os.ReadFile(statePath)
			if err != nil || !bytes.Equal(data, after) {
				t.Fatal("adding a plan rewrote legacy state")
			}
		})
	}
}
