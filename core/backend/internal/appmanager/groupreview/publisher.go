// Package groupreview connects offline group review to existing Manager
// dependencies. Production admission and the gateway do not import it.
package groupreview

import (
	"context"
	"errors"

	"usecloudos/backend/internal/appmanager"
	"usecloudos/backend/internal/apppackage"
	"usecloudos/backend/internal/registry"
)

// Publisher binds the archive digest and signature from the same successful
// verification. Only the platform may supply these inputs. The closure
// captures identity, never the result of a previous trust lookup.
func Publisher(ctx context.Context, manager *appmanager.Manager, digest string, signature apppackage.Signature) func(registry.Application) error {
	return func(row registry.Application) error {
		denied := errors.New("current publisher trust unavailable")
		if manager == nil || manager.ResolveTrust == nil || manager.KeyAllowed == nil || ctx.Err() != nil {
			return denied
		}
		if digest == "" || digest != row.Digest || signature.KeyID == "" || signature.KeyID != row.PublisherKey ||
			signature.PublisherName == "" || signature.PublisherName != row.PublisherName ||
			signature.Digest == "" || signature.Digest != row.ContentDigest || row.PublisherRevoked || row.Trust != "verified" {
			return denied
		}
		// KeyAllowed alone accepts missing keys. ResolveTrust compares the full
		// signed identity with publisher_keys. Start with empty trust every time.
		sig := signature
		pack := apppackage.Package{Digest: digest, Signature: &sig}
		if err := manager.ResolveTrust(ctx, &pack); err != nil || pack.Trust != "verified" ||
			!manager.KeyAllowed(ctx, signature.KeyID) || ctx.Err() != nil {
			return denied
		}
		return nil
	}
}
