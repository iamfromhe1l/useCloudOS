//go:build linux

package main

import (
	"io"
	"time"
)

type copyProgress struct {
	Phase string `json:"phase"`
	Bytes int64  `json:"bytes,omitempty"`
	Total int64  `json:"total,omitempty"`
}

const progressUpdateInterval = 250 * time.Millisecond

// copyInput counts bytes read from the immutable staged file by the Restic
// command's stdin pump. It does not estimate repository writes or deduplication.
type copyInput struct {
	reader  io.Reader
	total   int64
	read    int64
	last    time.Time
	now     func() time.Time
	publish func(copyProgress)
}

func (input *copyInput) Read(p []byte) (int, error) {
	n, err := input.reader.Read(p)
	input.read += int64(n)
	if input.read == input.total && input.total > 0 {
		// The final buffer still has to reach Restic. Leave the progress
		// indicator indeterminate until its process confirms the snapshot.
		if n > 0 {
			input.publish(copyProgress{Phase: "finalizing"})
		}
	} else if n > 0 {
		now := input.now()
		if now.Sub(input.last) >= progressUpdateInterval {
			input.publish(copyProgress{Phase: "sending", Bytes: input.read, Total: input.total})
			input.last = now
		}
	}
	return n, err
}

func (s *service) publishCopyProgress(progress copyProgress) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.cancel != nil {
		s.copyProgress = &progress
	}
}
