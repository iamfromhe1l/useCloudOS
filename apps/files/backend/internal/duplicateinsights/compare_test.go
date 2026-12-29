package duplicateinsights_test

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"math"
	"reflect"
	"slices"
	"strings"
	"testing"

	di "usecloudos/apps/files/internal/duplicateinsights"
)

func file(path string, ino uint64, size int64) di.File {
	return di.File{Path: path, Dev: 42, Ino: ino, Nlink: 1, Size: size}
}

func observation(f di.File, content string) di.Observation {
	return di.Observation{File: f, SHA256: sha256.Sum256([]byte(content)), Stable: true}
}

func TestCompare(t *testing.T) {
	files := []di.File{
		file("B/чек.pdf", 2, 3), file("A/чек.pdf", 1, 3), file("different", 3, 3),
		file("empty", 4, 0), file("empty2", 5, 0), file("unique", 6, 7),
		file("large", 7, 6), file("z", 8, 6), file("x", 9, 6),
		file("small", 10, 1), file("second", 11, 1),
	}
	original := slices.Clone(files)
	p, err := di.Plan(files)
	want := []di.File{files[10], files[9], files[1], files[0], files[2], files[6], files[8], files[7]}
	if err != nil || p.Limited || !slices.Equal(p.Candidates, want) || !slices.Equal(original, files) {
		t.Fatal("unexpected selection", p, err)
	}
	var obs []di.Observation
	for _, f := range p.Candidates {
		data := strings.Repeat("a", int(f.Size))
		if f.Path == "different" {
			data = "bbb"
		}
		obs = append(obs, observation(f, data))
	}
	r, err := di.Compare(files, obs, true)
	expected := []di.Group{
		{Paths: []string{"large", "x", "z"}, Size: 6},
		{Paths: []string{"A/чек.pdf", "B/чек.pdf"}, Size: 3},
		{Paths: []string{"second", "small"}, Size: 1},
	}
	if err != nil || !r.Complete || r.Reason != "" || r.RepeatedBytes == nil || *r.RepeatedBytes != 16 || !reflect.DeepEqual(r.Groups, expected) {
		t.Fatal(r, err)
	}
	slices.Reverse(files)
	slices.Reverse(obs)
	again, err := di.Compare(files, obs, true)
	if err != nil || !reflect.DeepEqual(again, r) {
		t.Fatal("order-dependent result")
	}
}

func TestExcludeHardlinks(t *testing.T) {
	a, b, c := file("one", 1, 5), file("two", 1, 5), file("outside", 2, 5)
	a.Nlink, b.Nlink, c.Nlink = 2, 2, 2
	other := file("single", 3, 5)
	files := []di.File{a, b, c, other}
	p, err := di.Plan(files)
	if err != nil || len(p.Candidates) != 0 || p.Limited {
		t.Fatal(p, err)
	}
	r, err := di.Compare(files, nil, true)
	if err != nil || !r.Complete || r.RepeatedBytes == nil || *r.RepeatedBytes != 0 || len(r.Groups) != 0 {
		t.Fatal(r, err)
	}
	distinct := other
	distinct.Dev++
	distinct.Path = "independent"
	files = append(files, distinct)
	p, err = di.Plan(files)
	if err != nil || !slices.Equal(p.Candidates, []di.File{distinct, other}) {
		t.Fatal(p, err)
	}
	// An alias cannot be smuggled back into the comparison.
	reject(t, files, []di.Observation{observation(a, "hello")}, false, di.ErrInvalid)
	b.Size++
	reject(t, []di.File{a, b}, nil, false, di.ErrChanged)
	b.Size--
	b.Nlink++
	reject(t, []di.File{a, b}, nil, false, di.ErrChanged)
}

func reject(t *testing.T, files []di.File, obs []di.Observation, complete bool, want error) {
	t.Helper()
	r, err := di.Compare(files, obs, complete)
	if err != want || !reflect.DeepEqual(r, di.Result{}) {
		t.Fatalf("expected %v with no output, got %v %+v", want, err, r)
	}
}

