package platform

import (
	"context"
	"errors"
	"net/http"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/Masterminds/semver/v3"
	"usecloudos/backend/internal/apppackage"
	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/manifest"
)

const packageSpacePath = "/api/v1/storage/app-packages"

// Versions are single directory components. Limit reporting and traversal,
// not manifest admission. Keep the complete version for both registry reads.
const packageVersionBytes = 255

type packageRow struct {
	ID       string
	Version  string
	Archive  int64
	Expanded *int64
	revision string
}

var errPackageSpace = errors.New("package observation unavailable")

// Use the same committed registry rows as the launcher, without runtime probes.
// Bind each observation to the stored path and the row version, never a client path.
func (h HTTP) packageRows(ctx context.Context) ([]packageRow, error) {
	root, data := h.Manager.Root, h.Manager.DataRoot
	for _, p := range []string{root, data} {
		if !filepath.IsAbs(p) || filepath.Clean(p) != p || p == "/" {
			return nil, errPackageSpace
		}
	}
	if strings.HasPrefix(root+"/", data+"/") || strings.HasPrefix(data+"/", root+"/") {
		return nil, errPackageSpace
	}
	rows, e := h.Database.Pool.Query(ctx, `SELECT id,record #>> '{manifest,metadata,id}', record #>> '{manifest,metadata,version}',record->>'install',record->>'data',COALESCE((record->>'packageBytes')::bigint,0),xmin::text
 FROM installed_apps ORDER BY id LIMIT 129`)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	items := []packageRow{}
	for rows.Next() {
		var r packageRow
		var id, path, storedData string
		if len(items) >= 128 || rows.Scan(&r.ID, &id, &r.Version, &path, &storedData, &r.Archive, &r.revision) != nil {
			return nil, errPackageSpace
		}
		// Even a whole manifest cannot exceed 64 KiB (manifest.Parse).
		if len(r.Version) > 64<<10 || storedData != filepath.Join(data, id) {
			return nil, errPackageSpace
		}
		if _, e := semver.StrictNewVersion(r.Version); e != nil || !manifest.ValidID(id) || id != r.ID || path != filepath.Join(root, id, r.Version) {
			return nil, errPackageSpace
		}
		if r.Archive < 0 || r.Archive > apppackage.MaxArchiveBytes {
			r.Archive = 0
		}
		items = append(items, r)
	}
	return items, rows.Err()
}

// A valid SemVer beyond the component budget must neither truncate a name
// nor invalidate other packages. A null version always has an unknown size.
type packageReading struct {
	ID       string  `json:"id"`
	Version  *string `json:"version"`
	Archive  int64   `json:"archiveBytes,omitempty"`
	Expanded *int64  `json:"expandedBytes"`
}

func packageReadings(items []packageRow) []packageReading {
	readings := make([]packageReading, len(items))
	for i, item := range items {
		readings[i] = packageReading{ID: item.ID, Archive: item.Archive}
		if len(item.Version) <= packageVersionBytes {
			readings[i].Version = &item.Version
			readings[i].Expanded = item.Expanded
		}
	}
	return readings
}

type packageMeasure func(context.Context, string, []packageRow)

func (h HTTP) packageSpaceHandler(measure packageMeasure) http.HandlerFunc {
	slot := make(chan struct{}, 1)
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		fail := func(code int) { JSON(w, code, map[string]string{"status": "unavailable"}) }
		if r.Method != "GET" || r.URL.EscapedPath() != packageSpacePath || r.URL.ForceQuery || r.URL.RawQuery != "" || r.ContentLength != 0 || len(r.TransferEncoding) != 0 || len(r.Trailer) != 0 {
			fail(400)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()
		first, deadline, ok := h.Auth.CurrentAdminSessionDeadline(ctx)
		if !ok || !time.Now().Before(deadline) || h.Database == nil || h.Auth.Pool != h.Database.Pool || h.Manager == nil {
			fail(403)
			return
		}
		select {
		case slot <- struct{}{}:
		default:
			fail(429)
			return
		}
		type result struct {
			items []packageRow
			code  int
		}
		done := make(chan result, 1)
		go func() {
			defer func() { <-slot }()
			before, e := h.packageRows(ctx)
			if e != nil {
				done <- result{code: 503}
				return
			}
			items := slices.Clone(before)
			measure(ctx, h.Manager.Root, items)
			after, e := h.packageRows(ctx)
			if e != nil {
				done <- result{code: 503}
				return
			}
			if !slices.Equal(before, after) {
				done <- result{code: 409}
				return
			}
			done <- result{items: items}
		}()
		select {
		case <-ctx.Done():
			fail(504)
		case out := <-done:
			if out.code != 0 {
				fail(out.code)
				return
			}
			last, end, valid := h.Auth.CurrentAdminSessionDeadline(ctx)
			if !valid || first != last || ctx.Err() != nil || !time.Now().Before(deadline) || !time.Now().Before(end) {
				fail(403)
				return
			}
			JSON(w, 200, map[string]any{"owner": auth.User(ctx).ID, "packages": packageReadings(out.items)})
		}
	}
}
