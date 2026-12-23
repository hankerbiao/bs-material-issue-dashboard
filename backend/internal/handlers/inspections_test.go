package handlers

import (
	"bytes"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"github.com/xuri/excelize/v2"

	"bs-issue-portal/internal/auth"
	"bs-issue-portal/internal/db"
	"bs-issue-portal/internal/models"
)

func TestInspectionValidationAndExcelRoundTrip(t *testing.T) {
	t.Setenv("JWT_SECRET", "test-jwt-secret-key-at-least-32-chars")
	auth.InitSecret()
	tmpDB := filepath.Join(t.TempDir(), "test_iqc.db")
	conn, err := db.Init(tmpDB)
	if err != nil {
		t.Fatalf("init db: %v", err)
	}
	defer conn.Close()

	// Verify legacy & removed feature tables do not exist
	for _, legacy := range []string{"issues", "system_settings", "activity_logs", "push_targets", "push_batches", "push_batch_items"} {
		var name string
		err := conn.QueryRow(`SELECT name FROM sqlite_master WHERE type='table' AND name=?`, legacy).Scan(&name)
		if err == nil {
			t.Fatalf("legacy table %q should not exist", legacy)
		}
	}

	h := New(conn)
	mux := http.NewServeMux()
	mux.HandleFunc("POST /api/auth/login", h.Login)
	mux.HandleFunc("POST /api/inspections", h.RequireAuth(h.CreateInspection))
	mux.HandleFunc("GET /api/inspections", h.RequireAuth(h.ListInspections))
	mux.HandleFunc("GET /api/inspections/template", h.RequireAuth(h.DownloadInspectionTemplate))
	mux.HandleFunc("POST /api/inspections/import", h.RequireAuth(h.ImportInspectionsExcel))
	mux.HandleFunc("GET /api/inspections/export", h.RequireAuth(h.ExportInspectionsExcel))

	// Login
	loginReq := httptest.NewRequest(http.MethodPost, "/api/auth/login", bytes.NewBufferString(`{"username":"admin","password":"admin123"}`))
	loginRec := httptest.NewRecorder()
	mux.ServeHTTP(loginRec, loginReq)
	var loginResp struct {
		Token string `json:"token"`
	}
	_ = json.Unmarshal(loginRec.Body.Bytes(), &loginResp)

	postJSON := func(path string, payload any) *httptest.ResponseRecorder {
		b, _ := json.Marshal(payload)
		req := httptest.NewRequest(http.MethodPost, path, bytes.NewReader(b))
		req.Header.Set("Authorization", "Bearer "+loginResp.Token)
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		return rec
	}

	// 1. Reject invalid D/C (month 13)
	rec := postJSON("/api/inspections", models.Inspection{
		InspectionLocation: "深圳",
		InspectionDate:     "2026-12-11",
		MaterialCategory:   "DRAM",
		MaterialSupplier:   "Samsung",
		MPN:                "M321",
		DateCode:           "2613",
		IncomingQty:        100,
		SampleQty:          10,
		ArrivalDate:        "2026-12-10",
		InspectionResult:   "Pass",
	})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid D/C 2613, got %d %s", rec.Code, rec.Body.String())
	}

	// 2. Reject sample_qty > incoming_qty
	rec = postJSON("/api/inspections", models.Inspection{
		InspectionLocation: "深圳",
		InspectionDate:     "2026-12-11",
		MaterialCategory:   "DRAM",
		MaterialSupplier:   "Samsung",
		MPN:                "M321",
		IncomingQty:        10,
		SampleQty:          20,
		ArrivalDate:        "2026-12-10",
		InspectionResult:   "Pass",
	})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for sample_qty > incoming_qty, got %d", rec.Code)
	}

	// 3. Reject Fail without defect_type
	rec = postJSON("/api/inspections", models.Inspection{
		InspectionLocation: "深圳",
		InspectionDate:     "2026-12-11",
		MaterialCategory:   "SSD",
		MaterialSupplier:   "Kioxia",
		MPN:                "KCMY",
		IncomingQty:        50,
		SampleQty:          10,
		ArrivalDate:        "2026-12-10",
		InspectionResult:   "Fail",
		EscalateMRB:        "N",
	})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for Fail without defect_type, got %d", rec.Code)
	}

	// 4. Reject MRB end time earlier than start time
	rec = postJSON("/api/inspections", models.Inspection{
		InspectionLocation: "深圳",
		InspectionDate:     "2026-12-11",
		MaterialCategory:   "SSD",
		MaterialSupplier:   "Kioxia",
		MPN:                "KCMY",
		IncomingQty:        50,
		SampleQty:          10,
		ArrivalDate:        "2026-12-10",
		InspectionResult:   "Fail",
		DefectType:         "功能不良",
		EscalateMRB:        "Y",
		MRBStartTime:       "2026-12-11-15:00",
		MRBEndTime:         "2026-12-11-14:00",
	})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for MRB end < start, got %d", rec.Code)
	}

	// 5. Download template and import it directly
	tplReq := httptest.NewRequest(http.MethodGet, "/api/inspections/template", nil)
	tplReq.Header.Set("Authorization", "Bearer "+loginResp.Token)
	tplRec := httptest.NewRecorder()
	mux.ServeHTTP(tplRec, tplReq)
	if tplRec.Code != http.StatusOK {
		t.Fatalf("template download failed: %d", tplRec.Code)
	}

	var mpBody bytes.Buffer
	mw := multipart.NewWriter(&mpBody)
	fw, _ := mw.CreateFormFile("file", "template.xlsx")
	_, _ = fw.Write(tplRec.Body.Bytes())
	_ = mw.Close()

	impReq := httptest.NewRequest(http.MethodPost, "/api/inspections/import", &mpBody)
	impReq.Header.Set("Authorization", "Bearer "+loginResp.Token)
	impReq.Header.Set("Content-Type", mw.FormDataContentType())
	impRec := httptest.NewRecorder()
	mux.ServeHTTP(impRec, impReq)
	if impRec.Code != http.StatusOK {
		t.Fatalf("import failed: %d %s", impRec.Code, impRec.Body.String())
	}
	var impResp struct {
		Imported int      `json:"imported"`
		Skipped  int      `json:"skipped"`
		Errors   []string `json:"errors"`
	}
	_ = json.Unmarshal(impRec.Body.Bytes(), &impResp)
	if impResp.Imported != 2 || impResp.Skipped != 0 {
		t.Fatalf("expected 2 imported 0 skipped from template, got %+v", impResp)
	}

	// 6. Export Excel and verify exact reference format (Sheet1, exact 16 headers A1:P1, 2 data rows)
	expReq := httptest.NewRequest(http.MethodGet, "/api/inspections/export", nil)
	expReq.Header.Set("Authorization", "Bearer "+loginResp.Token)
	expRec := httptest.NewRecorder()
	mux.ServeHTTP(expRec, expReq)
	if expRec.Code != http.StatusOK {
		t.Fatalf("export failed: %d", expRec.Code)
	}

	wb, err := excelize.OpenReader(bytes.NewReader(expRec.Body.Bytes()))
	if err != nil {
		t.Fatalf("open exported excel: %v", err)
	}
	defer wb.Close()

	sheets := wb.GetSheetList()
	if len(sheets) != 1 || sheets[0] != "Sheet1" {
		t.Fatalf("expected single sheet 'Sheet1', got %v", sheets)
	}

	rows, err := wb.GetRows("Sheet1")
	if err != nil {
		t.Fatalf("read rows: %v", err)
	}
	wantHeaders := []string{
		"OXM", "检验地点", "检验时间", "物料类别", "物料供应商",
		"原厂料号MPN", "物料批号Lot No", "物料D/C", "来料数量", "抽样数量",
		"到货时间", "检验结果", "缺陷类型", "升级MRB（Y/N）", "MRB开始时间", "MRB结束时间",
	}
	if len(rows) != 3 {
		t.Fatalf("expected header + 2 data rows = 3, got %d", len(rows))
	}
	if len(rows[0]) != len(wantHeaders) {
		t.Fatalf("expected %d columns, got %d: %v", len(wantHeaders), len(rows[0]), rows[0])
	}
	for i, want := range wantHeaders {
		if rows[0][i] != want {
			t.Fatalf("header col %d: want %q, got %q", i, want, rows[0][i])
		}
	}
}