func TestInvalidInventory(t *testing.T) {
	for _, path := range []string{"", ".", "..", "a/../b", "/x", "a//b", "a/./b", "a/", "a/.upload-test", "a\\b", "a%2fb", "a\x00", "\xff", "a\n", strings.Repeat("x", 256)} {
		reject(t, []di.File{file(path, 1, 1)}, nil, false, di.ErrInvalid)
	}
	a := file("a", 1, 1)
	for _, bad := range []di.File{file("a", 0, 1), file("a", 1, -1), {Path: "a", Ino: 1, Nlink: 1}, {Path: "a", Ino: 1, Dev: 1}} {
		reject(t, []di.File{bad}, nil, true, di.ErrInvalid)
	}
	reject(t, []di.File{a, file("a", 2, 1)}, nil, true, di.ErrInvalid)
	reject(t, []di.File{a, file("b", 1, 1)}, nil, false, di.ErrChanged)
	reject(t, []di.File{file("a/b/c", 2, 1), a}, nil, true, di.ErrChanged)
	reject(t, []di.File{file(strings.Repeat("a/", di.MaxDepth+1)+"a", 1, 1)}, nil, true, di.ErrLimit)
	if _, err := di.Plan([]di.File{file(strings.Repeat("a/", di.MaxDepth)+"a", 1, 1)}); err != nil {
		t.Fatal(err)
	}
}

func TestObservationBinding(t *testing.T) {
	a, b := file("a", 1, 3), file("b", 2, 3)
	fs := []di.File{a, b}
	first, second := observation(a, "xyz"), observation(b, "xyz")
	reject(t, fs, []di.Observation{first}, true, di.ErrInvalid)
	reject(t, fs, []di.Observation{first, first}, true, di.ErrInvalid)
	reject(t, fs, []di.Observation{first, {File: b, Stable: true}}, false, di.ErrInvalid)
	reject(t, fs, []di.Observation{first, observation(file("other", 2, 3), "xyz")}, true, di.ErrInvalid)
	for _, change := range []func(*di.Observation){
		func(o *di.Observation) { o.Stable = false },
		func(o *di.Observation) { o.File.Dev++ },
		func(o *di.Observation) { o.File.Ino++ },
		func(o *di.Observation) { o.File.Size++ },
		func(o *di.Observation) { o.File.Nlink++ },
	} {
		bad := second
		change(&bad)
		reject(t, fs, []di.Observation{first, bad}, false, di.ErrChanged)
	}
	r, err := di.Compare(append(fs, file("c", 3, 3)), []di.Observation{second, first}, false)
	if err != nil || r.Complete || r.Reason != "incomplete" || r.RepeatedBytes != nil || len(r.Groups) != 1 {
		t.Fatal(r, err)
	}
	out, err := json.Marshal(r)
	if err != nil || string(out) != `{"complete":false,"reason":"incomplete","groups":[{"paths":["a","b"],"size":3}]}` {
		t.Fatal("unexpected public fields")
	}
	raw, err := json.Marshal(first)
	if err != nil || string(raw) != "{}" || fmt.Sprintf("%+v %#v", first, first) != "[private observation] [private observation]" {
		t.Fatal("observation exposed")
	}
}

func TestHashBudget(t *testing.T) {
	for _, size := range []int64{di.MaxHashBytes/2 + 1, math.MaxInt64} {
		fs := []di.File{file("a", 1, size), file("b", 2, size), file("x", 3, 1), file("y", 4, 1)}
		p, err := di.Plan(fs)
		if err != nil || !p.Limited || !slices.Equal(p.Candidates, fs[2:]) {
			t.Fatal(p, err)
		}
		r, err := di.Compare(fs, []di.Observation{observation(fs[2], "a"), observation(fs[3], "a")}, true)
		if err != nil || r.Complete || r.Reason != "hash_limit" || r.RepeatedBytes != nil || len(r.Groups) != 1 {
			t.Fatal(r, err)
		}
	}
	fs := []di.File{file("a", 1, di.MaxHashBytes/2), file("b", 2, di.MaxHashBytes/2)}
	p, err := di.Plan(fs)
	if err != nil || p.Limited || len(p.Candidates) != 2 {
		t.Fatal(p, err)
	}
	fs = append(fs, file("x", 3, 1), file("y", 4, 1))
	p, err = di.Plan(fs)
	if err != nil || !p.Limited || !slices.Equal(p.Candidates, fs[2:]) {
		t.Fatal(p, err)
	}
}

