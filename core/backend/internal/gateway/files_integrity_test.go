package gateway

import (
	"net/http/httptest"
	"strings"
	"testing"
)

const integrityURL = FilesIntegrityPath + "?path=Photos%2Fa.jpg&size=42&modifiedAt=2026-01-01T00%3A00%3A00Z&hidden=0"
const syntheticDigest = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
const publicDigest = `{"sha256":"` + syntheticDigest + `"}`
const privateDigest = `{"selection":"hidden=0\u0026modifiedAt=2026-01-01T00%3A00%3A00Z\u0026path=Photos%2Fa.jpg\u0026size=42","sha256":"` + syntheticDigest + `"}`

func TestIntegrityContract(t *testing.T) {
	r := httptest.NewRequest("GET", integrityURL, nil)
	q := r.URL.Query()
	if !validIntegrityRequest(r) || string(integrityBody([]byte(privateDigest), q)) != publicDigest {
		t.Fatal("valid selection rejected")
	}
	for _, pair := range [][2]string{{"Photos", ".."}, {"Photos", ".hidden"}, {"Photos", ".upload-x"}, {"path", "%70ath"}, {"42", "042"}, {"42", "-1"}, {"42", "9007199254740992"}, {"hidden=0", "hidden=2"}, {"hidden=0", "size=42"}, {"hidden=0", "hidden=0&expected=x"}, {"00Z", "00.0Z"}, {"/integrity", "/%69ntegrity"}} {
		raw := strings.Replace(integrityURL, pair[0], pair[1], 1)
		if validIntegrityRequest(httptest.NewRequest("GET", raw, nil)) {
			t.Fatal(raw)
		}
	}
	for _, name := range []string{"If-Match", "Range", "Trailer", "Upgrade", "Expect"} {
		r := httptest.NewRequest("GET", integrityURL, nil)
		r.Header.Add(name, "")
		if validIntegrityRequest(r) {
			t.Fatal(name)
		}
	}
	for _, bad := range []string{publicDigest, privateDigest + " ", strings.Replace(privateDigest, "42", "43", 1), strings.Replace(privateDigest, "{", `{"sha256":"x",`, 1), strings.Replace(privateDigest, "{", `{"content":"x",`, 1), strings.Replace(privateDigest, syntheticDigest, strings.ToUpper(syntheticDigest), 1)} {
		if integrityBody([]byte(bad), q) != nil {
			t.Fatal("unsafe body accepted")
		}
	}
}
