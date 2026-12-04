package appruntime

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
