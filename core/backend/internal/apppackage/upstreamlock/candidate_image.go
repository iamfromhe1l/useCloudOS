package upstreamlock

// ImageSubject identifies the platform-specific manifest of an upstream
// candidate service. Version and revision refer to the parent release.
type ImageSubject struct {
	App            string `json:"app"`
	Service        string `json:"service"`
	Version        string `json:"version"`
	Revision       string `json:"revision"`
	ManifestDigest string `json:"manifestDigest"`
	Platform       string `json:"platform"`
}

// CandidateImage resolves an exact app/service pair from embedded snapshots.
// Success identifies a review subject only. It conveys no publisher trust,
// provenance or installation approval.
func CandidateImage(app, service string) (ImageSubject, bool) {
	switch app {
	case "jellyfin":
		if service == "main" {
			m, ok := JellyfinSnapshot()
			return ImageSubject{app, service, m.Release, m.Revision, m.ManifestDigest, m.Platform}, ok
		}
	case "syncthing":
		if service == "main" {
			m, err := SyncthingSnapshot()
			return ImageSubject{app, service, m.Release, m.Revision, m.ManifestDigest, m.Platform}, err == ErrDigestOnly
		}
	case "paperless":
		m, err := PaperlessSnapshot()
		if err == ErrPaperlessProfile {
			for _, image := range []PaperlessImage{m.Webserver, m.DB, m.Broker} {
				if service == image.Service {
					return ImageSubject{app, service, m.Release, m.Revision, image.ManifestDigest, m.Platform}, true
				}
			}
		}
	}
	return ImageSubject{}, false
}
