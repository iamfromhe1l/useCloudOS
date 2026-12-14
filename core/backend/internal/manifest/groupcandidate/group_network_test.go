package groupcandidate_test

import (
	"strings"
	"testing"

	g "usecloudos/backend/internal/manifest/groupcandidate"
)

func TestNetworkRequiresReviewedMembers(t *testing.T) {
	c, owners, _, _ := releaseData(t)
	i := g.Instance{App: c.Metadata.ID, Version: c.Metadata.Version, Digest: strings.Repeat("ab", 32), Generation: [16]byte{1}}
	s := g.PrivateServices{Queue: "redis", QueuePort: 6379, DatabasePort: 5432, ModelPort: 3003}
	for name, mutate := range map[string]func(*g.Instance, *g.PrivateServices){
		"missing instance": func(i *g.Instance, _ *g.PrivateServices) { i.Generation = [16]byte{} },
		"other app":        func(i *g.Instance, _ *g.PrivateServices) { i.App = "another" },
		"stale revision":   func(i *g.Instance, _ *g.PrivateServices) { i.Version = "0.0.1" },
		"missing digest":   func(i *g.Instance, _ *g.PrivateServices) { i.Digest = "" },
		"missing port":     func(_ *g.Instance, s *g.PrivateServices) { s.DatabasePort = 0 },
		"queue alias":      func(_ *g.Instance, s *g.PrivateServices) { s.Queue = owners.Postgres },
		"external target":  func(_ *g.Instance, s *g.PrivateServices) { s.Queue = "https://example.org" },
		"frontend loop":    func(_ *g.Instance, s *g.PrivateServices) { s.Queue = owners.Media },
	} {
		t.Run(name, func(t *testing.T) {
			instance, services := i, s
			mutate(&instance, &services)
			plan, err := c.PlanNetwork(instance, owners, services)
			if err == nil || plan.Hostname() != "" {
				t.Fatal("invalid network plan")
			}
		})
	}
}
