package handlers

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/xuri/excelize/v2"

	"bs-issue-portal/internal/auth"
	"bs-issue-portal/internal/models"
)

type Handler struct {
	DB *sql.DB
}

func New(db *sql.DB) *Handler {
	return &Handler{DB: db}
}

func writeJSON(w http.ResponseWriter, status int, data any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(data)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func (h *Handler) RequireAuth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		tok := auth.ExtractBearer(r)
		if tok == "" {
			writeError(w, http.StatusUnauthorized, "未登录或登录已过期")
			return
		}
		claims, err := auth.ParseToken(tok)
		if err != nil {
			writeError(w, http.StatusUnauthorized, "登录凭证无效或已过期")
			return
		}
		// Ensure user still exists and is active
		var active int
		var role, displayName string
		err = h.DB.QueryRow(`SELECT active, role, display_name FROM users WHERE id = ?`, claims.UserID).Scan(&active, &role, &displayName)
		if err != nil || active == 0 {
			writeError(w, http.StatusUnauthorized, "账号已被停用或不存在")
			return
		}
		claims.Role = role
		claims.DisplayName = displayName
		next(w, r.WithContext(auth.WithClaims(r.Context(), claims)))
	}
}

func (h *Handler) RequireAdmin(next http.HandlerFunc) http.HandlerFunc {
	return h.RequireAuth(func(w http.ResponseWriter, r *http.Request) {
		claims := auth.GetClaims(r.Context())
		if claims == nil || claims.Role != "admin" {
			writeError(w, http.StatusForbidden, "仅管理员可执行此操作")
			return
		}
		next(w, r)
	})
}

// ---------- Auth ----------

func (h *Handler) Login(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "请求参数格式错误")
		return
	}
	req.Username = strings.TrimSpace(req.Username)
	if req.Username == "" || req.Password == "" {
		writeError(w, http.StatusBadRequest, "请输入账号和密码")
		return
	}

	var u models.User
	var active int
	err := h.DB.QueryRow(
		`SELECT id, username, display_name, password_hash, role, department, active, created_at, updated_at
		 FROM users WHERE username = ?`, req.Username,
	).Scan(&u.ID, &u.Username, &u.DisplayName, &u.PasswordHash, &u.Role, &u.Department, &active, &u.CreatedAt, &u.UpdatedAt)
	if err != nil {
		writeError(w, http.StatusUnauthorized, "账号或密码不正确")
		return
	}
	u.Active = active == 1
	if !u.Active {
		writeError(w, http.StatusForbidden, "该账号已被停用，请联系管理员")
		return
	}
	if !auth.CheckPassword(u.PasswordHash, req.Password) {
		writeError(w, http.StatusUnauthorized, "账号或密码不正确")
		return
	}

	token, err := auth.GenerateToken(u.ID, u.Username, u.DisplayName, u.Role)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "签发登录凭证失败")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"token": token,
		"user":  u,
	})
}

func (h *Handler) Me(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetClaims(r.Context())
	var u models.User
	var active int
	err := h.DB.QueryRow(
		`SELECT id, username, display_name, role, department, active, created_at, updated_at
		 FROM users WHERE id = ?`, claims.UserID,
	).Scan(&u.ID, &u.Username, &u.DisplayName, &u.Role, &u.Department, &active, &u.CreatedAt, &u.UpdatedAt)
	if err != nil {
		writeError(w, http.StatusNotFound, "用户不存在")
		return
	}
	u.Active = active == 1
	writeJSON(w, http.StatusOK, u)
}

