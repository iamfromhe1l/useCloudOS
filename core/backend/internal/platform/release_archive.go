package platform

import (
	"context"
	"net/http"
	"strconv"
	"time"

	review "usecloudos/backend/internal/appmanager/groupreview"
	"usecloudos/backend/internal/apppackage"
	"usecloudos/backend/internal/auth"
	pins "usecloudos/backend/internal/database/releasepins"
)

// All evidence and authorization snapshots live for only one synchronous read.
type archiveCheck struct {
	h         HTTP
	registry  *pins.Registry
	session   auth.SessionGeneration
	expected  pins.ReleasePin
	signature *apppackage.Signature
	unchanged func() bool
	expires   time.Time
}

type archiveResult struct {
	projection review.ReviewProjection
	expires    time.Time
}

func (result archiveResult) respond(w http.ResponseWriter, ctx context.Context, authorized func() (time.Time, bool)) {
	sessionDeadline, ok := authorized()
	if !ok {
		JSON(w, 403, map[string]string{"status": "unconfirmed"})
		return
	}
	// The final query can outlive its session snapshot, pin or archive.
	// No further I/O between this check and writing the projection.
	now := time.Now()
	if ctx.Err() != nil || !now.Before(sessionDeadline) || !now.Before(result.expires) {
		result.projection = review.ProjectCandidate("", "", nil)
	}
	JSON(w, 200, result.projection)
}

func (h HTTP) reviewArchive(ctx context.Context, reg *pins.Registry, s auth.SessionGeneration, app, version, revision string) archiveResult {
	unknown := review.ProjectCandidate(app, version, nil)
	p, err := reg.CurrentReleasePin(ctx, app, version)
	if err != nil || strconv.FormatInt(p.Revision, 10) != revision {
		return archiveResult{projection: unknown}
	}
	check := &archiveCheck{h: h, registry: reg, session: s, expected: p}
	reviewer := review.StoreReviewer{Authority: check, Source: check, Clock: time.Now}
	projection := reviewer.Read(ctx, app, version)
	return archiveResult{projection: projection, expires: check.expires}
}

func (a *archiveCheck) trusted(ctx context.Context) bool {
	pkg := &apppackage.Package{Signature: a.signature}
	return a.h.Database.ResolveTrust(ctx, pkg) == nil && pkg.Trust == "verified"
}

func (a *archiveCheck) Current(ctx context.Context, app, version string) (review.StorePin, bool) {
	p := a.expected
	if p.App != app || p.Version != version || !a.registry.ReleasePinCurrent(ctx, p) {
		return review.StorePin{}, false
	}
	if a.signature != nil && (!a.trusted(ctx) || a.unchanged == nil || !a.unchanged()) {
		return review.StorePin{}, false
	}
	s, ok := a.h.Auth.CurrentAdminSession(ctx)
	if !ok || s != a.session {
		return review.StorePin{}, false
	}
	return review.StorePin{Principal: auth.User(ctx).ID, Session: s.Bytes(), App: app, Version: version, Digest: p.ArchiveSHA256, Expires: p.Expires}, true
}

func (a *archiveCheck) Lookup(ctx context.Context, q review.StoreLookup) (review.StoreReply, error) {
	start := time.Now()
	p := a.expected
	if ctx.Err() != nil || q.App != p.App || q.Version != p.Version {
		return review.StoreReply{}, pins.ErrReleasePin
	}
	data, unchanged, ok := readReviewArchive(a.h.CatalogRoot, p.App+"@"+p.Version+".zip")
	if !ok {
		return review.StoreReply{}, pins.ErrReleasePin
	}
	evidence, err := apppackage.ReviewGroupEvidence(data, p.ArchiveSHA256, p.ContentSHA256, p.SignerKeyID)
	if err != nil {
		return review.StoreReply{}, pins.ErrReleasePin
	}
	_, _, sig := evidence.Declaration()
	a.signature = &sig
	a.unchanged = unchanged
	if !a.trusted(ctx) {
		return review.StoreReply{}, pins.ErrReleasePin
	}
	a.expires = archiveDeadline(start, p.Expires)
	return q.Archive(evidence, start, a.expires), nil
}

func archiveDeadline(captured, pin time.Time) time.Time {
	until := captured.Add(5 * time.Second)
	if pin.Before(until) {
		return pin
	}
	return until
}
