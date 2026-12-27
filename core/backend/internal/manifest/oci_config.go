package manifest

import (
	"errors"
	"regexp"
	"slices"
	"sort"

	"go.yaml.in/yaml/v3"
)

// Shared with the offline group reviewer. This is a lexical restriction,
// not registry resolution, platform compatibility or publisher trust.
var namedPin = regexp.MustCompile(`^[a-z0-9]+(?:[._-][a-z0-9]+)*(?:/[a-z0-9]+(?:[._-][a-z0-9]+)*)*@sha256:[a-f0-9]{64}$`)

func NamedImagePin(image string) bool { return len(image) <= 512 && namedPin.MatchString(image) }

// OCIConfig contains public package metadata only. The closed vocabulary
// deliberately excludes credentials, host lookups and arbitrary process knobs.
type OCIConfig struct {
	Env        map[string]string `json:"env,omitempty" yaml:"env,omitempty"`
	DataTarget string            `json:"dataTarget,omitempty" yaml:"dataTarget,omitempty"`
}

var literals = map[string][]string{
	"LANG":      {"C", "C.UTF-8", "en_US.UTF-8"},
	"LOG_LEVEL": {"error", "warn", "info"},
	"TZ":        {"UTC", "Etc/UTC"},
}
var badConfig = errors.New("invalid restricted OCI configuration")

func (m Manifest) ValidateOCIConfig() error {
	c := m.Runtime.Config
	if c == nil {
		return nil
	}
	if slices.Contains(m.Permissions, "network.lan") || slices.Contains(m.Permissions, "network.internet") {
		return badConfig
	}
	if m.Runtime.Type != "container" || !NamedImagePin(m.Runtime.Image) || len(c.Env) == 0 && c.DataTarget == "" {
		return badConfig
	}
	if c.DataTarget != "" && (!slices.Contains(m.Permissions, "storage.app-data") || !slices.Contains([]string{"/data", "/config", "/app/data", "/var/lib/app"}, c.DataTarget)) {
		return badConfig
	}
	if c.Env != nil && len(c.Env) == 0 {
		return badConfig
	}
	for key, value := range c.Env {
		if !slices.Contains(literals[key], value) {
			return badConfig
		}
	}
	return nil
}
func (c *OCIConfig) Environment() []string {
	var env []string
	for k, v := range c.Env {
		env = append(env, k+"="+v)
	}
	sort.Strings(env)
	return env
}

// YAML's struct decoder accepts null for pointers and coerces scalar types.
// Check explicit optional values before they can turn into legacy defaults.
func checkConfigNode(n *yaml.Node) error {
	if n.Kind != yaml.MappingNode || len(n.Content) == 0 {
		return badConfig
	}
	for i := 0; i < len(n.Content); i += 2 {
		value := n.Content[i+1]
		switch n.Content[i].Value {
		case "dataTarget":
			if value.Kind != yaml.ScalarNode || value.ShortTag() != "!!str" || value.Value == "" {
				return badConfig
			}
		case "env":
			if value.Kind != yaml.MappingNode || len(value.Content) == 0 || len(value.Content) > 2*len(literals) {
				return badConfig
			}
			for _, v := range value.Content {
				if v.Kind != yaml.ScalarNode || v.ShortTag() != "!!str" {
					return badConfig
				}
			}
		default:
			return badConfig
		}
	}
	return nil
}
func checkRuntimeNode(n *yaml.Node) error {
	if n.Kind == yaml.MappingNode {
		for i := 0; i < len(n.Content); i += 2 {
			if n.Content[i].Value == "config" {
				if err := checkConfigNode(n.Content[i+1]); err != nil {
					return err
				}
			}
		}
	}
	for _, child := range n.Content {
		if err := checkRuntimeNode(child); err != nil {
			return err
		}
	}
	return nil
}
