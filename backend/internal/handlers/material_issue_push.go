package handlers

import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"bs-issue-portal/internal/models"
)

const maxManualPushIssues = 100

var materialIssuePushKeyMu sync.Mutex

type materialIssuePushSettings struct {
	DailyEnabled         bool
	DailyTime            string
	EndpointURL          string
	EncryptedBearerToken string
	LastScheduledDate    string
	LastRunAt            string
	LastRunSummary       string
}

type materialIssuePushSettingsResponse struct {
	DailyEnabled      bool   `json:"dailyEnabled"`
	DailyTime         string `json:"dailyTime"`
	EndpointURL       string `json:"endpointUrl"`
	TokenConfigured   bool   `json:"tokenConfigured"`
	LastScheduledDate string `json:"lastScheduledDate"`
	LastRunAt         string `json:"lastRunAt"`
	LastRunSummary    string `json:"lastRunSummary"`
}

type updateMaterialIssuePushSettingsRequest struct {
	DailyEnabled bool   `json:"dailyEnabled"`
	DailyTime    string `json:"dailyTime"`
	EndpointURL  string `json:"endpointUrl"`
	BearerToken  string `json:"bearerToken"`
	ClearToken   bool   `json:"clearToken"`
}

type pushMaterialIssuesRequest struct {
	IssueIDs       []int64 `json:"issueIds"`
	Force          bool    `json:"force"`
	EndpointURL    string  `json:"endpointUrl,omitempty"`
	EncryptedToken string  `json:"encryptedToken,omitempty"`
}

type materialIssuePushResult struct {
	ID         int64  `json:"id"`
	IssueNo    string `json:"issueNo"`
	Status     string `json:"status"`
	Message    string `json:"message"`
	HTTPStatus int    `json:"httpStatus,omitempty"`
}

type materialIssuePushResponse struct {
	Results      []materialIssuePushResult `json:"results"`
	SuccessCount int                       `json:"successCount"`
	FailedCount  int                       `json:"failedCount"`
	SkippedCount int                       `json:"skippedCount"`
}

type materialIssuePushPayload struct {
	SourceType         string           `json:"sourceType"`
	Severity           string           `json:"severity"`
	Title              string           `json:"title"`
	MaterialName       string           `json:"materialName"`
	Responsibility     string           `json:"responsibility,omitempty"`
	PackageName        string           `json:"packageName"`
	DeliveryImpactFlag bool             `json:"deliveryImpactFlag"`
	RootCauseText      string           `json:"rootCauseText"`
	IssueOccurredAt    string           `json:"issueOccurredAt"`
	DueAt              string           `json:"dueAt,omitempty"`
	MaterialCode       string           `json:"materialCode"`
	SupplierName       string           `json:"supplierName"`
	BatchNo            string           `json:"batchNo"`
	OriginalMpn        string           `json:"originalMpn,omitempty"`
	ComponentFaultRate string           `json:"componentFaultRate"`
	ServerVendor       string           `json:"serverVendor"`
	MachineProjectName string           `json:"machineProjectName"`
	WoNo               string           `json:"woNo,omitempty"`
	ServerSn           string           `json:"serverSn,omitempty"`
	MachineFaultRate   string           `json:"machineFaultRate"`
	FaultCode          string           `json:"faultCode,omitempty"`
	Symptom            string           `json:"symptom"`
	Fru                string           `json:"fru,omitempty"`
	ProjectCode        string           `json:"projectCode"`
	ProjectStage       string           `json:"projectStage,omitempty"`
	ShortTermMeasure   string           `json:"shortTermMeasure"`
	LongTermMeasure    string           `json:"longTermMeasure"`
	D8Report           []map[string]any `json:"d8Report"`
	SourceRefID        string           `json:"sourceRefId"`
	SourceRefNo        string           `json:"sourceRefNo"`
}

func (h *Handler) GetMaterialIssuePushSettings(w http.ResponseWriter, _ *http.Request) {
	settings, err := h.loadMaterialIssuePushSettings()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "读取 Push 设置失败")
		return
	}
	writeJSON(w, http.StatusOK, settings.public())
}

