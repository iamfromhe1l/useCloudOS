package apppackage

import (
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/json/v2"
	"errors"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"go.yaml.in/yaml/v3"
	"usecloudos/backend/internal/apppackage/upstreamlock"
	g "usecloudos/backend/internal/manifest/groupcandidate"
)

// A single upstream release review, never read by the production catalog.
const immichContent = "5da47030f8d6f818459758824c21f9fa5ca8dd3c9abe1ad6a354c8b366e33149"
const previewDir = "testdata/immich-v3.4.2"

var releaseDir = flag.String("immich-assets", "", "directory containing the two unmodified v3.4.2 release assets for offline comparison")

type immichSource = upstreamlock.Release

func previewRead(t *testing.T, dir, name string) []byte {
	t.Helper()
	b, err := os.ReadFile(filepath.Join(dir, name))
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func metadataDigest(b []byte) string { return fmt.Sprintf("sha256:%x", sha256.Sum256(b)) }

func ReviewedImmichFixture(t *testing.T) ReviewedRelease {
	t.Helper()
	raw := previewRead(t, previewDir, "candidate.yaml")
	source := previewRead(t, previewDir, "source.json")
	key := fixtureSigningKey(t)
	archive, _ := signFixture(t, raw, source, key, "test-only")
	c, err := reviewFixture(archive, fmt.Sprintf("%x", sha256.Sum256(archive)), Fingerprint(key.Public().(ed25519.PublicKey)))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := Inspect(archive); err == nil {
		t.Fatal("production inspection admitted preview")
	}
	return c
}

func TestImmichReleasePreview(t *testing.T) {
	c := ReviewedImmichFixture(t).Candidate
	raw := previewRead(t, previewDir, "candidate.yaml")
	source := previewRead(t, previewDir, "source.json")
	var src immichSource
	if err := json.Unmarshal(source, &src, json.RejectUnknownMembers(true)); err != nil {
		t.Fatal(err)
	}
	if src.Release != "v"+c.Metadata.Version || src.Platform != "linux/amd64" || len(src.Images) != 4 || len(c.Runtime.Group.Services) != 4 {
		t.Fatal("incomplete release identity or services")
	}
	plan, err := c.Plan()
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(plan.Start, []string{"database", "immich-machine-learning", "redis", "immich-server"}) {
		t.Fatalf("unexpected order %v", plan.Start)
	}
	t.Logf("%s %s start %v stop %v", src.Release, src.Platform, plan.Start, plan.Stop)
	for _, s := range c.Runtime.Group.Services {
		t.Run(s.ID, func(t *testing.T) {
			idx := previewRead(t, previewDir, s.ID+".index.json")
			leaf := previewRead(t, previewDir, s.ID+".manifest.json")
			w := upstreamlock.Expected{
				LockDigest: "sha256:6170544192255a3b171256f70331b72ea4938e76ddca7d966e493d4fc4fea7e1",
				Release:    "v3.4.2", Source: "https://github.com/immich-app/immich", Revision: "b6b4b80df113656bfa4872cab31c7319e89438a9",
				Platform: "linux/amd64", Service: s.ID, Tag: "v3.4.2", Pin: s.Image,
			}
			var want error
			switch s.ID {
			case "database":
				w.Tag = "14-vectorchord0.4.3-pgvectors0.2.0"
				want = upstreamlock.ErrDependencyOnly
			case "redis":
				w.Tag = "9"
				want = upstreamlock.ErrDependencyOnly
			}
			if err := upstreamlock.Review(w, source, idx, leaf); !errors.Is(err, want) {
				t.Fatalf("got %v, want %v", err, want)
			}
			// Missing or substituted evidence must never be classified as a
			// structurally matched dependency, even for an unannotated index.
			reject := func(input upstreamlock.Expected, index, manifest []byte) {
				t.Helper()
				err := upstreamlock.Review(input, source, index, manifest)
				if err == nil || errors.Is(err, upstreamlock.ErrDependencyOnly) {
					t.Fatal("incomplete or substituted evidence accepted")
				}
			}
			reject(w, nil, leaf)
			reject(w, idx, nil)
			wrong := w
			wrong.Platform = "linux/arm64"
			reject(wrong, idx, leaf)
			wrong = w
			wrong.Pin = src.Images[s.ID].Repository + "@" + src.Images[s.ID].Index
			reject(wrong, idx, leaf)
			t.Log(s.Image)
		})
	}
	// Model loss of DB evidence without claiming live readiness for any service.
	observed := map[string]g.ServiceObservation{}
	for _, id := range plan.Start {
		observed[id] = g.ServiceObservation{Execution: g.ExecutionStopped}
	}
	delete(observed, "database")
	if plan.Observe(observed).State != "unknown" || plan.Next(g.StartGroup, observed).Action != "blocked" {
		t.Fatal("missing database evidence permitted start")
	}
	data, err := c.PlanData(g.DataOwners{Media: "immich-server", Postgres: "database", ModelCache: "immich-machine-learning"})
	if err != nil {
		t.Fatal(err)
	}
	for _, id := range plan.Start {
		target, ok := data.Target(id)
		if ok {
			t.Logf("required private target: %s %s", id, target)
		}
	}
	if _, err := data.CheckPlacement(g.DataRoots{}, nil); err == nil {
		t.Fatal("missing placement evidence accepted")
	}
	checkReleaseProjection(t, raw, src, c, plan, data)
	if *releaseDir != "" {
		compareReleaseAssets(t, src, c, data)
	}
	t.Log("BLOCKED: no group admission or private service wiring")
	t.Log("UNBOUND: media /data, local DB /var/lib/postgresql/data, model-cache /cache, DB credential, DB shared memory 128mb")
	t.Log("UNVERIFIED: CPU x86-64-v2, capacity, image cache, probes, private root origin. Install and Open unavailable.")
}

// Only parse the exact upstream release files after verifying their hashes.
// No Compose expansion, environment sourcing or command execution.
func compareReleaseAssets(t *testing.T, src immichSource, c g.GroupCandidate, data g.DataPlan) {
	t.Helper()
	read := func(name string) []byte {
		data := previewRead(t, *releaseDir, name)
		if metadataDigest(data) != src.Assets[name] {
			t.Fatalf("release asset mismatch: %s", name)
		}
		return data
	}
	read("example.env")
	var compose struct {
		Services map[string]struct {
			Image          string
			DependsOn      []string `yaml:"depends_on"`
			Volumes, Ports []string
			Environment    map[string]string
			ShmSize        string   `yaml:"shm_size"`
			EnvFile        []string `yaml:"env_file"`
			Healthcheck    struct {
				Disable *bool
				Test    string
			}
			Restart string
		}
	}
	if err := yaml.Unmarshal(read("docker-compose.yml"), &compose); err != nil {
		t.Fatal(err)
	}
	if len(compose.Services) != len(src.Images) {
		t.Fatal("unexpected Compose service count")
	}
	for _, s := range c.Runtime.Group.Services {
		svc := compose.Services[s.ID]
		img := src.Images[s.ID]
		expected := img.Repository + ":" + img.Tag + "@" + img.Index
		if s.ID == "immich-server" || s.ID == "immich-machine-learning" {
			if img.Tag != src.Release {
				t.Fatalf("wrong release tag for %s", s.ID)
			}
			expected = img.Repository + ":${IMMICH_VERSION:-release}"
		}
		if svc.Restart != "always" {
			t.Fatalf("%s: restart policy changed", s.ID)
		}
		if s.ID == "redis" {
			if svc.Healthcheck.Test != "redis-cli ping | grep -q PONG || exit 1" {
				t.Fatal("Valkey probe changed")
			}
		} else if svc.Healthcheck.Disable == nil || *svc.Healthcheck.Disable {
			t.Fatalf("%s: image health check not enabled", s.ID)
		}
		if svc.Image != expected || !slices.Equal(svc.DependsOn, s.DependsOn) || (len(svc.Volumes) > 0) != s.PersistentData {
			t.Fatalf("Compose mismatch for %s", s.ID)
		}
	}
	for id, source := range map[string]string{"immich-server": "${UPLOAD_LOCATION}", "database": "${DB_DATA_LOCATION}", "immich-machine-learning": "model-cache"} {
		target, ok := data.Target(id)
		if !ok || !slices.Contains(compose.Services[id].Volumes, source+":"+target) {
			t.Fatalf("private volume mismatch: %s", id)
		}
	}
	server, db, ml := compose.Services["immich-server"], compose.Services["database"], compose.Services["immich-machine-learning"]
	if !slices.Equal(server.EnvFile, []string{".env"}) || !slices.Equal(ml.EnvFile, []string{".env"}) {
		t.Fatal("upstream environment sources changed")
	}
	if !slices.Contains(server.Ports, "2283:2283") {
		t.Fatal("media or upstream port mapping changed")
	}
	if db.ShmSize != "128mb" {
		t.Fatal("database volume or shared memory changed")
	}
	if ml.Environment["MACHINE_LEARNING_MODEL_REVISION"] != "v2" {
		t.Fatal("model cache or revision changed")
	}
	for name, value := range map[string]string{"POSTGRES_PASSWORD": "${DB_PASSWORD}", "POSTGRES_USER": "${DB_USERNAME}", "POSTGRES_DB": "${DB_DATABASE_NAME}", "POSTGRES_INITDB_ARGS": "--data-checksums"} {
		if db.Environment[name] != value {
			t.Fatalf("unexpected %s mapping", name)
		}
	}
	t.Log("verified both release assets and Compose projection")
}