func (h *Handler) ChangePassword(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetClaims(r.Context())
	var req struct {
		OldPassword string `json:"old_password"`
		NewPassword string `json:"new_password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "参数错误")
		return
	}
	if len(req.NewPassword) < 6 {
		writeError(w, http.StatusBadRequest, "新密码长度至少 6 位")
		return
	}

	var hash string
	if err := h.DB.QueryRow(`SELECT password_hash FROM users WHERE id = ?`, claims.UserID).Scan(&hash); err != nil {
		writeError(w, http.StatusNotFound, "用户不存在")
		return
	}
	if !auth.CheckPassword(hash, req.OldPassword) {
		writeError(w, http.StatusBadRequest, "原密码不正确")
		return
	}

	newHash, err := auth.HashPassword(req.NewPassword)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "密码加密失败")
		return
	}
	now := time.Now().Format("2006-01-02 15:04:05")
	if _, err := h.DB.Exec(`UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`, newHash, now, claims.UserID); err != nil {
		writeError(w, http.StatusInternalServerError, "修改密码失败")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"message": "密码修改成功"})
}

// ---------- Users (Admin) ----------

func (h *Handler) ListUsers(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	query := `SELECT id, username, display_name, role, department, active, created_at, updated_at FROM users`
	var args []any
	if q != "" {
		query += ` WHERE username LIKE ? OR display_name LIKE ? OR department LIKE ?`
		like := "%" + q + "%"
		args = append(args, like, like, like)
	}
	query += ` ORDER BY id ASC`

	rows, err := h.DB.Query(query, args...)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "查询用户列表失败")
		return
	}
	defer rows.Close()

	users := make([]models.User, 0)
	for rows.Next() {
		var u models.User
		var active int
		if err := rows.Scan(&u.ID, &u.Username, &u.DisplayName, &u.Role, &u.Department, &active, &u.CreatedAt, &u.UpdatedAt); err != nil {
			continue
		}
		u.Active = active == 1
		users = append(users, u)
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": users, "total": len(users)})
}

func (h *Handler) CreateUser(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Username    string `json:"username"`
		DisplayName string `json:"display_name"`
		Password    string `json:"password"`
		Role        string `json:"role"`
		Department  string `json:"department"`
		Active      *bool  `json:"active"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "请求参数错误")
		return
	}
	req.Username = strings.TrimSpace(req.Username)
	req.DisplayName = strings.TrimSpace(req.DisplayName)
	req.Department = strings.TrimSpace(req.Department)
	if len(req.Username) < 3 {
		writeError(w, http.StatusBadRequest, "登录账号至少 3 个字符")
		return
	}
	if req.DisplayName == "" {
		req.DisplayName = req.Username
	}
	if len(req.Password) < 6 {
		writeError(w, http.StatusBadRequest, "初始密码至少 6 位")
		return
	}
	if req.Role != "admin" {
		req.Role = "user"
	}
	active := 1
	if req.Active != nil && !*req.Active {
		active = 0
	}

	hash, err := auth.HashPassword(req.Password)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "密码加密失败")
		return
	}
	now := time.Now().Format("2006-01-02 15:04:05")
	res, err := h.DB.Exec(
		`INSERT INTO users (username, display_name, password_hash, role, department, active, created_at, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		req.Username, req.DisplayName, hash, req.Role, req.Department, active, now, now,
	)
	if err != nil {
		if strings.Contains(err.Error(), "UNIQUE") {
			writeError(w, http.StatusConflict, "该登录账号已存在")
			return
		}
		writeError(w, http.StatusInternalServerError, "创建用户失败")
		return
	}
	id, _ := res.LastInsertId()
	writeJSON(w, http.StatusCreated, models.User{
		ID:          id,
		Username:    req.Username,
		DisplayName: req.DisplayName,
		Role:        req.Role,
		Department:  req.Department,
		Active:      active == 1,
		CreatedAt:   now,
		UpdatedAt:   now,
	})
}

func (h *Handler) UpdateUser(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, http.StatusBadRequest, "无效的用户 ID")
		return
	}
	claims := auth.GetClaims(r.Context())

	var req struct {
		DisplayName string `json:"display_name"`
		Role        string `json:"role"`
		Department  string `json:"department"`
		Active      bool   `json:"active"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "参数错误")
		return
	}
	if id == claims.UserID && (!req.Active || req.Role != "admin") {
		writeError(w, http.StatusBadRequest, "不能停用当前登录的管理员账号或降级自身权限")
		return
	}
	if req.Role != "admin" {
		req.Role = "user"
	}
	activeInt := 0
	if req.Active {
		activeInt = 1
	}
	now := time.Now().Format("2006-01-02 15:04:05")
	res, err := h.DB.Exec(
		`UPDATE users SET display_name = ?, role = ?, department = ?, active = ?, updated_at = ? WHERE id = ?`,
		strings.TrimSpace(req.DisplayName), req.Role, strings.TrimSpace(req.Department), activeInt, now, id,
	)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "更新用户失败")
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		writeError(w, http.StatusNotFound, "用户不存在")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"message": "更新成功"})
}

