package groupcandidate

// Intent is limited to non-destructive lifecycle actions. A restart consists
// of a completed Stop followed by Start against fresh observations.
type Intent string

const (
	StartGroup  Intent = "start"
	StopGroup   Intent = "stop"
	RemoveGroup Intent = "remove"
)

// Step is a pure proposed transition, not an Engine action. A caller must
// independently establish ownership, cached image compatibility and perform
// fresh observation before each step. Wait is not a sleep or polling loop.
type Step struct {
	Action  string
	Service string
}

// Next advances at most one service. Unknown evidence stops all mutation.
// Failed health blocks start but not stop of a confirmed running service.
// Remove requires all services known stopped/absent before the
// first removal, and preserves the caller's persistent data.
func (p GroupPlan) Next(intent Intent, input map[string]ServiceObservation) Step {
	blocked := Step{Action: "blocked"}
	if len(p.Start) == 0 || len(p.Start) != len(p.Stop) {
		return blocked
	}
	s := p.Observe(input).Services
	for _, id := range p.Start {
		state := s[id].state()
		if state == "unknown" || intent == StartGroup && state == "failed" {
			return blocked
		}
		if intent == RemoveGroup && state != "absent" && state != "stopped" {
			return blocked
		}
	}
	switch intent {
	case StartGroup:
		// Topological order conservatively waits for positive readiness of
		// every preceding service, including independent services.
		for _, id := range p.Start {
			switch s[id].state() {
			case "ready":
				continue
			case "starting":
				return Step{Action: "wait", Service: id}
			case "absent":
				return Step{Action: "create", Service: id}
			case "stopped":
				return Step{Action: "start", Service: id}
			}
		}
	case StopGroup:
		for _, id := range p.Stop {
			if s[id].Execution == ExecutionRunning {
				return Step{Action: "stop", Service: id}
			}
		}
	case RemoveGroup:
		for _, id := range p.Stop {
			if s[id].Execution == ExecutionStopped {
				return Step{Action: "remove", Service: id}
			}
		}
	default:
		return blocked
	}
	return Step{Action: "done"}
}
