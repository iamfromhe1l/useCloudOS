package main

import (
	"encoding/json"
	"errors"
	"io"
	"regexp"
	"strings"
	"time"

	"usecloudos/backend/internal/apppackage/upstreamlock"
	"usecloudos/backend/internal/supplychain"
)

var (
	errReviewUsage = errors.New("usage: usecloud app review-supply <app> <service> --sbom PATH --scan PATH --expected-sbom sha256:HEX --expected-scan sha256:HEX")
	errReviewInput = errors.New("review-supply: local report unavailable or outside limits")
	reviewDigest   = regexp.MustCompile(`^sha256:[0-9a-f]{64}$`)
)

func reviewSupply(args []string, out io.Writer) error {
	if len(args) != 10 {
		return errReviewUsage
	}
	opts := reportOptions(args[2:])
	if opts == nil {
		return errReviewUsage
	}
	subject, ok := upstreamlock.CandidateImage(args[0], args[1])
	if !ok {
		return errors.New("review-supply: unsupported candidate")
	}
	sbom, err := readReport(opts["--sbom"])
	if err != nil {
		return err
	}
	scan, err := readReport(opts["--scan"])
	if err != nil {
		return err
	}
	data, err := reviewSummary(subject, opts["--expected-sbom"], opts["--expected-scan"], sbom, scan, time.Now().UTC())
	if err != nil {
		return err
	}
	if n, err := out.Write(append(data, '\n')); err != nil || n != len(data)+1 {
		return errors.New("review-supply: output failed")
	}
	return nil
}

// Explicit allowlist: never serialize the report, inventory or finding labels.
func reviewSummary(id upstreamlock.ImageSubject, sbomPin, scanPin string, sbom, scan []byte, now time.Time) ([]byte, error) {
	r, err := normalizeSupply(id, sbomPin, scanPin, sbom, scan, now)
	if err != nil {
		return nil, err
	}
	return json.Marshal(supplySummary(id, r))
}

func normalizeSupply(id upstreamlock.ImageSubject, sbomPin, scanPin string, sbom, scan []byte, now time.Time) (supplychain.Report, error) {
	expected := supplychain.Expectation{
		ManifestDigest: id.ManifestDigest, Platform: id.Platform,
		SBOMDigest: sbomPin, ScanDigest: scanPin,
	}
	return supplychain.Normalize(sbom, scan, expected, now)
}

func supplySummary(id upstreamlock.ImageSubject, r supplychain.Report) map[string]any {
	return map[string]any{
		"app": id.App, "service": id.Service, "version": id.Version, "revision": id.Revision,
		"manifestDigest": id.ManifestDigest, "platform": id.Platform,
		"origin": "unproven", "runtime": "unknown", "binding": r.Binding, "incomplete": r.Incomplete,
		"sbomLink": "unknown", "assessment": "consistency_only",
		"warning":   "No installation safety conclusion, even with zero active matches.",
		"freshness": r.Freshness, "databaseBuilt": r.DatabaseBuilt,
		"packageCount": r.PackageCount, "matchCount": r.MatchCount, "ignoredCount": r.IgnoredCount, "unmatchedCount": r.UnmatchedCount,
		"severityCounts": r.SeverityCounts, "fixCounts": r.FixCounts,
	}
}

func reportOptions(args []string) map[string]string {
	if len(args) != 8 {
		return nil
	}
	opts := map[string]string{}
	for i := 0; i < len(args); i += 2 {
		key, value := args[i], args[i+1]
		switch key {
		case "--sbom", "--scan":
			if value == "" || strings.HasPrefix(value, "-") {
				return nil
			}
		case "--expected-sbom", "--expected-scan":
			if !reviewDigest.MatchString(value) {
				return nil
			}
		default:
			return nil
		}
		if _, duplicate := opts[key]; duplicate {
			return nil
		}
		opts[key] = value
	}
	return opts
}
