package handlers

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/xuri/excelize/v2"

	"bs-issue-portal/internal/auth"
	"bs-issue-portal/internal/models"
)

const DefaultOXM = "畅快算"

var MaterialCategories = []string{
	"DRAM",
	"CPU",
	"SSD",
	"HDD",
	"HBA",
	"GPU",
	"NIC",
	"DPU",
	"L6-连接器",
	"L6-Cable",
	"L6-PCB",
	"L6-背板",
	"L6-CPLD",
	"L6-BMC",
	"L6-Power Stage",
	"L6-Vcore Controller",
	"L6-阻容感",
	"L6-机箱",
	"L6-机柜",
	"L6-Inner Manifold",
	"L6-冷板",
	"L6-快接头",
	"L6-浮动模块",
	"L6-散热器",
	"L6-Busbar",
	"L6-电源模块",
	"L6-FPGA",
	"L6-PCIe Switch",
	"L6-PCIe Retimer",
	"L6-Ethernet",
	"L6-Retimer",
	"L6-风扇",
	"L6-Power shelf",
	"L6-PSU",
}

var DefectTypes = []string{
	"外观不良",
	"组装或结构不良",
	"尺寸不良",
	"功能不良",
	"混错料",
	"包装不良",
	"标签或条码不良",
	"D/C超期",
	"材料资讯异常",
	"禁用物料",
}

var (
	validCategorySet = sliceToSet(MaterialCategories)
	validDefectSet   = sliceToSet(DefectTypes)
	dateCodePattern  = regexp.MustCompile(`^\d{2}(0[1-9]|1[0-2])$`)
)

func sliceToSet(items []string) map[string]bool {
	m := make(map[string]bool, len(items))
	for _, item := range items {
		m[item] = true
	}
	return m
}

