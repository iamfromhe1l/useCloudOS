package main

import (
	"context"
	"encoding/json"
	jsonv2 "encoding/json/v2"
	"errors"
	"io"
	"time"

	"usecloudos/backend/internal/apppackage/upstreamlock"
	"usecloudos/backend/internal/supplychain"
)

const compareHelp = `Compare two local Syft/Grype pairs for one pinned image (Linux).
Usage: usecloud app compare-supply <app> <service> --before <pair> --after <pair>
Each pair requires --sbom PATH --scan PATH --expected-sbom HASH --expected-scan HASH.
Supply four independent hashes of the exact files (sha256: plus 64 lowercase hex digits).
The selector pins the linux/amd64 manifest and platform for both pairs:
  jellyfin main | syncthing main | paperless webserver | paperless db | paperless broker

Example with independently obtained hashes:
  usecloud app compare-supply syncthing main \
    --before --sbom ./a.syft.json --scan ./a.grype.json \
      --expected-sbom "$SBOM_A" --expected-scan "$SCAN_A" \
    --after --sbom ./b.syft.json --scan ./b.grype.json \
      --expected-sbom "$SBOM_B" --expected-scan "$SCAN_B"

Use local regular files up to 8 MiB each. Both scans require database build times.
Output is an incomplete observation. Missing findings do not establish remediation.
`

var (
	errCompareUsage   = errors.New("usage: usecloud app compare-supply <app> <service> --before <pair> --after <pair> (see compare-supply --help)")
	errCompareInput   = errors.New("compare-supply: missing, invalid or incompatible evidence")
	errCompareTimeout = errors.New("compare-supply: time limit exceeded")
)

// Bound the single CLI invocation even if a filesystem stalls. Only this
// goroutine can write stdout. A timed-out worker exits with the command.
func compareSupply(args []string, out io.Writer) error {
	if len(args) == 1 && args[0] == "--help" {
		_, err := io.WriteString(out, compareHelp)
		return err
	}
	if len(args) != 20 || args[2] != "--before" || args[11] != "--after" {
		return errCompareUsage
	}
	before, after := reportOptions(args[3:11]), reportOptions(args[12:])
	if before == nil || after == nil {
		return errCompareUsage
	}
	id, ok := upstreamlock.CandidateImage(args[0], args[1])
	if !ok {
		return errCompareInput
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	done := make(chan []byte, 1)
	go func() { done <- compareReports(ctx, id, before, after, time.Now().UTC()) }()
	return writeComparison(ctx, done, out)
}

func writeComparison(ctx context.Context, done <-chan []byte, out io.Writer) error {
	select {
	case <-ctx.Done():
		return errCompareTimeout
	case data := <-done:
		if ctx.Err() != nil {
			return errCompareTimeout
		}
		if data == nil {
			return errCompareInput
		}
		if n, err := out.Write(append(data, '\n')); err != nil || n != len(data)+1 {
			return errors.New("compare-supply: output failed")
		}
		return nil
	}
}

type imageClaims struct {
	ID    string `json:"imageID"`
	Media string `json:"mediaType"`
}

func compareReports(ctx context.Context, id upstreamlock.ImageSubject, before, after map[string]string, now time.Time) []byte {
	var pair [2]supplychain.Report
	var claims [2]imageClaims
	for i, opts := range []map[string]string{before, after} {
		if ctx.Err() != nil {
			return nil
		}
		sbom, err := readReport(opts["--sbom"])
		if err != nil || ctx.Err() != nil {
			return nil
		}
		scan, err := readReport(opts["--scan"])
		if err != nil || ctx.Err() != nil {
			return nil
		}
		r, err := normalizeSupply(id, opts["--expected-sbom"], opts["--expected-scan"], sbom, scan, now)
		if err != nil || r.DatabaseBuilt == nil || r.DatabaseBuilt.Year() < 1 {
			return nil
		}
		// Normalize checks these fields within each pair but omits them from
		// Report. Compare only these two already validated claims across pairs.
		var doc struct {
			Source struct {
				Metadata imageClaims `json:"metadata"`
			} `json:"source"`
		}
		if jsonv2.Unmarshal(sbom, &doc) != nil || doc.Source.Metadata.ID == "" || doc.Source.Metadata.Media == "" {
			return nil
		}
		claims[i] = doc.Source.Metadata
		pair[i] = r
	}
	if claims[0] != claims[1] || ctx.Err() != nil {
		return nil
	}
	a, b := pair[0], pair[1]
	delta, ok := observations(a, b)
	if !ok {
		return nil
	}
	order := "equal"
	if b.DatabaseBuilt.Before(*a.DatabaseBuilt) {
		order = "earlier"
	} else if b.DatabaseBuilt.After(*a.DatabaseBuilt) {
		order = "later"
	}
	data, err := json.Marshal(map[string]any{
		"before": supplySummary(id, a), "after": supplySummary(id, b),
		"databaseBuildOrder": order, "changes": delta,
		"warning": "Missing observations do not establish remediation. A different database build does not prove a change in risk.",
	})
	if err != nil {
		return nil
	}
	return data
}

type changes struct {
	PackagesAdded    int            `json:"packagesAdded"`
	PackagesMissing  int            `json:"packagesMissing"`
	PackagesRetained int            `json:"packagesRetained"`
	Added            int            `json:"added"`
	Missing          int            `json:"missing"`
	Changed          int            `json:"changed"`
	Unchanged        int            `json:"unchanged"`
	NewlyIgnored     int            `json:"newlyIgnored"`
	NewlyActive      int            `json:"newlyActive"`
	Severity         map[string]int `json:"severityTransitions"`
	Fix              map[string]int `json:"fixTransitions"`
}

// IDs are exact, case-sensitive and scoped to this one manifest. Reject
// reusing an ID for a different package instead of pairing unrelated findings.
func observations(a, b supplychain.Report) (changes, bool) {
	d := changes{Severity: map[string]int{}, Fix: map[string]int{}}
	pkgs := make(map[string]supplychain.Package, len(a.Packages))
	for _, p := range a.Packages {
		pkgs[p.ID] = p
	}
	for _, p := range b.Packages {
		if old, ok := pkgs[p.ID]; ok {
			if old != p {
				return changes{}, false
			}
			d.PackagesRetained++
		}
	}
	d.PackagesAdded = len(b.Packages) - d.PackagesRetained
	d.PackagesMissing = len(a.Packages) - d.PackagesRetained
	type key struct{ pkg, namespace, advisory string }
	previous := make(map[key]supplychain.Finding, len(a.Findings))
	for _, f := range a.Findings {
		if f.Namespace == "" {
			return changes{}, false
		}
		previous[key{f.PackageID, f.Namespace, f.Advisory}] = f
	}
	for _, f := range b.Findings {
		if f.Namespace == "" {
			return changes{}, false
		}
		k := key{f.PackageID, f.Namespace, f.Advisory}
		old, ok := previous[k]
		if !ok {
			d.Added++
			continue
		}
		delete(previous, k)
		if old == f {
			d.Unchanged++
			continue
		}
		d.Changed++
		if old.Ignored != f.Ignored {
			if f.Ignored {
				d.NewlyIgnored++
			} else {
				d.NewlyActive++
			}
		}
		// Only closed enum values from Normalize can enter transition keys.
		if old.Severity != f.Severity {
			d.Severity[old.Severity+"->"+f.Severity]++
		}
		if old.Fix != f.Fix {
			d.Fix[old.Fix+"->"+f.Fix]++
		}
	}
	d.Missing = len(previous)
	return d, true
}
