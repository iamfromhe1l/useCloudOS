package groupcandidate

// ServiceObservation is explicitly supplied synthetic evidence; the evaluator
// does not infer readiness from an Engine running flag or cached state.
type ServiceObservation string

const (
	ServiceUnknown  ServiceObservation = "unknown"
	ServiceAbsent   ServiceObservation = "absent"
	ServiceStopped  ServiceObservation = "stopped"
	ServiceStarting ServiceObservation = "starting"
	ServiceReady    ServiceObservation = "ready"
	ServiceFailed   ServiceObservation = "failed"
)

type GroupObservation struct {
	State    string
	Services map[string]ServiceObservation
}

// Observe reports only required service IDs from the validated plan. Missing
// and invalid observations are unknown, including absent health evidence.
func (p GroupPlan) Observe(input map[string]ServiceObservation) GroupObservation {
	out := GroupObservation{State: "unknown", Services: map[string]ServiceObservation{}}
	if len(p.Start) == 0 {
		return out
	}
	var unknown, failed, active, inactive, ready int
	for _, id := range p.Start {
		state := input[id]
		switch state {
		case ServiceAbsent, ServiceStopped:
			inactive++
		case ServiceStarting:
			active++
		case ServiceReady:
			active++
			ready++
		case ServiceFailed:
			failed++
		default:
			state = ServiceUnknown
			unknown++
		}
		out.Services[id] = state
	}
	switch {
	case failed > 0 && active > 0:
		out.State = "degraded"
	case failed > 0:
		out.State = "failed"
	case active > 0 && inactive > 0:
		out.State = "degraded"
	case unknown > 0:
		out.State = "unknown"
	case inactive == len(p.Start):
		out.State = "stopped"
	case ready == len(p.Start):
		out.State = "ready"
	default:
		out.State = "starting"
	}
	return out
}