func (h *Handler) UpdateMaterialIssuePushSettings(w http.ResponseWriter, r *http.Request) {
	var req updateMaterialIssuePushSettingsRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "Push 设置格式无效")
		return
	}

	req.DailyTime = strings.TrimSpace(req.DailyTime)
	req.EndpointURL = strings.TrimSpace(req.EndpointURL)
	req.BearerToken = strings.TrimSpace(req.BearerToken)
	if _, err := time.Parse("15:04", req.DailyTime); err != nil {
		writeError(w, http.StatusBadRequest, "每日 Push 时间格式应为 HH:MM")
		return
	}
	if req.EndpointURL != "" {
		if err := validatePushEndpoint(req.EndpointURL); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
	}
	if req.DailyEnabled && req.EndpointURL == "" {
		writeError(w, http.StatusBadRequest, "启用每日 Push 前请先填写接口地址")
		return
	}

	settings, err := h.loadMaterialIssuePushSettings()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "读取现有 Push 设置失败")
		return
	}
	if req.ClearToken {
		settings.EncryptedBearerToken = ""
	} else if req.BearerToken != "" {
		settings.EncryptedBearerToken, err = encryptMaterialIssuePushToken(req.BearerToken)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "安全保存 Bearer Token 失败")
			return
		}
	}

	settings.DailyEnabled = req.DailyEnabled
	settings.DailyTime = req.DailyTime
	settings.EndpointURL = req.EndpointURL
	updatedAt := time.Now().In(materialIssuePushLocation()).Format("2006-01-02 15:04:05")
	if _, err := h.DB.Exec(`
		UPDATE material_issue_push_settings
		SET daily_enabled = ?, daily_time = ?, endpoint_url = ?, bearer_token = ?, updated_at = ?
		WHERE id = 1`,
		boolToInt(settings.DailyEnabled), settings.DailyTime, settings.EndpointURL,
		settings.EncryptedBearerToken, updatedAt,
	); err != nil {
		writeError(w, http.StatusInternalServerError, "保存 Push 设置失败")
		return
	}
	writeJSON(w, http.StatusOK, settings.public())
}

func (h *Handler) PushMaterialIssues(w http.ResponseWriter, r *http.Request) {
	var req pushMaterialIssuesRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "Push 请求格式无效")
		return
	}
	if len(req.IssueIDs) == 0 {
		writeError(w, http.StatusBadRequest, "请至少选择一条物料问题单")
		return
	}
	if len(req.IssueIDs) > maxManualPushIssues {
		writeError(w, http.StatusBadRequest, fmt.Sprintf("单次最多 Push %d 条记录", maxManualPushIssues))
		return
	}

	settings, err := h.loadMaterialIssuePushSettings()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "读取 Push 设置失败")
		return
	}
	if settings.EndpointURL == "" {
		writeError(w, http.StatusBadRequest, "尚未设置 Push 接口地址，请先联系管理员配置")
		return
	}
	_, err = decryptMaterialIssuePushToken(settings.EncryptedBearerToken)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "无法读取已保存的 Bearer Token，请管理员重新设置")
		return
	}

	req.EndpointURL = settings.EndpointURL
	req.EncryptedToken = settings.EncryptedBearerToken
	raw, _ := json.Marshal(req)
	idBytes := make([]byte, 16)
	if _, err := rand.Read(idBytes); err != nil {
		writeError(w, 500, "创建批次失败")
		return
	}
	id := hex.EncodeToString(idBytes)
	if _, err := h.DB.Exec(`INSERT INTO material_issue_push_jobs(id,request_json,created_at) VALUES(?,?,?)`, id, string(raw), time.Now().Format(time.RFC3339)); err != nil {
		writeError(w, 500, "保存批次失败")
		return
	}
	go h.processMaterialIssuePushJobs()
	writeJSON(w, http.StatusAccepted, map[string]string{"jobId": id})
}

