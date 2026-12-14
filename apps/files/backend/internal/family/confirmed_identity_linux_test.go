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
	alex := ConfirmedMember{ID: "alex", Subject: "alex", Name: "Alex", Generation: "fictional-alex-1"}
	sam := ConfirmedMember{ID: "sam", Subject: "sam", Name: "Sam", Generation: "fictional-sam-1"}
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
	// Create incoming and outgoing shares in the original owner epoch.
	lee := ConfirmedMember{ID: "lee", Subject: "lee", Name: "Lee", Generation: "fictional-lee-1"}
	members = []ConfirmedMember{alex, sam, lee}
	request(alex, members, "PUT", "/family/grants"+query, `{"member":"sam","access":"view"}`, 204)
	request(alex, members, "PUT", "/family/grants"+query, `{"member":"lee","access":"view"}`, 204)
	var samFolder FolderView
	if err := json.Unmarshal([]byte(request(sam, members, "POST", "/family/folders", `{"name":"Sam notes"}`, 201)), &samFolder); err != nil {
		t.Fatal(err)
	}
	request(sam, members, "PUT", "/family/grants?folder="+samFolder.ID, `{"member":"alex","access":"view"}`, 204)
	// Exclusion makes the old owner's grants unavailable. Explicit
	// enrollment of the same subject restores only their own data.
	request(alex, []ConfirmedMember{sam, lee}, "GET", "/family/folders", "", 503)
	alex.Generation = "fictional-alex-2"
	members = []ConfirmedMember{alex, sam, lee}
	if err := json.Unmarshal([]byte(request(alex, members, "GET", "/family/folders", "", 200)), &listing); err != nil || len(listing.MyFolders) != 1 || listing.MyFolders[0].ID != folder.ID || len(listing.SharedWithMe) != 0 {
		t.Fatalf("re-enrolled ownership listing %+v %v", listing, err)
	}
	if got := request(alex, members, "GET", "/family/content"+query+"&path=note.txt", "", 200); got != "fictional note" {
		t.Fatalf("restored own bytes %s", got)
	}
	for _, recipient := range []ConfirmedMember{sam, lee} {
		if err := json.Unmarshal([]byte(request(recipient, members, "GET", "/family/folders", "", 200)), &listing); err != nil || len(listing.SharedWithMe) != 0 {
			t.Fatalf("retired outgoing grant %+v %v", listing, err)
		}
	}
	if got := request(alex, members, "GET", "/family/grants"+query, "", 200); strings.Contains(got, `"active":true`) {
		t.Fatalf("retired grant shown active %s", got)
	}
	request(alex, members, "PUT", "/family/grants"+query, `{"member":"sam","access":"view"}`, 204)
	if got := request(sam, members, "GET", "/family/content"+query+"&path=note.txt", "", 200); got != "fictional note" {
		t.Fatalf("explicitly renewed share %s", got)
	}
	if err := json.Unmarshal([]byte(request(lee, members, "GET", "/family/folders", "", 200)), &listing); err != nil || len(listing.SharedWithMe) != 0 {
		t.Fatalf("unrenewed share %+v %v", listing, err)
	}
	// A new account with the same login ID is a different subject.
	replacement := ConfirmedMember{ID: "alex", Subject: "alex-new-account", Name: "Alex", Generation: "fictional-replacement-1"}
	members = []ConfirmedMember{replacement, sam, lee}
	if err := json.Unmarshal([]byte(request(replacement, members, "GET", "/family/folders", "", 200)), &listing); err != nil || len(listing.MyFolders) != 0 || len(listing.SharedWithMe) != 0 {
		t.Fatalf("new account listing %+v %v", listing, err)
	}
	if content, err := os.ReadFile(filepath.Join(docRoot, folder.ID, "note.txt")); err != nil || string(content) != "fictional note" {
		t.Fatalf("retired owner document not retained: %v", err)
	}
}