type Handler struct {
	DB     *sql.DB
	pushMu sync.Mutex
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
	now := time.Now().UTC().Format("2006-01-02 15:04:05")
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
	now := time.Now().UTC().Format("2006-01-02 15:04:05")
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
	now := time.Now().UTC().Format("2006-01-02 15:04:05")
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
	now := time.Now().UTC().Format("2006-01-02 15:04:05")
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

// ---------- Inspections (16 standard IQC fields) ----------

const inspectionSelectCols = `
	id, oxm, inspection_location, inspection_date, material_category,
	material_supplier, mpn, lot_no, date_code, incoming_qty, sample_qty,
	arrival_date, inspection_result, defect_type, escalate_mrb,
	mrb_start_time, mrb_end_time,
	created_by, created_by_name, created_at, updated_at`

func scanInspection(row interface{ Scan(dest ...any) error }) (models.Inspection, error) {
	var it models.Inspection
	err := row.Scan(
		&it.ID, &it.OXM, &it.InspectionLocation, &it.InspectionDate, &it.MaterialCategory,
		&it.MaterialSupplier, &it.MPN, &it.LotNo, &it.DateCode, &it.IncomingQty, &it.SampleQty,
		&it.ArrivalDate, &it.InspectionResult, &it.DefectType, &it.EscalateMRB,
		&it.MRBStartTime, &it.MRBEndTime,
		&it.CreatedBy, &it.CreatedByName, &it.CreatedAt, &it.UpdatedAt,
	)
	return it, err
}

func validateYMD(val string) bool {
	if len(val) != 10 {
		return false
	}
	t, err := time.Parse("2006-01-02", val)
	return err == nil && t.Format("2006-01-02") == val
}

func validateMRBTimestamp(val string) (time.Time, bool) {
	if len(val) != 16 {
		return time.Time{}, false
	}
	t, err := time.Parse("2006-01-02-15:04", val)
	return t, err == nil && t.Format("2006-01-02-15:04") == val
}

func validateInspection(it *models.Inspection) string {
	it.OXM = strings.TrimSpace(it.OXM)
	if it.OXM == "" {
		it.OXM = DefaultOXM
	}
	it.InspectionLocation = strings.TrimSpace(it.InspectionLocation)
	it.InspectionDate = strings.TrimSpace(it.InspectionDate)
	it.MaterialCategory = strings.TrimSpace(it.MaterialCategory)
	it.MaterialSupplier = strings.TrimSpace(it.MaterialSupplier)
	it.MPN = strings.TrimSpace(it.MPN)
	it.LotNo = strings.TrimSpace(it.LotNo)
	it.DateCode = strings.TrimSpace(it.DateCode)
	it.ArrivalDate = strings.TrimSpace(it.ArrivalDate)
	it.InspectionResult = strings.TrimSpace(it.InspectionResult)
	it.DefectType = strings.TrimSpace(it.DefectType)
	it.EscalateMRB = strings.ToUpper(strings.TrimSpace(it.EscalateMRB))
	it.MRBStartTime = strings.TrimSpace(it.MRBStartTime)
	it.MRBEndTime = strings.TrimSpace(it.MRBEndTime)

	if it.InspectionLocation == "" {
		return "必填字段「检验地点」不能为空"
	}
	if !validateYMD(it.InspectionDate) {
		return "「检验时间」必须按 YYYY-MM-DD 格式填写"
	}
	if it.MaterialCategory == "" {
		return "必填字段「物料类别」不能为空"
	}
	if !validCategorySet[it.MaterialCategory] {
		return fmt.Sprintf("「物料类别」不在标准枚举范围内（SATA SSD 和 NVME 请统一选择 SSD）：%s", it.MaterialCategory)
	}
	if it.MaterialSupplier == "" {
		return "必填字段「物料供应商」不能为空"
	}
	if it.MPN == "" {
		return "必填字段「原厂料号MPN」不能为空"
	}
	if it.DateCode != "" && !dateCodePattern.MatchString(it.DateCode) {
		return "「物料D/C」格式必须为 YYMM（4 位数字，月份 01~12），没有请留空"
	}
	if it.IncomingQty <= 0 {
		return "「来料数量」必须为大于 0 的整数"
	}
	if it.SampleQty <= 0 {
		return "「抽样数量」必须为大于 0 的整数"
	}
	if it.SampleQty > it.IncomingQty {
		return "「抽样数量」不能大于「来料数量」"
	}
	if !validateYMD(it.ArrivalDate) {
		return "「到货时间」必须按 YYYY-MM-DD 格式填写"
	}

	if strings.EqualFold(it.InspectionResult, "Pass") {
		it.InspectionResult = "Pass"
	} else if strings.EqualFold(it.InspectionResult, "Fail") {
		it.InspectionResult = "Fail"
	} else {
		return "「检验结果」只能选择 Pass 或 Fail"
	}

	if it.InspectionResult == "Pass" {
		if it.EscalateMRB == "Y" {
			return "检验结果为 Pass 时不可升级 MRB"
		}
		it.DefectType = ""
		it.EscalateMRB = "N"
		it.MRBStartTime = ""
		it.MRBEndTime = ""
		return ""
	}

	// InspectionResult == "Fail"
	if it.DefectType == "" {
		return "检验结果为 Fail 时，必须选择「缺陷类型」"
	}
	if !validDefectSet[it.DefectType] {
		return fmt.Sprintf("「缺陷类型」不在标准枚举范围内：%s", it.DefectType)
	}
	if it.EscalateMRB == "" {
		it.EscalateMRB = "N"
	}
	if it.EscalateMRB != "Y" && it.EscalateMRB != "N" {
		return "「升级MRB（Y/N）」只能填写 Y 或 N"
	}

	if it.EscalateMRB == "N" {
		it.MRBStartTime = ""
		it.MRBEndTime = ""
		return ""
	}

	// EscalateMRB == "Y"
	startTime, ok := validateMRBTimestamp(it.MRBStartTime)
	if !ok {
		return "升级 MRB 时，「MRB开始时间」必填且格式必须为 YYYY-MM-DD-HH:MM"
	}
	if it.MRBEndTime != "" {
		endTime, ok := validateMRBTimestamp(it.MRBEndTime)
		if !ok {
			return "「MRB结束时间」格式必须为 YYYY-MM-DD-HH:MM"
		}
		if endTime.Before(startTime) {
			return "「MRB结束时间」不能早于「MRB开始时间」"
		}
	}
	return ""
}

func (h *Handler) buildInspectionFilter(r *http.Request) (string, []any) {
	var conds []string
	var args []any

	if q := strings.TrimSpace(r.URL.Query().Get("q")); q != "" {
		like := "%" + q + "%"
		conds = append(conds, `(oxm LIKE ? OR inspection_location LIKE ? OR material_category LIKE ? OR material_supplier LIKE ? OR mpn LIKE ? OR lot_no LIKE ? OR date_code LIKE ? OR defect_type LIKE ?)`)
		args = append(args, like, like, like, like, like, like, like, like)
	}
	if v := strings.TrimSpace(r.URL.Query().Get("material_category")); v != "" && v != "all" {
		conds = append(conds, `material_category = ?`)
		args = append(args, v)
	}
	if v := strings.TrimSpace(r.URL.Query().Get("inspection_result")); v != "" && v != "all" {
		conds = append(conds, `inspection_result = ?`)
		args = append(args, v)
	}
	if v := strings.TrimSpace(r.URL.Query().Get("defect_type")); v != "" && v != "all" {
		conds = append(conds, `defect_type = ?`)
		args = append(args, v)
	}
	if v := strings.TrimSpace(r.URL.Query().Get("escalate_mrb")); v != "" && v != "all" {
		conds = append(conds, `escalate_mrb = ?`)
		args = append(args, v)
	}
	if v := strings.TrimSpace(r.URL.Query().Get("date_from")); v != "" {
		conds = append(conds, `inspection_date >= ?`)
		args = append(args, v)
	}
	if v := strings.TrimSpace(r.URL.Query().Get("date_to")); v != "" {
		conds = append(conds, `inspection_date <= ?`)
		args = append(args, v)
	}

	if len(conds) == 0 {
		return "", nil
	}
	return " WHERE " + strings.Join(conds, " AND "), args
}

func (h *Handler) ListInspections(w http.ResponseWriter, r *http.Request) {
	where, args := h.buildInspectionFilter(r)

	var total int
	if err := h.DB.QueryRow(`SELECT COUNT(*) FROM inspections`+where, args...).Scan(&total); err != nil {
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

	query := `SELECT ` + inspectionSelectCols + ` FROM inspections` + where + ` ORDER BY id DESC LIMIT ? OFFSET ?`
	queryArgs := append(append([]any{}, args...), pageSize, offset)

	rows, err := h.DB.Query(query, queryArgs...)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "查询检验记录列表失败")
		return
	}
	defer rows.Close()

	items := make([]models.Inspection, 0)
	for rows.Next() {
		it, err := scanInspection(rows)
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

func (h *Handler) GetInspectionStats(w http.ResponseWriter, r *http.Request) {
	stats := models.InspectionStats{
		ByCategory: map[string]int{},
		ByDefect:   map[string]int{},
	}

	_ = h.DB.QueryRow(`SELECT COUNT(*) FROM inspections`).Scan(&stats.Total)
	_ = h.DB.QueryRow(`SELECT COUNT(*) FROM inspections WHERE inspection_result = 'Pass'`).Scan(&stats.PassCount)
	_ = h.DB.QueryRow(`SELECT COUNT(*) FROM inspections WHERE inspection_result = 'Fail'`).Scan(&stats.FailCount)
	_ = h.DB.QueryRow(`SELECT COUNT(*) FROM inspections WHERE escalate_mrb = 'Y'`).Scan(&stats.MRBCount)
	_ = h.DB.QueryRow(`SELECT COUNT(*) FROM inspections WHERE escalate_mrb = 'Y' AND mrb_end_time = ''`).Scan(&stats.MRBOpenCount)

	if rows, err := h.DB.Query(`SELECT material_category, COUNT(*) FROM inspections GROUP BY material_category ORDER BY COUNT(*) DESC LIMIT 8`); err == nil {
		defer rows.Close()
		for rows.Next() {
			var k string
			var c int
			if rows.Scan(&k, &c) == nil {
				stats.ByCategory[k] = c
			}
		}
	}
	if rows, err := h.DB.Query(`SELECT defect_type, COUNT(*) FROM inspections WHERE defect_type != '' GROUP BY defect_type ORDER BY COUNT(*) DESC`); err == nil {
		defer rows.Close()
		for rows.Next() {
			var k string
			var c int
			if rows.Scan(&k, &c) == nil {
				stats.ByDefect[k] = c
			}
		}
	}

	writeJSON(w, http.StatusOK, stats)
}

func (h *Handler) CreateInspection(w http.ResponseWriter, r *http.Request) {
	var it models.Inspection
	if err := json.NewDecoder(r.Body).Decode(&it); err != nil {
		writeError(w, http.StatusBadRequest, "表单数据格式错误")
		return
	}
	if msg := validateInspection(&it); msg != "" {
		writeError(w, http.StatusBadRequest, msg)
		return
	}

	claims := auth.GetClaims(r.Context())
	now := time.Now().UTC().Format("2006-01-02 15:04:05")

	res, err := h.DB.Exec(`
INSERT INTO inspections (
	oxm, inspection_location, inspection_date, material_category, material_supplier,
	mpn, lot_no, date_code, incoming_qty, sample_qty, arrival_date,
	inspection_result, defect_type, escalate_mrb, mrb_start_time, mrb_end_time,
	created_by, created_by_name, created_at, updated_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		it.OXM, it.InspectionLocation, it.InspectionDate, it.MaterialCategory, it.MaterialSupplier,
		it.MPN, it.LotNo, it.DateCode, it.IncomingQty, it.SampleQty, it.ArrivalDate,
		it.InspectionResult, it.DefectType, it.EscalateMRB, it.MRBStartTime, it.MRBEndTime,
		claims.UserID, claims.DisplayName, now, now,
	)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "保存检验记录失败: "+err.Error())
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

func (h *Handler) GetInspection(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, http.StatusBadRequest, "无效的记录 ID")
		return
	}
	it, err := scanInspection(h.DB.QueryRow(`SELECT `+inspectionSelectCols+` FROM inspections WHERE id = ?`, id))
	if err != nil {
		writeError(w, http.StatusNotFound, "检验记录不存在")
		return
	}
	writeJSON(w, http.StatusOK, it)
}

func (h *Handler) UpdateInspection(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, http.StatusBadRequest, "无效的记录 ID")
		return
	}
	var it models.Inspection
	if err := json.NewDecoder(r.Body).Decode(&it); err != nil {
		writeError(w, http.StatusBadRequest, "表单数据格式错误")
		return
	}
	if msg := validateInspection(&it); msg != "" {
		writeError(w, http.StatusBadRequest, msg)
		return
	}

	now := time.Now().UTC().Format("2006-01-02 15:04:05")
	res, err := h.DB.Exec(`
UPDATE inspections SET
	oxm = ?, inspection_location = ?, inspection_date = ?, material_category = ?, material_supplier = ?,
	mpn = ?, lot_no = ?, date_code = ?, incoming_qty = ?, sample_qty = ?, arrival_date = ?,
	inspection_result = ?, defect_type = ?, escalate_mrb = ?, mrb_start_time = ?, mrb_end_time = ?,
	updated_at = ?
WHERE id = ?`,
		it.OXM, it.InspectionLocation, it.InspectionDate, it.MaterialCategory, it.MaterialSupplier,
		it.MPN, it.LotNo, it.DateCode, it.IncomingQty, it.SampleQty, it.ArrivalDate,
		it.InspectionResult, it.DefectType, it.EscalateMRB, it.MRBStartTime, it.MRBEndTime,
		now, id,
	)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "更新检验记录失败")
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		writeError(w, http.StatusNotFound, "检验记录不存在")
		return
	}
	updated, _ := scanInspection(h.DB.QueryRow(`SELECT `+inspectionSelectCols+` FROM inspections WHERE id = ?`, id))
	writeJSON(w, http.StatusOK, updated)
}

func (h *Handler) DeleteInspection(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, http.StatusBadRequest, "无效的记录 ID")
		return
	}
	res, err := h.DB.Exec(`DELETE FROM inspections WHERE id = ?`, id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "删除检验记录失败")
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		writeError(w, http.StatusNotFound, "检验记录不存在")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"message": "删除成功"})
}

func (h *Handler) ExportInspectionsExcel(w http.ResponseWriter, r *http.Request) {
	where, args := h.buildInspectionFilter(r)
	rows, err := h.DB.Query(`SELECT `+inspectionSelectCols+` FROM inspections`+where+` ORDER BY id DESC`, args...)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "导出失败")
		return
	}
	defer rows.Close()

	f := excelize.NewFile()
	defer f.Close()

	const sheet = "Sheet1"
	_ = f.SetSheetName(f.GetSheetName(0), sheet)

	headers := []struct {
		title string
		width float64
	}{
		{"OXM", 14},
		{"检验地点", 16},
		{"检验时间", 14},
		{"物料类别", 20},
		{"物料供应商", 18},
		{"原厂料号MPN", 24},
		{"物料批号Lot No", 18},
		{"物料D/C", 12},
		{"来料数量", 12},
		{"抽样数量", 12},
		{"到货时间", 14},
		{"检验结果", 12},
		{"缺陷类型", 18},
		{"升级MRB（Y/N）", 16},
		{"MRB开始时间", 20},
		{"MRB结束时间", 20},
	}

	headerStyle, _ := f.NewStyle(&excelize.Style{
		Font: &excelize.Font{Bold: true, Color: "#1E293B", Size: 11, Family: "Microsoft YaHei"},
		Fill: excelize.Fill{Type: "pattern", Color: []string{"#DEE0E3"}, Pattern: 1},
		Alignment: &excelize.Alignment{
			Horizontal: "center",
			Vertical:   "center",
			WrapText:   true,
		},
		Border: []excelize.Border{
			{Type: "left", Color: "#CBD5E1", Style: 1},
			{Type: "right", Color: "#CBD5E1", Style: 1},
			{Type: "top", Color: "#CBD5E1", Style: 1},
			{Type: "bottom", Color: "#CBD5E1", Style: 1},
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

	textCellStyle, _ := f.NewStyle(&excelize.Style{
		NumFmt: 49, // "@" text format so YYMM date codes / MPN / Lot No never lose leading zeros
		Font:   &excelize.Font{Size: 10, Family: "Microsoft YaHei"},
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
		_ = f.SetCellValue(sheet, colName+"1", col.title)
		_ = f.SetColWidth(sheet, colName, colName, col.width)
	}
	lastCol, _ := excelize.ColumnNumberToName(len(headers))
	_ = f.SetCellStyle(sheet, "A1", lastCol+"1", headerStyle)

	rowIdx := 2
	for rows.Next() {
		it, err := scanInspection(rows)
		if err != nil {
			continue
		}
		values := []any{
			it.OXM, it.InspectionLocation, it.InspectionDate, it.MaterialCategory, it.MaterialSupplier,
			it.MPN, it.LotNo, it.DateCode, it.IncomingQty, it.SampleQty, it.ArrivalDate,
			it.InspectionResult, it.DefectType, it.EscalateMRB, it.MRBStartTime, it.MRBEndTime,
		}
		startCell := fmt.Sprintf("A%d", rowIdx)
		endCell := fmt.Sprintf("%s%d", lastCol, rowIdx)
		_ = f.SetSheetRow(sheet, startCell, &values)
		_ = f.SetCellStyle(sheet, startCell, endCell, cellStyle)
		_ = f.SetCellStyle(sheet, fmt.Sprintf("F%d", rowIdx), fmt.Sprintf("H%d", rowIdx), textCellStyle)
		_ = f.SetRowHeight(sheet, rowIdx, 22)
		rowIdx++
	}

	_ = f.SetPanes(sheet, &excelize.Panes{
		Freeze:      true,
		Split:       false,
		YSplit:      1,
		TopLeftCell: "A2",
		ActivePane:  "bottomLeft",
	})
	_ = f.AutoFilter(sheet, fmt.Sprintf("A1:%s%d", lastCol, max(1, rowIdx-1)), nil)

	ts := time.Now().In(materialIssuePushLocation()).Format("20060102_150405")
	utf8Name := fmt.Sprintf("来料检验记录_%s.xlsx", ts)
	asciiName := fmt.Sprintf("IQC_Inspections_%s.xlsx", ts)
	w.Header().Set("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"; filename*=UTF-8''%s`, asciiName, url.PathEscape(utf8Name)))

	if err := f.Write(w); err != nil {
		writeError(w, http.StatusInternalServerError, "生成 Excel 文件失败")
		return
	}
}
