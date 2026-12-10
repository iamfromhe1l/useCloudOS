package appruntime

import "testing"

func TestCompareOCIPlatform(t *testing.T) {
	amd := ociImagePlatform{OS: "linux", Architecture: "amd64"}
	arm := ociImagePlatform{OS: "linux", Architecture: "arm"}
	arm7 := ociImagePlatform{OS: "linux", Architecture: "arm", Variant: "v7"}
	arm6 := ociImagePlatform{OS: "linux", Architecture: "arm", Variant: "v6"}
	for _, tt := range []struct {
		name        string
		host, image ociImagePlatform
		want        ociPlatformMatch
	}{
		{"same OS/architecture", amd, amd, ociPlatformCompatible},
		{"different architecture", amd, arm, ociPlatformIncompatible},
		{"different OS", amd, ociImagePlatform{OS: "windows", Architecture: "amd64"}, ociPlatformIncompatible},
		{"same variant", arm7, arm7, ociPlatformCompatible},
		{"different variant", arm7, arm6, ociPlatformIncompatible},
		{"missing host variant", arm, arm7, ociPlatformUnknown},
		{"missing image variant", arm7, arm, ociPlatformUnknown},
		{"missing host metadata", ociImagePlatform{}, amd, ociPlatformUnknown},
		{"invalid image architecture", amd, ociImagePlatform{OS: "linux", Architecture: " ARM "}, ociPlatformUnknown},
		{"invalid host variant", ociImagePlatform{OS: "linux", Architecture: "arm", Variant: "v 7"}, arm7, ociPlatformUnknown},
		{"invalid image variant", arm7, ociImagePlatform{OS: "linux", Architecture: "arm", Variant: "V7"}, ociPlatformUnknown},
	} {
		t.Run(tt.name, func(t *testing.T) {
			if got := compareOCIPlatform(tt.host, tt.image); got != tt.want {
				t.Errorf("got %q; want %q", got, tt.want)
			}
		})
	}
}
