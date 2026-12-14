package groupcandidate

// ExecutionState and HealthState are independent, explicitly observed evidence.
// Their zero values mean unknown; health alone never proves execution.
type ExecutionState string
type HealthState string

const (
	ExecutionUnknown ExecutionState = ""
	ExecutionAbsent  ExecutionState = "absent"
	ExecutionStopped ExecutionState = "stopped"
	ExecutionRunning ExecutionState = "running"

	HealthUnknown   HealthState = ""
	HealthStarting  HealthState = "starting"
	HealthReady     HealthState = "healthy"
	HealthUnhealthy HealthState = "unhealthy"
)

type ServiceObservation struct {
	Execution ExecutionState
	Health    HealthState
}

func (s ServiceObservation) state() string {
	switch s.Execution {
	case ExecutionAbsent, ExecutionStopped:
		if s.Health == HealthUnknown {
			return string(s.Execution)
		}
	case ExecutionRunning:
		switch s.Health {
		case HealthStarting:
			return "starting"
		case HealthReady:
			return "ready"
		case HealthUnhealthy:
			return "failed"
		}
	}
	return "unknown"
}

type GroupObservation struct {
	State    string
	Services map[string]ServiceObservation
}

// Observe preserves independent execution and health evidence. Missing or
// inconsistent observations produce unknown, not an assumed stopped or ready.
func (p GroupPlan) Observe(input map[string]ServiceObservation) GroupObservation {
	out := GroupObservation{State: "unknown", Services: map[string]ServiceObservation{}}
	if len(p.Start) == 0 {
		return out
	}
	var unknown, failed, active, inactive, ready int
	for _, id := range p.Start {
		observation := input[id]
		switch observation.state() {
		case "absent", "stopped":
			inactive++
		case "starting":
			active++
		case "ready":
			active++
			ready++
		case "failed":
			failed++
		default:
			unknown++
		}
		out.Services[id] = observation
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
