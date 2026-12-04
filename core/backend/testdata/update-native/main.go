// This program is built only for the disposable native update acceptance test.
package main

import (
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
)

var version string
var unhealthy string

func main() {
	socket, data := os.Getenv("USECLOUD_APP_SOCKET"), os.Getenv("USECLOUD_APP_DATA")
	if socket == "" || data == "" || version == "" {
		log.Fatal("test fixture configuration missing")
	}
	proof := filepath.Join(data, "update-fixture.txt")
	if version == "1.0.0" {
		file, err := os.OpenFile(proof, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		switch {
		case err == nil:
			_, err = file.WriteString("synthetic update data")
			if closeErr := file.Close(); closeErr != nil || err != nil {
				log.Fatal("test fixture could not save data")
			}
		case !os.IsExist(err):
			log.Fatal("test fixture could not create data")
		}
	}
	listener, err := net.Listen("unix", socket)
	if err != nil {
		log.Fatal("test fixture could not bind socket")
	}
	if os.Chmod(socket, 0660) != nil {
		log.Fatal("test fixture could not set socket mode")
	}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		if unhealthy == "true" {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		w.WriteHeader(http.StatusOK)
	})
	mux.HandleFunc("GET /proof", func(w http.ResponseWriter, _ *http.Request) {
		content, err := os.ReadFile(proof)
		if err != nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		w.Header().Set("X-Fixture-Version", version)
		_, _ = w.Write(content)
	})
	if http.Serve(listener, mux) != nil {
		log.Fatal("test fixture server stopped")
	}
}
