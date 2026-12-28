package system

import (
	"context"
	"os"
	"strings"
	"testing"
	"time"
)

// Arm after the first pass. Cancel as the first device's dev attribute
// opens during repeat verification, before any second sample is possible.
type interruptingReader struct {
	*os.Root
	armed  bool
	cancel context.CancelFunc
	opens  int
	stats  int
}

func (r *interruptingReader) Stat(name string) (os.FileInfo, error) {
	if r.armed {
		r.stats++
	}
	return r.Root.Stat(name)
}

func (r *interruptingReader) Open(name string) (*os.File, error) {
	f, err := r.Root.Open(name)
	if r.armed && strings.HasSuffix(name, "/dev") {
		r.opens++
		r.cancel()
	}
	return f, err
}

type fixtureActivity struct {
	fakeProvider
	reader *interruptingReader
}

func (p *fixtureActivity) Activity(ctx context.Context) (Activity, error) {
	now := time.Now()
	return measure(ctx, p.reader, func() time.Time { return now }, func(_ context.Context, d time.Duration) error {
		now = now.Add(d)
		p.reader.armed = p.reader.cancel != nil
		return nil
	})
}

func TestActivityCancelDuringVerification(t *testing.T) {
	root := fixtureSys(t)
	for i, name := range []string{"sda", "sdb", "sdc"} {
		dir := "devices/block/" + name
		fixtureDisk(t, root, dir, []string{"8:0", "8:1", "8:2"}[i], "10", false)
		for file, value := range map[string]string{"diskseq": "9\n", "stat": "1 0 2 0 1 0 2 0 0 0 0\n"} {
			if err := root.WriteFile(dir+"/"+file, []byte(value), 0600); err != nil {
				t.Fatal(err)
			}
		}
	}
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	r := &interruptingReader{Root: root, cancel: cancel}
	s := NewService(&fixtureActivity{reader: r})
	got, err := s.Activity(ctx)
	if err == nil || ctx.Err() != context.Canceled || len(got.Devices) != 0 || r.opens != 1 || r.stats != 1 || s.measuring.Load() {
		t.Fatal(err, ctx.Err(), r.opens, r.stats, got)
	}
	r.armed = false
	r.cancel = nil
	expired, stop := context.WithDeadline(t.Context(), time.Now().Add(-time.Second))
	defer stop()
	if _, err := s.Activity(expired); err == nil || s.measuring.Load() {
		t.Fatal("expired measurement")
	}
	next, err := s.Activity(t.Context())
	if err != nil || len(next.Devices) != 3 || next.Devices[2].Rate == nil || s.measuring.Load() {
		t.Fatal(next, err)
	}
}