func (h *Handler) ResetUserPassword(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, http.StatusBadRequest, "无效的用户 ID")
		return
	}
	var req struct {
		Password string `json:"password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "参数错误")
		return
	}
	if len(req.Password) < 6 {
		writeError(w, http.StatusBadRequest, "新密码至少 6 位")
		return
	}
	hash, err := auth.HashPassword(req.Password)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "密码加密失败")
		return
	}
	now := time.Now().Format("2006-01-02 15:04:05")
	res, err := h.DB.Exec(`UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`, hash, now, id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "重置密码失败")
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		writeError(w, http.StatusNotFound, "用户不存在")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"message": "密码已重置"})
}

func (h *Handler) DeleteUser(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, http.StatusBadRequest, "无效的用户 ID")
		return
	}
	claims := auth.GetClaims(r.Context())
	if id == claims.UserID {
		writeError(w, http.StatusBadRequest, "不能删除当前登录账号")
		return
	}
	var username string
	if err := h.DB.QueryRow(`SELECT username FROM users WHERE id = ?`, id).Scan(&username); err != nil {
		writeError(w, http.StatusNotFound, "用户不存在")
		return
	}
	if username == "admin" {
		writeError(w, http.StatusBadRequest, "默认管理员账号不可删除")
		return
	}
	if _, err := h.DB.Exec(`DELETE FROM users WHERE id = ?`, id); err != nil {
		writeError(w, http.StatusInternalServerError, "删除用户失败")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"message": "用户已删除"})
}

// ---------- Issues ----------

func (h *Handler) NextIssueNo(w http.ResponseWriter, r *http.Request) {
	dateStr := strings.TrimSpace(r.URL.Query().Get("date"))
	compact := ""
	if dateStr != "" {
		compact = strings.ReplaceAll(dateStr, "-", "")
	}
	if len(compact) != 8 {
		compact = time.Now().Format("20060102")
	}
	prefix := "BDMI" + compact
	var maxNo sql.NullString
	_ = h.DB.QueryRow(`SELECT MAX(issue_no) FROM issues WHERE issue_no LIKE ?`, prefix+"%").Scan(&maxNo)

	seq := 1
	if maxNo.Valid && len(maxNo.String) >= len(prefix)+3 {
		tail := maxNo.String[len(prefix):]
		if n, err := strconv.Atoi(tail); err == nil && n >= 1 {
			seq = n + 1
		}
	}
	writeJSON(w, http.StatusOK, map[string]string{
		"issue_no": fmt.Sprintf("%s%03d", prefix, seq),
	})
}

func (h *Handler) buildIssueFilter(r *http.Request) (string, []any) {
	var conds []string
	var args []any

	if q := strings.TrimSpace(r.URL.Query().Get("q")); q != "" {
		like := "%" + q + "%"
		conds = append(conds, `(issue_no LIKE ? OR title LIKE ? OR component_name LIKE ? OR component_supplier LIKE ? OR component_pn LIKE ? OR defect_symptom LIKE ? OR project_name LIKE ? OR server_vendor LIKE ?)`)
		args = append(args, like, like, like, like, like, like, like, like)
	}
	if v := strings.TrimSpace(r.URL.Query().Get("source")); v != "" && v != "all" {
		conds = append(conds, `source = ?`)
		args = append(args, v)
	}
	if v := strings.TrimSpace(r.URL.Query().Get("severity")); v != "" && v != "all" {
		conds = append(conds, `severity = ?`)
		args = append(args, v)
	}
	if v := strings.TrimSpace(r.URL.Query().Get("impact_delivery")); v != "" && v != "all" {
		conds = append(conds, `impact_delivery = ?`)
		args = append(args, v)
	}
	if v := strings.TrimSpace(r.URL.Query().Get("status")); v != "" && v != "all" {
		conds = append(conds, `status = ?`)
		args = append(args, v)
	}
	if v := strings.TrimSpace(r.URL.Query().Get("push_status")); v != "" && v != "all" {
		if c := pushStatusSQLCondition(v); c != "" {
			conds = append(conds, c)
		}
	}
	if v := strings.TrimSpace(r.URL.Query().Get("date_from")); v != "" {
		conds = append(conds, `occurred_date >= ?`)
		args = append(args, v)
	}
	if v := strings.TrimSpace(r.URL.Query().Get("date_to")); v != "" {
		conds = append(conds, `occurred_date <= ?`)
		args = append(args, v)
	}

	if len(conds) == 0 {
		return "", nil
	}
	return " WHERE " + strings.Join(conds, " AND "), args
}

func scanIssue(row interface{ Scan(dest ...any) error }) (models.Issue, error) {
	var it models.Issue
	err := row.Scan(
		&it.ID, &it.IssueNo, &it.Title, &it.OccurredDate, &it.Source,
		&it.ComponentName, &it.ComponentSupplier, &it.ComponentPN, &it.DefectSymptom,
		&it.ComponentDefectRate, &it.ComponentBatch, &it.Severity, &it.OriginalMPN,
		&it.ServerVendor, &it.ProjectName, &it.WorkOrderNo, &it.SystemDefectRate,
		&it.PackageName, &it.ServerSN, &it.FaultCode, &it.RootCause,
		&it.ShortTermAction, &it.LongTermAction, &it.Responsibility, &it.Report8D,
		&it.DueDate, &it.ImpactDelivery, &it.Status,
		&it.CreatedBy, &it.CreatedByName, &it.CreatedAt, &it.UpdatedAt,
	)
	return it, err
}

const issueSelectCols = `
	id, issue_no, title, occurred_date, source,
	component_name, component_supplier, component_pn, defect_symptom,
	component_defect_rate, component_batch, severity, original_mpn,
	server_vendor, project_name, work_order_no, system_defect_rate,
	package_name, server_sn, fault_code, root_cause,
	short_term_action, long_term_action, responsibility, report_8d,
	due_date, impact_delivery, status,
	created_by, created_by_name, created_at, updated_at`

func (h *Handler) ListIssues(w http.ResponseWriter, r *http.Request) {
	where, args := h.buildIssueFilter(r)

	var total int
	if err := h.DB.QueryRow(`SELECT COUNT(*) FROM issues`+where, args...).Scan(&total); err != nil {
		writeError(w, http.StatusInternalServerError, "查询总数失败")
		return
	}

	page, _ := strconv.Atoi(r.URL.Query().Get("page"))
	if page < 1 {
		page = 1
	}
	pageSize, _ := strconv.Atoi(r.URL.Query().Get("page_size"))
	if pageSize < 1 || pageSize > 200 {
		pageSize = 20
	}
	offset := (page - 1) * pageSize

	query := `SELECT ` + issueSelectCols + ` FROM issues` + where + ` ORDER BY id DESC LIMIT ? OFFSET ?`
	queryArgs := append(append([]any{}, args...), pageSize, offset)

	rows, err := h.DB.Query(query, queryArgs...)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "查询问题单列表失败")
		return
	}
	defer rows.Close()

	items := make([]models.Issue, 0)
	for rows.Next() {
		it, err := scanIssue(rows)
		if err != nil {
			continue
		}
		items = append(items, it)
	}
	h.attachPushStatuses(items)

	writeJSON(w, http.StatusOK, map[string]any{
		"items":     items,
		"total":     total,
		"page":      page,
		"page_size": pageSize,
	})
}

func (h *Handler) GetIssueStats(w http.ResponseWriter, r *http.Request) {
	stats := models.IssueStats{
		BySource:    map[string]int{},
		BySeverity:  map[string]int{},
		ByComponent: map[string]int{},
	}

	_ = h.DB.QueryRow(`SELECT COUNT(*) FROM issues`).Scan(&stats.Total)
	_ = h.DB.QueryRow(`SELECT COUNT(*) FROM issues WHERE status = '处理中'`).Scan(&stats.OpenCount)
	_ = h.DB.QueryRow(`SELECT COUNT(*) FROM issues WHERE status = '已结案'`).Scan(&stats.ClosedCount)
	_ = h.DB.QueryRow(`SELECT COUNT(*) FROM issues WHERE severity = '严重'`).Scan(&stats.SevereCount)
	_ = h.DB.QueryRow(`SELECT COUNT(*) FROM issues WHERE impact_delivery = '是'`).Scan(&stats.ImpactCount)
	_ = h.DB.QueryRow(`SELECT COUNT(*) FROM issues WHERE ` + pushStatusSQLCondition("pending")).Scan(&stats.PendingPushCount)

	if rows, err := h.DB.Query(`SELECT source, COUNT(*) FROM issues GROUP BY source`); err == nil {
		defer rows.Close()
		for rows.Next() {
			var k string
			var c int
			if rows.Scan(&k, &c) == nil {
				stats.BySource[k] = c
			}
		}
	}
	if rows, err := h.DB.Query(`SELECT severity, COUNT(*) FROM issues GROUP BY severity`); err == nil {
		defer rows.Close()
		for rows.Next() {
			var k string
			var c int
			if rows.Scan(&k, &c) == nil {
				stats.BySeverity[k] = c
			}
		}
	}
	if rows, err := h.DB.Query(`SELECT component_name, COUNT(*) FROM issues GROUP BY component_name ORDER BY COUNT(*) DESC LIMIT 6`); err == nil {
		defer rows.Close()
		for rows.Next() {
			var k string
			var c int
			if rows.Scan(&k, &c) == nil {
				stats.ByComponent[k] = c
			}
		}
	}

	writeJSON(w, http.StatusOK, stats)
}

func validateIssue(it *models.Issue) string {
	it.IssueNo = strings.TrimSpace(it.IssueNo)
	it.Title = strings.TrimSpace(it.Title)
	it.OccurredDate = strings.TrimSpace(it.OccurredDate)
	it.Source = strings.TrimSpace(it.Source)
	it.ComponentName = strings.TrimSpace(it.ComponentName)
	it.ComponentSupplier = strings.TrimSpace(it.ComponentSupplier)
	it.ComponentPN = strings.TrimSpace(it.ComponentPN)
	it.DefectSymptom = strings.TrimSpace(it.DefectSymptom)
	it.ComponentDefectRate = strings.TrimSpace(it.ComponentDefectRate)
	it.ComponentBatch = strings.TrimSpace(it.ComponentBatch)
	it.Severity = strings.TrimSpace(it.Severity)
	it.ServerVendor = strings.TrimSpace(it.ServerVendor)
	it.ProjectName = strings.TrimSpace(it.ProjectName)
	it.SystemDefectRate = strings.TrimSpace(it.SystemDefectRate)
	it.PackageName = strings.TrimSpace(it.PackageName)
	it.ShortTermAction = strings.TrimSpace(it.ShortTermAction)
	it.LongTermAction = strings.TrimSpace(it.LongTermAction)
	it.Report8D = strings.TrimSpace(it.Report8D)
	it.ImpactDelivery = strings.TrimSpace(it.ImpactDelivery)
	if it.Status != "已结案" {
		it.Status = "处理中"
	}

	required := []struct {
		val  string
		name string
	}{
		{it.IssueNo, "问题单号"},
		{it.Title, "问题单标题"},
		{it.OccurredDate, "发生日期"},
		{it.Source, "问题来源"},
		{it.ComponentName, "部件名称"},
		{it.ComponentSupplier, "部件供应商"},
		{it.ComponentPN, "部件PN"},
		{it.DefectSymptom, "不良现象"},
		{it.ComponentDefectRate, "部件不良率"},
		{it.ComponentBatch, "部件批次"},
		{it.Severity, "严重度"},
		{it.ServerVendor, "服务器厂商"},
		{it.ProjectName, "项目名称"},
		{it.SystemDefectRate, "整机不良率"},
		{it.PackageName, "套餐"},
		{it.ShortTermAction, "短期措施"},
		{it.LongTermAction, "长期措施"},
		{it.Report8D, "8D报告"},
		{it.ImpactDelivery, "是否影响交付"},
	}
	for _, f := range required {
		if f.val == "" {
			return fmt.Sprintf("必填字段「%s」不能为空", f.name)
		}
	}
	if it.Status == "已结案" {
		if strings.TrimSpace(it.Responsibility) == "" {
			return "结案前必须填写「问题定责」"
		}
		if strings.TrimSpace(it.DueDate) == "" {
			return "结单时必须填写「截止日期」"
		}
	}
	return ""
}

func (h *Handler) CreateIssue(w http.ResponseWriter, r *http.Request) {
	var it models.Issue
	if err := json.NewDecoder(r.Body).Decode(&it); err != nil {
		writeError(w, http.StatusBadRequest, "表单数据格式错误")
		return
	}
	if msg := validateIssue(&it); msg != "" {
		writeError(w, http.StatusBadRequest, msg)
		return
	}

	claims := auth.GetClaims(r.Context())
	now := time.Now().Format("2006-01-02 15:04:05")

	res, err := h.DB.Exec(`
INSERT INTO issues (
	issue_no, title, occurred_date, source, component_name, component_supplier,
	component_pn, defect_symptom, component_defect_rate, component_batch, severity,
	original_mpn, server_vendor, project_name, work_order_no, system_defect_rate,
	package_name, server_sn, fault_code, root_cause, short_term_action, long_term_action,
	responsibility, report_8d, due_date, impact_delivery, status,
	created_by, created_by_name, created_at, updated_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		it.IssueNo, it.Title, it.OccurredDate, it.Source, it.ComponentName, it.ComponentSupplier,
		it.ComponentPN, it.DefectSymptom, it.ComponentDefectRate, it.ComponentBatch, it.Severity,
		it.OriginalMPN, it.ServerVendor, it.ProjectName, it.WorkOrderNo, it.SystemDefectRate,
		it.PackageName, it.ServerSN, it.FaultCode, it.RootCause, it.ShortTermAction, it.LongTermAction,
		it.Responsibility, it.Report8D, it.DueDate, it.ImpactDelivery, it.Status,
		claims.UserID, claims.DisplayName, now, now,
	)
	if err != nil {
		if strings.Contains(err.Error(), "UNIQUE") {
			writeError(w, http.StatusConflict, "问题单号已存在，请重新生成或修改")
			return
		}
		writeError(w, http.StatusInternalServerError, "保存问题单失败: "+err.Error())
		return
	}
	id, _ := res.LastInsertId()
	it.ID = id
	it.CreatedBy = claims.UserID
	it.CreatedByName = claims.DisplayName
	it.CreatedAt = now
	it.UpdatedAt = now
	writeJSON(w, http.StatusCreated, it)
}

