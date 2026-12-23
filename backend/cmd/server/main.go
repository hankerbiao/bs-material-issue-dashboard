package main

import (
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"bs-issue-portal/internal/auth"
	"bs-issue-portal/internal/db"
	"bs-issue-portal/internal/handlers"
)

func main() {
	host := os.Getenv("HOST")
	if host == "" {
		host = "0.0.0.0"
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	dbPath := os.Getenv("DB_PATH")
	if dbPath == "" {
		dbPath = "data/portal.db"
	}

	auth.InitSecret()
	conn, err := db.Init(dbPath)
	if err != nil {
		log.Fatalf("init db failed: %v", err)
	}
	defer conn.Close()

	h := handlers.New(conn)
	mux := http.NewServeMux()

	// Health
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"status":"ok"}`))
	})

	// Auth (username + password)
	mux.HandleFunc("POST /api/auth/login", h.Login)
	mux.HandleFunc("GET /api/auth/me", h.RequireAuth(h.Me))
	mux.HandleFunc("POST /api/auth/change-password", h.RequireAuth(h.ChangePassword))

	// User Management (admin only)
	mux.HandleFunc("GET /api/users", h.RequireAdmin(h.ListUsers))
	mux.HandleFunc("POST /api/users", h.RequireAdmin(h.CreateUser))
	mux.HandleFunc("PUT /api/users/{id}", h.RequireAdmin(h.UpdateUser))
	mux.HandleFunc("DELETE /api/users/{id}", h.RequireAdmin(h.DeleteUser))
	mux.HandleFunc("POST /api/users/{id}/reset-password", h.RequireAdmin(h.ResetUserPassword))

	// Operations & Usage Telemetry
	mux.HandleFunc("POST /api/operations/page-view", h.RequireAuth(h.TrackPageView))
	mux.HandleFunc("GET /api/operations/usage", h.RequireAdmin(h.GetOperationsUsage))

	// Inspections (16 standard IQC fields)
	mux.HandleFunc("GET /api/inspections/stats", h.RequireAuth(h.GetInspectionStats))
	mux.HandleFunc("GET /api/inspections/export", h.RequireAuth(h.ExportInspectionsExcel))
	mux.HandleFunc("GET /api/inspections/template", h.RequireAuth(h.DownloadInspectionTemplate))
	mux.HandleFunc("POST /api/inspections/import", h.RequireAuth(h.ImportInspectionsExcel))
	mux.HandleFunc("GET /api/inspections", h.RequireAuth(h.ListInspections))
	mux.HandleFunc("POST /api/inspections", h.RequireAuth(h.CreateInspection))
	mux.HandleFunc("GET /api/inspections/{id}", h.RequireAuth(h.GetInspection))
	mux.HandleFunc("PUT /api/inspections/{id}", h.RequireAuth(h.UpdateInspection))
	mux.HandleFunc("DELETE /api/inspections/{id}", h.RequireAuth(h.DeleteInspection))

	// Material Issues (BDMI)
	mux.HandleFunc("GET /api/material-issues/push/jobs/{id}", h.RequireAuth(h.GetMaterialIssuePushJob))
	mux.HandleFunc("GET /api/material-issues/push/settings", h.RequireAuth(h.GetMaterialIssuePushSettings))
	mux.HandleFunc("PUT /api/material-issues/push/settings", h.RequireAdmin(h.UpdateMaterialIssuePushSettings))
	mux.HandleFunc("POST /api/material-issues/push", h.RequireAuth(h.PushMaterialIssues))
	mux.HandleFunc("GET /api/material-issues/stats", h.RequireAuth(h.GetMaterialIssueStats))
	mux.HandleFunc("GET /api/material-issues", h.RequireAuth(h.ListMaterialIssues))
	mux.HandleFunc("POST /api/material-issues", h.RequireAuth(h.CreateMaterialIssue))
	mux.HandleFunc("GET /api/material-issues/{id}", h.RequireAuth(h.GetMaterialIssue))
	mux.HandleFunc("PUT /api/material-issues/{id}", h.RequireAuth(h.UpdateMaterialIssue))
	mux.HandleFunc("DELETE /api/material-issues/{id}", h.RequireAuth(h.DeleteMaterialIssue))

	// Optional static frontend serving
	if staticDir := strings.TrimSpace(os.Getenv("STATIC_DIR")); staticDir != "" {
		if info, err := os.Stat(staticDir); err == nil && info.IsDir() {
			log.Printf("Serving static frontend from %s", staticDir)
			mux.Handle("/", newSPAHandler(staticDir))
		} else {
			log.Printf("Warning: STATIC_DIR=%s does not exist, skipping static file serving", staticDir)
		}
	}

	go h.RunMaterialIssuePushScheduler()

	listenAddr := host + ":" + port
	handler := withCORS(mux)
	log.Printf("IQC Inspection Portal API server listening on http://%s (db: %s)", listenAddr, dbPath)
	log.Printf("Default admin account: admin / admin123")
	if err := http.ListenAndServe(listenAddr, handler); err != nil {
		log.Fatal(err)
	}
}

func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin != "" {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Vary", "Origin")
		} else {
			w.Header().Set("Access-Control-Allow-Origin", "*")
		}
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func newSPAHandler(staticDir string) http.Handler {
	absDir, _ := filepath.Abs(staticDir)
	fs := http.FileServer(http.Dir(absDir))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/") {
			http.NotFound(w, r)
			return
		}
		clean := filepath.Clean(strings.TrimPrefix(r.URL.Path, "/"))
		target := filepath.Join(absDir, clean)
		if info, err := os.Stat(target); err == nil && !info.IsDir() {
			if strings.HasPrefix(r.URL.Path, "/assets/") {
				w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			}
			fs.ServeHTTP(w, r)
			return
		}
		w.Header().Set("Cache-Control", "no-cache")
		http.ServeFile(w, r, filepath.Join(absDir, "index.html"))
	})
}
