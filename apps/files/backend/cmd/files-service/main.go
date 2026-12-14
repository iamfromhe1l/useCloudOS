//go:build linux

package main

import (
	"context"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"syscall"
	"time"
	"usecloudos/apps/files/internal/family"
	"usecloudos/apps/files/internal/files"
)

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))
	if err := runArgs(os.Args[1:]); err != nil {
		slog.Error("files-service stopped", "error", err)
		os.Exit(1)
	}
}

// The offline preparation path does not start the service or alter ownership.
func runArgs(args []string) error {
	if len(args) == 1 && args[0] == "--prepare-family" {
		return family.PrepareFresh(os.Getenv("USECLOUD_FAMILY_ROOT"))
	}
	if len(args) != 0 {
		return errors.New("unknown files-service arguments")
	}
	return run()
}

func run() error {
	root := os.Getenv("USECLOUD_STORAGE_ROOT")
	socket := os.Getenv("USECLOUD_APP_SOCKET")
	familyRoot := os.Getenv("USECLOUD_FAMILY_ROOT")
	if socket == "" || (root == "" && familyRoot == "") {
		return errors.New("platform storage root and Unix socket are required")
	}
	max := int64(2 << 30)
	if value := os.Getenv("USECLOUD_MAX_UPLOAD_BYTES"); value != "" {
		n, err := strconv.ParseInt(value, 10, 64)
		if err != nil || n < 1 || n > 10<<30 {
			return errors.New("invalid upload limit")
		}
		max = n
	}
	mux := http.NewServeMux()
	var service *files.Service
	if root != "" {
		var err error
		service, err = files.New(root, os.Getenv("USECLOUD_STORAGE_WRITE") == "1", max)
		if err != nil {
			return err
		}
		defer service.Close()
		mux.Handle("/", service.Handler())
	} else {
		mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(200) })
	}
	var familyHandler http.Handler
	if familyRoot != "" {
		// Open only an explicitly initialized independent root. Never
		// turn missing metadata into an empty catalog on normal startup.
		repository, err := family.OpenFileRepository(filepath.Join(familyRoot, "metadata"))
		if err == nil {
			defer repository.Close()
			catalog, err := family.New(repository, family.UnavailableMembers{})
			if err == nil {
				documents, err := family.OpenDocuments(catalog, filepath.Join(familyRoot, "documents"), max)
				if err == nil {
					defer documents.Close()
					familyHandler = documents.GatewayHandler()
				} else {
					slog.Warn("family storage unavailable")
				}
			} else {
				slog.Warn("family metadata unavailable")
			}
		} else {
			slog.Warn("family metadata unavailable")
		}
	}
	if familyHandler == nil {
		if service == nil {
			return errors.New("no configured storage contour is available")
		}
		familyHandler = http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Cache-Control", "no-store")
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(503)
			_, _ = w.Write([]byte(`{"error":{"code":"FAMILY_UNAVAILABLE","message":"Family storage unavailable"}}`))
		})
	}
	mux.Handle("/family/", familyHandler)
	if active, err := net.DialTimeout("unix", socket, time.Second); err == nil {
		active.Close()
		return errors.New("socket already active")
	}
	if err := os.Remove(socket); err != nil && !os.IsNotExist(err) {
		return err
	}
	listener, err := net.Listen("unix", socket)
	if err != nil {
		return err
	}
	defer os.Remove(socket)
	if err = os.Chmod(socket, 0660); err != nil {
		return err
	}
	ctx, cancel := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer cancel()
	server := &http.Server{Handler: mux, ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 60 * time.Second, BaseContext: func(net.Listener) context.Context { return ctx }}
	done := make(chan error, 1)
	go func() { done <- server.Serve(listener) }()
	slog.Info("files-service ready", "transport", "unix", "shared_enabled", service != nil)
	select {
	case err := <-done:
		if !errors.Is(err, http.ErrServerClosed) {
			return err
		}
	case <-ctx.Done():
		shutdown, stop := context.WithTimeout(context.Background(), 10*time.Second)
		defer stop()
		return server.Shutdown(shutdown)
	}
	return nil
}
