package upstreamlock

import (
	"bytes"
	"reflect"
	"testing"
)

func TestSyncthingHistory(t *testing.T) {
	m, err := SyncthingSnapshot()
	if err != ErrDigestOnly {
		t.Fatal(err)
	}
	r, err := HistoricalSyncthingReview(m)
	if err != ErrDigestOnly || r.StatementBytes != 22237 || r.Materials != "incomplete" || r.PublisherSignature != "not-verified" || r.Provenance != "unproven" || r.ExtractDigest != "sha256:5532991dabe68c60c5668fa3f51094ec3e0fd5dcda75b9c4a1bf2fff4cad2889" {
		t.Fatal("unexpected historical projection")
	}
	if _, err := ReviewSyncthingStatement(statementFields); err != badStatement {
		t.Fatal("extract accepted as original")
	}
	for i := 0; i < reflect.TypeOf(m).NumField(); i++ {
		c := m
		reflect.ValueOf(&c).Elem().Field(i).SetString("foreign")
		if got, e := HistoricalSyncthingReview(c); e != badStatement || got != (SyncthingHistory{}) {
			t.Fatal("unbound field", i)
		}
	}
	for _, b := range [][]byte{nil, []byte("{}"), append(bytes.Clone(statementFields), ' '), bytes.Replace(statementFields, []byte("false"), []byte("true "), 1), make([]byte, statementSize+1)} {
		if got, e := historicalSyncthing(m, 22237, b); e != badStatement || got != (SyncthingHistory{}) {
			t.Fatal("unreviewed extract")
		}
	}
	for _, n := range []int{0, 22236, 22238} {
		if _, e := historicalSyncthing(m, n, statementFields); e != badStatement {
			t.Fatal("wrong original size")
		}
	}
}
