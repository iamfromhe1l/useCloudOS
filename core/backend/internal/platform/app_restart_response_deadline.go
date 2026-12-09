package platform

import (
	"net/http"
	"time"
)

// restartResponseDeadline gives slow application restarts time to return a response
// without changing the general server timeout.
const restartResponseDeadline = 45 * time.Second

// setAppRestartResponseDeadline extends the response write deadline for a
// restart action so the server WriteTimeout does not cut off the response.
// For any other action it is a no-op. Writers that do not support a custom
// deadline are ignored gracefully.
func setAppRestartResponseDeadline(w http.ResponseWriter, action string, now time.Time) {
	if action != "restart" {
		return
	}
	_ = http.NewResponseController(w).SetWriteDeadline(now.Add(restartResponseDeadline))
}
