package appruntime

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"time"

	"usecloudos/backend/internal/registry"
)

// OCI owns only platform-installed OCI artifacts. It is not the Containers
// application's API for inspecting/managing arbitrary existing containers.
type OCI struct{ Client *http.Client }

func (o OCI) client() *http.Client {
	if o.Client != nil {
		return o.Client
	}
	return &http.Client{Timeout: 3 * time.Minute, Transport: &http.Transport{DisableKeepAlives: true, DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
		return (&net.Dialer{Timeout: 3 * time.Second}).DialContext(ctx, "unix", "/var/run/docker.sock")
	}}}
}

type engineError struct{ Status int }

func (e engineError) Error() string { return fmt.Sprintf("OCI engine returned HTTP %d", e.Status) }
func (o OCI) request(ctx context.Context, method, path string, body any) (*http.Response, error) {
	var input io.Reader
	if body != nil {
		data, err := json.Marshal(body)
		if err != nil {
			return nil, err
		}
		input = bytes.NewReader(data)
	}
	request, err := http.NewRequestWithContext(ctx, method, "http://engine"+path, input)
	if err != nil {
		return nil, err
	}
	request.Header.Set("Content-Type", "application/json")
	response, err := o.client().Do(request)
	if err != nil {
		return nil, err
	}
	if response.StatusCode >= 400 {
		response.Body.Close()
		return nil, engineError{response.StatusCode}
	}
	return response, nil
}

// versionAndPlatform performs a single read-only GET /version and returns the
// validated API version plus the optional Engine platform. A missing or
// unusable Engine Os/Arch yields a zero platform without failing the API
// version lookup.
func (o OCI) versionAndPlatform(ctx context.Context) (string, ociImagePlatform, error) {
	var platform ociImagePlatform
	r, err := o.request(ctx, "GET", "/version", nil)
	if err != nil {
		return "", platform, err
	}
	defer r.Body.Close()
	if r.StatusCode != http.StatusOK {
		return "", platform, engineError{r.StatusCode}
	}
	data, err := io.ReadAll(io.LimitReader(r.Body, ociEnginePlatformMaxBytes+1))
	if err != nil {
		return "", platform, errors.New("failed to read engine version data")
	}
	if len(data) > ociEnginePlatformMaxBytes {
		return "", platform, errors.New("engine version data too large")
	}
	var version struct {
		APIVersion string `json:"ApiVersion"`
	}
	if err = json.Unmarshal(data, &version); err != nil {
		return "", platform, err
	}
	if !regexp.MustCompile(`^1\.[0-9]+$`).MatchString(version.APIVersion) {
		return "", platform, errors.New("invalid OCI API version")
	}
	if p, platformErr := readOCIEnginePlatform(bytes.NewReader(data)); platformErr == nil {
		platform = p
	}
	return "/v" + version.APIVersion, platform, nil
}

func (o OCI) version(ctx context.Context) (string, error) {
	version, _, err := o.versionAndPlatform(ctx)
	return version, err
}

type containerState struct {
	HostConfig struct {
		NetworkMode   string
		RestartPolicy struct{ Name string }
		Mounts        []struct{ BindOptions struct{ NonRecursive bool } }
	}
	Mounts []observedMount
	Image  string `json:"Image"`
	Config struct {
		Image  string
		Env    []string
		Labels map[string]string
	}
	State struct {
		Running bool
		Status  string
		Health  *struct{ Status string }
	}
}

func containerName(a registry.Application) string { return "usecloud-app-" + a.Manifest.Metadata.ID }
func (o OCI) inspect(ctx context.Context, version string, a registry.Application) (containerState, error) {
	return o.inspectOwned(ctx, version, containerName(a), map[string]string{"io.usecloud.app": a.Manifest.Metadata.ID}, "")
}

