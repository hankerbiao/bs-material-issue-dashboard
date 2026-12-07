package handlers

import (
	"bytes"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"bs-issue-portal/internal/auth"
	"bs-issue-portal/internal/models"
)

const (
	maxPushItemsPerRequest = 500
	pushChunkSize          = 100
)

var allowedPushFields = map[string]bool{
	"issue_no":              true,
	"title":                 true,
	"occurred_date":         true,
	"source":                true,
	"component_name":        true,
	"component_supplier":    true,
	"component_pn":          true,
	"defect_symptom":        true,
	"component_defect_rate": true,
	"component_batch":       true,
	"severity":              true,
	"original_mpn":          true,
	"server_vendor":         true,
	"project_name":          true,
	"work_order_no":         true,
	"system_defect_rate":    true,
	"package_name":          true,
	"server_sn":             true,
	"fault_code":            true,
	"root_cause":            true,
	"short_term_action":     true,
	"long_term_action":      true,
	"responsibility":        true,
	"report_8d":             true,
	"due_date":              true,
	"impact_delivery":       true,
	"status":                true,
	"created_by_name":       true,
	"created_at":            true,
	"updated_at":            true,
}

var defaultPushFields = []string{
	"issue_no", "title", "occurred_date", "source",
	"component_name", "component_supplier", "component_pn", "defect_symptom",
	"component_defect_rate", "component_batch", "severity", "original_mpn",
	"server_vendor", "project_name", "work_order_no", "system_defect_rate",
	"package_name", "server_sn", "fault_code", "root_cause",
	"short_term_action", "long_term_action", "responsibility", "report_8d",
	"due_date", "impact_delivery", "status",
}

func randomHex(nBytes int) string {
	b := make([]byte, nBytes)
	if _, err := rand.Read(b); err != nil {
		return fmt.Sprintf("%d", time.Now().UnixNano())
	}
	return hex.EncodeToString(b)
}

func generateDeliveryID(prefix string) string {
	return fmt.Sprintf("%s_%s_%s", prefix, time.Now().Format("20060102150405"), randomHex(4))
}

func computeWebhookSignature(secret, timestamp string, rawBody []byte) string {
	if secret == "" {
		return ""
	}
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(timestamp))
	mac.Write([]byte("."))
	mac.Write(rawBody)
	return "sha256=" + hex.EncodeToString(mac.Sum(nil))
}

// attachPushStatuses enriches a slice of issues with aggregated push_status / last_pushed_at / last_push_error.
func (h *Handler) attachPushStatuses(items []models.Issue) {
	if len(items) == 0 {
		return
	}
	idPlaceholders := make([]string, len(items))
	args := make([]any, len(items))
	for i, it := range items {
		idPlaceholders[i] = "?"
		args[i] = it.ID
	}

	type pushMeta struct {
		latestStatus      string
		latestAt          string
		latestError       string
		lastSuccessAt     string
		lastSuccessUpdAt  string
		seenLatest        bool
		seenLatestSuccess bool
	}
	metaMap := make(map[int64]*pushMeta, len(items))

	query := fmt.Sprintf(`
		SELECT issue_id, status, error_message, issue_updated_at, created_at
		FROM push_batch_items
		WHERE issue_id IN (%s)
		ORDER BY id DESC`, strings.Join(idPlaceholders, ","))

	rows, err := h.DB.Query(query, args...)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var issueID int64
			var st, errMsg, issueUpdAt, createdAt string
			if rows.Scan(&issueID, &st, &errMsg, &issueUpdAt, &createdAt) != nil {
				continue
			}
			m, ok := metaMap[issueID]
			if !ok {
				m = &pushMeta{}
				metaMap[issueID] = m
			}
			if !m.seenLatest {
				m.seenLatest = true
				m.latestStatus = st
				m.latestAt = createdAt
				m.latestError = errMsg
			}
			if st == "success" && !m.seenLatestSuccess {
				m.seenLatestSuccess = true
				m.lastSuccessAt = createdAt
				m.lastSuccessUpdAt = issueUpdAt
			}
		}
	}

	for i := range items {
		m, ok := metaMap[items[i].ID]
		if !ok || !m.seenLatest {
			items[i].PushStatus = "unpushed"
			continue
		}
		if m.latestStatus == "failed" {
			items[i].PushStatus = "failed"
			items[i].LastPushedAt = m.latestAt
			items[i].LastPushError = m.latestError
			continue
		}
		items[i].LastPushedAt = m.lastSuccessAt
		if m.seenLatestSuccess && items[i].UpdatedAt > m.lastSuccessUpdAt {
			items[i].PushStatus = "outdated"
		} else {
			items[i].PushStatus = "pushed"
		}
	}
}

