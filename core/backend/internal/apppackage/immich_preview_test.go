package apppackage

import (
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"go.yaml.in/yaml/v3"
	g "usecloudos/backend/internal/manifest/groupcandidate"
)

// A single upstream release review, never read by the production catalog.
const immichContent = "5da47030f8d6f818459758824c21f9fa5ca8dd3c9abe1ad6a354c8b366e33149"
const previewDir = "testdata/immich-v3.4.2"

var releaseDir = flag.String("immich-assets", "", "directory containing the two unmodified v3.4.2 release assets for offline comparison")

type upstreamImage struct{ Repository, Tag, Index string }
type immichSource struct {
	Release, Revision, Platform string
	Assets                      map[string]string
	Images                      map[string]upstreamImage
}

func previewRead(t *testing.T, dir, name string) []byte {
	t.Helper()
	b, err := os.ReadFile(filepath.Join(dir, name))
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func metadataDigest(b []byte) string { return fmt.Sprintf("sha256:%x", sha256.Sum256(b)) }

// Check the exact index bytes and the unique platform descriptor. Manifest
// metadata is evidence of selection only. No layer or config is fetched.
func checkPlatformImage(img upstreamImage, ref string, index, leaf []byte, src immichSource) error {
	if metadataDigest(index) != img.Index {
		return fmt.Errorf("registry index differs from %s", img.Index)
	}
	var idx struct {
		SchemaVersion int
		Annotations   map[string]string
		Manifests     []struct {
			Digest   string
			Size     int
			Platform struct{ OS, Architecture string }
		}
	}
	if err := json.Unmarshal(index, &idx); err != nil {
		return err
	}
	if idx.SchemaVersion != 2 {
		return fmt.Errorf("unsupported index schema")
	}
	if img.Tag == src.Release {
		a := idx.Annotations
		if a["org.opencontainers.image.revision"] != src.Revision || a["org.opencontainers.image.version"] != src.Release || a["org.opencontainers.image.source"] != "https://github.com/immich-app/immich" {
			return fmt.Errorf("upstream tag, source or revision differs")
		}
	}
	matches := 0
	for _, m := range idx.Manifests {
		if m.Platform.OS+"/"+m.Platform.Architecture != src.Platform {
			continue
		}
		matches++
		if m.Digest != metadataDigest(leaf) || m.Size != len(leaf) || ref != img.Repository+"@"+m.Digest {
			return fmt.Errorf("wrong repository, platform digest or manifest size")
		}
	}
	if matches != 1 {
		return fmt.Errorf("expected one %s descriptor, got %d", src.Platform, matches)
	}
	return nil
}

func ReviewedImmichFixture(t *testing.T) (g.GroupCandidate, string, Signature) {
	t.Helper()
	raw := previewRead(t, previewDir, "candidate.yaml")
	source := previewRead(t, previewDir, "source.json")
	key := fixtureSigningKey(t)
	archive, _ := signFixture(t, raw, source, key, "test-only")
	c, err := reviewGroupArchive(archive, fmt.Sprintf("%x", sha256.Sum256(archive)), Fingerprint(key.Public().(ed25519.PublicKey)), immichContent, "immich", "3.4.2")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := Inspect(archive); err == nil {
		t.Fatal("production inspection admitted preview")
	}
	sig, err := verifySignature(groupZip(t, archive))
	if err != nil || sig == nil {
		t.Fatal("missing fixture signature")
	}
	return c, fmt.Sprintf("%x", sha256.Sum256(archive)), *sig
}

func TestImmichReleasePreview(t *testing.T) {
	c, _, _ := ReviewedImmichFixture(t)
	raw := previewRead(t, previewDir, "candidate.yaml")
	source := previewRead(t, previewDir, "source.json")
	var src immichSource
	if err := json.Unmarshal(source, &src); err != nil {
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
			img := src.Images[s.ID]
			idx := previewRead(t, previewDir, s.ID+".index.json")
			leaf := previewRead(t, previewDir, s.ID+".manifest.json")
			if err := checkPlatformImage(img, s.Image, idx, leaf, src); err != nil {
				t.Fatal(err)
			}
			if err := checkPlatformImage(img, s.Image, nil, leaf, src); err == nil {
				t.Fatal("missing registry index accepted")
			}
			if err := checkPlatformImage(img, img.Repository+"@"+img.Index, idx, leaf, src); err == nil {
				t.Fatal("index substituted for platform pin")
			}
			if err := checkPlatformImage(img, s.Image, idx, nil, src); err == nil {
				t.Fatal("missing platform manifest accepted")
			}
			wrong := src
			wrong.Platform = "linux/unsupported"
			if err := checkPlatformImage(img, s.Image, idx, leaf, wrong); err == nil {
				t.Fatal("missing platform accepted")
			}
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