func (h *Handler) GetIssue(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, http.StatusBadRequest, "无效的记录 ID")
		return
	}
	it, err := scanIssue(h.DB.QueryRow(`SELECT `+issueSelectCols+` FROM issues WHERE id = ?`, id))
	if err != nil {
		writeError(w, http.StatusNotFound, "问题单不存在")
		return
	}
	writeJSON(w, http.StatusOK, it)
}

func (h *Handler) UpdateIssue(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, http.StatusBadRequest, "无效的记录 ID")
		return
	}
	var it models.Issue
	if err := json.NewDecoder(r.Body).Decode(&it); err != nil {
		writeError(w, http.StatusBadRequest, "表单数据格式错误")
		return
	}
	if msg := validateIssue(&it); msg != "" {
		writeError(w, http.StatusBadRequest, msg)
		return
	}

	now := time.Now().Format("2006-01-02 15:04:05")
	res, err := h.DB.Exec(`
UPDATE issues SET
	issue_no = ?, title = ?, occurred_date = ?, source = ?, component_name = ?, component_supplier = ?,
	component_pn = ?, defect_symptom = ?, component_defect_rate = ?, component_batch = ?, severity = ?,
	original_mpn = ?, server_vendor = ?, project_name = ?, work_order_no = ?, system_defect_rate = ?,
	package_name = ?, server_sn = ?, fault_code = ?, root_cause = ?, short_term_action = ?, long_term_action = ?,
	responsibility = ?, report_8d = ?, due_date = ?, impact_delivery = ?, status = ?, updated_at = ?
WHERE id = ?`,
		it.IssueNo, it.Title, it.OccurredDate, it.Source, it.ComponentName, it.ComponentSupplier,
		it.ComponentPN, it.DefectSymptom, it.ComponentDefectRate, it.ComponentBatch, it.Severity,
		it.OriginalMPN, it.ServerVendor, it.ProjectName, it.WorkOrderNo, it.SystemDefectRate,
		it.PackageName, it.ServerSN, it.FaultCode, it.RootCause, it.ShortTermAction, it.LongTermAction,
		it.Responsibility, it.Report8D, it.DueDate, it.ImpactDelivery, it.Status, now, id,
	)
	if err != nil {
		if strings.Contains(err.Error(), "UNIQUE") {
			writeError(w, http.StatusConflict, "问题单号已存在")
			return
		}
		writeError(w, http.StatusInternalServerError, "更新问题单失败")
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		writeError(w, http.StatusNotFound, "问题单不存在")
		return
	}
	updated, _ := scanIssue(h.DB.QueryRow(`SELECT `+issueSelectCols+` FROM issues WHERE id = ?`, id))
	writeJSON(w, http.StatusOK, updated)
}

