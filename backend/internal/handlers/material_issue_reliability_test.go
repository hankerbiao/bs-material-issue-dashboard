package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"bs-issue-portal/internal/auth"
	"bs-issue-portal/internal/db"
	"bs-issue-portal/internal/models"
)

func reliabilityHandler(t *testing.T) *Handler {
	t.Helper()
	c, e := db.Init(filepath.Join(t.TempDir(), "portal.db"))
	if e != nil {
		t.Fatal(e)
	}
	t.Cleanup(func() { c.Close() })
	return New(c)
}
func reliabilityIssue(t *testing.T, h *Handler) models.MaterialIssue {
	t.Helper()
	v := models.MaterialIssue{SourceType: "iqc", Severity: "major", Title: "test", MaterialName: "CPU", PackageName: "pkg", RootCauseText: "cause", IssueOccurredAt: time.Now().Format(time.RFC3339), MaterialCode: "PN", SupplierName: "vendor", BatchNo: "lot", ComponentFaultRate: "1%", ServerVendor: "vendor", MachineProjectName: "project", ProjectStage: "mass_production", MachineFaultRate: "1%", Symptom: "symptom", ProjectCode: "P", SourceRefId: "ref", SourceRefNo: "ref"}
	b, _ := json.Marshal(v)
	r := httptest.NewRequest("POST", "/", bytes.NewReader(b))
	r = r.WithContext(auth.WithClaims(r.Context(), &auth.Claims{UserID: 1, DisplayName: "test"}))
	w := httptest.NewRecorder()
	h.CreateMaterialIssue(w, r)
	if w.Code != 201 {
		t.Fatalf("create: %d %s", w.Code, w.Body)
	}
	if e := json.Unmarshal(w.Body.Bytes(), &v); e != nil {
		t.Fatal(e)
	}
	return v
}
func TestMaterialIssueSequenceConcurrent(t *testing.T) {
	h := reliabilityHandler(t)
	var wg sync.WaitGroup
	out := make(chan string, 40)
	for i := 0; i < 40; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			n, e := h.generateMaterialIssueNo()
			if e != nil {
				t.Error(e)
				return
			}
			out <- n
		}()
	}
	wg.Wait()
	close(out)
	seen := map[string]bool{}
	for n := range out {
		if seen[n] {
			t.Errorf("duplicate %s", n)
		}
		seen[n] = true
	}
	if len(seen) != 40 {
		t.Fatal(len(seen))
	}
}
func TestPushBatchReturnsBeforeRemoteFinishes(t *testing.T) {
	h := reliabilityHandler(t)
	item := reliabilityIssue(t, h)
	entered := make(chan struct{})
	release := make(chan struct{})
	remote := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { close(entered); <-release; w.WriteHeader(201) }))
	defer remote.Close()
	_, e := h.DB.Exec(`UPDATE material_issue_push_settings SET endpoint_url=?`, remote.URL)
	if e != nil {
		t.Fatal(e)
	}
	b, _ := json.Marshal(pushMaterialIssuesRequest{IssueIDs: []int64{item.ID}})
	w := httptest.NewRecorder()
	done := make(chan struct{})
	go func() { h.PushMaterialIssues(w, httptest.NewRequest("POST", "/", bytes.NewReader(b))); close(done) }()
	select {
	case <-done:
	case <-time.After(time.Second):
		close(release)
		t.Fatal("request blocked on remote")
	}
	if w.Code != 202 {
		close(release)
		t.Fatalf("status %d", w.Code)
	}
	select {
	case <-entered:
	case <-time.After(time.Second):
		close(release)
		t.Fatal("worker not started")
	}
	close(release)
	h.processMaterialIssuePushJobs()
	var status string
	if e := h.DB.QueryRow(`SELECT status FROM material_issue_push_jobs`).Scan(&status); e != nil || status != "completed" {
		t.Fatalf("%s %v", status, e)
	}
}
func TestScheduledFailureRetriesAcrossDays(t *testing.T) {
	h := reliabilityHandler(t)
	item := reliabilityIssue(t, h)
	calls := 0
	remote := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { calls++; w.WriteHeader(201) }))
	defer remote.Close()
	h.DB.Exec(`UPDATE material_issue_push_settings SET endpoint_url=?`, remote.URL)
	old := time.Now().Add(-48 * time.Hour).Format("2006-01-02 15:04:05")
	h.DB.Exec(`UPDATE material_issues SET created_at=? WHERE id=?`, old, item.ID)
	h.DB.Exec(`INSERT INTO material_issue_push_logs(issue_id,issue_no,endpoint_url,trigger_type,status,created_at) VALUES(?,?,?,'scheduled','failed',?)`, item.ID, item.IssueNo, remote.URL, old)
	items, e := h.materialIssuesCreatedOn(time.Now().In(materialIssuePushLocation()).Format("2006-01-02"), materialIssuePushLocation())
	if e != nil || len(items) != 1 {
		t.Fatalf("retry selection %d %v", len(items), e)
	}
	result := h.pushMaterialIssue(context.Background(), item, materialIssuePushSettings{EndpointURL: remote.URL}, "", "scheduled", false)
	if result.Status != "success" || calls != 1 {
		t.Fatalf("%+v calls=%d", result, calls)
	}
	result = h.pushMaterialIssue(context.Background(), item, materialIssuePushSettings{EndpointURL: remote.URL}, "", "scheduled", false)
	if result.Status != "skipped" || calls != 1 {
		t.Fatalf("duplicate %+v", result)
	}
}

