package appruntime

import (
	"context"
	"errors"
	"net/http"
	"net/url"
)

// ociPlatformMatch is the outcome of comparing a host platform against an
// image platform. It is a local, pure policy decision only: a compatible
// result does not by itself make installing an image safe, and it says
// nothing about digest trust or image provenance.
type ociPlatformMatch string

const (
	ociPlatformCompatible   ociPlatformMatch = "compatible"
	ociPlatformIncompatible ociPlatformMatch = "incompatible"
	ociPlatformUnknown      ociPlatformMatch = "unknown"
)

// compareOCIPlatform compares the host platform with the platform
// declared by an image. It is intentionally strict: it never guesses
// aliases and never assumes compatibility across OS or architecture versions.
//
//   - Missing or invalid Os/Architecture on either side, or a nonempty
//     invalid variant on either side, yields unknown.
//   - Known OS or architecture disagreement yields incompatible.
//   - Same OS and architecture with neither variant specified is compatible.
//   - Exactly one variant known yields unknown; both known and equal is
//     compatible, otherwise incompatible.
func compareOCIPlatform(host, image ociImagePlatform) ociPlatformMatch {
	if !validOCIPlatformToken(host.OS) || !validOCIPlatformToken(host.Architecture) {
		return ociPlatformUnknown
	}
	if !validOCIPlatformToken(image.OS) || !validOCIPlatformToken(image.Architecture) {
		return ociPlatformUnknown
	}
	if host.Variant != "" && !validOCIPlatformToken(host.Variant) {
		return ociPlatformUnknown
	}
	if image.Variant != "" && !validOCIPlatformToken(image.Variant) {
		return ociPlatformUnknown
	}
	if host.OS != image.OS || host.Architecture != image.Architecture {
		return ociPlatformIncompatible
	}
	switch {
	case host.Variant == "" && image.Variant == "":
		return ociPlatformCompatible
	case host.Variant == "" || image.Variant == "":
		return ociPlatformUnknown
	case host.Variant == image.Variant:
		return ociPlatformCompatible
	default:
		return ociPlatformIncompatible
	}
}

// cachedPinnedImagePlatform reports how the platform of an already-cached,
// digest-pinned image compares to the host platform. It is read-only and
// informational: it does not verify the pin and a compatible result is not
// a claim that the image can be installed safely. For unpinned references,
// invalid host platforms, missing cached images, and any Engine or metadata
// failure it returns unknown; errors are static and never echo the
// reference, status payload, or transport detail.
func (o OCI) cachedPinnedImagePlatform(ctx context.Context, ref string, host ociImagePlatform) (ociPlatformMatch, error) {
	if _, pinned := ociImagePin(ref); !pinned {
		return ociPlatformUnknown, nil
	}
	if !validOCIPlatformToken(host.OS) || !validOCIPlatformToken(host.Architecture) {
		return ociPlatformUnknown, nil
	}
	if host.Variant != "" && !validOCIPlatformToken(host.Variant) {
		return ociPlatformUnknown, nil
	}
	// Keep this observation on the supplied Engine endpoint. This copy
	// preserves the injected transport and does not change other callers.
	client := *o.client()
	client.CheckRedirect = func(*http.Request, []*http.Request) error {
		return http.ErrUseLastResponse
	}
	o.Client = &client
	version, err := o.version(ctx)
	if err != nil {
		return ociPlatformUnknown, errors.New("failed to resolve cached image platform")
	}
	response, err := o.request(ctx, http.MethodGet, version+"/images/"+url.PathEscape(ref)+"/json", nil)
	if err != nil {
		if missing(err) {
			return ociPlatformUnknown, nil
		}
		return ociPlatformUnknown, errors.New("failed to inspect cached image")
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return ociPlatformUnknown, errors.New("unexpected cached image inspect status")
	}
	image, err := readOCIImagePlatform(response.Body)
	if err != nil {
		return ociPlatformUnknown, errors.New("failed to read cached image metadata")
	}
	return compareOCIPlatform(host, image), nil
}
