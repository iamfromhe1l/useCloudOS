package groupcandidate

import (
	"errors"

	"usecloudos/backend/internal/registry"
)

// PlanManagedIngress projects only the declared frontend from a bound
// service-area plan. There are no implicit TCP destinations. Managed
// plans cannot use the legacy comparison without service-area evidence.
func (c GroupCandidate) PlanManagedIngress(i Instance, data DataPlan) (NetworkPlan, error) {
	order, err := c.Plan()
	if err != nil {
		return NetworkPlan{}, err
	}
	if data.instance == (Instance{}) || !data.MatchesInstance(i) || i.App != c.Metadata.ID || i.Version != c.Metadata.Version {
		return NetworkPlan{}, errors.New("unbound managed ingress")
	}
	// Require the same service set and persistence shape as the area plan.
	layout := data.layout[:]
	for len(layout) > 0 && layout[len(layout)-1] == (DataRequirement{}) {
		layout = layout[:len(layout)-1]
	}
	expected, err := c.planData(layout)
	if err != nil || expected.services != data.services || expected.layout != data.layout {
		return NetworkPlan{}, errors.New("inconsistent managed deployment")
	}
	for _, s := range c.Runtime.Group.Services {
		if s.ID == c.Runtime.Group.FrontendService {
			return NetworkPlan{frontend: s.ID, instance: i, data: data, order: order, frontendPort: uint16(*s.InternalPort)}, nil
		}
	}
	return NetworkPlan{}, errors.New("missing managed frontend")
}

// ReviewManagedHTTPS checks areas and health from the same observation
// against the same registry rows as the shared HTTPS comparison.
func (p NetworkPlan) ReviewManagedHTTPS(site LocalHTTPS, conn DirectTLS, observed map[Member]ServiceObservation, areas map[Member]DataObservation, roots DataRoots, rows []registry.Application, retained DataIdentity, checkPublisher func(registry.Application) error) (LocalRoute, error) {
	if p.data.instance == (Instance{}) || p.data.CheckServiceData(StartGroup, roots, rows, retained, areas) != nil {
		return LocalRoute{}, errors.New("unverified managed areas")
	}
	for member, area := range areas {
		if observed[member] != area.State {
			return LocalRoute{}, errors.New("inconsistent member evidence")
		}
	}
	return p.reviewHTTPS(site, conn, observed, roots, rows, retained, checkPublisher)
}
