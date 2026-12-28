package appruntime

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"usecloudos/backend/internal/registry"
)

var errConfig = errors.New("restricted OCI configuration could not be confirmed")

// Only the registry can supply the host path. The manager creates this
// directory under its platform-owned data root before calling Start.
func configuredTarget(a registry.Application) (string, error) {
	c := a.Manifest.Runtime.Config
	if c == nil {
		return "", nil
	}
	if a.Has("network.lan") || a.Has("network.internet") {
		return "", errConfig
	}
	if a.Manifest.Validate() != nil || a.Trust != "verified" || a.PublisherKey == "" || a.Digest == "" {
		return "", errConfig
	}
	if !a.Has("storage.app-data") {
		return "", nil
	}
	p := a.DataPath
	if !slices.Contains(a.Manifest.Permissions, "storage.app-data") || !filepath.IsAbs(p) || filepath.Clean(p) != p || filepath.Base(p) != a.Manifest.Metadata.ID || filepath.Dir(p) == "/" {
		return "", errConfig
	}
	resolved, err := filepath.EvalSymlinks(p)
	if err != nil || resolved != p {
		return "", errConfig
	}
	info, err := os.Lstat(p)
	if err != nil || !info.IsDir() {
		return "", errConfig
	}
	if c.DataTarget != "" {
		return c.DataTarget, nil
	}
	return "/data", nil
}

// Docker creates anonymous volumes for image VOLUME entries even when
// HostConfig.Mounts is empty. Refuse all but an exact granted override.
func (o OCI) checkImageVolumes(ctx context.Context, version, image, target string) error {
	r, err := o.request(ctx, http.MethodGet, version+"/images/"+url.PathEscape(image)+"/json", nil)
	if err != nil {
		return errConfig
	}
	defer r.Body.Close()
	var metadata struct {
		Config *struct{ Volumes map[string]struct{} }
	}
	const maxSize = 1 << 20
	raw, err := io.ReadAll(io.LimitReader(r.Body, maxSize+1))
	if err != nil || r.StatusCode != 200 || len(raw) > maxSize || json.Unmarshal(raw, &metadata) != nil || metadata.Config == nil {
		return errConfig
	}
	for path := range metadata.Config.Volumes {
		if target == "" || path != target {
			return errConfig
		}
	}
	return nil
}

// Restart through Core to re-check publisher and grants.
func restrictedHostConfig(source, target string) map[string]any {
	host := ociHostConfig(false, false, "")
	host["RestartPolicy"] = map[string]string{"Name": "no"}
	if target != "" {
		host["Mounts"] = []map[string]any{{"Type": "bind", "Source": source, "Target": target, "BindOptions": map[string]bool{"NonRecursive": true}}}
	}
	return host
}

type observedMount struct {
	Type, Source, Destination string
	RW                        bool
}

// checkRestrictedHost compares actual inspection data, including a positive
// empty mount list when a member has no persistent storage.
func checkRestrictedHost(s containerState, source, target string) error {
	// A persisted revocation can outlive a failed container removal.
	// Require positive evidence even on reuse of the same package.
	if s.Mounts == nil || s.HostConfig.NetworkMode != "none" {
		return errConfig
	}
	if s.HostConfig.RestartPolicy.Name != "no" || len(s.HostConfig.Mounts) != len(s.Mounts) {
		return errConfig
	}
	if target == "" {
		if len(s.Mounts) != 0 {
			return errConfig
		}
	} else if len(s.Mounts) != 1 || !s.HostConfig.Mounts[0].BindOptions.NonRecursive || s.Mounts[0] != (observedMount{"bind", source, target, true}) {
		return errConfig
	}
	return nil
}

// An app/version label alone cannot attest to the configuration of a
// previously stopped container. Never restart a stale bind after revocation.
func checkConfiguredContainer(a registry.Application, s containerState, target string) error {
	if err := checkRestrictedHost(s, a.DataPath, target); err != nil {
		return err
	}
	if s.Config.Labels["io.usecloud.package"] != a.Digest || s.Config.Image != a.Manifest.Runtime.Image || s.Config.Labels["io.usecloud.version"] != a.Manifest.Metadata.Version {
		return errConfig
	}
	for key, value := range a.Manifest.Runtime.Config.Env {
		count := 0
		for _, entry := range s.Config.Env {
			k, v, ok := strings.Cut(entry, "=")
			if k == key {
				if !ok || v != value {
					return errConfig
				}
				count++
			}
		}
		if count != 1 {
			return errConfig
		}
	}
	return nil
}