func pushStatusSQLCondition(pushStatus string) string {
	latestStatusSub := `(SELECT pbi.status FROM push_batch_items pbi WHERE pbi.issue_id = issues.id ORDER BY pbi.id DESC LIMIT 1)`
	lastSuccessUpdSub := `COALESCE((SELECT pbi.issue_updated_at FROM push_batch_items pbi WHERE pbi.issue_id = issues.id AND pbi.status = 'success' ORDER BY pbi.id DESC LIMIT 1), '')`

	switch pushStatus {
	case "unpushed":
		return `NOT EXISTS (SELECT 1 FROM push_batch_items pbi WHERE pbi.issue_id = issues.id)`
	case "failed":
		return latestStatusSub + ` = 'failed'`
	case "outdated":
		return `(` + latestStatusSub + ` = 'success' AND issues.updated_at > ` + lastSuccessUpdSub + `)`
	case "pushed":
		return `(` + latestStatusSub + ` = 'success' AND issues.updated_at <= ` + lastSuccessUpdSub + `)`
	case "pending":
		return `(NOT EXISTS (SELECT 1 FROM push_batch_items pbi WHERE pbi.issue_id = issues.id) OR ` + latestStatusSub + ` = 'failed' OR (` + latestStatusSub + ` = 'success' AND issues.updated_at > ` + lastSuccessUpdSub + `))`
	default:
		return ""
	}
}

// ---------- Push Targets CRUD ----------

func scanPushTarget(row interface{ Scan(dest ...any) error }) (models.PushTarget, error) {
	var t models.PushTarget
	var enabled, isDefault int
	err := row.Scan(
		&t.ID, &t.Name, &t.URL, &t.SigningSecret, &t.AuthToken,
		&t.PublicBaseURL, &t.TimeoutSec, &enabled, &isDefault,
		&t.Description, &t.CreatedAt, &t.UpdatedAt,
	)
	t.Enabled = enabled == 1
	t.IsDefault = isDefault == 1
	return t, err
}

func (h *Handler) ListPushTargets(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetClaims(r.Context())
	isAdmin := claims != nil && claims.Role == "admin"

	query := `SELECT id, name, url, signing_secret, auth_token, public_base_url, timeout_sec, enabled, is_default, description, created_at, updated_at
	          FROM push_targets`
	if !isAdmin {
		query += ` WHERE enabled = 1`
	}
	query += ` ORDER BY is_default DESC, id DESC`

	rows, err := h.DB.Query(query)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "查询推送目标失败")
		return
	}
	defer rows.Close()

	items := make([]models.PushTarget, 0)
	for rows.Next() {
		t, err := scanPushTarget(rows)
		if err != nil {
			continue
		}
		if !isAdmin {
			if t.SigningSecret != "" {
				t.SigningSecret = "••••••••"
			}
			if t.AuthToken != "" {
				t.AuthToken = "••••••••"
			}
		}
		items = append(items, t)
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items, "total": len(items)})
}

