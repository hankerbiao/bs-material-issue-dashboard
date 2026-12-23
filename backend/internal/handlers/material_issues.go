package handlers

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"bs-issue-portal/internal/auth"
	"bs-issue-portal/internal/models"
)

const materialIssueSelectCols = `
	id, issue_no, status, source_type, severity, title, material_name, responsibility,
	package_name, delivery_impact_flag, root_cause_text, issue_occurred_at, due_at,
	material_code, supplier_name, batch_no, original_mpn, component_fault_rate,
	server_vendor, machine_project_name, wo_no, server_sn, machine_fault_rate,
	fault_code, symptom, fru, project_code, project_stage, short_term_measure, long_term_measure,
	d8_report, owner, source_ref_id, source_ref_no,
	created_by, created_by_name, created_at, updated_at
`

var validMaterialIssueStatuses = map[string]bool{
	"draft":       true,
	"open":        true,
	"in_progress": true,
	"closed":      true,
}

var validMaterialIssueSourceTypes = map[string]bool{
	"iqc":             true,
	"production_test": true,
	"doa":             true,
	"supplier_sync":   true,
}

var validMaterialIssueSeverities = map[string]bool{
	"critical": true,
	"major":    true,
	"minor":    true,
}

var validMaterialIssueProjectStages = map[string]bool{
	"gray":            true,
	"mass_production": true,
}

var validMaterialIssueFaultCodes = map[string]bool{
	"material_process":         true,
	"material_hardware_design": true,
	"material_software":        true,
	"compatibility":            true,
	"pcn":                      true,
}

var validMaterialIssueResponsibilities = map[string]bool{
	"incoming":      true,
	"rd":            true,
	"compatibility": true,
	"other":         true,
}

func scanMaterialIssue(scanner interface{ Scan(dest ...any) error }) (models.MaterialIssue, error) {
	var it models.MaterialIssue
	var deliveryInt int
	var d8Raw string
	err := scanner.Scan(
		&it.ID, &it.IssueNo, &it.Status, &it.SourceType, &it.Severity, &it.Title, &it.MaterialName, &it.Responsibility,
		&it.PackageName, &deliveryInt, &it.RootCauseText, &it.IssueOccurredAt, &it.DueAt,
		&it.MaterialCode, &it.SupplierName, &it.BatchNo, &it.OriginalMpn, &it.ComponentFaultRate,
		&it.ServerVendor, &it.MachineProjectName, &it.WoNo, &it.ServerSn, &it.MachineFaultRate,
		&it.FaultCode, &it.Symptom, &it.Fru, &it.ProjectCode, &it.ProjectStage, &it.ShortTermMeasure, &it.LongTermMeasure,
		&d8Raw, &it.Owner, &it.SourceRefId, &it.SourceRefNo,
		&it.CreatedBy, &it.CreatedByName, &it.CreatedAt, &it.UpdatedAt,
	)
	if err != nil {
		return it, err
	}
	it.DeliveryImpactFlag = deliveryInt == 1
	it.D8Report = []map[string]any{}
	if strings.TrimSpace(d8Raw) != "" {
		var parsed []map[string]any
		if json.Unmarshal([]byte(d8Raw), &parsed) == nil && parsed != nil {
			it.D8Report = parsed
		}
	}
	return it, nil
}

