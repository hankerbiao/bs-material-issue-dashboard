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

	// Auth (username + password only)
	mux.HandleFunc("POST /api/auth/login", h.Login)
	mux.HandleFunc("GET /api/auth/me", h.RequireAuth(h.Me))
	mux.HandleFunc("POST /api/auth/change-password", h.RequireAuth(h.ChangePassword))

	// User Management (admin only)
	mux.HandleFunc("GET /api/users", h.RequireAdmin(h.ListUsers))
	mux.HandleFunc("POST /api/users", h.RequireAdmin(h.CreateUser))
	mux.HandleFunc("PUT /api/users/{id}", h.RequireAdmin(h.UpdateUser))
	mux.HandleFunc("DELETE /api/users/{id}", h.RequireAdmin(h.DeleteUser))
	mux.HandleFunc("POST /api/users/{id}/reset-password", h.RequireAdmin(h.ResetUserPassword))

	// SCADA Auto-Collect & Settings
	mux.HandleFunc("GET /api/scada/lookup", h.RequireAuth(h.ScadaLookup))
	mux.HandleFunc("GET /api/scada/pn-lookup", h.RequireAuth(h.ScadaPNLookup))
	mux.HandleFunc("GET /api/settings/scada", h.RequireAuth(h.GetScadaConfig))
	mux.HandleFunc("PUT /api/settings/scada", h.RequireAdmin(h.UpdateScadaConfig))

	// Operations & Usage Telemetry (admin only)
	mux.HandleFunc("POST /api/operations/page-view", h.RequireAuth(h.TrackPageView))
	mux.HandleFunc("GET /api/operations/usage", h.RequireAdmin(h.GetOperationsUsage))

	// Issues (26 fields)
	mux.HandleFunc("GET /api/issues/stats", h.RequireAuth(h.GetIssueStats))
	mux.HandleFunc("GET /api/issues/next-no", h.RequireAuth(h.NextIssueNo))
	mux.HandleFunc("GET /api/issues/export", h.RequireAuth(h.ExportIssuesExcel))
	mux.HandleFunc("GET /api/issues/template", h.RequireAuth(h.DownloadIssueTemplate))
	mux.HandleFunc("POST /api/issues/import", h.RequireAuth(h.ImportIssuesExcel))
	mux.HandleFunc("POST /api/uploads/8d", h.RequireAuth(h.Upload8DReport))
	mux.HandleFunc("GET /api/uploads/8d/{filename}", h.Serve8DReport)
	mux.HandleFunc("GET /api/issues", h.RequireAuth(h.ListIssues))
	mux.HandleFunc("POST /api/issues", h.RequireAuth(h.CreateIssue))
	mux.HandleFunc("GET /api/issues/{id}", h.RequireAuth(h.GetIssue))
	mux.HandleFunc("GET /api/issues/{id}/push-history", h.RequireAuth(h.ListIssuePushHistory))
	mux.HandleFunc("PUT /api/issues/{id}", h.RequireAuth(h.UpdateIssue))
	mux.HandleFunc("DELETE /api/issues/{id}", h.RequireAuth(h.DeleteIssue))

	// Third-party Active Push (Targets, Preview, Execute, Logs, Retry)
	mux.HandleFunc("GET /api/push/targets", h.RequireAuth(h.ListPushTargets))
	mux.HandleFunc("POST /api/push/targets", h.RequireAdmin(h.CreatePushTarget))
	mux.HandleFunc("PUT /api/push/targets/{id}", h.RequireAdmin(h.UpdatePushTarget))
	mux.HandleFunc("DELETE /api/push/targets/{id}", h.RequireAdmin(h.DeletePushTarget))
	mux.HandleFunc("POST /api/push/targets/{id}/test", h.RequireAdmin(h.TestPushTarget))
	mux.HandleFunc("POST /api/push/preview", h.RequireAuth(h.PreviewPush))
	mux.HandleFunc("POST /api/push/execute", h.RequireAuth(h.ExecutePush))
	mux.HandleFunc("GET /api/push/logs", h.RequireAuth(h.ListPushLogs))
	mux.HandleFunc("GET /api/push/logs/{id}", h.RequireAuth(h.GetPushLog))
	mux.HandleFunc("POST /api/push/logs/{id}/retry", h.RequireAuth(h.RetryPushLog))

	// Optional static frontend serving (for unified single-port production deployment)
	if staticDir := strings.TrimSpace(os.Getenv("STATIC_DIR")); staticDir != "" {
		if info, err := os.Stat(staticDir); err == nil && info.IsDir() {
			log.Printf("Serving static frontend from %s", staticDir)
			mux.Handle("/", newSPAHandler(staticDir))
		} else {
			log.Printf("Warning: STATIC_DIR=%s does not exist, skipping static file serving", staticDir)
		}
	}

	handler := withCORS(mux)
	log.Printf("BS Issue Portal API server listening on http://0.0.0.0:%s (db: %s)", port, dbPath)
	log.Printf("Default admin account: admin / admin123")
	if err := http.ListenAndServe(":"+port, handler); err != nil {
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
