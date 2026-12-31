//go:build linux

package family

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

type fixtureIdentityKey struct{}

func familyHandlerFixture(t *testing.T) (http.Handler, *fixtureMembers, string) {
	t.Helper()
	root := t.TempDir()
	metadata := filepath.Join(root, "metadata")
	documentRoot := filepath.Join(root, "documents")
	for _, directory := range []string{metadata, documentRoot} {
		if err := os.Mkdir(directory, 0700); err != nil {
			t.Fatal(err)
		}
	}
	repository, err := OpenFileRepository(metadata)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { repository.Close() })
	if err := repository.Initialize(); err != nil {
		t.Fatal(err)
	}
	members := &fixtureMembers{eligible: map[string]bool{"alex": true, "sam": true, "lea": true}}
	catalog, err := New(repository, members)
	if err != nil {
		t.Fatal(err)
	}
	documents, err := OpenDocuments(catalog, documentRoot, 1024)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { documents.Close() })
	handler := documents.Handler(func(ctx context.Context) (string, error) {
		actor, _ := ctx.Value(fixtureIdentityKey{}).(string)
		return actor, nil
	}, func(context.Context) ([]MemberView, error) {
		return []MemberView{{ID: "alex", Name: "Alex"}, {ID: "sam", Name: "Sam"}}, nil
	})
	return handler, members, documentRoot
}

func familyRequest(t *testing.T) (func(string, string, string, string, int) *httptest.ResponseRecorder, *fixtureMembers, string) {
	t.Helper()
	handler, members, documentRoot := familyHandlerFixture(t)
	request := func(actor, method, path, body string, status int) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req = req.WithContext(context.WithValue(req.Context(), fixtureIdentityKey{}, actor))
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != status {
			t.Fatalf("%s %s: got %d want %d: %s", method, path, rec.Code, status, rec.Body.String())
		}
		return rec
	}
	return request, members, documentRoot
}

func TestFamilyHTTPOrdinaryJourney(t *testing.T) {
	request, members, _ := familyRequest(t)
	created := request("alex", "POST", "/family/folders", `{"name":"Family photos"}`, 201)
	var folder FolderView
	if err := json.Unmarshal(created.Body.Bytes(), &folder); err != nil || !folder.Owned {
		t.Fatalf("created folder %+v %v", folder, err)
	}
	query := "?folder=" + folder.ID
	request("alex", "PUT", "/family/content"+query+"&path=note.txt", "synthetic note", 204)
	if got := request("alex", "GET", "/family/members", "", 200).Body.String(); !strings.Contains(got, `"id":"sam"`) {
		t.Fatalf("member list %s", got)
	}
	request("alex", "PUT", "/family/grants"+query, `{"member":"sam","access":"view"}`, 204)
	if got := request("sam", "GET", "/family/content"+query+"&path=note.txt", "", 200).Body.String(); got != "synthetic note" {
		t.Fatalf("read %q", got)
	}
	request("alex", "PUT", "/family/grants"+query, `{"member":"sam","access":"edit"}`, 204)
	request("sam", "POST", "/family/directories"+query, `{"path":"Photos"}`, 204)
	request("sam", "PUT", "/family/content"+query+"&path=Photos/caption.txt", "fictional caption", 204)
	if got := request("alex", "GET", "/family/entries"+query+"&path=Photos", "", 200).Body.String(); !strings.Contains(got, `"path":"Photos/caption.txt"`) {
		t.Fatalf("entries %s", got)
	}
	members.generations = map[string]string{"sam": "fixture-generation-2"}
	if got := request("alex", "GET", "/family/grants"+query, "", 200).Body.String(); !strings.Contains(got, `"active":false`) {
		t.Fatalf("retained grant %s", got)
	}
	request("alex", "PUT", "/family/grants"+query, `{"member":"sam","access":"view"}`, 204)
	if got := request("sam", "GET", "/family/content"+query+"&path=Photos/caption.txt", "", 200).Body.String(); got != "fictional caption" {
		t.Fatalf("renewed read %q", got)
	}
	request("alex", "DELETE", "/family/grants"+query+"&member=sam", "", 204)
	var listing Listing
	if err := json.Unmarshal(request("sam", "GET", "/family/folders", "", 200).Body.Bytes(), &listing); err != nil || len(listing.SharedWithMe) != 0 {
		t.Fatalf("revoked listing %+v %v", listing, err)
	}
}