func normalizeAndValidateMaterialIssue(req *models.MaterialIssue) (string, string) {
	req.SourceType = strings.TrimSpace(req.SourceType)
	req.Severity = strings.TrimSpace(req.Severity)
	req.Title = strings.TrimSpace(req.Title)
	req.MaterialName = strings.TrimSpace(req.MaterialName)
	req.Responsibility = strings.TrimSpace(req.Responsibility)
	req.PackageName = strings.TrimSpace(req.PackageName)
	req.RootCauseText = strings.TrimSpace(req.RootCauseText)
	req.IssueOccurredAt = strings.TrimSpace(req.IssueOccurredAt)
	req.DueAt = strings.TrimSpace(req.DueAt)
	req.MaterialCode = strings.TrimSpace(req.MaterialCode)
	req.SupplierName = strings.TrimSpace(req.SupplierName)
	req.BatchNo = strings.TrimSpace(req.BatchNo)
	req.OriginalMpn = strings.TrimSpace(req.OriginalMpn)
	req.ComponentFaultRate = strings.TrimSpace(req.ComponentFaultRate)
	req.ServerVendor = strings.TrimSpace(req.ServerVendor)
	req.MachineProjectName = strings.TrimSpace(req.MachineProjectName)
	req.WoNo = strings.TrimSpace(req.WoNo)
	req.ServerSn = strings.TrimSpace(req.ServerSn)
	req.MachineFaultRate = strings.TrimSpace(req.MachineFaultRate)
	req.FaultCode = strings.TrimSpace(req.FaultCode)
	req.Symptom = strings.TrimSpace(req.Symptom)
	req.Fru = strings.TrimSpace(req.Fru)
	req.ProjectCode = strings.TrimSpace(req.ProjectCode)
	req.ProjectStage = strings.TrimSpace(req.ProjectStage)
	req.ShortTermMeasure = strings.TrimSpace(req.ShortTermMeasure)
	req.LongTermMeasure = strings.TrimSpace(req.LongTermMeasure)
	req.Owner = strings.TrimSpace(req.Owner)
	req.SourceRefId = strings.TrimSpace(req.SourceRefId)
	req.SourceRefNo = strings.TrimSpace(req.SourceRefNo)

	required := []struct {
		val   string
		label string
	}{
		{req.SourceType, "来源类型"},
		{req.Severity, "严重度"},
		{req.Title, "问题单标题"},
		{req.MaterialName, "部件名称"},
		{req.IssueOccurredAt, "问题发生日期"},
	}
	for _, f := range required {
		if f.val == "" {
			return "", fmt.Sprintf("请填写%s", f.label)
		}
	}

	if !validMaterialIssueSourceTypes[req.SourceType] {
		return "", "来源类型必须为 iqc、production_test、doa 或 supplier_sync"
	}
	if !validMaterialIssueSeverities[req.Severity] {
		return "", "严重度必须为 critical、major 或 minor"
	}
	if req.ProjectStage != "" && !validMaterialIssueProjectStages[req.ProjectStage] {
		return "", "项目阶段必须为 gray 或 mass_production"
	}
	if req.FaultCode != "" && !validMaterialIssueFaultCodes[req.FaultCode] {
		return "", "故障分类必须为 material_process、material_hardware_design、material_software、compatibility 或 pcn"
	}
	if req.Responsibility != "" && !validMaterialIssueResponsibilities[req.Responsibility] {
		return "", "责任方必须为 incoming、rd、compatibility 或 other"
	}
	if req.DueAt != "" {
		if len(req.DueAt) >= 10 {
			if _, err := time.Parse("2006-01-02", req.DueAt[:10]); err == nil {
				req.DueAt = req.DueAt[:10]
			} else {
				return "", "截止日期格式应为 YYYY-MM-DD"
			}
		} else {
			return "", "截止日期格式应为 YYYY-MM-DD"
		}
	}

	maxLens := []struct {
		val   string
		limit int
		label string
	}{
		{req.Title, 255, "问题单标题"},
		{req.SourceRefNo, 80, "来源单号"},
		{req.ProjectCode, 64, "项目编码"},
		{req.MaterialCode, 100, "内部物料 PN"},
		{req.OriginalMpn, 255, "原厂料号 MPN"},
		{req.BatchNo, 100, "物料批号"},
		{req.WoNo, 80, "工单号"},
		{req.ServerSn, 100, "关联整机 SN"},
		{req.Fru, 120, "FRU 位号"},
		{req.PackageName, 255, "套餐名称"},
	}
	for _, f := range maxLens {
		if utf8.RuneCountInString(f.val) > f.limit {
			return "", fmt.Sprintf("%s不能超过 %d 个字符", f.label, f.limit)
		}
	}

	if req.D8Report == nil {
		req.D8Report = []map[string]any{}
	}
	rawBytes, err := json.Marshal(req.D8Report)
	if err != nil {
		return "", "8D 报告附件格式无效"
	}
	return string(rawBytes), ""
}

func (h *Handler) generateMaterialIssueNo() (string, error) {
	day := time.Now().In(materialIssuePushLocation()).Format("20060102")
	prefix := "BDMI-" + day + "-"
	var seq int
	err := h.DB.QueryRow(`INSERT INTO material_issue_sequences(day,value)
 VALUES (?, (SELECT COALESCE(MAX(CAST(substr(issue_no,15) AS INTEGER)),0)+1 FROM material_issues WHERE issue_no LIKE ?))
 ON CONFLICT(day) DO UPDATE SET value=value+1 RETURNING value`, day, prefix+"%").Scan(&seq)
	return fmt.Sprintf("%s%04d", prefix, seq), err
}

func (h *Handler) GetMaterialIssueStats(w http.ResponseWriter, r *http.Request) {
	var s models.MaterialIssueStats
	_ = h.DB.QueryRow(`
		SELECT
			COUNT(*),
			COALESCE(SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN status IN ('open', 'in_progress') THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN status = 'closed' THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN delivery_impact_flag = 1 THEN 1 ELSE 0 END), 0)
		FROM material_issues
	`).Scan(&s.Total, &s.DraftCount, &s.OpenCount, &s.ClosedCount, &s.DeliveryImpactCount)
	writeJSON(w, http.StatusOK, s)
}

