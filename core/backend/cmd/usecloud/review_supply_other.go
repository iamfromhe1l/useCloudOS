//go:build !linux

package main

import "errors"

func readReport(string) ([]byte, error) {
	return nil, errors.New("review-supply: local review requires Linux")
}
