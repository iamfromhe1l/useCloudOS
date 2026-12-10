package appruntime

import (
	"encoding/json"
	"errors"
	"io"
)

type ociImagePlatform struct {
	OS           string
	Architecture string
	Variant      string
}

const ociImagePlatformMaxBytes = 1 << 20

func readOCIImagePlatform(r io.Reader) (ociImagePlatform, error) {
	var p ociImagePlatform
	if r == nil {
		return p, errors.New("invalid image inspect input")
	}

	data, err := io.ReadAll(io.LimitReader(r, ociImagePlatformMaxBytes+1))
	if err != nil {
		return p, errors.New("failed to read image inspect data")
	}
	if len(data) > ociImagePlatformMaxBytes {
		return p, errors.New("image inspect data too large")
	}

	var doc map[string]json.RawMessage
	if err := json.Unmarshal(data, &doc); err != nil || doc == nil {
		return p, errors.New("invalid image inspect data")
	}
	os, ok := decodeOCIPlatformToken(doc["Os"])
	if !ok {
		return p, errors.New("invalid image OS")
	}
	arch, ok := decodeOCIPlatformToken(doc["Architecture"])
	if !ok {
		return p, errors.New("invalid image architecture")
	}
	var variant string
	if raw, present := doc["Variant"]; present {
		variant, ok = decodeOCIPlatformToken(raw)
		if !ok {
			return p, errors.New("invalid image variant")
		}
	}
	return ociImagePlatform{OS: os, Architecture: arch, Variant: variant}, nil
}

func decodeOCIPlatformToken(raw json.RawMessage) (string, bool) {
	var value string
	if err := json.Unmarshal(raw, &value); err != nil || !validOCIPlatformToken(value) {
		return "", false
	}
	return value, true
}

func validOCIPlatformToken(s string) bool {
	if len(s) == 0 || len(s) > 32 {
		return false
	}
	for i := 0; i < len(s); i++ {
		c := s[i]
		if (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_' {
			continue
		}
		return false
	}
	return true
}