func (h *Handler) ListMaterialIssues(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	status := strings.TrimSpace(r.URL.Query().Get("status"))
	severity := strings.TrimSpace(r.URL.Query().Get("severity"))
	deliveryImpact := strings.TrimSpace(r.URL.Query().Get("delivery_impact"))

	page, _ := strconv.Atoi(r.URL.Query().Get("page"))
	if page < 1 {
		page = 1
	}
	pageSize, _ := strconv.Atoi(r.URL.Query().Get("page_size"))
	if pageSize < 1 || pageSize > 200 {
		pageSize = 20
	}

	var conds []string
	var args []any

	if q != "" {
		like := "%" + q + "%"
		conds = append(conds, `(
			issue_no LIKE ? OR title LIKE ? OR material_name LIKE ? OR material_code LIKE ?
			OR supplier_name LIKE ? OR batch_no LIKE ? OR server_vendor LIKE ?
			OR project_code LIKE ? OR source_ref_no LIKE ? OR owner LIKE ?
		)`)
		for range 10 {
			args = append(args, like)
		}
	}
	if status != "" && status != "all" {
		if status == "active" {
			conds = append(conds, `status IN ('open', 'in_progress')`)
		} else {
			conds = append(conds, `status = ?`)
			args = append(args, status)
		}
	}
	if severity != "" && severity != "all" {
		conds = append(conds, `severity = ?`)
		args = append(args, severity)
	}
	if deliveryImpact == "true" {
		conds = append(conds, `delivery_impact_flag = 1`)
	} else if deliveryImpact == "false" {
		conds = append(conds, `delivery_impact_flag = 0`)
	}

	whereClause := ""
	if len(conds) > 0 {
		whereClause = " WHERE " + strings.Join(conds, " AND ")
	}

	var total int
	if err := h.DB.QueryRow(`SELECT COUNT(*) FROM material_issues`+whereClause, args...).Scan(&total); err != nil {
		writeError(w, http.StatusInternalServerError, "查询物料问题单数量失败")
		return
	}

	queryArgs := append(append([]any{}, args...), pageSize, (page-1)*pageSize)
	rows, err := h.DB.Query(
		`SELECT `+materialIssueSelectCols+` FROM material_issues`+whereClause+` ORDER BY id DESC LIMIT ? OFFSET ?`,
		queryArgs...,
	)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "查询物料问题单列表失败")
		return
	}
	defer rows.Close()

	items := make([]models.MaterialIssue, 0)
	for rows.Next() {
		it, err := scanMaterialIssue(rows)
		if err != nil {
			continue
		}
		items = append(items, it)
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"items":     items,
		"total":     total,
		"page":      page,
		"page_size": pageSize,
	})
}

func (h *Handler) GetMaterialIssue(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		writeError(w, http.StatusBadRequest, "无效的问题单 ID")
		return
	}
	row := h.DB.QueryRow(`SELECT `+materialIssueSelectCols+` FROM material_issues WHERE id = ?`, id)
	it, err := scanMaterialIssue(row)
	if err != nil {
		writeError(w, http.StatusNotFound, "物料问题单不存在")
		return
	}
	writeJSON(w, http.StatusOK, it)
}

func (h *Handler) CreateMaterialIssue(w http.ResponseWriter, r *http.Request) {
	var req models.MaterialIssue
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "请求参数格式错误")
		return
	}

	d8Raw, errMsg := normalizeAndValidateMaterialIssue(&req)
	if errMsg != "" {
		writeError(w, http.StatusBadRequest, errMsg)
		return
	}

	claims := auth.GetClaims(r.Context())
	now := time.Now().UTC().Format("2006-01-02 15:04:05")
	issueNo, err := h.generateMaterialIssueNo()
	if err != nil {
		writeError(w, 500, "分配问题单号失败")
		return
	}
	deliveryInt := 0
	if req.DeliveryImpactFlag {
		deliveryInt = 1
	}

	res, err := h.DB.Exec(`
		INSERT INTO material_issues (
			issue_no, status, source_type, severity, title, material_name, responsibility,
			package_name, delivery_impact_flag, root_cause_text, issue_occurred_at, due_at,
			material_code, supplier_name, batch_no, original_mpn, component_fault_rate,
			server_vendor, machine_project_name, wo_no, server_sn, machine_fault_rate,
			fault_code, symptom, fru, project_code, project_stage, short_term_measure, long_term_measure,
			d8_report, owner, source_ref_id, source_ref_no,
			created_by, created_by_name, created_at, updated_at
		) VALUES (
			?, 'draft', ?, ?, ?, ?, ?,
			?, ?, ?, ?, ?,
			?, ?, ?, ?, ?,
			?, ?, ?, ?, ?,
			?, ?, ?, ?, ?, ?, ?,
			?, ?, ?, ?,
			?, ?, ?, ?
		)`,
		issueNo, req.SourceType, req.Severity, req.Title, req.MaterialName, req.Responsibility,
		req.PackageName, deliveryInt, req.RootCauseText, req.IssueOccurredAt, req.DueAt,
		req.MaterialCode, req.SupplierName, req.BatchNo, req.OriginalMpn, req.ComponentFaultRate,
		req.ServerVendor, req.MachineProjectName, req.WoNo, req.ServerSn, req.MachineFaultRate,
		req.FaultCode, req.Symptom, req.Fru, req.ProjectCode, req.ProjectStage, req.ShortTermMeasure, req.LongTermMeasure,
		d8Raw, req.Owner, req.SourceRefId, req.SourceRefNo,
		claims.UserID, claims.DisplayName, now, now,
	)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "创建物料问题单失败: "+err.Error())
		return
	}

	id, _ := res.LastInsertId()
	row := h.DB.QueryRow(`SELECT `+materialIssueSelectCols+` FROM material_issues WHERE id = ?`, id)
	created, err := scanMaterialIssue(row)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "读取新建问题单失败")
		return
	}
	writeJSON(w, http.StatusCreated, created)
}