func (h *Handler) GetMaterialIssuePushJob(w http.ResponseWriter, r *http.Request) {
	var status, raw string
	if err := h.DB.QueryRow(`SELECT status,response_json FROM material_issue_push_jobs WHERE id=?`, r.PathValue("id")).Scan(&status, &raw); err != nil {
		writeError(w, 404, "批次不存在")
		return
	}
	var result materialIssuePushResponse
	_ = json.Unmarshal([]byte(raw), &result)
	writeJSON(w, 200, map[string]any{"status": status, "result": result})
}

func (h *Handler) processMaterialIssuePushJobs() {
	h.pushMu.Lock()
	defer h.pushMu.Unlock()
	for {
		var id, raw, previous string
		if err := h.DB.QueryRow(`SELECT id,request_json,response_json FROM material_issue_push_jobs WHERE status='queued' ORDER BY created_at LIMIT 1`).Scan(&id, &raw, &previous); err != nil {
			return
		}
		var req pushMaterialIssuesRequest
		_ = json.Unmarshal([]byte(raw), &req)
		var response materialIssuePushResponse
		_ = json.Unmarshal([]byte(previous), &response)
		settings := materialIssuePushSettings{EndpointURL: req.EndpointURL, EncryptedBearerToken: req.EncryptedToken}
		token, err := decryptMaterialIssuePushToken(settings.EncryptedBearerToken)
		if err != nil {
			for _, issueID := range req.IssueIDs {
				response.Results = append(response.Results, materialIssuePushResult{ID: issueID, Status: "failed", Message: "无法读取批次凭证，请重新配置后重试"})
				response.FailedCount++
			}
			data, _ := json.Marshal(response)
			h.DB.Exec(`UPDATE material_issue_push_jobs SET status='completed',response_json=? WHERE id=?`, string(data), id)
			continue
		}
		seen := map[int64]bool{}
		for _, result := range response.Results {
			seen[result.ID] = true
		}
		for _, issueID := range req.IssueIDs {
			if seen[issueID] {
				continue
			}
			seen[issueID] = true
			result := materialIssuePushResult{ID: issueID, Status: "failed", Message: "问题单不存在"}
			item, err := h.getMaterialIssueForPush(issueID)
			if err == nil {
				result = h.pushMaterialIssue(context.Background(), item, settings, token, "manual", req.Force)
			}
			response.Results = append(response.Results, result)
			switch result.Status {
			case "success":
				response.SuccessCount++
			case "skipped":
				response.SkippedCount++
			default:
				response.FailedCount++
			}
			data, _ := json.Marshal(response)
			if _, err := h.DB.Exec(`UPDATE material_issue_push_jobs SET response_json=? WHERE id=?`, string(data), id); err != nil {
				return
			}
		}
		if _, err := h.DB.Exec(`UPDATE material_issue_push_jobs SET status='completed' WHERE id=?`, id); err != nil {
			return
		}
	}
}

func (h *Handler) RunMaterialIssuePushScheduler() {
	h.processMaterialIssuePushJobs()
	h.runScheduledMaterialIssuePush()
	ticker := time.NewTicker(30 * time.Second)
	defer ticker.Stop()
	for range ticker.C {
		h.processMaterialIssuePushJobs()
		h.runScheduledMaterialIssuePush()
	}
}

