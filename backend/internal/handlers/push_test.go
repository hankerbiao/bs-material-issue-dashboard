package handlers

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"bs-issue-portal/internal/auth"
	"bs-issue-portal/internal/db"
	"bs-issue-portal/internal/models"
)

func TestPushEndToEndFlow(t *testing.T) {
	auth.InitSecret()
	tmpDB := filepath.Join(t.TempDir(), "test_portal.db")
	conn, err := db.Init(tmpDB)
	if err != nil {
		t.Fatalf("init db: %v", err)
	}
	defer conn.Close()

	h := New(conn)
	mux := http.NewServeMux()
	mux.HandleFunc("POST /api/auth/login", h.Login)
	mux.HandleFunc("GET /api/issues", h.RequireAuth(h.ListIssues))
	mux.HandleFunc("GET /api/issues/stats", h.RequireAuth(h.GetIssueStats))
	mux.HandleFunc("POST /api/push/targets", h.RequireAdmin(h.CreatePushTarget))
	mux.HandleFunc("POST /api/push/targets/{id}/test", h.RequireAdmin(h.TestPushTarget))
	mux.HandleFunc("POST /api/push/preview", h.RequireAuth(h.PreviewPush))
	mux.HandleFunc("POST /api/push/execute", h.RequireAuth(h.ExecutePush))
	mux.HandleFunc("GET /api/push/logs", h.RequireAuth(h.ListPushLogs))
	mux.HandleFunc("POST /api/push/logs/{id}/retry", h.RequireAuth(h.RetryPushLog))

	// 1. Login as default admin
	loginReq := httptest.NewRequest(http.MethodPost, "/api/auth/login", bytes.NewBufferString(`{"username":"admin","password":"admin123"}`))
	loginRec := httptest.NewRecorder()
	mux.ServeHTTP(loginRec, loginReq)
	if loginRec.Code != http.StatusOK {
		t.Fatalf("login failed: %d %s", loginRec.Code, loginRec.Body.String())
	}
	var loginResp struct {
		Token string `json:"token"`
	}
	_ = json.Unmarshal(loginRec.Body.Bytes(), &loginResp)
	if loginResp.Token == "" {
		t.Fatal("empty token")
	}

	authedReq := func(method, path string, body any) *httptest.ResponseRecorder {
		var rdr io.Reader
		if body != nil {
			b, _ := json.Marshal(body)
			rdr = bytes.NewReader(b)
		}
		req := httptest.NewRequest(method, path, rdr)
		req.Header.Set("Authorization", "Bearer "+loginResp.Token)
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		return rec
	}

	// 2. Start a mock third-party webhook server that verifies HMAC-SHA256
	var expectedSecret string
	rejectSecond := true
	var lastReceivedItems []map[string]any

	mockThirdParty := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		rawBody, _ := io.ReadAll(r.Body)
		ts := r.Header.Get("X-BS-Timestamp")
		sig := r.Header.Get("X-BS-Signature")
		event := r.Header.Get("X-BS-Event")

		mac := hmac.New(sha256.New, []byte(expectedSecret))
		mac.Write([]byte(ts))
		mac.Write([]byte("."))
		mac.Write(rawBody)
		wantSig := "sha256=" + hex.EncodeToString(mac.Sum(nil))
		if !hmac.Equal([]byte(wantSig), []byte(sig)) {
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"code":40101,"message":"invalid signature"}`))
			return
		}

		if event == "issue.test_ping" {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"code":0,"message":"pong"}`))
			return
		}

		var payload struct {
			SelectedFields []string         `json:"selected_fields"`
			Items          []map[string]any `json:"items"`
		}
		_ = json.Unmarshal(rawBody, &payload)
		lastReceivedItems = payload.Items

		results := make([]map[string]any, 0, len(payload.Items))
		for idx, it := range payload.Items {
			issueNo, _ := it["issue_no"].(string)
			if rejectSecond && idx == 1 {
				results = append(results, map[string]any{
					"issue_no": issueNo,
					"status":   "rejected",
					"error":    "mock validation failed",
				})
			} else {
				results = append(results, map[string]any{
					"issue_no":    issueNo,
					"status":      "accepted",
					"external_id": "TP-" + issueNo,
				})
			}
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"code":    0,
			"message": "ok",
			"results": results,
		})
	}))
	defer mockThirdParty.Close()

	// 3. Create push target (leave signing_secret empty to test auto-generation)
	createRec := authedReq(http.MethodPost, "/api/push/targets", map[string]any{
		"name":        "Mock Third Party",
		"url":         mockThirdParty.URL,
		"timeout_sec": 10,
		"enabled":     true,
		"is_default":  true,
	})
	if createRec.Code != http.StatusCreated {
		t.Fatalf("create target failed: %d %s", createRec.Code, createRec.Body.String())
	}
	var target models.PushTarget
	_ = json.Unmarshal(createRec.Body.Bytes(), &target)
	if target.SigningSecret == "" {
		t.Fatal("expected auto-generated signing_secret")
	}
	expectedSecret = target.SigningSecret

	// 4. Test connectivity ping
	pingRec := authedReq(http.MethodPost, "/api/push/targets/1/test", nil)
	if pingRec.Code != http.StatusOK {
		t.Fatalf("ping failed: %d %s", pingRec.Code, pingRec.Body.String())
	}
	var pingResp struct {
		OK bool `json:"ok"`
	}
	_ = json.Unmarshal(pingRec.Body.Bytes(), &pingResp)
	if !pingResp.OK {
		t.Fatalf("expected ping ok=true, got %s", pingRec.Body.String())
	}

	// 5. Preview pending issues (seeded 3 sample issues)
	prevRec := authedReq(http.MethodPost, "/api/push/preview", map[string]any{
		"mode": "pending",
	})
	if prevRec.Code != http.StatusOK {
		t.Fatalf("preview failed: %d %s", prevRec.Code, prevRec.Body.String())
	}
	var prevResp struct {
		Total int            `json:"total"`
		Items []models.Issue `json:"items"`
	}
	_ = json.Unmarshal(prevRec.Body.Bytes(), &prevResp)
	if prevResp.Total != 3 || len(prevResp.Items) != 3 {
		t.Fatalf("expected 3 pending sample issues, got total=%d", prevResp.Total)
	}

	// 6. Execute push for first 2 issues with subset selected_fields
	execRec := authedReq(http.MethodPost, "/api/push/execute", map[string]any{
		"target_id":       target.ID,
		"issue_ids":       []int64{prevResp.Items[0].ID, prevResp.Items[1].ID},
		"selected_fields": []string{"issue_no", "title", "severity"},
	})
	if execRec.Code != http.StatusOK {
		t.Fatalf("execute push failed: %d %s", execRec.Code, execRec.Body.String())
	}
	var execResp struct {
		SuccessCount int                `json:"success_count"`
		FailedCount  int                `json:"failed_count"`
		Batches      []models.PushBatch `json:"batches"`
	}
	_ = json.Unmarshal(execRec.Body.Bytes(), &execResp)
	if execResp.SuccessCount != 1 || execResp.FailedCount != 1 {
		t.Fatalf("expected 1 success + 1 failed, got %+v", execResp)
	}
	// Verify partial fields only (should NOT include root_cause)
	if len(lastReceivedItems) != 2 {
		t.Fatalf("expected 2 received items, got %d", len(lastReceivedItems))
	}
	if _, hasRootCause := lastReceivedItems[0]["root_cause"]; hasRootCause {
		t.Fatalf("unselected field root_cause should not be present in payload")
	}

	// 7. Retry failed item in that batch
	rejectSecond = false
	retryRec := authedReq(http.MethodPost, "/api/push/logs/2/retry", nil)
	if retryRec.Code != http.StatusOK {
		t.Fatalf("retry failed: %d %s", retryRec.Code, retryRec.Body.String())
	}
	var retryResp struct {
		SuccessCount int `json:"success_count"`
		FailedCount  int `json:"failed_count"`
	}
	_ = json.Unmarshal(retryRec.Body.Bytes(), &retryResp)
	if retryResp.SuccessCount != 1 || retryResp.FailedCount != 0 {
		t.Fatalf("expected retry 1 success + 0 failed, got %+v", retryResp)
	}

	// 8. Check stats: pending_push_count should now be 1 (only the 3rd issue unpushed)
	statsRec := authedReq(http.MethodGet, "/api/issues/stats", nil)
	var stats models.IssueStats
	_ = json.Unmarshal(statsRec.Body.Bytes(), &stats)
	if stats.PendingPushCount != 1 {
		t.Fatalf("expected pending_push_count=1, got %d", stats.PendingPushCount)
	}
}