func (h *Handler) CreatePushTarget(w http.ResponseWriter, r *http.Request) {
	var req models.PushTarget
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "参数格式错误")
		return
	}
	req.Name = strings.TrimSpace(req.Name)
	req.URL = strings.TrimSpace(req.URL)
	req.SigningSecret = strings.TrimSpace(req.SigningSecret)
	req.AuthToken = strings.TrimSpace(req.AuthToken)
	req.PublicBaseURL = strings.TrimSpace(req.PublicBaseURL)
	req.Description = strings.TrimSpace(req.Description)

	if req.Name == "" || req.URL == "" {
		writeError(w, http.StatusBadRequest, "目标名称和推送 URL 为必填项")
		return
	}
	if !strings.HasPrefix(req.URL, "http://") && !strings.HasPrefix(req.URL, "https://") {
		writeError(w, http.StatusBadRequest, "推送 URL 必须以 http:// 或 https:// 开头")
		return
	}
	if req.SigningSecret == "" {
		req.SigningSecret = "bs_sec_" + randomHex(16)
	}
	if req.TimeoutSec < 5 || req.TimeoutSec > 60 {
		req.TimeoutSec = 15
	}

	now := time.Now().Format("2006-01-02 15:04:05")
	// If no targets exist yet, automatically make the first one default
	var existingCount int
	_ = h.DB.QueryRow(`SELECT COUNT(*) FROM push_targets`).Scan(&existingCount)
	if existingCount == 0 {
		req.IsDefault = true
	}

	if req.IsDefault {
		_, _ = h.DB.Exec(`UPDATE push_targets SET is_default = 0`)
	}

	enabledInt := 0
	if req.Enabled {
		enabledInt = 1
	}
	defaultInt := 0
	if req.IsDefault {
		defaultInt = 1
	}

	res, err := h.DB.Exec(
		`INSERT INTO push_targets (name, url, signing_secret, auth_token, public_base_url, timeout_sec, enabled, is_default, description, created_at, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		req.Name, req.URL, req.SigningSecret, req.AuthToken, req.PublicBaseURL,
		req.TimeoutSec, enabledInt, defaultInt, req.Description, now, now,
	)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "创建推送目标失败")
		return
	}
	id, _ := res.LastInsertId()
	req.ID = id
	req.CreatedAt = now
	req.UpdatedAt = now
	writeJSON(w, http.StatusCreated, req)
}

func (h *Handler) UpdatePushTarget(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, http.StatusBadRequest, "无效的目标 ID")
		return
	}
	var req models.PushTarget
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "参数格式错误")
		return
	}
	req.Name = strings.TrimSpace(req.Name)
	req.URL = strings.TrimSpace(req.URL)
	req.SigningSecret = strings.TrimSpace(req.SigningSecret)
	req.AuthToken = strings.TrimSpace(req.AuthToken)
	req.PublicBaseURL = strings.TrimSpace(req.PublicBaseURL)
	req.Description = strings.TrimSpace(req.Description)

	if req.Name == "" || req.URL == "" {
		writeError(w, http.StatusBadRequest, "目标名称和推送 URL 为必填项")
		return
	}
	if !strings.HasPrefix(req.URL, "http://") && !strings.HasPrefix(req.URL, "https://") {
		writeError(w, http.StatusBadRequest, "推送 URL 必须以 http:// 或 https:// 开头")
		return
	}
	if req.TimeoutSec < 5 || req.TimeoutSec > 60 {
		req.TimeoutSec = 15
	}

	if req.IsDefault {
		_, _ = h.DB.Exec(`UPDATE push_targets SET is_default = 0 WHERE id != ?`, id)
	}

	enabledInt := 0
	if req.Enabled {
		enabledInt = 1
	}
	defaultInt := 0
	if req.IsDefault {
		defaultInt = 1
	}
	now := time.Now().Format("2006-01-02 15:04:05")

	res, err := h.DB.Exec(
		`UPDATE push_targets
		 SET name = ?, url = ?, signing_secret = ?, auth_token = ?, public_base_url = ?,
		     timeout_sec = ?, enabled = ?, is_default = ?, description = ?, updated_at = ?
		 WHERE id = ?`,
		req.Name, req.URL, req.SigningSecret, req.AuthToken, req.PublicBaseURL,
		req.TimeoutSec, enabledInt, defaultInt, req.Description, now, id,
	)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "更新推送目标失败")
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		writeError(w, http.StatusNotFound, "推送目标不存在")
		return
	}
	req.ID = id
	req.UpdatedAt = now
	writeJSON(w, http.StatusOK, req)
}

func (h *Handler) DeletePushTarget(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, http.StatusBadRequest, "无效的目标 ID")
		return
	}
	res, err := h.DB.Exec(`DELETE FROM push_targets WHERE id = ?`, id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "删除推送目标失败")
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		writeError(w, http.StatusNotFound, "推送目标不存在")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"message": "推送目标已删除"})
}

func (h *Handler) getPushTargetByID(id int64) (models.PushTarget, error) {
	row := h.DB.QueryRow(
		`SELECT id, name, url, signing_secret, auth_token, public_base_url, timeout_sec, enabled, is_default, description, created_at, updated_at
		 FROM push_targets WHERE id = ?`, id,
	)
	return scanPushTarget(row)
}

// TestPushTarget sends an issue.test_ping event to verify connectivity & HMAC signature.
func (h *Handler) TestPushTarget(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, http.StatusBadRequest, "无效的目标 ID")
		return
	}
	target, err := h.getPushTargetByID(id)
	if err != nil {
		writeError(w, http.StatusNotFound, "推送目标不存在")
		return
	}

	claims := auth.GetClaims(r.Context())
	deliveryID := generateDeliveryID("dlv_ping")
	payload := map[string]any{
		"schema_version": "1.0",
		"delivery_id":    deliveryID,
		"event":          "issue.test_ping",
		"mode":           "test",
		"pushed_at":      time.Now().Format(time.RFC3339),
		"message":        "BS Issue Portal webhook connectivity check",
	}
	rawBody, _ := json.MarshalIndent(payload, "", "  ")

	httpStatus, respBody, durationMs, reqHeaders, sendErr := sendWebhookRequest(target, "issue.test_ping", deliveryID, rawBody)

	ok := sendErr == nil && httpStatus >= 200 && httpStatus < 300
	errMsg := ""
	if sendErr != nil {
		errMsg = sendErr.Error()
	} else if !ok {
		errMsg = fmt.Sprintf("第三方返回非 2xx 状态码 (%d)", httpStatus)
	} else {
		var ack struct {
			Code    *int   `json:"code"`
			Message string `json:"message"`
		}
		if json.Unmarshal([]byte(respBody), &ack) == nil && ack.Code != nil && *ack.Code != 0 {
			ok = false
			errMsg = fmt.Sprintf("第三方返回业务错误 code=%d: %s", *ack.Code, ack.Message)
		}
	}

	now := time.Now().Format("2006-01-02 15:04:05")
	successCnt, failCnt := 0, 1
	if ok {
		successCnt, failCnt = 1, 0
	}
	_, _ = h.DB.Exec(
		`INSERT INTO push_batches
		 (delivery_id, target_id, target_name, target_url, event, mode, selected_fields, total_count, success_count, failed_count,
		  http_status, duration_ms, request_body, response_body, error_message, pushed_by, pushed_by_name, created_at)
		 VALUES (?, ?, ?, ?, 'issue.test_ping', 'test', '[]', 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		deliveryID, target.ID, target.Name, target.URL, successCnt, failCnt,
		httpStatus, durationMs, string(rawBody), truncateString(respBody, 8192), errMsg,
		claims.UserID, claims.DisplayName, now,
	)

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":              ok,
		"delivery_id":     deliveryID,
		"http_status":     httpStatus,
		"duration_ms":     durationMs,
		"request_headers": reqHeaders,
		"request_body":    string(rawBody),
		"response_body":   respBody,
		"error_message":   errMsg,
	})
}

