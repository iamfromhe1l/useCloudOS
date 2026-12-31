package system

import (
	"context"
	"errors"
	"time"
)

type Activity struct {
	Devices   []ActivityRow `json:"devices"`
	Inventory *Inventory    `json:"inventory,omitempty"`
}
type ActivityRow struct {
	Name string `json:"name"`
	Rate *Rate  `json:"rate"`
}
type Rate struct {
	Milliseconds int64  `json:"milliseconds"`
	Read         uint64 `json:"read_bps"`
	Write        uint64 `json:"write_bps"`
}
type ActivityReader interface {
	Activity(context.Context) (Activity, error)
}

var errUnavailable = errors.New("activity unavailable")

func (s *Service) Activity(ctx context.Context) (Activity, error) {
	reader, ok := s.provider.(ActivityReader)
	if !ok || !s.measuring.CompareAndSwap(false, true) {
		return Activity{}, errUnavailable
	}
	defer s.measuring.Store(false)
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	result, err := reader.Activity(ctx)
	if err != nil || ctx.Err() != nil {
		return Activity{}, errUnavailable
	}
	return result, nil
}
