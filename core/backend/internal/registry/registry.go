package registry

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"time"
	"usecloudos/backend/internal/manifest"
)

var ErrNotFound = errors.New("application not installed")

type Application struct {
	Manifest             manifest.Manifest `json:"manifest"`
	Status               string            `json:"status"`
	Trust                string            `json:"trust"`
	Digest               string            `json:"digest"`
	InstallPath          string            `json:"-"`
	DataPath             string            `json:"-"`
	InstalledAt          time.Time         `json:"installedAt"`
	UpdatedAt            time.Time         `json:"updatedAt"`
	LastError            string            `json:"lastError,omitempty"`
	Grants               []string          `json:"grants"`
	PublisherKey         string            `json:"publisherKey,omitempty"`
	PublisherName        string            `json:"publisherName,omitempty"`
	PublisherRevoked     bool              `json:"publisherRevoked,omitempty"`
	PackageBytes         int64             `json:"packageBytes,omitempty"`
	ContentDigest        string            `json:"contentDigest,omitempty"`
	UpdateSnapshot       string            `json:"updateSnapshot,omitempty"`
	EffectivePermissions []string          `json:"effectivePermissions"`
}

// Snapshot binds consent to the reviewed package and its persisted revision.
func (a Application) Snapshot() string {
	sum := sha256.Sum256([]byte(a.Digest + "\n" + a.UpdatedAt.UTC().Format(time.RFC3339Nano)))
	return hex.EncodeToString(sum[:])
}

func (a Application) Has(permission string) bool {
	for _, p := range a.Grants {
		if p == permission {
			return true
		}
	}
	return false
}

type Repository interface {
	List(context.Context) ([]Application, error)
	Get(context.Context, string) (Application, error)
	Save(context.Context, Application) error
	Delete(context.Context, string) error
	Event(context.Context, string, string, string) error
}