func TestQueuedPushResumesOnlyRemainingItems(t *testing.T) {
	h := reliabilityHandler(t)
	first := reliabilityIssue(t, h)
	second := reliabilityIssue(t, h)
	calls := 0
	remote := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { calls++; w.WriteHeader(201) }))
	defer remote.Close()
	request, _ := json.Marshal(pushMaterialIssuesRequest{IssueIDs: []int64{first.ID, second.ID}, EndpointURL: remote.URL})
	previous, _ := json.Marshal(materialIssuePushResponse{Results: []materialIssuePushResult{{ID: first.ID, Status: "success"}}, SuccessCount: 1})
	if _, e := h.DB.Exec(`INSERT INTO material_issue_push_jobs(id,request_json,response_json,created_at) VALUES('resume',?,?,?)`, string(request), string(previous), time.Now().Format(time.RFC3339)); e != nil {
		t.Fatal(e)
	}
	New(h.DB).processMaterialIssuePushJobs()
	var raw, status string
	if e := h.DB.QueryRow(`SELECT status,response_json FROM material_issue_push_jobs WHERE id='resume'`).Scan(&status, &raw); e != nil {
		t.Fatal(e)
	}
	var result materialIssuePushResponse
	json.Unmarshal([]byte(raw), &result)
	if status != "completed" || calls != 1 || result.SuccessCount != 2 {
		t.Fatalf("%s calls=%d %+v", status, calls, result)
	}
}

func TestScheduledFailureWaitsBeforeRetry(t *testing.T) {
	h := reliabilityHandler(t)
	item := reliabilityIssue(t, h)
	remote := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { t.Error("retried before backoff"); w.WriteHeader(500) }))
	defer remote.Close()
	h.recordMaterialIssuePush(item, remote.URL, "scheduled", "failed", 500, "temporary")
	result := h.pushMaterialIssue(context.Background(), item, materialIssuePushSettings{EndpointURL: remote.URL}, "", "scheduled", false)
	if result.Status != "skipped" {
		t.Fatalf("%+v", result)
	}
}

