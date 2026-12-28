package upstreamlock

import "strings"

const (
	prefix    = "org.opencontainers.image."
	imageType = "application/vnd.oci.image.manifest.v1+json"
	attType   = "vnd.docker.reference.type"
	attTarget = "vnd.docker.reference.digest"
)

type descriptor struct {
	MediaType string `json:"mediaType"`
	Digest    string `json:"digest"`
	Size      int    `json:"size"`
}

func (d descriptor) valid(media string) bool {
	return d.MediaType == media && d.Size > 0 && digest.MatchString(d.Digest)
}

type annotations map[string]string

func (a annotations) matches(w Expected, repo string, required bool) bool {
	if required && (a[prefix+"source"] != w.Source || a[prefix+"revision"] != w.Revision || a[prefix+"version"] != w.Tag) {
		return false
	}
	for k, v := range a {
		switch k {
		case prefix + "source":
			if w.Tag != w.Release || v != w.Source {
				return false
			}
		case prefix + "revision":
			if w.Tag != w.Release || v != w.Revision {
				return false
			}
		case prefix + "version", prefix + "ref.name":
			if v != w.Tag {
				return false
			}
		case prefix + "repository":
			if v != repo {
				return false
			}
		case prefix + "created", prefix + "description", prefix + "licenses", prefix + "title", prefix + "url":
		default:
			return false
		}
	}
	return true
}

type entry struct {
	descriptor
	Annotations annotations `json:"annotations"`
	Platform    struct {
		OS           string  `json:"os"`
		Architecture string  `json:"architecture"`
		Variant      *string `json:"variant"`
	} `json:"platform"`
}
type imageIndex struct {
	Schema      int         `json:"schemaVersion"`
	MediaType   string      `json:"mediaType"`
	Manifests   []entry     `json:"manifests"`
	Annotations annotations `json:"annotations"`
}

func supported(p string) bool {
	switch p {
	case "linux/amd64", "linux/arm64", "linux/arm64/v8", "linux/arm/v7", "linux/ppc64le":
		return true
	}
	return false
}

func (idx imageIndex) selectImage(w Expected, repo string) (descriptor, bool) {
	var none, selected descriptor
	if idx.Schema != 2 || idx.MediaType != "application/vnd.oci.image.index.v1+json" || len(idx.Manifests) > 64 || !idx.Annotations.matches(w, repo, w.Tag == w.Release) {
		return none, false
	}
	platforms, images, attestations := map[string]bool{}, map[string]bool{}, map[string]bool{}
	seen := make(map[string]bool)
	for _, e := range idx.Manifests {
		if seen[e.Digest] || !e.valid(imageType) || e.Size > maxDocument {
			return none, false
		}
		seen[e.Digest] = true
		p := e.Platform
		if p.OS == "unknown" && p.Architecture == "unknown" && p.Variant == nil {
			a := e.Annotations
			target := a[attTarget]
			if len(a) != 2 || a[attType] != "attestation-manifest" || !digest.MatchString(target) || attestations[target] || target == e.Digest {
				return none, false
			}
			attestations[target] = true
			continue
		}
		key := p.OS + "/" + p.Architecture
		if p.Variant != nil {
			key += "/" + *p.Variant
		}
		if p.OS != "linux" || strings.Contains(p.Architecture, "/") || !supported(key) || platforms[key] || !e.Annotations.matches(w, repo, false) {
			return none, false
		}
		platforms[key], images[e.Digest] = true, true
		if key == w.Platform {
			selected = e.descriptor
		}
	}
	for target := range attestations {
		if !images[target] {
			return none, false
		}
	}
	return selected, selected.Size > 0
}

type imageManifest struct {
	Schema      int          `json:"schemaVersion"`
	MediaType   string       `json:"mediaType"`
	Config      descriptor   `json:"config"`
	Layers      []descriptor `json:"layers"`
	Annotations annotations  `json:"annotations"`
}

func (m imageManifest) valid(w Expected, repo string) bool {
	if m.Schema != 2 || m.MediaType != imageType || !m.Config.valid("application/vnd.oci.image.config.v1+json") ||
		len(m.Layers) == 0 || len(m.Layers) > 256 || !m.Annotations.matches(w, repo, false) {
		return false
	}
	for _, layer := range m.Layers {
		if !layer.valid("application/vnd.oci.image.layer.v1.tar+gzip") {
			return false
		}
	}
	return true
}
