//go:build linux

package family

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"slices"
	"strings"
)

type gatewayIdentityKey struct{}

// GatewayHandler is only registered on the platform-owned private Files
// socket. Core supplies the confirmed snapshot after its normal app grant,
// trust and principal checks. No public endpoint consumes this envelope.
func (d *Documents) GatewayHandler() http.Handler {
	handler := d.ConfirmedHandler(func(ctx context.Context) (ConfirmedIdentity, error) {
		value, ok := ctx.Value(gatewayIdentityKey{}).(ConfirmedIdentity)
		if !ok {
			return ConfirmedIdentity{}, ErrUnavailable
		}
		return value, nil
	})
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if !slices.Contains(strings.Split(r.Header.Get("X-Usecloud-Permissions"), ","), "files.family") {
			fail(w, ErrDenied)
			return
		}
		encoded := r.Header.Get("X-Usecloud-Family-Identity")
		if len(encoded) == 0 || len(encoded) > base64.RawURLEncoding.EncodedLen(32<<10) {
			fail(w, ErrUnavailable)
			return
		}
		data, err := base64.RawURLEncoding.DecodeString(encoded)
		if err != nil {
			fail(w, ErrUnavailable)
			return
		}
		decoder := json.NewDecoder(bytes.NewReader(data))
		decoder.DisallowUnknownFields()
		var identity ConfirmedIdentity
		if decoder.Decode(&identity) != nil || decoder.Decode(new(any)) != io.EOF || identity.Actor.ID != r.Header.Get("X-Usecloud-User") {
			fail(w, ErrUnavailable)
			return
		}
		handler.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), gatewayIdentityKey{}, identity)))
	})
}
