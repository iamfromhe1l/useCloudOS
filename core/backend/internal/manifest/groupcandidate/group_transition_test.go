package groupcandidate_test

import (
	"testing"
	g "usecloudos/backend/internal/manifest/groupcandidate"
)

func TestCandidateLifecycleTransitions(t *testing.T) {
	c, err := g.ParseGroupCandidate(candidateFixture(t))
	if err != nil {
		t.Fatal(err)
	}
	p, err := c.Plan()
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name    string
		intent  g.Intent
		db, web g.ServiceObservation
		want    g.Step
	}{
		{"fresh", g.StartGroup, absentObservation, absentObservation, g.Step{Action: "create", Service: "database"}},
		{"created", g.StartGroup, stoppedObservation, absentObservation, g.Step{Action: "start", Service: "database"}},
		{"dependency pending", g.StartGroup, startingObservation, absentObservation, g.Step{Action: "wait", Service: "database"}},
		{"dependency ready", g.StartGroup, readyObservation, absentObservation, g.Step{Action: "create", Service: "web"}},
		{"ready", g.StartGroup, readyObservation, readyObservation, g.Step{Action: "done"}},
		{"partial failure", g.StartGroup, readyObservation, unhealthyObservation, g.Step{Action: "blocked"}},
		{"unknown downstream", g.StartGroup, absentObservation, unknownObservation, g.Step{Action: "blocked"}},
		{"stop running unhealthy", g.StopGroup, readyObservation, unhealthyObservation, g.Step{Action: "stop", Service: "web"}},
		{"unknown execution despite failed health", g.StopGroup, readyObservation, g.ServiceObservation{Health: g.HealthUnhealthy}, g.Step{Action: "blocked"}},
		{"unknown health while running", g.StopGroup, readyObservation, g.ServiceObservation{Execution: g.ExecutionRunning}, g.Step{Action: "blocked"}},
		{"remove unhealthy running", g.RemoveGroup, stoppedObservation, unhealthyObservation, g.Step{Action: "blocked"}},
		{"stop dependent first", g.StopGroup, readyObservation, readyObservation, g.Step{Action: "stop", Service: "web"}},
		{"stop dependency", g.StopGroup, readyObservation, stoppedObservation, g.Step{Action: "stop", Service: "database"}},
		{"remove while running", g.RemoveGroup, readyObservation, stoppedObservation, g.Step{Action: "blocked"}},
		{"remove dependent first", g.RemoveGroup, stoppedObservation, stoppedObservation, g.Step{Action: "remove", Service: "web"}},
		{"remove dependency", g.RemoveGroup, stoppedObservation, absentObservation, g.Step{Action: "remove", Service: "database"}},
		{"removed", g.RemoveGroup, absentObservation, absentObservation, g.Step{Action: "done"}},
		{"unknown cleanup", g.RemoveGroup, stoppedObservation, unknownObservation, g.Step{Action: "blocked"}},
		{"unsupported", g.Intent("purge"), stoppedObservation, stoppedObservation, g.Step{Action: "blocked"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got := p.Next(tc.intent, map[string]g.ServiceObservation{"database": tc.db, "web": tc.web})
			if got != tc.want {
				t.Fatalf("got %#v want %#v", got, tc.want)
			}
		})
	}
}