// inspectOwned is the low-level ownership boundary. The caller derives the
// container identity from trusted platform state, never from a browser input.
// Legacy callers keep their existing app-label check; the group fixture
// additionally requires service/version labels and the exact image reference.
func (o OCI) inspectOwned(ctx context.Context, version, name string, labels map[string]string, image string) (containerState, error) {
	var state containerState
	r, err := o.request(ctx, "GET", version+"/containers/"+name+"/json", nil)
	if err != nil {
		return state, err
	}
	defer r.Body.Close()
	err = json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&state)
	if err != nil {
		return state, err
	}
	for key, expected := range labels {
		if state.Config.Labels[key] != expected {
			return state, errors.New("refusing to manage a container not owned by this platform app")
		}
	}
	if image != "" && state.Config.Image != image {
		return state, errors.New("refusing to manage a container with a different image reference")
	}
	return state, nil
}
func missing(err error) bool {
	var engine engineError
	return errors.As(err, &engine) && engine.Status == 404
}

// ociHostConfig is shared request construction, not a group networking policy.
// Group fixture tests always pass false for bridge.
func ociHostConfig(bridge, mountData bool, dataPath string) map[string]any {
	host := map[string]any{"CapDrop": []string{"ALL"}, "SecurityOpt": []string{"no-new-privileges:true"}, "Privileged": false, "NetworkMode": "none", "RestartPolicy": map[string]string{"Name": "unless-stopped"}}
	if bridge {
		host["NetworkMode"] = "bridge"
	}
	if mountData {
		host["Mounts"] = []map[string]any{{"Type": "bind", "Source": dataPath, "Target": "/data"}}
	}
	return host
}

