package system

import (
	"context"
	"os"
	"time"
)

// NewLinuxProviderWithHealth injects a bounded observation source. Ordinary
// Inventory never consults it. NewLinuxProvider keeps this source disabled.
func NewLinuxProviderWithHealth(c HealthCollector) Provider {
	return &linuxProvider{health: c}
}

type healthRequest struct {
	name      string
	seq       uint64
	collector HealthCollector
}

func (p *linuxProvider) HealthInventory(ctx context.Context, name string) (Inventory, error) {
	return p.readInventory(ctx, &healthRequest{name: name, collector: p.health})
}

func (q *healthRequest) attach(ctx context.Context, root *os.Root, out *Inventory, keys map[string]deviceKey) {
	for i := range out.Devices {
		d := &out.Devices[i]
		if d.Name != q.name || d.Kind != "disk" {
			continue
		}
		k := keys[d.Name]
		h := &DeviceHealth{Status: "unknown"}
		d.Health = h
		switch {
		case out.Partial || out.Truncated:
			h.Status = "partial"
		case q.collector == nil:
			h.Status = "unavailable"
		case q.seq == 0 || len(out.Backing[d.Name]) != 0 || sequence(ctx, root, k.dir) != q.seq:
			return
		default:
			id := DiskIdentity{d.Name, k.number, q.seq}
			started := time.Now()
			read, cancel := context.WithTimeout(ctx, 3*time.Second)
			defer cancel()
			obs, err := q.collector.ReadHealth(read, id)
			timedOut := read.Err() == context.DeadlineExceeded || err == context.DeadlineExceeded
			if !sameDevices(ctx, root, keys) || sequence(ctx, root, k.dir) != q.seq {
				// Do not retain a topology or parent joins across replacement either.
				out.Partial = true
				out.Backing = nil
				for j := range out.Devices {
					out.Devices[j].Parent = ""
				}
				return
			}
			if timedOut {
				h.Status = "timeout"
				return
			}
			if err != nil {
				h.Status = "unavailable"
				return
			}
			*h = projectHealth(id, obs, started, time.Now())
		}
		return
	}
}

func projectHealth(id DiskIdentity, o HealthObservation, start, end time.Time) DeviceHealth {
	if o.Identity != id {
		return DeviceHealth{Status: "unknown"}
	}
	h := DeviceHealth{Status: o.Status, ObservedAt: &o.ObservedAt, HistoryWarning: o.HistoryWarning, TemperatureC: o.TemperatureC}
	if o.Status == "passed" || o.Status == "failed" {
		h.CurrentVerdict = o.Status
	}
	return h.ForResponse(start, end, false)
}