func (h *Handler) DeleteIssue(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, http.StatusBadRequest, "无效的记录 ID")
		return
	}
	res, err := h.DB.Exec(`DELETE FROM issues WHERE id = ?`, id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "删除问题单失败")
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		writeError(w, http.StatusNotFound, "问题单不存在")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"message": "删除成功"})
}

func (h *Handler) ExportIssuesExcel(w http.ResponseWriter, r *http.Request) {
	where, args := h.buildIssueFilter(r)
	rows, err := h.DB.Query(`SELECT `+issueSelectCols+` FROM issues`+where+` ORDER BY id DESC`, args...)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "导出失败")
		return
	}
	defer rows.Close()

	f := excelize.NewFile()
	defer f.Close()

	const sheet = "BS物料异常问题单"
	defaultSheet := f.GetSheetName(0)
	_ = f.SetSheetName(defaultSheet, sheet)

	headers := []struct {
		title string
		width float64
	}{
		{"问题单号", 20},
		{"问题单标题", 44},
		{"发生日期", 13},
		{"问题来源", 18},
		{"部件名称", 16},
		{"部件供应商", 14},
		{"部件PN", 22},
		{"不良现象", 16},
		{"部件不良率", 13},
		{"部件批次", 13},
		{"严重度", 10},
		{"原厂MPN", 22},
		{"服务器厂商", 14},
		{"项目名称", 14},
		{"工单号", 18},
		{"整机不良率", 13},
		{"套餐", 18},
		{"服务器SN", 18},
		{"故障代码", 16},
		{"问题根因", 34},
		{"短期措施", 34},
		{"长期措施", 34},
		{"问题定责", 14},
		{"8D报告", 30},
		{"截止日期", 13},
		{"是否影响交付", 14},
		{"单据状态", 11},
		{"录入人", 12},
		{"创建时间", 20},
	}

	headerStyle, _ := f.NewStyle(&excelize.Style{
		Font: &excelize.Font{Bold: true, Color: "#FFFFFF", Size: 11, Family: "Microsoft YaHei"},
		Fill: excelize.Fill{Type: "pattern", Color: []string{"#1E293B"}, Pattern: 1},
		Alignment: &excelize.Alignment{
			Horizontal: "center",
			Vertical:   "center",
			WrapText:   true,
		},
		Border: []excelize.Border{
			{Type: "left", Color: "#334155", Style: 1},
			{Type: "right", Color: "#334155", Style: 1},
			{Type: "top", Color: "#334155", Style: 1},
			{Type: "bottom", Color: "#334155", Style: 1},
		},
	})

	cellStyle, _ := f.NewStyle(&excelize.Style{
		Font: &excelize.Font{Size: 10, Family: "Microsoft YaHei"},
		Alignment: &excelize.Alignment{
			Vertical: "center",
			WrapText: true,
		},
		Border: []excelize.Border{
			{Type: "left", Color: "#E2E8F0", Style: 1},
			{Type: "right", Color: "#E2E8F0", Style: 1},
			{Type: "top", Color: "#E2E8F0", Style: 1},
			{Type: "bottom", Color: "#E2E8F0", Style: 1},
		},
	})

	_ = f.SetRowHeight(sheet, 1, 26)
	for i, col := range headers {
		colName, _ := excelize.ColumnNumberToName(i + 1)
		cell := fmt.Sprintf("%s1", colName)
		_ = f.SetCellValue(sheet, cell, col.title)
		_ = f.SetColWidth(sheet, colName, colName, col.width)
	}
	lastCol, _ := excelize.ColumnNumberToName(len(headers))
	_ = f.SetCellStyle(sheet, "A1", lastCol+"1", headerStyle)

	rowIdx := 2
	for rows.Next() {
		it, err := scanIssue(rows)
		if err != nil {
			continue
		}
		values := []any{
			it.IssueNo, it.Title, it.OccurredDate, it.Source, it.ComponentName, it.ComponentSupplier,
			it.ComponentPN, it.DefectSymptom, it.ComponentDefectRate, it.ComponentBatch, it.Severity, it.OriginalMPN,
			it.ServerVendor, it.ProjectName, it.WorkOrderNo, it.SystemDefectRate, it.PackageName, it.ServerSN,
			it.FaultCode, it.RootCause, it.ShortTermAction, it.LongTermAction, it.Responsibility, it.Report8D,
			it.DueDate, it.ImpactDelivery, it.Status, it.CreatedByName, it.CreatedAt,
		}
		startCell := fmt.Sprintf("A%d", rowIdx)
		endCell := fmt.Sprintf("%s%d", lastCol, rowIdx)
		_ = f.SetSheetRow(sheet, startCell, &values)
		_ = f.SetCellStyle(sheet, startCell, endCell, cellStyle)
		_ = f.SetRowHeight(sheet, rowIdx, 22)
		rowIdx++
	}

	_ = f.SetPanes(sheet, &excelize.Panes{
		Freeze:      true,
		Split:       false,
		XSplit:      1,
		YSplit:      1,
		TopLeftCell: "B2",
		ActivePane:  "bottomRight",
	})
	_ = f.AutoFilter(sheet, fmt.Sprintf("A1:%s%d", lastCol, max(1, rowIdx-1)), nil)

	ts := time.Now().Format("20060102_150405")
	utf8Name := fmt.Sprintf("BS物料异常问题单_%s.xlsx", ts)
	asciiName := fmt.Sprintf("BS_Issues_%s.xlsx", ts)
	w.Header().Set("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"; filename*=UTF-8''%s`, asciiName, url.PathEscape(utf8Name)))

	if err := f.Write(w); err != nil {
		writeError(w, http.StatusInternalServerError, "生成 Excel 文件失败")
		return
	}
}
