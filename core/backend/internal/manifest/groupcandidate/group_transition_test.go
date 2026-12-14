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
		{"fresh", g.StartGroup, g.ServiceAbsent, g.ServiceAbsent, g.Step{Action: "create", Service: "database"}},
		{"created", g.StartGroup, g.ServiceStopped, g.ServiceAbsent, g.Step{Action: "start", Service: "database"}},
		{"dependency pending", g.StartGroup, g.ServiceStarting, g.ServiceAbsent, g.Step{Action: "wait", Service: "database"}},
		{"dependency ready", g.StartGroup, g.ServiceReady, g.ServiceAbsent, g.Step{Action: "create", Service: "web"}},
		{"ready", g.StartGroup, g.ServiceReady, g.ServiceReady, g.Step{Action: "done"}},
		{"partial failure", g.StartGroup, g.ServiceReady, g.ServiceFailed, g.Step{Action: "blocked"}},
		{"unknown downstream", g.StartGroup, g.ServiceAbsent, g.ServiceUnknown, g.Step{Action: "blocked"}},
		{"stop dependent first", g.StopGroup, g.ServiceReady, g.ServiceReady, g.Step{Action: "stop", Service: "web"}},
		{"stop dependency", g.StopGroup, g.ServiceReady, g.ServiceStopped, g.Step{Action: "stop", Service: "database"}},
		{"remove while running", g.RemoveGroup, g.ServiceReady, g.ServiceStopped, g.Step{Action: "blocked"}},
		{"remove dependent first", g.RemoveGroup, g.ServiceStopped, g.ServiceStopped, g.Step{Action: "remove", Service: "web"}},
		{"remove dependency", g.RemoveGroup, g.ServiceStopped, g.ServiceAbsent, g.Step{Action: "remove", Service: "database"}},
		{"removed", g.RemoveGroup, g.ServiceAbsent, g.ServiceAbsent, g.Step{Action: "done"}},
		{"unknown cleanup", g.RemoveGroup, g.ServiceStopped, g.ServiceUnknown, g.Step{Action: "blocked"}},
		{"unsupported", g.Intent("purge"), g.ServiceStopped, g.ServiceStopped, g.Step{Action: "blocked"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got := p.Next(tc.intent, map[string]g.ServiceObservation{"database": tc.db, "web": tc.web})
			if got != tc.want {
				t.Fatalf("got %#v want %#v", got, tc.want)
			}
		})
	}
}
