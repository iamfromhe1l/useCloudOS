//go:build linux

package main

import (
	"context"
	"errors"
	"net/http"
	"time"
)

type trialAttempt struct {
	Snapshot string              `json:"snapshot"`
	Status   string              `json:"status"`
	Time     time.Time           `json:"time"`
	Result   *trialRestoreResult `json:"result,omitempty"`
}

func (s *service) saveTrial(attempt trialAttempt) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	next := s.state
	next.Trials = []trialAttempt{attempt}
	for _, previous := range s.state.Trials {
		if previous.Snapshot != attempt.Snapshot {
			next.Trials = append(next.Trials, previous)
		}
	}
	if err := s.save(next); err != nil {
		// A completion that could not be committed must not appear passed.
		// The already saved running record is reconciled on restart.
		if attempt.Status != "running" {
			next.Trials[0].Status = "interrupted"
			next.Trials[0].Result = nil
			s.state = next
		}
		return err
	}
	return nil
}

func completedTrial(ctx context.Context, attempt trialAttempt, result *trialRestoreResult, err error) trialAttempt {
	switch {
	case ctx.Err() != nil:
		attempt.Status = "interrupted"
	case err == nil && result != nil:
		attempt.Status, attempt.Result = "succeeded", result
	default:
		attempt.Status = "failed"
	}
	return attempt
}

func trialHistoryError(err error) (int, error) {
	if isCapacityError(err) {
		return http.StatusInsufficientStorage, errStagingSpace
	}
	return http.StatusInternalServerError, errors.New("could not save trial restore history")
}
