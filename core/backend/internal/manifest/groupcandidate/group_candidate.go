// Experimental declaration analysis only. Do not add this discriminator to
// Manifest.Runtime or return a Manifest from this parser: it is not installable.
package groupcandidate

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"regexp"
	"sort"

	"usecloudos/backend/internal/manifest"

	"go.yaml.in/yaml/v3"
)

const GroupCandidateType = "managed-oci-group"

type GroupCandidate struct {
	APIVersion  string              `yaml:"apiVersion"`
	Kind        string              `yaml:"kind"`
	Metadata    manifest.Metadata   `yaml:"metadata"`
	Platform    manifest.Platform   `yaml:"platform"`
	Runtime     CandidateRuntime    `yaml:"runtime"`
	Navigation  manifest.Navigation `yaml:"navigation"`
	Permissions []string            `yaml:"permissions"`
}

type CandidateRuntime struct {
	Type  string       `yaml:"type"`
	Group ServiceGroup `yaml:"group"`
}

type ServiceGroup struct {
	SchemaVersion   int            `yaml:"schemaVersion"`
	FrontendService string         `yaml:"frontendService"`
	Services        []GroupService `yaml:"services"`
}

type GroupService struct {
	ID             string   `yaml:"id"`
	Image          string   `yaml:"image"`
	DependsOn      []string `yaml:"dependsOn,omitempty"`
	InternalPort   *int     `yaml:"internalPort,omitempty"`
	PersistentData bool     `yaml:"persistentData,omitempty"`
}

// Conservative subset of named OCI references: no tag, lowercase
// repository components and canonical digest; no registry resolution.
// Explicit registry ports are outside this candidate subset.
var candidateImage = regexp.MustCompile(`^(?:[a-z0-9]+(?:[.-][a-z0-9]+)*/)?[a-z0-9]+(?:[._-][a-z0-9]+)*(?:/[a-z0-9]+(?:[._-][a-z0-9]+)*)*@sha256:[a-f0-9]{64}$`)

func ParseGroupCandidate(data []byte) (GroupCandidate, error) {
	var c GroupCandidate
	if len(data) > 65536 {
		return c, errors.New("group candidate exceeds 64 KiB")
	}
	d := yaml.NewDecoder(bytes.NewReader(data))
	d.KnownFields(true)
	if err := d.Decode(&c); err != nil {
		return c, fmt.Errorf("group candidate: %w", err)
	}
	var extra any
	if d.Decode(&extra) != io.EOF {
		return c, errors.New("group candidate must contain one document")
	}
	_, err := c.Plan()
	return c, err
}

// Plan validates the complete candidate on each call, including values
// constructed by Go rather than decoded from YAML.
func (c GroupCandidate) Plan() (GroupPlan, error) {
	// Reuse existing envelope rules only; the projected object never escapes
	// as an installable Manifest and is not supplied to package inspection.
	envelope := manifest.Manifest{APIVersion: c.APIVersion, Kind: c.Kind, Metadata: c.Metadata,
		Platform: c.Platform, Runtime: manifest.Runtime{Type: "external"}, Navigation: c.Navigation,
		Permissions: c.Permissions}
	if err := envelope.Validate(); err != nil {
		return GroupPlan{}, err
	}
	if c.Runtime.Type != GroupCandidateType {
		return GroupPlan{}, errors.New("not a managed OCI group candidate")
	}
	hasData := false
	for _, p := range c.Permissions {
		// Candidate deliberately does not choose inter-service networking or
		// request other platform capabilities.
		if p != "storage.app-data" {
			return GroupPlan{}, errors.New("unsupported group candidate permission")
		}
		hasData = true
	}
	return c.Runtime.Group.plan(hasData)
}

// GroupPlan is a pure order of service IDs; it performs no runtime operation.
type GroupPlan struct {
	Start []string
	Stop  []string
}

func (g ServiceGroup) plan(hasData bool) (GroupPlan, error) {
	var plan GroupPlan
	if g.SchemaVersion != 1 || len(g.Services) < 1 || len(g.Services) > 8 {
		return plan, errors.New("unsupported group version or service count")
	}
	services := map[string]GroupService{}
	for _, s := range g.Services {
		if !manifest.ValidID(s.ID) || len(s.ID) > 32 {
			return plan, errors.New("invalid group service ID")
		}
		if _, ok := services[s.ID]; ok {
			return plan, errors.New("duplicate group service")
		}
		if len(s.Image) > 512 || !candidateImage.MatchString(s.Image) {
			return plan, errors.New("group image requires a named digest pin")
		}
		if s.PersistentData && !hasData {
			return plan, errors.New("group persistent data requires storage.app-data")
		}
		if s.ID == g.FrontendService {
			if s.InternalPort == nil || *s.InternalPort < 1 || *s.InternalPort > 65535 {
				return plan, errors.New("group frontend requires valid internal port")
			}
		} else if s.InternalPort != nil {
			return plan, errors.New("only group frontend may declare internal port")
		}
		services[s.ID] = s
	}
	if _, ok := services[g.FrontendService]; !ok {
		return plan, errors.New("unknown group frontend")
	}
	for _, s := range services {
		seen := map[string]bool{}
		if len(s.DependsOn) > 7 {
			return plan, errors.New("too many dependencies")
		}
		for _, dep := range s.DependsOn {
			if _, ok := services[dep]; !ok || dep == s.ID || seen[dep] {
				return plan, errors.New("invalid group dependency")
			}
			seen[dep] = true
		}
	}
	ids := make([]string, 0, len(services))
	for id := range services {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	done := map[string]bool{}
	for len(plan.Start) < len(ids) {
		next := ""
		for _, id := range ids {
			if done[id] {
				continue
			}
			ready := true
			for _, dep := range services[id].DependsOn {
				ready = ready && done[dep]
			}
			if ready {
				next = id
				break
			}
		}
		if next == "" {
			return GroupPlan{}, errors.New("cyclic group dependencies")
		}
		done[next] = true
		plan.Start = append(plan.Start, next)
	}
	for i := len(plan.Start) - 1; i >= 0; i-- {
		plan.Stop = append(plan.Stop, plan.Start[i])
	}
	return plan, nil
}
