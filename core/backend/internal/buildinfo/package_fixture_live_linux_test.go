//go:build linux

package buildinfo

// Run only inside the existing disposable Debian fixture: expect same-build
// before and after a Core restart, and different-build only after an explicit
// package installation while the old Core (A) is still running. This test is
// read-only; it is not a production updater and must not be used as one.

import (
	"encoding/json"
	"io"
	"net/http"
	"os"
	"testing"
	"time"
)

const (
	liveFixtureEnvVar       = "USECLOUDOS_DISPOSABLE_CORE_RELATIONSHIP"
	liveVersionURL          = "http://127.0.0.1:8080/api/v1/version"
	liveHTTPTimeout         = 2 * time.Second
	liveMaxResponseBytes    = 4096
	liveFixtureFailureText  = "live fixture package identity unavailable or invalid"
	liveVersionFailureText  = "running Core version endpoint request failed"
	liveRelationFailureText = "package relationship did not match the requested relationship"
	liveInputFailureText    = "relationship request must be exactly same-build or different-build"
)

func TestLiveFixturePackageIdentity(t *testing.T) {
	requested, optIn := os.LookupEnv(liveFixtureEnvVar)
	if !optIn {
		t.Skip("opt-in acceptance test: set " + liveFixtureEnvVar + " to same-build or different-build inside the disposable fixture")
	}
	var want Relationship
	switch requested {
	case string(RelationshipSameBuild):
		want = RelationshipSameBuild
	case string(RelationshipDifferentBuild):
		want = RelationshipDifferentBuild
	default:
		t.Fatal(liveInputFailureText)
	}

	installed := ReadFixturePackageIdentity()
	if installed == nil {
		t.Fatal(liveFixtureFailureText)
	}

	running, ok := fetchLiveVersion()
	if !ok {
		t.Fatal(liveVersionFailureText)
	}

	if got := ComparePackageBuild(running, installed); got != want {
		t.Fatal(liveRelationFailureText)
	}
}

// fetchLiveVersion reads the running Core's version from the fixed loopback
// endpoint. It never follows redirects, uses no proxy, bounds the total
// request to two seconds, and reads at most 4096 bytes of the response body.
func fetchLiveVersion() (Info, bool) {
	var zero Info
	transport := &http.Transport{
		DisableKeepAlives:      true,
		DisableCompression:     true,
		MaxResponseHeaderBytes: 8192,
	}
	client := &http.Client{
		Transport: transport,
		Timeout:   liveHTTPTimeout,
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
	defer transport.CloseIdleConnections()

	resp, err := client.Get(liveVersionURL)
	if err != nil {
		return zero, false
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return zero, false
	}

	body, err := io.ReadAll(io.LimitReader(resp.Body, liveMaxResponseBytes+1))
	if err != nil || len(body) > liveMaxResponseBytes {
		return zero, false
	}
	// Reuse the public version contract, including its build_time field.
	// Unmarshal rejects trailing non-whitespace; nil rejects JSON null.
	var info *Info
	if err := json.Unmarshal(body, &info); err != nil || info == nil ||
		!validPackageVersion(info.Version) || !validPackageCommit(info.Commit) {
		return zero, false
	}
	return *info, true
}