func (h *Handler) UpdateMaterialIssue(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		writeError(w, http.StatusBadRequest, "无效的问题单 ID")
		return
	}

	var existingStatus string
	if err := h.DB.QueryRow(`SELECT status FROM material_issues WHERE id = ?`, id).Scan(&existingStatus); err != nil {
		writeError(w, http.StatusNotFound, "物料问题单不存在")
		return
	}

	var req models.MaterialIssue
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "请求参数格式错误")
		return
	}

	d8Raw, errMsg := normalizeAndValidateMaterialIssue(&req)
	if errMsg != "" {
		writeError(w, http.StatusBadRequest, errMsg)
		return
	}

	nextStatus := strings.TrimSpace(req.Status)
	if nextStatus == "" {
		nextStatus = existingStatus
	}
	if !validMaterialIssueStatuses[nextStatus] {
		writeError(w, http.StatusBadRequest, "无效的问题单状态")
		return
	}

	deliveryInt := 0
	if req.DeliveryImpactFlag {
		deliveryInt = 1
	}
	now := time.Now().UTC().Format("2006-01-02 15:04:05")

	_, err = h.DB.Exec(`
		UPDATE material_issues SET
			status = ?, source_type = ?, severity = ?, title = ?, material_name = ?, responsibility = ?,
			package_name = ?, delivery_impact_flag = ?, root_cause_text = ?, issue_occurred_at = ?, due_at = ?,
			material_code = ?, supplier_name = ?, batch_no = ?, original_mpn = ?, component_fault_rate = ?,
			server_vendor = ?, machine_project_name = ?, wo_no = ?, server_sn = ?, machine_fault_rate = ?,
			fault_code = ?, symptom = ?, fru = ?, project_code = ?, project_stage = ?, short_term_measure = ?, long_term_measure = ?,
			d8_report = ?, owner = ?, source_ref_id = ?, source_ref_no = ?, updated_at = ?
		WHERE id = ?`,
		nextStatus, req.SourceType, req.Severity, req.Title, req.MaterialName, req.Responsibility,
		req.PackageName, deliveryInt, req.RootCauseText, req.IssueOccurredAt, req.DueAt,
		req.MaterialCode, req.SupplierName, req.BatchNo, req.OriginalMpn, req.ComponentFaultRate,
		req.ServerVendor, req.MachineProjectName, req.WoNo, req.ServerSn, req.MachineFaultRate,
		req.FaultCode, req.Symptom, req.Fru, req.ProjectCode, req.ProjectStage, req.ShortTermMeasure, req.LongTermMeasure,
		d8Raw, req.Owner, req.SourceRefId, req.SourceRefNo, now, id,
	)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "更新物料问题单失败: "+err.Error())
		return
	}

	row := h.DB.QueryRow(`SELECT `+materialIssueSelectCols+` FROM material_issues WHERE id = ?`, id)
	updated, err := scanMaterialIssue(row)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "读取更新后问题单失败")
		return
	}
	writeJSON(w, http.StatusOK, updated)
}

func (h *Handler) DeleteMaterialIssue(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		writeError(w, http.StatusBadRequest, "无效的问题单 ID")
		return
	}
	res, err := h.DB.Exec(`DELETE FROM material_issues WHERE id = ?`, id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "删除物料问题单失败")
		return
	}
	affected, _ := res.RowsAffected()
	if affected == 0 {
		writeError(w, http.StatusNotFound, "物料问题单不存在")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"message": "已删除"})
}
