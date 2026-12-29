package supplychain

import (
	"bytes"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"io"
)

// Pin only the fields needed for comparison. The first pass checks the
// entire input, including skipped config and vendor subtrees. SkipValue
// then avoids materializing or retaining any of those subtrees.
type skip struct{}

func (*skip) UnmarshalJSONFrom(d *jsontext.Decoder) error { return d.SkipValue() }

type present jsontext.Kind

func (p *present) UnmarshalJSONFrom(d *jsontext.Decoder) error {
	*p = present(d.PeekKind())
	return d.SkipValue()
}

func decode(raw []byte, dst any) error {
	dec := jsontext.NewDecoder(bytes.NewReader(raw))
	for tokens := 0; ; tokens++ {
		t, err := dec.ReadToken()
		if tokens == 0 && (err != nil || t.Kind() != '{') {
			return ErrInvalid
		}
		if err == io.EOF {
			break
		}
		if err != nil {
			return ErrInvalid
		}
		depth := dec.StackDepth()
		if depth > 48 || tokens >= 500000 {
			return ErrLimit
		}
		if t.Kind() == '"' && len(t.String()) > 2<<20 {
			return ErrLimit
		}
		if depth > 0 {
			kind, n := dec.StackIndex(depth)
			if kind == '[' && n > 8192 {
				return ErrLimit
			}
			if kind == '{' && n%2 == 1 && len(t.String()) > 256 {
				return ErrLimit
			}
		}
	}
	if json.Unmarshal(raw, dst, json.RejectUnknownMembers(true)) != nil {
		return ErrInvalid
	}
	return nil
}

type image struct {
	Digest      string `json:"manifestDigest"`
	ID          string `json:"imageID"`
	Media       string `json:"mediaType"`
	OS          string `json:"os"`
	Arch        string `json:"architecture"`
	Variant     string `json:"architectureVariant"`
	Input       skip   `json:"userInput"`
	Tags        skip   `json:"tags"`
	Size        skip   `json:"imageSize"`
	Layers      skip   `json:"layers"`
	Manifest    skip   `json:"manifest"`
	Config      skip   `json:"config"`
	Repos       skip   `json:"repoDigests"`
	Labels      skip   `json:"labels"`
	Annotations skip   `json:"annotations"`
}

func (i image) matches(e Expectation) bool {
	return i.Digest == e.ManifestDigest && digest.MatchString(i.ID) && i.OS == "linux" && (i.Arch == "amd64" || i.Arch == "arm64") && i.Variant == "" && e.Platform == i.OS+"/"+i.Arch &&
		(i.Media == "application/vnd.oci.image.manifest.v1+json" || i.Media == "application/vnd.docker.distribution.manifest.v2+json")
}

type tool struct {
	Name    string `json:"name"`
	Version string `json:"version"`
	Config  skip   `json:"configuration"`
}
type syftDocument struct {
	Artifacts     []artifact `json:"artifacts"`
	Relationships []skip     `json:"artifactRelationships"`
	Files         skip       `json:"files"`
	Distro        present    `json:"distro"`
	Source        struct {
		ID       string  `json:"id"`
		Name     present `json:"name"`
		Version  string  `json:"version"`
		Supplier skip    `json:"supplier"`
		Type     string  `json:"type"`
		Metadata image   `json:"metadata"`
	} `json:"source"`
	Descriptor tool `json:"descriptor"`
	Schema     struct {
		Version string `json:"version"`
		URL     string `json:"url"`
	} `json:"schema"`
}

type artifact struct {
	Package
	FoundBy      present `json:"foundBy"`
	Locations    present `json:"locations"`
	Licenses     present `json:"licenses"`
	Language     present `json:"language"`
	CPEs         present `json:"cpes"`
	PURL         present `json:"purl"`
	MetadataType skip    `json:"metadataType"`
	Metadata     skip    `json:"metadata"`
}

type grypeDocument struct {
	Matches []match `json:"matches"`
	Ignored []match `json:"ignoredMatches"`
	Alerts  skip    `json:"alertsByPackage"`
	Distro  present `json:"distro"`
	Source  struct {
		Type   string `json:"type"`
		Target image  `json:"target"`
	} `json:"source"`
	Descriptor scanDescriptor `json:"descriptor"`
}

type scanDescriptor struct {
	tool
	Timestamp string `json:"timestamp"`
	DB        struct {
		Status *struct {
			Schema skip   `json:"schemaVersion"`
			From   skip   `json:"from"`
			Path   skip   `json:"path"`
			Valid  bool   `json:"valid"`
			Built  string `json:"built"`
			Error  string `json:"error"`
		} `json:"status"`
		Providers skip `json:"providers"`
	} `json:"db"`
}

type match struct {
	Artifact struct {
		artifact
		Arch        skip `json:"architecture"`
		Upstreams   skip `json:"upstreams"`
		Annotations skip `json:"annotations"`
	} `json:"artifact"`
	Vulnerability struct {
		ID        string `json:"id"`
		Namespace string `json:"namespace"`
		Severity  string `json:"severity"`
		Fix       struct {
			Versions  []string `json:"versions"`
			State     *string  `json:"state"`
			Available skip     `json:"available"`
		} `json:"fix"`
		DataSource  skip `json:"dataSource"`
		URLs        skip `json:"urls"`
		Description skip `json:"description"`
		CVSS        skip `json:"cvss"`
		Exploited   skip `json:"knownExploited"`
		EPSS        skip `json:"epss"`
		CWEs        skip `json:"cwes"`
		Advisories  skip `json:"advisories"`
		Risk        skip `json:"risk"`
	} `json:"vulnerability"`
	Related     skip      `json:"relatedVulnerabilities"`
	Details     []present `json:"matchDetails"`
	IgnoreRules []present `json:"appliedIgnoreRules"`
}
