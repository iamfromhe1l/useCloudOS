package appruntime

import (
	"context"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"usecloudos/backend/internal/manifest"
	"usecloudos/backend/internal/registry"
	"usecloudos/backend/internal/registrytest"
)

func TestConfiguredDataOwnership(t *testing.T) {
	m := registrytest.Manifest()
	m.Backend = nil
	m.Permissions = []string{"storage.app-data"}
	m.Runtime = manifest.Runtime{Type: "container", InternalPort: 8080, Image: "example.invalid/service@sha256:" + strings.Repeat("a", 64), Config: &manifest.OCIConfig{Env: map[string]string{"LANG": "C"}}}
	root := t.TempDir()
	p := filepath.Join(root, m.Metadata.ID)
	if err := os.Mkdir(p, 0700); err != nil {
		t.Fatal(err)
	}
	a := registry.Application{Manifest: m, DataPath: p, Trust: "verified", Digest: "fixture", PublisherKey: "key", Grants: m.Permissions}
	if got, err := configuredTarget(a); err != nil || got != "/data" {
		t.Fatal(got, err)
	}
	s := containerState{Mounts: []observedMount{{"bind", p, "/data", true}}}
	s.HostConfig.NetworkMode = "none"
	s.HostConfig.RestartPolicy.Name = "no"
	s.HostConfig.Mounts = make([]struct{ BindOptions struct{ NonRecursive bool } }, 1)
	s.HostConfig.Mounts[0].BindOptions.NonRecursive = true
	s.Config.Labels = map[string]string{"io.usecloud.package": a.Digest, "io.usecloud.version": m.Metadata.Version}
	s.Config.Image = m.Runtime.Image
	s.Config.Env = []string{"PATH=/bin", "LANG=C"}
	if err := checkConfiguredContainer(a, s, "/data"); err != nil {
		t.Fatal(err)
	}
	if checkConfiguredContainer(a, s, "") == nil {
		t.Fatal("accepted revoked mount")
	}
	for _, mutate := range []func(*containerState){
		func(c *containerState) { c.HostConfig.RestartPolicy.Name = "always" },
		func(c *containerState) { c.HostConfig.Mounts = nil },
		func(c *containerState) { c.Config.Image = "example:latest" },
		func(c *containerState) { c.Config.Labels = nil },
		func(c *containerState) { c.Config.Env = []string{"LANG=C", "LANG=C"} },
		func(c *containerState) { c.Config.Env = []string{"LANG=C.UTF-8"} },
		func(c *containerState) { c.Mounts = nil },
		func(c *containerState) {
			c.Mounts = append(c.Mounts, observedMount{"volume", "extra", "/data/cache", true})
		},
		func(c *containerState) { c.Mounts = []observedMount{{"bind", root, "/data", true}} },
	} {
		bad := s
		mutate(&bad)
		if checkConfiguredContainer(a, bad, "/data") == nil {
			t.Fatal("accepted drift")
		}
	}
	alias := filepath.Join(t.TempDir(), "alias")
	if err := os.Symlink(root, alias); err != nil {
		t.Fatal(err)
	}
	o := OCI{Client: &http.Client{Transport: roundTrip(func(*http.Request) (*http.Response, error) { t.Fatal("contacted engine"); return nil, nil })}}
	for _, mutate := range []func(*registry.Application){
		func(b *registry.Application) { b.Grants = []string{"network.lan", "network.internet"} },
		func(b *registry.Application) { b.Trust = "signed" },
		func(b *registry.Application) { b.PublisherKey = "" },
		func(b *registry.Application) { b.Manifest.Permissions = nil },
		func(b *registry.Application) { b.DataPath = filepath.Join(alias, m.Metadata.ID) },
		func(b *registry.Application) { b.DataPath = filepath.Join(root, "neighbor") },
		func(b *registry.Application) { b.DataPath = root + "/../" + m.Metadata.ID },
		func(b *registry.Application) { b.DataPath = filepath.Join(t.TempDir(), m.Metadata.ID) },
	} {
		bad := a
		mutate(&bad)
		if o.Start(context.Background(), bad) == nil {
			t.Fatal("accepted invalid placement or trust")
		}
	}
}

func TestConfiguredImageVolumes(t *testing.T) {
	for _, tc := range []struct {
		body, target string
		ok           bool
	}{
		{`{"Config":{}}`, "", true},
		{`{"Config":{"Volumes":{"/config":{}}}}`, "/config", true},
		{`{"Config":{"Volumes":{"/config":{}}}}`, "", false},
		{`{"Config":{"Volumes":{"/config/cache":{}}}}`, "/config", false},
		{`{"Config":{"Volumes":{"/app":{}}}}`, "/app/data", false},
		{`{}`, "", false}, {`{"Config":null}`, "", false}, {`{`, "", false},
	} {
		o := OCI{Client: &http.Client{Transport: roundTrip(func(*http.Request) (*http.Response, error) {
			return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(tc.body))}, nil
		})}}
		if err := o.checkImageVolumes(context.Background(), "/v1.56", "fixture", tc.target); (err == nil) != tc.ok {
			t.Fatal("unexpected volume decision", err)
		}
	}
}