func TestCountsAndPathBudget(t *testing.T) {
	var fs []di.File
	var obs []di.Observation
	for i := 0; i < di.MaxFiles; i++ {
		f := file(fmt.Sprintf("f%04d", i), uint64(i+1), 3)
		fs = append(fs, f)
		obs = append(obs, observation(f, fmt.Sprintf("%03d", i/2)))
	}
	for _, n := range []int{0, 2 * di.MaxGroups, di.MaxFiles} {
		r, err := di.Compare(fs[:n], obs[:n], true)
		if err != nil || len(r.Groups) != min(n/2, di.MaxGroups) {
			t.Fatal(err)
		}
		if n > di.MaxGroups*2 {
			if r.Complete || r.Reason != "group_limit" || r.RepeatedBytes != nil || r.Groups[0].Paths[0] != "f0000" || r.Groups[di.MaxGroups-1].Paths[0] != "f0098" {
				t.Fatal("incorrect truncation")
			}
		} else if !r.Complete || r.RepeatedBytes == nil || *r.RepeatedBytes != 3*int64(n/2) {
			t.Fatal(r)
		}
	}
	reject(t, append(fs, di.File{}), nil, true, di.ErrLimit)
	reject(t, nil, append(obs, di.Observation{}), false, di.ErrLimit)
	long := strings.Repeat(strings.Repeat("x", 255)+"/", 15) + strings.Repeat("a", 250) + "/"
	for i := range fs[:512] {
		fs[i].Path = long + fs[i].Path
	}
	if len(fs[0].Path) != 4096 {
		t.Fatal("bad fixture")
	}
	if _, err := di.Plan(fs[:512]); err != nil {
		t.Fatal(err)
	}
	reject(t, fs[:513], nil, true, di.ErrLimit)
}

func FuzzCompare(f *testing.F) {
	f.Add("a", int64(3), uint64(1), true)
	f.Add("dir/file", int64(math.MaxInt64), uint64(1), false)
	f.Add("../x", int64(-1), uint64(0), false)
	f.Fuzz(func(t *testing.T, name string, size int64, links uint64, complete bool) {
		a, b := file(name, 1, size), file("b", 2, size)
		a.Nlink = links
		fs := []di.File{a, b}
		p, err := di.Plan(fs)
		if err != nil {
			return
		}
		var obs []di.Observation
		var budget int64 = di.MaxHashBytes
		for _, c := range p.Candidates {
			if c.Size <= 0 || c.Size > budget || c.Nlink != 1 {
				t.Fatal("unsafe selection")
			}
			budget -= c.Size
			obs = append(obs, observation(c, "synthetic"))
		}
		r, err := di.Compare(fs, obs, complete)
		if err != nil || r.Complete != (complete && !p.Limited) || r.Complete != (r.RepeatedBytes != nil) {
			t.Fatal("unexpected completeness")
		}
		if r.RepeatedBytes != nil && (*r.RepeatedBytes < 0 || *r.RepeatedBytes > di.MaxHashBytes) {
			t.Fatal("bad total")
		}
	})
}

// Deliberately inject the same opaque fingerprint across different sizes.
// This tests the comparison key, not SHA-256 collision resistance.
func TestSizeIsPartOfGroupKey(t *testing.T) {
	files := []di.File{file("a", 1, 3), file("b", 2, 3), file("c", 3, 4), file("d", 4, 4)}
	var obs []di.Observation
	for _, f := range files {
		obs = append(obs, observation(f, "same"))
	}
	r, err := di.Compare(files, obs, true)
	want := []di.Group{{Size: 4, Paths: []string{"c", "d"}}, {Size: 3, Paths: []string{"a", "b"}}}
	if err != nil || !reflect.DeepEqual(r.Groups, want) || r.RepeatedBytes == nil || *r.RepeatedBytes != 7 {
		t.Fatal(r, err)
	}
}
