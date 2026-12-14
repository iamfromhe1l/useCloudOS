package groupcandidate_test

import (
	"os"
	"slices"
	"strings"
	"testing"
	"usecloudos/backend/internal/manifest"
	"usecloudos/backend/internal/manifest/groupcandidate"
	"usecloudos/backend/internal/registrytest"

	"go.yaml.in/yaml/v3"
)

func candidateFixture(t *testing.T) []byte {
	t.Helper()
	raw, err := os.ReadFile("testdata/group-candidate.yaml")
	if err != nil {
		t.Fatal(err)
	}
	return raw
}

func TestGroupCandidatePlanAndLegacyBoundary(t *testing.T) {
	raw := candidateFixture(t)
	c, err := groupcandidate.ParseGroupCandidate(raw)
	if err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ {
		p, err := c.Plan()
		if err != nil || !slices.Equal(p.Start, []string{"database", "web"}) ||
			!slices.Equal(p.Stop, []string{"web", "database"}) {
			t.Fatalf("invalid plan: %+v %v", p, err)
		}
		slices.Reverse(c.Runtime.Group.Services)
	}
	if _, err := manifest.Parse(raw); err == nil {
		t.Fatal("group admitted by production parser")
	}
	m := registrytest.Manifest()
	m.Backend = nil
	m.Runtime = manifest.Runtime{Type: "container", Image: "fixture:1.0", InternalPort: 8080}
	legacy, err := yaml.Marshal(m)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := manifest.Parse(legacy); err != nil {
		t.Fatal(err)
	}
	if _, err := groupcandidate.ParseGroupCandidate(legacy); err == nil {
		t.Fatal("legacy interpreted as group")
	}
}

func TestGroupCandidateRejectsInvalidDeclarations(t *testing.T) {
	raw := string(candidateFixture(t))
	for _, tc := range []struct{ name, old, new string }{
		{"version", "schemaVersion: 1", "schemaVersion: 2"},
		{"unknown field", "schemaVersion: 1", "schemaVersion: 1\n    unknown: true"},
		{"mixed legacy", "type: managed-oci-group", "type: managed-oci-group\n  image: fixture:1"},
		{"unknown frontend", "frontendService: web", "frontendService: missing"},
		{"duplicate ID", "- id: database", "- id: web"},
		{"missing dependency", "dependsOn: [database]", "dependsOn: [missing]"},
		{"duplicate dependency", "dependsOn: [database]", "dependsOn: [database, database]"},
		{"self dependency", "dependsOn: [database]", "dependsOn: [web]"},
		{"cycle", "- id: database", "- id: database\n        dependsOn: [web]"},
		{"port range", "internalPort: 8080", "internalPort: 65536"},
		{"other port", "- id: database", "- id: database\n        internalPort: 8081"},
		{"unpinned", "example.invalid/fixture/web@sha256:" + strings.Repeat("b", 64), "fixture:1"},
		{"no data grant", "permissions: [storage.app-data]", "permissions: []"},
		{"network not decided", "permissions: [storage.app-data]", "permissions: [storage.app-data, network.lan]"},
		{"duplicate field", "schemaVersion: 1", "schemaVersion: 1\n    schemaVersion: 1"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if !strings.Contains(raw, tc.old) {
				t.Fatal("fixture substitution missing")
			}
			changed := strings.Replace(raw, tc.old, tc.new, 1)
			if _, err := groupcandidate.ParseGroupCandidate([]byte(changed)); err == nil {
				t.Fatal("invalid candidate accepted")
			}
		})
	}
	for _, changed := range []string{raw + "\n---\n{}", strings.Repeat(" ", 65537)} {
		if _, err := groupcandidate.ParseGroupCandidate([]byte(changed)); err == nil {
			t.Fatal("invalid document accepted")
		}
	}
}

func TestGroupCandidateLexicalTieAndCount(t *testing.T) {
	c, err := groupcandidate.ParseGroupCandidate(candidateFixture(t))
	if err != nil {
		t.Fatal(err)
	}
	s := c.Runtime.Group.Services[1]
	s.ID = "auxiliary"
	c.Runtime.Group.Services = append(c.Runtime.Group.Services, s)
	p, err := c.Plan()
	if err != nil || !slices.Equal(p.Start, []string{"auxiliary", "database", "web"}) {
		t.Fatalf("tie order: %+v %v", p, err)
	}
	for _, id := range []string{"d", "e", "f", "g", "h", "i"} {
		s.ID = id
		c.Runtime.Group.Services = append(c.Runtime.Group.Services, s)
	}
	if _, err := c.Plan(); err == nil {
		t.Fatal("oversized group accepted")
	}
}

var (
	readyObservation     = groupcandidate.ServiceObservation{Execution: groupcandidate.ExecutionRunning, Health: groupcandidate.HealthReady}
	startingObservation  = groupcandidate.ServiceObservation{Execution: groupcandidate.ExecutionRunning, Health: groupcandidate.HealthStarting}
	unhealthyObservation = groupcandidate.ServiceObservation{Execution: groupcandidate.ExecutionRunning, Health: groupcandidate.HealthUnhealthy}
	absentObservation    = groupcandidate.ServiceObservation{Execution: groupcandidate.ExecutionAbsent}
	stoppedObservation   = groupcandidate.ServiceObservation{Execution: groupcandidate.ExecutionStopped}
	unknownObservation   = groupcandidate.ServiceObservation{}
)

func TestGroupCandidateObservation(t *testing.T) {
	c, err := groupcandidate.ParseGroupCandidate(candidateFixture(t))
	if err != nil {
		t.Fatal(err)
	}
	p, err := c.Plan()
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		db, web groupcandidate.ServiceObservation
		want    string
	}{
		{readyObservation, readyObservation, "ready"},
		{readyObservation, startingObservation, "starting"},
		{readyObservation, unhealthyObservation, "degraded"},
		{unhealthyObservation, unknownObservation, "failed"},
		{readyObservation, absentObservation, "degraded"},
		{stoppedObservation, absentObservation, "stopped"},
		{readyObservation, unknownObservation, "unknown"},
		{readyObservation, groupcandidate.ServiceObservation{Execution: groupcandidate.ExecutionRunning}, "unknown"},
	} {
		got := p.Observe(map[string]groupcandidate.ServiceObservation{"database": tc.db, "web": tc.web})
		if got.State != tc.want || len(got.Services) != 2 {
			t.Fatalf("%+v/%+v: %+v, want %s", tc.db, tc.web, got, tc.want)
		}
		if tc.web == unknownObservation && got.Services["web"] != unknownObservation {
			t.Fatal("missing observation lost")
		}
	}
}