func TestSmopPushPayloadAndHeaders(t *testing.T) {
	h := reliabilityHandler(t)
	var gotIdempotencyKey string
	var gotBody map[string]any
	remote := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotIdempotencyKey = r.Header.Get("Idempotency-Key")
		if err := json.NewDecoder(r.Body).Decode(&gotBody); err != nil {
			t.Fatal(err)
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(`{"code":0,"message":"ok","data":{"issueId":"uuid-1","issueNo":"BDMI20261221001","duplicated":false}}`))
	}))
	defer remote.Close()

	item := reliabilityIssue(t, h)
	item.SourceType = "supplier_sync"
	item.Severity = "major"
	item.Title = "test title"
	item.MaterialName = "NIC"
	item.DueAt = "2026-12-25T00:00:00+08:00"
	item.FaultCode = "material_hardware_design"
	item.Responsibility = "incoming"
	item.ProjectStage = "mass_production"
	item.D8Report = []map[string]any{{"name": "local.pdf", "url": "https://example.com/local.pdf"}}
	item.Owner = "alice"
	item.SourceRefNo = "SUP-QA-001"

	res := h.pushMaterialIssue(context.Background(), item, materialIssuePushSettings{EndpointURL: remote.URL}, "tok", "manual", true)
	if res.Status != "success" {
		t.Fatalf("expected success, got %+v", res)
	}
	if gotIdempotencyKey != "SUP-QA-001" {
		t.Fatalf("expected Idempotency-Key SUP-QA-001, got %q", gotIdempotencyKey)
	}
	if _, hasOwner := gotBody["owner"]; hasOwner {
		t.Fatalf("owner must not be sent to SMOP, got %v", gotBody["owner"])
	}
	if gotBody["dueAt"] != "2026-12-25" {
		t.Fatalf("expected dueAt 2026-12-25, got %v", gotBody["dueAt"])
	}
	if gotBody["projectStage"] != "mass_production" {
		t.Fatalf("expected projectStage mass_production, got %v", gotBody["projectStage"])
	}
	if d8, ok := gotBody["d8Report"].([]any); !ok || len(d8) != 0 {
		t.Fatalf("expected empty d8Report array, got %#v", gotBody["d8Report"])
	}
	if res.Message != "接口已接收（SMOP 单号 BDMI20261221001）" {
		t.Fatalf("unexpected message: %s", res.Message)
	}
}

func TestCreateMaterialIssueRejectsInvalidSmopEnum(t *testing.T) {
	h := reliabilityHandler(t)
	v := models.MaterialIssue{
		SourceType: "iqc", Severity: "P0", Title: "test", MaterialName: "CPU",
		PackageName: "pkg", RootCauseText: "cause", IssueOccurredAt: time.Now().Format(time.RFC3339),
		MaterialCode: "PN", SupplierName: "vendor", BatchNo: "lot", ComponentFaultRate: "1%",
		ServerVendor: "vendor", MachineProjectName: "project", MachineFaultRate: "1%",
		Symptom: "symptom", ProjectCode: "P", SourceRefId: "ref", SourceRefNo: "ref",
	}
	b, _ := json.Marshal(v)
	r := httptest.NewRequest("POST", "/", bytes.NewReader(b))
	r = r.WithContext(auth.WithClaims(r.Context(), &auth.Claims{UserID: 1, DisplayName: "test"}))
	w := httptest.NewRecorder()
	h.CreateMaterialIssue(w, r)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid severity, got %d %s", w.Code, w.Body.String())
	}
}

func TestCreateMaterialIssueMinimalRequiredFields(t *testing.T) {
	h := reliabilityHandler(t)
	v := models.MaterialIssue{
		SourceType:      "supplier_sync",
		Severity:        "minor",
		Title:           "Minimal draft issue",
		MaterialName:    "SSD",
		IssueOccurredAt: "2026-12-21T00:00:00+08:00",
	}
	b, _ := json.Marshal(v)
	r := httptest.NewRequest("POST", "/", bytes.NewReader(b))
	r = r.WithContext(auth.WithClaims(r.Context(), &auth.Claims{UserID: 1, DisplayName: "test"}))
	w := httptest.NewRecorder()
	h.CreateMaterialIssue(w, r)
	if w.Code != http.StatusCreated {
		t.Fatalf("expected 201 for minimal required fields, got %d %s", w.Code, w.Body.String())
	}
}