// ---------- Preview & Execute Push ----------

type pushFilterInput struct {
	Q              string `json:"q"`
	Source         string `json:"source"`
	Severity       string `json:"severity"`
	ImpactDelivery string `json:"impact_delivery"`
	Status         string `json:"status"`
	PushStatus     string `json:"push_status"`
	DateFrom       string `json:"date_from"`
	DateTo         string `json:"date_to"`
}

func (h *Handler) PreviewPush(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Mode        string          `json:"mode"` // "selected" | "pending" | "filtered" | "failed"
		SelectedIDs []int64         `json:"selected_ids"`
		Filters     pushFilterInput `json:"filters"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "参数格式错误")
		return
	}

	var conds []string
	var args []any

	switch req.Mode {
	case "selected":
		if len(req.SelectedIDs) == 0 {
			writeJSON(w, http.StatusOK, map[string]any{"total": 0, "items": []any{}})
			return
		}
		ph := make([]string, len(req.SelectedIDs))
		for i, id := range req.SelectedIDs {
			ph[i] = "?"
			args = append(args, id)
		}
		conds = append(conds, fmt.Sprintf("id IN (%s)", strings.Join(ph, ",")))
	case "pending":
		conds = append(conds, pushStatusSQLCondition("pending"))
	case "failed":
		conds = append(conds, pushStatusSQLCondition("failed"))
	case "filtered":
		f := req.Filters
		if q := strings.TrimSpace(f.Q); q != "" {
			like := "%" + q + "%"
			conds = append(conds, `(issue_no LIKE ? OR title LIKE ? OR component_name LIKE ? OR component_supplier LIKE ? OR component_pn LIKE ? OR defect_symptom LIKE ? OR project_name LIKE ? OR server_vendor LIKE ?)`)
			args = append(args, like, like, like, like, like, like, like, like)
		}
		if v := strings.TrimSpace(f.Source); v != "" && v != "all" {
			conds = append(conds, `source = ?`)
			args = append(args, v)
		}
		if v := strings.TrimSpace(f.Severity); v != "" && v != "all" {
			conds = append(conds, `severity = ?`)
			args = append(args, v)
		}
		if v := strings.TrimSpace(f.ImpactDelivery); v != "" && v != "all" {
			conds = append(conds, `impact_delivery = ?`)
			args = append(args, v)
		}
		if v := strings.TrimSpace(f.Status); v != "" && v != "all" {
			conds = append(conds, `status = ?`)
			args = append(args, v)
		}
		if v := strings.TrimSpace(f.PushStatus); v != "" && v != "all" {
			if c := pushStatusSQLCondition(v); c != "" {
				conds = append(conds, c)
			}
		}
		if v := strings.TrimSpace(f.DateFrom); v != "" {
			conds = append(conds, `occurred_date >= ?`)
			args = append(args, v)
		}
		if v := strings.TrimSpace(f.DateTo); v != "" {
			conds = append(conds, `occurred_date <= ?`)
			args = append(args, v)
		}
	default:
		writeError(w, http.StatusBadRequest, "不支持的数据选择模式")
		return
	}

	where := ""
	if len(conds) > 0 {
		where = " WHERE " + strings.Join(conds, " AND ")
	}

	var total int
	if err := h.DB.QueryRow(`SELECT COUNT(*) FROM issues`+where, args...).Scan(&total); err != nil {
		writeError(w, http.StatusInternalServerError, "统计匹配单据失败")
		return
	}

	query := `SELECT ` + issueSelectCols + ` FROM issues` + where + ` ORDER BY id DESC LIMIT ?`
	queryArgs := append(append([]any{}, args...), maxPushItemsPerRequest)
	rows, err := h.DB.Query(query, queryArgs...)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "查询匹配单据失败")
		return
	}
	defer rows.Close()

	items := make([]models.Issue, 0)
	for rows.Next() {
		if it, err := scanIssue(rows); err == nil {
			items = append(items, it)
		}
	}
	h.attachPushStatuses(items)

	writeJSON(w, http.StatusOK, map[string]any{
		"total": total,
		"limit": maxPushItemsPerRequest,
		"items": items,
	})
}

func sanitizePushFields(fields []string) []string {
	if len(fields) == 0 {
		return append([]string{}, defaultPushFields...)
	}
	seen := map[string]bool{"issue_no": true}
	out := []string{"issue_no"}
	for _, f := range fields {
		f = strings.TrimSpace(f)
		if f == "" || seen[f] || !allowedPushFields[f] {
			continue
		}
		seen[f] = true
		out = append(out, f)
	}
	return out
}

func issueToSelectedMap(it models.Issue, fields []string, publicBaseURL string) map[string]any {
	report8D := it.Report8D
	if strings.HasPrefix(report8D, "/api/uploads/") && publicBaseURL != "" {
		report8D = strings.TrimRight(publicBaseURL, "/") + report8D
	}
	all := map[string]any{
		"issue_no":              it.IssueNo,
		"title":                 it.Title,
		"occurred_date":         it.OccurredDate,
		"source":                it.Source,
		"component_name":        it.ComponentName,
		"component_supplier":    it.ComponentSupplier,
		"component_pn":          it.ComponentPN,
		"defect_symptom":        it.DefectSymptom,
		"component_defect_rate": it.ComponentDefectRate,
		"component_batch":       it.ComponentBatch,
		"severity":              it.Severity,
		"original_mpn":          it.OriginalMPN,
		"server_vendor":         it.ServerVendor,
		"project_name":          it.ProjectName,
		"work_order_no":         it.WorkOrderNo,
		"system_defect_rate":    it.SystemDefectRate,
		"package_name":          it.PackageName,
		"server_sn":             it.ServerSN,
		"fault_code":            it.FaultCode,
		"root_cause":            it.RootCause,
		"short_term_action":     it.ShortTermAction,
		"long_term_action":      it.LongTermAction,
		"responsibility":        it.Responsibility,
		"report_8d":             report8D,
		"due_date":              it.DueDate,
		"impact_delivery":       it.ImpactDelivery,
		"status":                it.Status,
		"created_by_name":       it.CreatedByName,
		"created_at":            it.CreatedAt,
		"updated_at":            it.UpdatedAt,
	}

	m := make(map[string]any, len(fields)+1)
	m["issue_no"] = it.IssueNo
	m["updated_at"] = it.UpdatedAt
	for _, f := range fields {
		if v, ok := all[f]; ok {
			m[f] = v
		}
	}
	return m
}

func sendWebhookRequest(target models.PushTarget, event, deliveryID string, rawBody []byte) (int, string, int64, map[string]string, error) {
	timeout := time.Duration(target.TimeoutSec) * time.Second
	if timeout <= 0 {
		timeout = 15 * time.Second
	}
	client := &http.Client{Timeout: timeout}

	req, err := http.NewRequest(http.MethodPost, target.URL, bytes.NewReader(rawBody))
	if err != nil {
		return 0, "", 0, nil, fmt.Errorf("构造请求失败: %w", err)
	}

	ts := strconv.FormatInt(time.Now().Unix(), 10)
	sig := computeWebhookSignature(target.SigningSecret, ts, rawBody)

	reqHeaders := map[string]string{
		"Content-Type":     "application/json; charset=utf-8",
		"X-BS-Event":       event,
		"X-BS-Delivery-Id": deliveryID,
		"X-BS-Timestamp":   ts,
	}
	if sig != "" {
		reqHeaders["X-BS-Signature"] = sig
	}
	for k, v := range reqHeaders {
		req.Header.Set(k, v)
	}
	if target.AuthToken != "" {
		req.Header.Set("Authorization", "Bearer "+target.AuthToken)
		reqHeaders["Authorization"] = "Bearer ••••••••"
	}

	start := time.Now()
	resp, err := client.Do(req)
	durationMs := time.Since(start).Milliseconds()
	if err != nil {
		return 0, "", durationMs, reqHeaders, fmt.Errorf("请求第三方服务失败: %w", err)
	}
	defer resp.Body.Close()

	bodyBytes, _ := io.ReadAll(io.LimitReader(resp.Body, 64*1024))
	return resp.StatusCode, string(bodyBytes), durationMs, reqHeaders, nil
}

func truncateString(s string, maxLen int) string {
	if len(s) <= maxLen {
		return s
	}
	return s[:maxLen] + "...(truncated)"
}

func (h *Handler) ExecutePush(w http.ResponseWriter, r *http.Request) {
	var req struct {
		TargetID       int64    `json:"target_id"`
		IssueIDs       []int64  `json:"issue_ids"`
		SelectedFields []string `json:"selected_fields"`
		Mode           string   `json:"mode"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "参数格式错误")
		return
	}
	if req.TargetID <= 0 {
		writeError(w, http.StatusBadRequest, "请选择推送目标")
		return
	}
	if len(req.IssueIDs) == 0 {
		writeError(w, http.StatusBadRequest, "请至少选择一条要推送的问题单")
		return
	}
	if len(req.IssueIDs) > maxPushItemsPerRequest {
		writeError(w, http.StatusBadRequest, fmt.Sprintf("单次最多推送 %d 条问题单，请缩小筛选范围", maxPushItemsPerRequest))
		return
	}
	if req.Mode != "retry" {
		req.Mode = "manual"
	}

	target, err := h.getPushTargetByID(req.TargetID)
	if err != nil {
		writeError(w, http.StatusNotFound, "推送目标不存在")
		return
	}
	if !target.Enabled {
		writeError(w, http.StatusBadRequest, "该推送目标已停用，请先启用或切换其他目标")
		return
	}

	claims := auth.GetClaims(r.Context())
	var dept string
	_ = h.DB.QueryRow(`SELECT department FROM users WHERE id = ?`, claims.UserID).Scan(&dept)

	fields := sanitizePushFields(req.SelectedFields)
	batches, totalSuccess, totalFailed, err := h.pushIssuesToTarget(target, req.IssueIDs, fields, req.Mode, claims, dept)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"total_count":   totalSuccess + totalFailed,
		"success_count": totalSuccess,
		"failed_count":  totalFailed,
		"batches":       batches,
	})
}

