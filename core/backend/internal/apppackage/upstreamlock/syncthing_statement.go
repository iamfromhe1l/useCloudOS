package upstreamlock

import (
	"bytes"
	_ "embed"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"errors"
	"io"
	"reflect"
)

const statementSize = 22237
const extractDigest = "sha256:5532991dabe68c60c5668fa3f51094ec3e0fd5dcda75b9c4a1bf2fff4cad2889"
const statementDigest = "sha256:76badc1695c6073ed0571ea254a853bb0106990cfc164a87fee3c20727c4637e"

// Only reviewed public fields. Never embed actor, event or runner metadata.
//
//go:embed testdata/syncthing-2.2.0/statement-review.json
var statementFields []byte

var badStatement = errors.New("missing or inconsistent Syncthing statement")

// SyncthingStatementReview reports unsigned claims, never trust or readiness.
// The zero value carries no evidence.
type SyncthingStatementReview struct {
	Subject, Source, Revision, Builder        string
	Materials, PublisherSignature, Provenance string
}

// ReviewSyncthingStatement consumes only the original pinned bytes offline.
// Even an exact match returns ErrDigestOnly. The embedded extract alone
// cannot satisfy this entry point.
func ReviewSyncthingStatement(raw []byte) (SyncthingStatementReview, error) {
	m, err := SyncthingSnapshot()
	if err != ErrDigestOnly || m.PredicateDigest != statementDigest || len(raw) != statementSize || sum(raw) != statementDigest {
		return SyncthingStatementReview{}, badStatement
	}
	return compareSyncthingStatement(m, raw)
}

// The full GitHub event includes nulls and nests deeper than OCI documents.
// Bound this decoder separately without widening the shared OCI profile.
// JSON v2 rejects duplicate keys, invalid Unicode and trailing input.
func statementObject(raw []byte) map[string]any {
	if len(raw) == 0 || len(raw) > statementSize {
		return nil
	}
	dec := jsontext.NewDecoder(bytes.NewReader(raw))
	for {
		_, err := dec.ReadToken()
		if err == io.EOF {
			break
		}
		if err != nil || dec.StackDepth() > 16 {
			return nil
		}
	}
	var doc map[string]any
	if json.Unmarshal(raw, &doc) != nil {
		return nil
	}
	return doc
}

func objectAt(o map[string]any, path ...string) map[string]any {
	for _, k := range path {
		o, _ = o[k].(map[string]any)
	}
	return o
}

// Drop unreported fields only in the two privacy-sensitive BuildKit sections.
// The caller already checked the digest over every byte, including those fields.
func compareSyncthingStatement(m SyncthingMetadata, raw []byte) (SyncthingStatementReview, error) {
	var none SyncthingStatementReview
	if sum(statementFields) != extractDigest {
		return none, badStatement
	}
	ref, doc := statementObject(statementFields), statementObject(raw)
	for _, path := range [][]string{{"predicate", "buildDefinition", "internalParameters"}, {"predicate", "runDetails", "metadata"}} {
		want, got := objectAt(ref, path...), objectAt(doc, path...)
		if want == nil || got == nil {
			return none, badStatement
		}
		for key := range got {
			if _, ok := want[key]; !ok {
				delete(got, key)
			}
		}
	}
	// Exact comparison includes all four subject aliases, both material
	// digests, the builder run, workflow SHA, and explicit incomplete closure.
	if !reflect.DeepEqual(ref, doc) {
		return none, badStatement
	}
	return syncthingClaims(m, doc)
}

// syncthingClaims requires an already pinned projection.
func syncthingClaims(m SyncthingMetadata, doc map[string]any) (SyncthingStatementReview, error) {
	var none SyncthingStatementReview
	bd := objectAt(doc, "predicate", "buildDefinition")
	vcs := objectAt(bd, "externalParameters", "request", "root", "request", "args")
	internal := objectAt(bd, "internalParameters")
	subjects, _ := doc["subject"].([]any)
	if len(subjects) != 4 {
		return none, badStatement
	}
	primary, _ := subjects[0].(map[string]any)
	if m.Platform != "linux/amd64" || internal["targetPlatform"] != m.Platform ||
		!digest.MatchString(m.ManifestDigest) || primary["name"] != "pkg:docker/"+m.Repository+"@"+m.Tag+"?platform=linux%2Famd64" ||
		objectAt(primary, "digest")["sha256"] != m.ManifestDigest[len("sha256:"):] ||
		vcs["vcs:source"] != m.Source || vcs["vcs:revision"] != m.Revision || internal["github_workflow_sha"] != m.Revision ||
		internal["github_ref"] != "refs/tags/"+m.Release {
		return none, badStatement
	}
	builder, _ := objectAt(doc, "predicate", "runDetails", "builder")["id"].(string)
	return SyncthingStatementReview{Subject: m.ManifestDigest, Source: m.Source, Revision: m.Revision, Builder: builder,
		Materials: "incomplete", PublisherSignature: "not-verified", Provenance: "unproven"}, ErrDigestOnly
}