func (h *Handler) runScheduledMaterialIssuePush() {
	location := materialIssuePushLocation()
	now := time.Now().In(location)
	today := now.Format("2006-01-02")
	settings, err := h.loadMaterialIssuePushSettings()
	if err != nil {
		log.Printf("material issue push scheduler: load settings: %v", err)
		return
	}
	if !settings.DailyEnabled || settings.EndpointURL == "" || now.Format("15:04") < settings.DailyTime {
		return
	}

	h.pushMu.Lock()
	defer h.pushMu.Unlock()

	settings, err = h.loadMaterialIssuePushSettings()
	if err != nil || !settings.DailyEnabled || settings.EndpointURL == "" || now.Format("15:04") < settings.DailyTime {
		return
	}
	token, err := decryptMaterialIssuePushToken(settings.EncryptedBearerToken)
	if err != nil {
		log.Printf("material issue push scheduler: decrypt token: %v", err)
		return
	}
	issues, err := h.materialIssuesCreatedOn(today, location)
	if err != nil {
		log.Printf("material issue push scheduler: load today's issues: %v", err)
		return
	}

	response := materialIssuePushResponse{Results: make([]materialIssuePushResult, 0, len(issues))}
	for _, item := range issues {
		result := h.pushMaterialIssue(context.Background(), item, settings, token, "scheduled", false)
		response.Results = append(response.Results, result)
		switch result.Status {
		case "success":
			response.SuccessCount++
		case "skipped":
			response.SkippedCount++
		default:
			response.FailedCount++
		}
	}

	summary := fmt.Sprintf("成功 %d 条 · 失败 %d 条 · 跳过 %d 条", response.SuccessCount, response.FailedCount, response.SkippedCount)
	if len(issues) == 0 {
		summary = "今日无新增数据"
	}
	completedAt := now.Format("2006-01-02 15:04:05")
	if response.SuccessCount+response.FailedCount > 0 || settings.LastScheduledDate != today {
		if _, err := h.DB.Exec(`
		UPDATE material_issue_push_settings
		SET last_scheduled_date = ?, last_run_at = ?, last_run_summary = ?
		WHERE id = 1`, today, completedAt, summary); err != nil {
			log.Printf("material issue push scheduler: save run result: %v", err)
		}
	}
}