func (h *Handler) pushIssuesToTarget(
	target models.PushTarget,
	issueIDs []int64,
	fields []string,
	mode string,
	claims *auth.Claims,
	department string,
) ([]models.PushBatch, int, int, error) {
	// Deduplicate issueIDs while preserving order
	uniqIDs := make([]int64, 0, len(issueIDs))
	seen := make(map[int64]bool, len(issueIDs))
	for _, id := range issueIDs {
		if id > 0 && !seen[id] {
			seen[id] = true
			uniqIDs = append(uniqIDs, id)
		}
	}
	if len(uniqIDs) == 0 {
		return nil, 0, 0, fmt.Errorf("未找到有效的问题单 ID")
	}

	ph := make([]string, len(uniqIDs))
	args := make([]any, len(uniqIDs))
	for i, id := range uniqIDs {
		ph[i] = "?"
		args[i] = id
	}
	rows, err := h.DB.Query(`SELECT `+issueSelectCols+` FROM issues WHERE id IN (`+strings.Join(ph, ",")+`) ORDER BY id DESC`, args...)
	if err != nil {
		return nil, 0, 0, fmt.Errorf("查询问题单失败")
	}
	defer rows.Close()

	allIssues := make([]models.Issue, 0, len(uniqIDs))
	for rows.Next() {
		if it, err := scanIssue(rows); err == nil {
			allIssues = append(allIssues, it)
		}
	}
	if len(allIssues) == 0 {
		return nil, 0, 0, fmt.Errorf("所选问题单不存在或已被删除")
	}

	fieldsJSONBytes, _ := json.Marshal(fields)
	fieldsJSON := string(fieldsJSONBytes)

	resultBatches := make([]models.PushBatch, 0)
	grandSuccess := 0
	grandFailed := 0

	for start := 0; start < len(allIssues); start += pushChunkSize {
		end := start + pushChunkSize
		if end > len(allIssues) {
			end = len(allIssues)
		}
		chunk := allIssues[start:end]

		deliveryID := generateDeliveryID("dlv")
		mappedItems := make([]map[string]any, 0, len(chunk))
		for _, it := range chunk {
			mappedItems = append(mappedItems, issueToSelectedMap(it, fields, target.PublicBaseURL))
		}

		envelope := map[string]any{
			"schema_version": "1.0",
			"delivery_id":    deliveryID,
			"event":          "issue.batch_push",
			"mode":           mode,
			"pushed_at":      time.Now().Format(time.RFC3339),
			"pushed_by": map[string]string{
				"username":     claims.Username,
				"display_name": claims.DisplayName,
				"department":   department,
			},
			"selected_fields": fields,
			"total_count":     len(mappedItems),
			"items":           mappedItems,
		}
		rawBody, _ := json.Marshal(envelope)

		httpStatus, respBody, durationMs, _, sendErr := sendWebhookRequest(target, "issue.batch_push", deliveryID, rawBody)

		// Interpret response
		type itemResult struct {
			status     string
			externalID string
			errMsg     string
		}
		perItem := make(map[string]itemResult, len(chunk))
		batchErrMsg := ""

		if sendErr != nil {
			batchErrMsg = sendErr.Error()
			for _, it := range chunk {
				perItem[it.IssueNo] = itemResult{status: "failed", errMsg: batchErrMsg}
			}
		} else if httpStatus < 200 || httpStatus >= 300 {
			batchErrMsg = fmt.Sprintf("第三方返回 HTTP %d", httpStatus)
			for _, it := range chunk {
				perItem[it.IssueNo] = itemResult{status: "failed", errMsg: batchErrMsg}
			}
		} else {
			var ack struct {
				Code    *int   `json:"code"`
				Message string `json:"message"`
				Results []struct {
					IssueNo    string `json:"issue_no"`
					Status     string `json:"status"`
					ExternalID string `json:"external_id"`
					Error      string `json:"error"`
				} `json:"results"`
			}
			if err := json.Unmarshal([]byte(respBody), &ack); err != nil {
				batchErrMsg = "第三方响应不是合法的 JSON 格式"
				for _, it := range chunk {
					perItem[it.IssueNo] = itemResult{status: "failed", errMsg: batchErrMsg}
				}
			} else if ack.Code != nil && *ack.Code != 0 {
				batchErrMsg = fmt.Sprintf("第三方业务拒绝 (code=%d): %s", *ack.Code, ack.Message)
				for _, it := range chunk {
					perItem[it.IssueNo] = itemResult{status: "failed", errMsg: batchErrMsg}
				}
			} else {
				// Default accepted for all items, then overlay per-item results if returned
				for _, it := range chunk {
					perItem[it.IssueNo] = itemResult{status: "success"}
				}
				for _, r := range ack.Results {
					if r.IssueNo == "" {
						continue
					}
					if strings.EqualFold(r.Status, "rejected") || strings.EqualFold(r.Status, "failed") || strings.EqualFold(r.Status, "error") {
						msg := strings.TrimSpace(r.Error)
						if msg == "" {
							msg = "第三方拒绝该条记录"
						}
						perItem[r.IssueNo] = itemResult{status: "failed", externalID: r.ExternalID, errMsg: msg}
					} else {
						perItem[r.IssueNo] = itemResult{status: "success", externalID: r.ExternalID}
					}
				}
			}
		}

		successCnt := 0
		failedCnt := 0
		for _, it := range chunk {
			if perItem[it.IssueNo].status == "success" {
				successCnt++
			} else {
				failedCnt++
			}
		}
		if batchErrMsg == "" && failedCnt > 0 {
			batchErrMsg = fmt.Sprintf("部分单据被第三方拒绝（成功 %d / 失败 %d）", successCnt, failedCnt)
		}

		now := time.Now().Format("2006-01-02 15:04:05")
		res, err := h.DB.Exec(
			`INSERT INTO push_batches
			 (delivery_id, target_id, target_name, target_url, event, mode, selected_fields, total_count, success_count, failed_count,
			  http_status, duration_ms, request_body, response_body, error_message, pushed_by, pushed_by_name, created_at)
			 VALUES (?, ?, ?, ?, 'issue.batch_push', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			deliveryID, target.ID, target.Name, target.URL, mode, fieldsJSON,
			len(chunk), successCnt, failedCnt, httpStatus, durationMs,
			truncateString(string(rawBody), 65536), truncateString(respBody, 16384), batchErrMsg,
			claims.UserID, claims.DisplayName, now,
		)
		var batchID int64
		if err == nil {
			batchID, _ = res.LastInsertId()
			stmt, sErr := h.DB.Prepare(`
				INSERT INTO push_batch_items (batch_id, issue_id, issue_no, status, external_id, error_message, issue_updated_at, created_at)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
			if sErr == nil {
				for _, it := range chunk {
					ir := perItem[it.IssueNo]
					_, _ = stmt.Exec(batchID, it.ID, it.IssueNo, ir.status, ir.externalID, ir.errMsg, it.UpdatedAt, now)
				}
				stmt.Close()
			}
		}

		grandSuccess += successCnt
		grandFailed += failedCnt
		resultBatches = append(resultBatches, models.PushBatch{
			ID:             batchID,
			DeliveryID:     deliveryID,
			TargetID:       target.ID,
			TargetName:     target.Name,
			TargetURL:      target.URL,
			Event:          "issue.batch_push",
			Mode:           mode,
			SelectedFields: fields,
			TotalCount:     len(chunk),
			SuccessCount:   successCnt,
			FailedCount:    failedCnt,
			HTTPStatus:     httpStatus,
			DurationMs:     durationMs,
			ErrorMessage:   batchErrMsg,
			PushedBy:       claims.UserID,
			PushedByName:   claims.DisplayName,
			CreatedAt:      now,
		})
	}

	return resultBatches, grandSuccess, grandFailed, nil
}

