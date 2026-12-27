package database

import (
	"strings"
	"testing"
	"time"
	"usecloudos/backend/internal/registry"
	"usecloudos/backend/internal/registrytest"
)

func TestInstallReceipt(t *testing.T) {
	ctx, url := isolatedPostgres(t)
	d, err := Open(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer d.Pool.Close()
	a := InstallAttempt{"owner", "incarnation", "example", strings.Repeat("a", 64), "12345678-1234-4abc-8abc-123456789abc"}
	reserved, err := d.ReserveInstall(ctx, a)
	if err != nil {
		t.Fatal(err)
	}
	check := func(key InstallAttempt, want bool) {
		t.Helper()
		got, err := d.InstallRegistered(ctx, key)
		if err != nil || got != want {
			t.Fatalf("registered=%v, err=%v", got, err)
		}
	}
	check(a, false)
	if _, err = d.ReserveInstall(ctx, a); err == nil {
		t.Fatal("duplicate accepted")
	}
	app := registry.Application{Manifest: registrytest.Manifest(), Status: "installed", Digest: strings.Repeat("b", 64), Trust: "unsigned", InstalledAt: time.Now(), UpdatedAt: time.Now()}
	if d.Save(reserved, app) == nil {
		t.Fatal("wrong digest committed")
	}
	if list, err := d.List(ctx); err != nil || len(list) != 0 {
		t.Fatal("partial transaction")
	}
	check(a, false)
	app.Digest = a.Digest
	if err = d.Save(reserved, app); err != nil {
		t.Fatal(err)
	}
	app.Status = "failed"
	if err = d.Save(reserved, app); err != nil {
		t.Fatal(err)
	}
	if err = d.Delete(ctx, a.AppID); err != nil {
		t.Fatal(err)
	}
	reopened, err := Open(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer reopened.Pool.Close()
	d = reopened
	check(a, true)
	other := a
	other.Actor = "different"
	check(other, false)
	other = a
	other.Subject = "new"
	check(other, false)
	other = a
	other.AppID = "different"
	check(other, false)
	other = a
	other.Attempt = "12345678-1234-4abc-8abc-123456789abf"
	check(other, false)
	other = a
	other.Digest = strings.Repeat("b", 64)
	check(other, false)
}
