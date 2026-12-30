//go:build !linux

package main

import "errors"

func readReport(string) ([]byte, error) {
	return nil, errors.New("review-supply: local review requires Linux")
}

func readPinnedFile(string, int64) ([]byte, error) { return nil, errPinnedInput }