// ---------- Push Logs & Retry ----------

func (h *Handler) ListPushLogs(w http.ResponseWriter, r *http.Request) {
	page, _ := strconv.Atoi(r.URL.Query().Get("page"))
	if page < 1 {
		page = 1
	}
	pageSize, _ := strconv.Atoi(r.URL.Query().Get("page_size"))
	if pageSize < 1 || pageSize > 100 {
		pageSize = 20
	}
	offset := (page - 1) * pageSize

	var conds []string
	var args []any
	if tid := strings.TrimSpace(r.URL.Query().Get("target_id")); tid != "" && tid != "all" {
		if n, err := strconv.ParseInt(tid, 10, 64); err == nil {
			conds = append(conds, `target_id = ?`)
			args = append(args, n)
		}
	}
	if mode := strings.TrimSpace(r.URL.Query().Get("mode")); mode != "" && mode != "all" {
		conds = append(conds, `mode = ?`)
		args = append(args, mode)
	}
	where := ""
	if len(conds) > 0 {
		where = " WHERE " + strings.Join(conds, " AND ")
	}

	var total int
	if err := h.DB.QueryRow(`SELECT COUNT(*) FROM push_batches`+where, args...).Scan(&total); err != nil {
		writeError(w, http.StatusInternalServerError, "查询推送记录总数失败")
		return
	}

	query := `SELECT id, delivery_id, target_id, target_name, target_url, event, mode, selected_fields,
	                 total_count, success_count, failed_count, http_status, duration_ms, error_message,
	                 pushed_by, pushed_by_name, created_at
	          FROM push_batches` + where + ` ORDER BY id DESC LIMIT ? OFFSET ?`
	queryArgs := append(append([]any{}, args...), pageSize, offset)
	rows, err := h.DB.Query(query, queryArgs...)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "查询推送记录失败")
		return
	}
	defer rows.Close()

	items := make([]models.PushBatch, 0)
	for rows.Next() {
		var b models.PushBatch
		var fieldsJSON string
		if err := rows.Scan(
			&b.ID, &b.DeliveryID, &b.TargetID, &b.TargetName, &b.TargetURL, &b.Event, &b.Mode, &fieldsJSON,
			&b.TotalCount, &b.SuccessCount, &b.FailedCount, &b.HTTPStatus, &b.DurationMs, &b.ErrorMessage,
			&b.PushedBy, &b.PushedByName, &b.CreatedAt,
		); err != nil {
			continue
		}
		_ = json.Unmarshal([]byte(fieldsJSON), &b.SelectedFields)
		if b.SelectedFields == nil {
			b.SelectedFields = []string{}
		}
		items = append(items, b)
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"items":     items,
		"total":     total,
		"page":      page,
		"page_size": pageSize,
	})
}

