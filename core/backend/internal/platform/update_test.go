package platform

import (
	"errors"
	"strings"
	"testing"

	"usecloudos/backend/internal/appmanager"
)

func TestUpdateResponseDoesNotExposeInternalErrors(t *testing.T) {
	for _, tc := range []struct {
		err          error
		result, code string
	}{
		{nil, "success", ""},
		{appmanager.ErrUpdateRejected, "rejected", "UPDATE_REJECTED"},
		{appmanager.ErrUpdateRolledBack, "rolled_back", "UPDATE_ROLLED_BACK"},
		{appmanager.ErrUpdateRecoveryRequired, "recovery_required", "UPDATE_RECOVERY_REQUIRED"},
	} {
		err := tc.err
		if err != nil {
			err = errors.Join(err, errors.New("private test marker"))
		}
		result, code, message := updateResponse(err)
		if result != tc.result || code != tc.code || strings.Contains(message, "private test marker") {
			t.Fatalf("invalid response: %s %s %s", result, code, message)
		}
	}
}
