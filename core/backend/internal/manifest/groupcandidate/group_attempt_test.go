package groupcandidate_test

import (
	"testing"

	g "usecloudos/backend/internal/manifest/groupcandidate"
)

func TestGroupAttempt(t *testing.T) {
	c, err := g.ParseGroupCandidate(candidateFixture(t))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := c.Begin("purge"); err == nil {
		t.Fatal("unsupported intent")
	}
	for _, tc := range []struct {
		name    string
		intent  g.Intent
		db, web g.ServiceObservation
		first   g.Step
	}{
		{"create", g.StartGroup, absentObservation, absentObservation, g.Step{Action: "create", Service: "database"}},
		{"start", g.StartGroup, stoppedObservation, stoppedObservation, g.Step{Action: "start", Service: "database"}},
		{"stop", g.StopGroup, readyObservation, readyObservation, g.Step{Action: "stop", Service: "web"}},
		{"remove", g.RemoveGroup, stoppedObservation, stoppedObservation, g.Step{Action: "remove", Service: "web"}},
	} {
		t.Run(tc.name+" lost response", func(t *testing.T) {
			a, err := c.Begin(tc.intent)
			if err != nil {
				t.Fatal(err)
			}
			live := map[string]g.ServiceObservation{"database": tc.db, "web": tc.web}
			if got := a.Advance(live); got != tc.first {
				t.Fatal(got)
			}
			if got := a.Advance(live); got.Action != "blocked" {
				t.Fatal("replayed", got)
			}
			live["database"] = readyObservation
			if got := a.Advance(live); got.Action != "blocked" {
				t.Fatal("resurrected", got)
			}
		})
	}
	for _, tc := range []struct {
		name   string
		change func(map[string]g.ServiceObservation)
	}{
		{"prerequisite regressed", func(m map[string]g.ServiceObservation) { m["database"] = stoppedObservation }},
		{"unknown health", func(m map[string]g.ServiceObservation) { m["web"] = unknownObservation }},
		{"unhealthy", func(m map[string]g.ServiceObservation) { m["web"] = unhealthyObservation }},
		{"extra member", func(m map[string]g.ServiceObservation) { m["other"] = readyObservation }},
		{"missing", func(m map[string]g.ServiceObservation) { delete(m, "web") }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			a, err := c.Begin(g.StartGroup)
			if err != nil {
				t.Fatal(err)
			}
			live := map[string]g.ServiceObservation{"database": readyObservation, "web": stoppedObservation}
			if got := a.Advance(live); got.Action != "start" || got.Service != "web" {
				t.Fatal(got)
			}
			live["web"] = readyObservation
			tc.change(live)
			if got := a.Advance(live); got.Action != "blocked" {
				t.Fatal(got)
			}
		})
	}
	c.Runtime.Group.Services[1].DependsOn = []string{"web"}
	if _, err := c.Begin(g.StartGroup); err == nil {
		t.Fatal("cyclic plan accepted")
	}
}