func (h *Handler) GetPushLog(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, http.StatusBadRequest, "无效的推送记录 ID")
		return
	}

	var b models.PushBatch
	var fieldsJSON string
	err = h.DB.QueryRow(
		`SELECT id, delivery_id, target_id, target_name, target_url, event, mode, selected_fields,
		        total_count, success_count, failed_count, http_status, duration_ms,
		        request_body, response_body, error_message, pushed_by, pushed_by_name, created_at
		 FROM push_batches WHERE id = ?`, id,
	).Scan(
		&b.ID, &b.DeliveryID, &b.TargetID, &b.TargetName, &b.TargetURL, &b.Event, &b.Mode, &fieldsJSON,
		&b.TotalCount, &b.SuccessCount, &b.FailedCount, &b.HTTPStatus, &b.DurationMs,
		&b.RequestBody, &b.ResponseBody, &b.ErrorMessage, &b.PushedBy, &b.PushedByName, &b.CreatedAt,
	)
	if err != nil {
		if err == sql.ErrNoRows {
			writeError(w, http.StatusNotFound, "推送记录不存在")
		} else {
			writeError(w, http.StatusInternalServerError, "查询推送详情失败")
		}
		return
	}
	_ = json.Unmarshal([]byte(fieldsJSON), &b.SelectedFields)
	if b.SelectedFields == nil {
		b.SelectedFields = []string{}
	}

	rows, err := h.DB.Query(
		`SELECT id, batch_id, issue_id, issue_no, status, external_id, error_message, issue_updated_at, created_at
		 FROM push_batch_items WHERE batch_id = ? ORDER BY id ASC`, id,
	)
	b.Items = make([]models.PushBatchItem, 0)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var it models.PushBatchItem
			if rows.Scan(&it.ID, &it.BatchID, &it.IssueID, &it.IssueNo, &it.Status, &it.ExternalID, &it.ErrorMessage, &it.IssueUpdatedAt, &it.CreatedAt) == nil {
				b.Items = append(b.Items, it)
			}
		}
	}

	writeJSON(w, http.StatusOK, b)
}

