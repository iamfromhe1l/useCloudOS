//go:build linux

package family

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

type confirmedFixtureKey struct{}

func TestConfirmedIdentityFamilyJourney(t *testing.T) {
	root := t.TempDir()
	metadata, docRoot := filepath.Join(root, "metadata"), filepath.Join(root, "documents")
	for _, dir := range []string{metadata, docRoot} {
		if err := os.Mkdir(dir, 0700); err != nil {
			t.Fatal(err)
		}
	}
	repository, err := OpenFileRepository(metadata)
	if err != nil {
		t.Fatal(err)
	}
	defer repository.Close()
	if err := repository.Initialize(); err != nil {
		t.Fatal(err)
	}
	catalog, err := New(repository, immutableMembers{})
	if err != nil {
		t.Fatal(err)
	}
	documents, err := OpenDocuments(catalog, docRoot, 1024)
	if err != nil {
		t.Fatal(err)
	}
	defer documents.Close()
	handler := documents.ConfirmedHandler(func(ctx context.Context) (ConfirmedIdentity, error) {
		identity, ok := ctx.Value(confirmedFixtureKey{}).(ConfirmedIdentity)
		if !ok {
			return ConfirmedIdentity{}, ErrUnavailable
		}
		return identity, nil
	})
	alex := ConfirmedMember{ID: "alex", Name: "Alex", Generation: "fictional-alex-1"}
	sam := ConfirmedMember{ID: "sam", Name: "Sam", Generation: "fictional-sam-1"}
	request := func(actor ConfirmedMember, members []ConfirmedMember, method, path, body string, status int) string {
		t.Helper()
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req = req.WithContext(context.WithValue(req.Context(), confirmedFixtureKey{}, ConfirmedIdentity{Actor: actor, Members: members}))
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != status {
			t.Fatalf("%s %s: %d want %d: %s", method, path, rec.Code, status, rec.Body.String())
		}
		return rec.Body.String()
	}
	members := []ConfirmedMember{alex, sam}
	var folder FolderView
	if err := json.Unmarshal([]byte(request(alex, members, "POST", "/family/folders", `{"name":"Household notes"}`, 201)), &folder); err != nil {
		t.Fatal(err)
	}
	query := "?folder=" + folder.ID
	request(alex, members, "PUT", "/family/content"+query+"&path=note.txt", "fictional note", 204)
	request(alex, members, "PUT", "/family/grants"+query, `{"member":"sam","access":"view"}`, 204)
	if got := request(sam, members, "GET", "/family/content"+query+"&path=note.txt", "", 200); got != "fictional note" {
		t.Fatalf("read %s", got)
	}
	sam.Generation = "fictional-sam-2"
	members = []ConfirmedMember{alex, sam}
	var listing Listing
	if err := json.Unmarshal([]byte(request(sam, members, "GET", "/family/folders", "", 200)), &listing); err != nil || len(listing.SharedWithMe) != 0 {
		t.Fatalf("new membership listing %+v %v", listing, err)
	}
	request(alex, members, "PUT", "/family/grants"+query, `{"member":"sam","access":"edit"}`, 204)
	request(sam, members, "PUT", "/family/content"+query+"&path=another.txt", "fictional addition", 204)
	request(alex, members, "DELETE", "/family/grants"+query+"&member=sam", "", 204)
	if got := request(alex, []ConfirmedMember{alex}, "GET", "/family/content"+query+"&path=another.txt", "", 200); got != "fictional addition" {
		t.Fatalf("retained bytes %s", got)
	}
	// Exclusion and subsequent explicit enrollment end the original
	// ownership generation too. Retained bytes are not a promise of recovery.
	alex.Generation = "fictional-alex-2"
	if err := json.Unmarshal([]byte(request(alex, []ConfirmedMember{alex}, "GET", "/family/folders", "", 200)), &listing); err != nil || len(listing.MyFolders) != 0 {
		t.Fatalf("retired ownership listing %+v %v", listing, err)
	}
	if content, err := os.ReadFile(filepath.Join(docRoot, folder.ID, "note.txt")); err != nil || string(content) != "fictional note" {
		t.Fatalf("retired owner document not retained: %v", err)
	}
}
