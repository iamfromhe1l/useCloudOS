package gateway

import (
	"net/http/httptest"
	"strings"
	"testing"
)

const folderPlanURL = "/api/apps/backup/restore?plan=default&source=docs&snapshot=snap&revision=" + compareRevision + "&folderPlan=1&folder=top&target=Recovered%2Fcopy&file=.&pick=."
const folderPlanJSON = `{"plan":"default","source":"docs","snapshot":"snap","revision":"` + compareRevision + `","folder":"top","target":"Recovered/copy","complete":true,"files":1,"directories":1,"bytes":5}`

func TestFolderPlanContract(t *testing.T) {
	valid := func(url string) bool {
		r := httptest.NewRequest("GET", url, nil)
		return validFolderPlan(r, r.URL.Query())
	}
	if !valid(folderPlanURL) {
		t.Fatal("valid request")
	}
	for _, pair := range [][2]string{{"folderPlan", "FolderPlan"}, {"folderPlan", "%66olderPlan"}, {"folder=top", "folder=."}, {"target=Recovered", "target=.hidden"}, {"target=Recovered", "target=.."}, {"pick=.", "pick=path"}, {"file=.", "file=path"}, {"folderPlan=1", "folderPlan=0"}, {"target=Recovered", "target=Recovered%2F.upload-temp"}, {"target=Recovered", "target=%00"}, {compareRevision, strings.ToUpper(compareRevision)}} {
		if valid(strings.Replace(folderPlanURL, pair[0], pair[1], 1)) {
			t.Error(pair)
		}
	}
	q := httptest.NewRequest("GET", folderPlanURL, nil).URL.Query()
	accept := func(s string) bool { return validFolderReport([]byte(s), q) }
	if !accept(folderPlanJSON) {
		t.Fatal("valid body")
	}
	for _, p := range [][2]string{{"Recovered", "other"}, {"top", "other"}, {"true", "false"}, {`"bytes":5`, `"bytes":5,"bytes":5`}, {`"bytes":5`, `"bytes":5,"secret":0`}, {`"files":1`, `"files":0`}, {`"directories":1`, `"directories":0`}, {`"files":1`, `"files":256`}, {":5}", ":8388609}"}, {":5}", ":-1}"}} {
		if accept(strings.Replace(folderPlanJSON, p[0], p[1], 1)) {
			t.Error(p)
		}
	}
}