func (h *Handler) RetryPushLog(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, http.StatusBadRequest, "无效的推送记录 ID")
		return
	}

	var targetID int64
	var fieldsJSON string
	if err := h.DB.QueryRow(`SELECT target_id, selected_fields FROM push_batches WHERE id = ?`, id).Scan(&targetID, &fieldsJSON); err != nil {
		writeError(w, http.StatusNotFound, "推送记录不存在")
		return
	}

	target, err := h.getPushTargetByID(targetID)
	if err != nil {
		writeError(w, http.StatusBadRequest, "原推送目标已被删除，请重新发起推送")
		return
	}
	if !target.Enabled {
		writeError(w, http.StatusBadRequest, "原推送目标已停用")
		return
	}

	rows, err := h.DB.Query(`SELECT issue_id FROM push_batch_items WHERE batch_id = ? AND status = 'failed' ORDER BY id ASC`, id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "查询失败单据失败")
		return
	}
	defer rows.Close()

	failedIDs := make([]int64, 0)
	for rows.Next() {
		var issueID int64
		if rows.Scan(&issueID) == nil {
			failedIDs = append(failedIDs, issueID)
		}
	}
	if len(failedIDs) == 0 {
		writeError(w, http.StatusBadRequest, "该批次没有需要重试的失败单据")
		return
	}

	var fields []string
	_ = json.Unmarshal([]byte(fieldsJSON), &fields)
	fields = sanitizePushFields(fields)

	claims := auth.GetClaims(r.Context())
	var dept string
	_ = h.DB.QueryRow(`SELECT department FROM users WHERE id = ?`, claims.UserID).Scan(&dept)

	batches, totalSuccess, totalFailed, err := h.pushIssuesToTarget(target, failedIDs, fields, "retry", claims, dept)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"total_count":   totalSuccess + totalFailed,
		"success_count": totalSuccess,
		"failed_count":  totalFailed,
		"batches":       batches,
	})
}

func (h *Handler) ListIssuePushHistory(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, http.StatusBadRequest, "无效的问题单 ID")
		return
	}
	rows, err := h.DB.Query(`
		SELECT pbi.id, pbi.batch_id, pbi.issue_id, pbi.issue_no, pbi.status, pbi.external_id,
		       pbi.error_message, pbi.issue_updated_at, pbi.created_at,
		       COALESCE(pb.target_name, ''), COALESCE(pb.delivery_id, '')
		FROM push_batch_items pbi
		LEFT JOIN push_batches pb ON pb.id = pbi.batch_id
		WHERE pbi.issue_id = ?
		ORDER BY pbi.id DESC
		LIMIT 20`, id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "查询单据推送历史失败")
		return
	}
	defer rows.Close()

	items := make([]models.PushBatchItem, 0)
	for rows.Next() {
		var it models.PushBatchItem
		if rows.Scan(
			&it.ID, &it.BatchID, &it.IssueID, &it.IssueNo, &it.Status, &it.ExternalID,
			&it.ErrorMessage, &it.IssueUpdatedAt, &it.CreatedAt, &it.TargetName, &it.DeliveryID,
		) == nil {
			items = append(items, it)
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}
