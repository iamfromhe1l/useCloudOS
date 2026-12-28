package apppackage_test

import (
	"context"
	"reflect"
	"testing"

	"usecloudos/backend/internal/appmanager"
	r "usecloudos/backend/internal/appmanager/groupreview"
	g "usecloudos/backend/internal/manifest/groupcandidate"
	"usecloudos/backend/internal/registry"
)

// Exercise the same signed fixture, Manager and inspection owner as the HTTP
// lifecycle. All changes below affect disposable evidence only.
func checkLifecycle(t *testing.T, f *groupRuntime, m *appmanager.Manager, row registry.Application) {
	ctx := t.Context()
	save := func(a registry.Application) {
		t.Helper()
		if err := m.Repository.Save(ctx, a); err != nil {
			t.Fatal(err)
		}
	}
	initial := f.inspect()
	db := g.Member{Instance: initial.Current, Service: "database"}
	queue := g.Member{Instance: initial.Current, Service: "redis"}
	ready := g.ServiceObservation{Execution: g.ExecutionRunning, Health: g.HealthReady}
	stopped := g.ServiceObservation{Execution: g.ExecutionStopped}
	for name, change := range map[string]func(*r.Inspection, *r.MemberState){
		"shared container": func(v *r.Inspection, s *r.MemberState) { s.ContainerID = v.Members[queue].ContainerID },
		"missing identity": func(_ *r.Inspection, s *r.MemberState) { s.ContainerID = "" },
		"new generation":   func(v *r.Inspection, _ *r.MemberState) { v.Current.Generation[0]++ },
		"missing member":   func(v *r.Inspection, _ *r.MemberState) { delete(v.Members, queue) },
		"foreign container": func(v *r.Inspection, _ *r.MemberState) {
			q := queue
			q.Instance.Digest = "other"
			v.Members[q] = v.Members[queue]
			delete(v.Members, queue)
		},
		"extra":                   func(v *r.Inspection, _ *r.MemberState) { v.Members[g.Member{}] = r.MemberState{} },
		"missing Family evidence": func(v *r.Inspection, _ *r.MemberState) { v.Roots.FamilyVerifiedDisabled = false },
		"image":                   func(_ *r.Inspection, s *r.MemberState) { s.Image = "other" },
		"foreign data":            func(_ *r.Inspection, s *r.MemberState) { s.Volumes[0].Owner = queue },
		"wrong target":            func(_ *r.Inspection, s *r.MemberState) { s.Volumes[0].Target = "/data" },
		"hidden volume": func(v *r.Inspection, s *r.MemberState) {
			q := v.Members[queue]
			q.Volumes = s.Volumes
			v.Members[queue] = q
		},
		"missing mounts":  func(_ *r.Inspection, s *r.MemberState) { s.Volumes = nil },
		"network":         func(_ *r.Inspection, s *r.MemberState) { s.NetworkMode = "bridge" },
		"unknown network": func(_ *r.Inspection, s *r.MemberState) { s.NetworkMode = "" },
		"restart bypass":  func(_ *r.Inspection, s *r.MemberState) { s.RestartPolicy = "unless-stopped" },
	} {
		t.Run(name, func(t *testing.T) {
			v := f.inspect()
			s := v.Members[db]
			change(&v, &s)
			v.Members[db] = s
			for _, intent := range []g.Intent{g.StartGroup, g.StopGroup, g.RemoveGroup} {
				l := f.review(intent)
				if l.Status(ctx, v).State != "unknown" || l.Advance(ctx, v).Action != "blocked" || l.Advance(ctx, initial).Action != "blocked" {
					t.Fatal("invalid evidence accepted or attempt revived", intent)
				}
			}
		})
	}
	canceled, cancel := context.WithCancel(ctx)
	cancel()
	if f.review(g.StartGroup).Advance(canceled, initial).Action != "blocked" {
		t.Fatal("cancelled")
	}
	l := f.review(g.StartGroup)
	for range g.WaitLimit + 1 {
		if l.Status(ctx, initial).State != "stopped" {
			t.Fatal("side effect from status")
		}
	}
	if got := l.Advance(ctx, initial); got != (g.Step{Action: "start", Service: "database"}) {
		t.Fatal(got)
	}
	v := f.inspect()
	s := v.Members[db]
	s.ServiceObservation = ready
	v.Members[db] = s
	replaced := f.review(g.StartGroup)
	if replaced.Advance(ctx, initial).Action != "start" {
		t.Fatal("expected first dependency")
	}
	swap := f.inspect()
	replacement := s
	replacement.ContainerID = "other"
	swap.Members[db] = replacement
	if replaced.Status(ctx, swap).State != "unknown" || replaced.Advance(ctx, swap).Action != "blocked" {
		t.Fatal("accepted replacement container")
	}
	revoked := row
	revoked.Grants = nil
	save(revoked)
	if l.Status(ctx, v).State != "unknown" || l.Advance(ctx, v).Action != "blocked" {
		t.Fatal("grant revocation ignored")
	}
	if f.review(g.RemoveGroup).Advance(ctx, v).Action != "blocked" {
		t.Fatal("remove before stop")
	}
	stop := f.review(g.StopGroup)
	if got := stop.Advance(ctx, v); got != (g.Step{Action: "stop", Service: "database"}) {
		t.Fatal(got)
	}
	s.ServiceObservation = stopped
	v.Members[db] = s
	if stop.Advance(ctx, v).Action != "done" {
		t.Fatal("stop not confirmed")
	}
	remove := f.review(g.RemoveGroup)
	for _, id := range f.plan.Stop {
		if got := remove.Advance(ctx, v); got != (g.Step{Action: "remove", Service: id}) {
			t.Fatal(got)
		}
		v.Members[g.Member{Instance: v.Current, Service: id}] = r.MemberState{ServiceObservation: g.ServiceObservation{Execution: g.ExecutionAbsent}}
	}
	if remove.Advance(ctx, v).Action != "done" || f.review(g.RemoveGroup).Advance(ctx, v).Action != "done" {
		t.Fatal("cleanup not idempotent")
	}
	saved, err := m.Repository.Get(ctx, row.Manifest.Metadata.ID)
	if err != nil || !reflect.DeepEqual(saved, revoked) {
		t.Fatal("review changed registration")
	}
	changed := row
	changed.Digest = "replacement"
	save(changed)
	for _, intent := range []g.Intent{g.StartGroup, g.StopGroup, g.RemoveGroup} {
		if f.review(intent).Advance(ctx, initial).Action != "blocked" {
			t.Fatal("changed archive", intent)
		}
	}
	save(row)
	if l.Advance(ctx, initial).Action != "blocked" {
		t.Fatal("revived revoked attempt")
	}
}
