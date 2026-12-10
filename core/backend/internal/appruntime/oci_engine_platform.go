package appruntime

import (
	"encoding/json"
	"errors"
	"io"
)

const ociEnginePlatformMaxBytes = 64 << 10

// readOCIEnginePlatform decodes only the OS and architecture fields from a
// Docker Engine GET /version response. The Engine version endpoint does not
// establish a host variant, so Variant is always left empty and is never
// inferred from the architecture.
func readOCIEnginePlatform(r io.Reader) (ociImagePlatform, error) {
	var p ociImagePlatform
	if r == nil {
		return p, errors.New("invalid engine version input")
	}

	data, err := io.ReadAll(io.LimitReader(r, ociEnginePlatformMaxBytes+1))
	if err != nil {
		return p, errors.New("failed to read engine version data")
	}
	if len(data) > ociEnginePlatformMaxBytes {
		return p, errors.New("engine version data too large")
	}

	var doc map[string]json.RawMessage
	if err := json.Unmarshal(data, &doc); err != nil || doc == nil {
		return p, errors.New("invalid engine version data")
	}
	os, ok := decodeOCIPlatformToken(doc["Os"])
	if !ok {
		return p, errors.New("invalid engine OS")
	}
	arch, ok := decodeOCIPlatformToken(doc["Arch"])
	if !ok {
		return p, errors.New("invalid engine architecture")
	}
	return ociImagePlatform{OS: os, Architecture: arch}, nil
}