func (o OCI) Start(ctx context.Context, a registry.Application) error {
	if a.Has("network.lan") != a.Has("network.internet") {
		return errors.New("OCI network policy currently supports none or explicitly granted LAN and Internet together")
	}
	target, err := configuredTarget(a)
	if err != nil {
		return err
	}
	config := a.Manifest.Runtime.Config
	version, host, err := o.versionAndPlatform(ctx)
	if err != nil {
		return err
	}
	// Before any mutation, observe the cached platform of a digest-pinned
	// reference against the engine platform. Only a definitively incompatible
	// result blocks; unknown outcomes preserve existing behavior.
	cacheObservation := ociCacheUnavailable
	if canInspectPinnedOCIPlatform(a.Manifest.Runtime.Image, host) {
		match, observation, _ := o.observeCachedOCIPlatform(ctx, version, a.Manifest.Runtime.Image, host)
		if match == ociPlatformIncompatible {
			return errors.New("OCI image platform is incompatible with this engine; choose a matching image")
		}
		cacheObservation = observation
	}
	state, err := o.inspect(ctx, version, a)
	if err == nil && state.Config.Labels["io.usecloud.version"] != a.Manifest.Metadata.Version {
		if state.State.Running {
			return errors.New("stop OCI application before replacing its version")
		}
		if err = o.Remove(ctx, a); err != nil {
			return err
		}
		err = engineError{404}
	}
	if missing(err) {
		// Pull through the Engine API. Decode bounded progress frames and never
		// expose raw daemon errors to the platform client.
		shouldPull := cacheObservation == ociCacheMiss
		if cacheObservation == ociCacheUnavailable {
			image, lookupErr := o.request(ctx, "GET", version+"/images/"+url.PathEscape(a.Manifest.Runtime.Image)+"/json", nil)
			if lookupErr == nil {
				image.Body.Close()
			} else if missing(lookupErr) {
				shouldPull = true
			} else {
				return lookupErr
			}
		}
		if shouldPull {
			r, err := o.request(ctx, "POST", version+"/images/create?"+url.Values{"fromImage": {a.Manifest.Runtime.Image}}.Encode(), nil)
			if err != nil {
				return err
			}
			decoder := json.NewDecoder(io.LimitReader(r.Body, 16<<20))
			for {
				var progress struct {
					Error string `json:"error"`
				}
				err = decoder.Decode(&progress)
				if err == io.EOF {
					break
				}
				if err != nil {
					r.Body.Close()
					return err
				}
				if progress.Error != "" {
					r.Body.Close()
					return errors.New("OCI image pull failed")
				}
			}
			r.Body.Close()
		}
		host := ociHostConfig(config == nil && a.Has("network.lan") && a.Has("network.internet"), a.Has("storage.app-data") && config == nil, a.DataPath)
		if config != nil {
			if err := o.checkImageVolumes(ctx, version, a.Manifest.Runtime.Image, target); err != nil {
				return err
			}
			if target != "" {
				host["Mounts"] = []map[string]any{{"Type": "bind", "Source": a.DataPath, "Target": target, "BindOptions": map[string]bool{"NonRecursive": true}}}
			}
		}
		labels := map[string]string{"io.usecloud.app": a.Manifest.Metadata.ID, "io.usecloud.version": a.Manifest.Metadata.Version}
		body := map[string]any{"Image": a.Manifest.Runtime.Image, "Labels": labels, "HostConfig": host}
		if config != nil {
			labels["io.usecloud.package"] = a.Digest
			// Restart through Core to re-check publisher and grants.
			host["RestartPolicy"] = map[string]string{"Name": "no"}
		}
		if config != nil && len(config.Env) > 0 {
			body["Env"] = config.Environment()
		}
		if len(a.Manifest.Runtime.Command) > 0 {
			body["Cmd"] = a.Manifest.Runtime.Command
		}
		response, err := o.request(ctx, "POST", version+"/containers/create?"+url.Values{"name": {containerName(a)}}.Encode(), body)
		if err != nil {
			return err
		}
		response.Body.Close()
		if config != nil {
			state, err = o.inspect(ctx, version, a)
			if err != nil {
				return errConfig
			}
		}
	} else if err != nil {
		return err
	} else if state.Config.Labels["io.usecloud.version"] != a.Manifest.Metadata.Version {
		return errors.New("OCI version change requires container replacement")
	}
	if config != nil {
		if err := checkConfiguredContainer(a, state, target); err != nil {
			return err
		}
	}
	response, err := o.request(ctx, "POST", version+"/containers/"+containerName(a)+"/start", nil)
	if err != nil {
		return err
	}
	response.Body.Close()
	return nil
}
func (o OCI) Stop(ctx context.Context, a registry.Application) error {
	version, err := o.version(ctx)
	if err != nil {
		return err
	}
	if _, err = o.inspect(ctx, version, a); missing(err) {
		return nil
	} else if err != nil {
		return err
	}
	response, err := o.request(ctx, "POST", version+"/containers/"+containerName(a)+"/stop?t=10", nil)
	if err != nil {
		return err
	}
	response.Body.Close()
	return nil
}
func (o OCI) Remove(ctx context.Context, a registry.Application) error {
	version, err := o.version(ctx)
	if err != nil {
		return err
	}
	if _, err = o.inspect(ctx, version, a); missing(err) {
		return nil
	} else if err != nil {
		return err
	}
	response, err := o.request(ctx, "DELETE", version+"/containers/"+containerName(a), nil)
	if err != nil {
		return err
	}
	response.Body.Close()
	return nil
}
func (o OCI) Status(ctx context.Context, a registry.Application) string {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	version, err := o.version(ctx)
	if err != nil {
		return "failed"
	}
	state, err := o.inspect(ctx, version, a)
	if err != nil {
		return "failed"
	}
	if a.Manifest.Runtime.Config != nil {
		target, err := configuredTarget(a)
		if err != nil || checkConfiguredContainer(a, state, target) != nil {
			return "failed"
		}
	}
	if !state.State.Running {
		return "stopped"
	}
	if state.State.Health != nil && state.State.Health.Status != "healthy" {
		return "failed"
	}
	return "running"
}