func (h *Handler) pushMaterialIssue(ctx context.Context, item models.MaterialIssue, settings materialIssuePushSettings, token, trigger string, force bool) materialIssuePushResult {
	result := materialIssuePushResult{ID: item.ID, IssueNo: item.IssueNo}
	if !force {
		var pushed int
		err := h.DB.QueryRow(`
			SELECT EXISTS(
				SELECT 1 FROM material_issue_push_logs
				WHERE issue_id = ? AND endpoint_url = ? AND status = 'success'
			)`, item.ID, settings.EndpointURL).Scan(&pushed)
		if err != nil {
			result.Status = "failed"
			result.Message = "读取历史 Push 状态失败"
			h.recordMaterialIssuePush(item, settings.EndpointURL, trigger, result.Status, 0, result.Message)
			return result
		}
		if pushed == 1 {
			result.Status = "skipped"
			result.Message = "该记录已成功 Push 到当前接口"
			return result
		}
		if trigger == "scheduled" {
			var last string
			err := h.DB.QueryRow(`SELECT created_at FROM material_issue_push_logs WHERE issue_id=? AND endpoint_url=? AND trigger_type='scheduled' ORDER BY id DESC LIMIT 1`, item.ID, settings.EndpointURL).Scan(&last)
			if err == nil {
				attemptedAt, e := time.ParseInLocation("2006-01-02 15:04:05", last, materialIssuePushLocation())
				if e == nil && time.Since(attemptedAt) < 5*time.Minute {
					result.Status = "skipped"
					result.Message = "等待失败重试"
					return result
				}
			}
		}

	}

	if err := validatePushEndpoint(settings.EndpointURL); err != nil {
		result.Status = "failed"
		result.Message = err.Error()
		h.recordMaterialIssuePush(item, settings.EndpointURL, trigger, result.Status, 0, result.Message)
		return result
	}

	body, err := json.Marshal(materialIssueToPushPayload(item))
	if err != nil {
		result.Status = "failed"
		result.Message = "序列化 Push 数据失败"
		h.recordMaterialIssuePush(item, settings.EndpointURL, trigger, result.Status, 0, result.Message)
		return result
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, settings.EndpointURL, bytes.NewReader(body))
	if err != nil {
		result.Status = "failed"
		result.Message = "创建 Push 请求失败"
		h.recordMaterialIssuePush(item, settings.EndpointURL, trigger, result.Status, 0, result.Message)
		return result
	}
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Accept", "application/json")
	if idempotencyKey := strings.TrimSpace(item.SourceRefNo); idempotencyKey != "" {
		request.Header.Set("Idempotency-Key", idempotencyKey)
	} else if item.IssueNo != "" {
		request.Header.Set("Idempotency-Key", item.IssueNo)
	}
	if token != "" {
		request.Header.Set("Authorization", "Bearer "+token)
	}

	client := &http.Client{
		Timeout: 15 * time.Second,
		CheckRedirect: func(_ *http.Request, _ []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
	resp, err := client.Do(request)
	if err != nil {
		result.Status = "failed"
		result.Message = "接口请求失败，请检查地址、网络和服务状态"
		h.recordMaterialIssuePush(item, settings.EndpointURL, trigger, result.Status, 0, result.Message)
		return result
	}
	defer resp.Body.Close()
	result.HTTPStatus = resp.StatusCode
	responseBody, _ := io.ReadAll(io.LimitReader(resp.Body, 2048))
	responseText := strings.TrimSpace(string(responseBody))
	if token != "" {
		responseText = strings.ReplaceAll(responseText, token, "[已隐藏]")
	}
	if resp.StatusCode >= http.StatusOK && resp.StatusCode < http.StatusMultipleChoices {
		result.Status = "success"
		result.Message = formatSmopSuccessMessage(responseBody)
	} else {
		result.Status = "failed"
		result.Message = fmt.Sprintf("接口返回 HTTP %d", resp.StatusCode)
		if responseText != "" {
			result.Message += ": " + truncatePushMessage(responseText, 500)
		}
	}
	if err := h.recordMaterialIssuePush(item, settings.EndpointURL, trigger, result.Status, resp.StatusCode, result.Message); err != nil && result.Status == "success" {
		result.Message = "接口已接收，但本地 Push 记录写入失败"
	}
	return result
}

func (h *Handler) getMaterialIssueForPush(id int64) (models.MaterialIssue, error) {
	row := h.DB.QueryRow(`SELECT `+materialIssueSelectCols+` FROM material_issues WHERE id = ?`, id)
	return scanMaterialIssue(row)
}

func (h *Handler) materialIssuesCreatedOn(date string, location *time.Location) ([]models.MaterialIssue, error) {
	retryIDs := map[int64]bool{}
	retryRows, err := h.DB.Query(`SELECT DISTINCT issue_id FROM material_issue_push_logs WHERE trigger_type='scheduled' AND status='failed' AND endpoint_url=(SELECT endpoint_url FROM material_issue_push_settings WHERE id=1)`)
	if err != nil {
		return nil, err
	}
	for retryRows.Next() {
		var id int64
		if err := retryRows.Scan(&id); err != nil {
			retryRows.Close()
			return nil, err
		}
		retryIDs[id] = true
	}
	err = retryRows.Err()
	retryRows.Close()
	if err != nil {
		return nil, err
	}
	rows, err := h.DB.Query(`SELECT ` + materialIssueSelectCols + ` FROM material_issues WHERE substr(created_at,1,10) >= date('now','-1 day') OR id IN (SELECT issue_id FROM material_issue_push_logs WHERE trigger_type='scheduled' AND status='failed') ORDER BY created_at ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]models.MaterialIssue, 0)
	for rows.Next() {
		item, err := scanMaterialIssue(rows)
		if err != nil {
			return nil, err
		}
		createdAt, err := parseMaterialIssueCreatedAt(item.CreatedAt)
		if err == nil && (createdAt.In(location).Format("2006-01-02") == date || retryIDs[item.ID]) {
			items = append(items, item)
		}
	}
	return items, rows.Err()
}

func parseMaterialIssueCreatedAt(value string) (time.Time, error) {
	for _, layout := range []string{time.RFC3339Nano, "2006-01-02 15:04:05", "2006-01-02T15:04:05"} {
		var parsed time.Time
		var err error
		if layout == "2006-01-02 15:04:05" || layout == "2006-01-02T15:04:05" {
			parsed, err = time.ParseInLocation(layout, value, time.UTC)
		} else {
			parsed, err = time.Parse(layout, value)
		}
		if err == nil {
			return parsed, nil
		}
	}
	return time.Time{}, fmt.Errorf("invalid created_at value")
}

func (h *Handler) loadMaterialIssuePushSettings() (materialIssuePushSettings, error) {
	var settings materialIssuePushSettings
	var enabled int
	err := h.DB.QueryRow(`
		SELECT daily_enabled, daily_time, endpoint_url, bearer_token,
			last_scheduled_date, last_run_at, last_run_summary
		FROM material_issue_push_settings WHERE id = 1`).Scan(
		&enabled, &settings.DailyTime, &settings.EndpointURL, &settings.EncryptedBearerToken,
		&settings.LastScheduledDate, &settings.LastRunAt, &settings.LastRunSummary,
	)
	if err != nil {
		return settings, err
	}
	settings.DailyEnabled = enabled == 1
	return settings, nil
}

func (settings materialIssuePushSettings) public() materialIssuePushSettingsResponse {
	return materialIssuePushSettingsResponse{
		DailyEnabled:      settings.DailyEnabled,
		DailyTime:         settings.DailyTime,
		EndpointURL:       settings.EndpointURL,
		TokenConfigured:   settings.EncryptedBearerToken != "",
		LastScheduledDate: settings.LastScheduledDate,
		LastRunAt:         settings.LastRunAt,
		LastRunSummary:    settings.LastRunSummary,
	}
}

func validatePushEndpoint(value string) error {
	parsed, err := url.Parse(value)
	if err != nil || !parsed.IsAbs() || parsed.Host == "" || (parsed.Scheme != "http" && parsed.Scheme != "https") {
		return fmt.Errorf("接口地址必须是完整的 HTTP 或 HTTPS URL")
	}
	if parsed.User != nil || parsed.Fragment != "" || parsed.RawQuery != "" {
		return fmt.Errorf("接口地址不能包含用户名、密码、查询参数或片段；鉴权请填写 Bearer Token")
	}
	return nil
}

func formatSmopSuccessMessage(responseBody []byte) string {
	var parsed struct {
		Data struct {
			IssueNo    string `json:"issueNo"`
			Duplicated bool   `json:"duplicated"`
		} `json:"data"`
	}
	if len(responseBody) > 0 && json.Unmarshal(responseBody, &parsed) == nil && parsed.Data.IssueNo != "" {
		if parsed.Data.Duplicated {
			return fmt.Sprintf("接口已接收（重复推送，SMOP 单号 %s）", parsed.Data.IssueNo)
		}
		return fmt.Sprintf("接口已接收（SMOP 单号 %s）", parsed.Data.IssueNo)
	}
	return "接口已接收"
}

func materialIssueToPushPayload(item models.MaterialIssue) materialIssuePushPayload {
	// SMOP 接口要求元素为 { bucketId, filePath }，对接初期没有 SMOP 存储坐标时传空数组
	d8Report := make([]map[string]any, 0)
	for _, entry := range item.D8Report {
		bucketID, hasBucket := entry["bucketId"]
		filePath, hasPath := entry["filePath"]
		if hasBucket && hasPath && fmt.Sprint(bucketID) != "" && fmt.Sprint(filePath) != "" {
			d8Report = append(d8Report, map[string]any{
				"bucketId": bucketID,
				"filePath": filePath,
			})
		}
	}
	dueAt := strings.TrimSpace(item.DueAt)
	if len(dueAt) >= 10 {
		dueAt = dueAt[:10]
	}
	return materialIssuePushPayload{
		SourceType:         item.SourceType,
		Severity:           item.Severity,
		Title:              item.Title,
		MaterialName:       item.MaterialName,
		Responsibility:     item.Responsibility,
		PackageName:        item.PackageName,
		DeliveryImpactFlag: item.DeliveryImpactFlag,
		RootCauseText:      item.RootCauseText,
		IssueOccurredAt:    item.IssueOccurredAt,
		DueAt:              dueAt,
		MaterialCode:       item.MaterialCode,
		SupplierName:       item.SupplierName,
		BatchNo:            item.BatchNo,
		OriginalMpn:        item.OriginalMpn,
		ComponentFaultRate: item.ComponentFaultRate,
		ServerVendor:       item.ServerVendor,
		MachineProjectName: item.MachineProjectName,
		WoNo:               item.WoNo,
		ServerSn:           item.ServerSn,
		MachineFaultRate:   item.MachineFaultRate,
		FaultCode:          item.FaultCode,
		Symptom:            item.Symptom,
		Fru:                item.Fru,
		ProjectCode:        item.ProjectCode,
		ProjectStage:       item.ProjectStage,
		ShortTermMeasure:   item.ShortTermMeasure,
		LongTermMeasure:    item.LongTermMeasure,
		D8Report:           d8Report,
		SourceRefID:        item.SourceRefId,
		SourceRefNo:        item.SourceRefNo,
	}
}

func (h *Handler) recordMaterialIssuePush(item models.MaterialIssue, endpointURL, trigger, status string, httpStatus int, message string) error {
	_, err := h.DB.Exec(`
		INSERT INTO material_issue_push_logs (
			issue_id, issue_no, endpoint_url, trigger_type, status, http_status, message, created_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		item.ID, item.IssueNo, endpointURL, trigger, status, httpStatus,
		truncatePushMessage(message, 1000), time.Now().In(materialIssuePushLocation()).Format("2006-01-02 15:04:05"),
	)
	return err
}

func truncatePushMessage(value string, maxRunes int) string {
	runes := []rune(value)
	if len(runes) <= maxRunes {
		return value
	}
	return string(runes[:maxRunes]) + "…"
}

func materialIssuePushLocation() *time.Location {
	location, err := time.LoadLocation("Asia/Shanghai")
	if err != nil {
		return time.FixedZone("Asia/Shanghai", 8*60*60)
	}
	return location
}

func nextPushDate(value string) string {
	parsed, err := time.ParseInLocation("2006-01-02", value, materialIssuePushLocation())
	if err != nil {
		return value + " 23:59:59"
	}
	return parsed.AddDate(0, 0, 1).Format("2006-01-02") + " 00:00:00"
}

func pushEncryptionKeyPath() string {
	if path := strings.TrimSpace(os.Getenv("MATERIAL_ISSUE_PUSH_KEY_FILE")); path != "" {
		return path
	}
	dbPath := strings.TrimSpace(os.Getenv("DB_PATH"))
	if dbPath == "" {
		dbPath = "data/portal.db"
	}
	return filepath.Join(filepath.Dir(dbPath), ".material_issue_push_key")
}

func loadMaterialIssuePushEncryptionKey() ([]byte, error) {
	materialIssuePushKeyMu.Lock()
	defer materialIssuePushKeyMu.Unlock()

	path := pushEncryptionKeyPath()
	if raw, err := os.ReadFile(path); err == nil {
		key, decodeErr := hex.DecodeString(strings.TrimSpace(string(raw)))
		if decodeErr != nil || len(key) != 32 {
			return nil, fmt.Errorf("push encryption key is invalid")
		}
		return key, nil
	} else if !os.IsNotExist(err) {
		return nil, err
	}

	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return nil, err
	}
	key := make([]byte, 32)
	if _, err := rand.Read(key); err != nil {
		return nil, err
	}
	if err := os.WriteFile(path, []byte(hex.EncodeToString(key)), 0o600); err != nil {
		return nil, err
	}
	return key, nil
}

func encryptMaterialIssuePushToken(token string) (string, error) {
	if token == "" {
		return "", nil
	}
	key, err := loadMaterialIssuePushEncryptionKey()
	if err != nil {
		return "", err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return "", err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	nonce := make([]byte, aead.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return "", err
	}
	ciphertext := aead.Seal(nonce, nonce, []byte(token), nil)
	return "v1:" + base64.RawURLEncoding.EncodeToString(ciphertext), nil
}

func decryptMaterialIssuePushToken(value string) (string, error) {
	if value == "" {
		return "", nil
	}
	if !strings.HasPrefix(value, "v1:") {
		return value, nil
	}
	key, err := loadMaterialIssuePushEncryptionKey()
	if err != nil {
		return "", err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return "", err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	combined, err := base64.RawURLEncoding.DecodeString(strings.TrimPrefix(value, "v1:"))
	if err != nil || len(combined) < aead.NonceSize() {
		return "", fmt.Errorf("stored push token is invalid")
	}
	nonce := combined[:aead.NonceSize()]
	plaintext, err := aead.Open(nil, nonce, combined[aead.NonceSize():], nil)
	if err != nil {
		return "", err
	}
	return string(plaintext), nil
}

func boolToInt(value bool) int {
	if value {
		return 1
	}
	return 0
}
