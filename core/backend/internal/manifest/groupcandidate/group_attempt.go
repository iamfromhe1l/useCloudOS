package groupcandidate

import "errors"

// Attempt reviews one explicit intent. It never performs a step. Only one
// caller may advance it, in order, with complete fresh observations. Discard
// it after any transport error or cancellation. Never resume an uncertain
// write by creating another attempt automatically.
type Attempt struct {
	order    GroupPlan
	intent   Intent
	previous map[string]ServiceObservation
	pending  Step
	waits    int
	closed   bool
}

// Begin derives a private order, independent of mutable caller slices.
func (c GroupCandidate) Begin(intent Intent) (*Attempt, error) {
	p, err := c.Plan()
	if err != nil {
		return nil, err
	}
	if intent != StartGroup && intent != StopGroup && intent != RemoveGroup {
		return nil, errors.New("unsupported group lifecycle intent")
	}
	return &Attempt{order: p, intent: intent}, nil
}

// WaitLimit bounds observations, not wall time. The caller owns cancellation
// and deadlines. The budget spans the whole operation, including dependencies.
const WaitLimit = 8

// Abort ends this intent on a transport failure, including a lost response.
// The caller must still inspect any partial state before explicit cleanup.
func (a *Attempt) Abort() { a.closed = true }

// Advance adds confirmation and replay protection to Next. No service other
// than the selected one may change execution between observations. A waiting
// service may become ready independently, but readiness may not regress.
func (a *Attempt) Advance(now map[string]ServiceObservation) Step {
	blocked := Step{Action: "blocked"}
	if a == nil || a.closed {
		return blocked
	}
	a.closed = true
	if len(now) != len(a.order.Start) || len(now) == 0 {
		return blocked
	}
	if a.previous != nil {
		for _, id := range a.order.Start {
			before, after := a.previous[id], now[id]
			if id == a.pending.Service && a.pending.Action != "wait" {
				if !confirmed(a.pending.Action, after) {
					return blocked
				}
				continue
			}
			if before != after && !(before.state() == "starting" && after.state() == "ready") {
				return blocked
			}
		}
	}
	next := a.order.Next(a.intent, now)
	switch next.Action {
	case "blocked", "done":
		return next
	case "wait":
		if a.waits >= WaitLimit {
			return blocked
		}
		a.waits++
	}
	a.pending = next
	a.previous = a.order.Observe(now).Services
	a.closed = false
	return next
}

func confirmed(action string, s ServiceObservation) bool {
	switch action {
	case "create":
		return s.state() == "stopped"
	case "start":
		return s.state() == "ready" || s.state() == "starting"
	case "stop":
		return s.state() == "stopped"
	case "remove":
		return s.state() == "absent"
	}
	return false
}
