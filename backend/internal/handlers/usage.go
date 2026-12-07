package handlers

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"bs-issue-portal/internal/auth"
)

var usagePageOrder = []string{
	"dashboard",
	"push",
	"docs",
	"settings.users",
	"settings.security",
	"settings.about",
	"settings.usage",
}

var usagePageLabels = map[string]string{
	"dashboard":         "问题单看板",
	"push":              "推送中心",
	"docs":              "接入文档",
	"settings.users":    "账号与权限",
	"settings.security": "安全与密码",
	"settings.about":    "系统信息",
	"settings.usage":    "使用记录",
}

type usagePageStat struct {
	PageKey string `json:"page_key"`
	Label   string `json:"label"`
	Views   int    `json:"views"`
	Users   int    `json:"users"`
}

type usageUserStat struct {
	UserID       int64  `json:"user_id"`
	Username     string `json:"username"`
	DisplayName  string `json:"display_name"`
	Department   string `json:"department"`
	Active       bool   `json:"active"`
	PageViews    int    `json:"page_views"`
	PagesVisited int    `json:"pages_visited"`
	LastVisited  string `json:"last_visited_at"`
}

type usageVisit struct {
	ID          int64  `json:"id"`
	UserID      int64  `json:"user_id"`
	Username    string `json:"username"`
	DisplayName string `json:"display_name"`
	Department  string `json:"department"`
	PageKey     string `json:"page_key"`
	PageLabel   string `json:"page_label"`
	VisitedAt   string `json:"visited_at"`
}

type usageSummary struct {
	PeriodDays     int             `json:"period_days"`
	TotalPageViews int             `json:"total_page_views"`
	ActiveUsers    int             `json:"active_users"`
	TotalUsers     int             `json:"total_users"`
	PageStats      []usagePageStat `json:"page_stats"`
	UserStats      []usageUserStat `json:"user_stats"`
	RecentVisits   []usageVisit    `json:"recent_visits"`
}

func (h *Handler) TrackPageView(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetClaims(r.Context())
	if claims == nil {
		writeError(w, http.StatusUnauthorized, "未登录或登录已过期")
		return
	}

	var req struct {
		PageKey string `json:"page_key"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "页面参数格式错误")
		return
	}
	req.PageKey = strings.TrimSpace(req.PageKey)
	if _, ok := usagePageLabels[req.PageKey]; !ok {
		writeError(w, http.StatusBadRequest, "页面参数无效")
		return
	}
	if strings.HasPrefix(req.PageKey, "settings.") && claims.Role != "admin" {
		writeError(w, http.StatusForbidden, "仅管理员可记录系统设置页面")
		return
	}

	visitedAt := time.Now().Format("2006-01-02 15:04:05")
	if _, err := h.DB.Exec(
		`INSERT INTO user_page_views (user_id, page_key, visited_at) VALUES (?, ?, ?)`,
		claims.UserID, req.PageKey, visitedAt,
	); err != nil {
		writeError(w, http.StatusInternalServerError, "记录页面访问失败")
		return
	}
	writeJSON(w, http.StatusCreated, map[string]bool{"recorded": true})
}

func (h *Handler) GetOperationsUsage(w http.ResponseWriter, r *http.Request) {
	days := 30
	if raw := r.URL.Query().Get("days"); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || (parsed != 7 && parsed != 30) {
			writeError(w, http.StatusBadRequest, "统计周期仅支持 7 天或 30 天")
			return
		}
		days = parsed
	}
	from := time.Now().AddDate(0, 0, -days).Format("2006-01-02 15:04:05")

	usage := usageSummary{
		PeriodDays:   days,
		PageStats:    make([]usagePageStat, 0, len(usagePageOrder)),
		UserStats:    make([]usageUserStat, 0),
		RecentVisits: make([]usageVisit, 0),
	}
	if err := h.DB.QueryRow(`SELECT COUNT(*) FROM user_page_views WHERE visited_at >= ?`, from).Scan(&usage.TotalPageViews); err != nil {
		writeError(w, http.StatusInternalServerError, "查询页面访问总数失败")
		return
	}
	if err := h.DB.QueryRow(`SELECT COUNT(DISTINCT user_id) FROM user_page_views WHERE visited_at >= ?`, from).Scan(&usage.ActiveUsers); err != nil {
		writeError(w, http.StatusInternalServerError, "查询活跃用户数失败")
		return
	}
	if err := h.DB.QueryRow(`SELECT COUNT(*) FROM users`).Scan(&usage.TotalUsers); err != nil {
		writeError(w, http.StatusInternalServerError, "查询用户总数失败")
		return
	}

	pageTotals := make(map[string]usagePageStat, len(usagePageOrder))
	for _, pageKey := range usagePageOrder {
		pageTotals[pageKey] = usagePageStat{PageKey: pageKey, Label: usagePageLabels[pageKey]}
	}
	pageRows, err := h.DB.Query(`
		SELECT page_key, COUNT(*), COUNT(DISTINCT user_id)
		FROM user_page_views
		WHERE visited_at >= ?
		GROUP BY page_key`, from)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "查询页面使用情况失败")
		return
	}
	for pageRows.Next() {
		var pageKey string
		var views, users int
		if err := pageRows.Scan(&pageKey, &views, &users); err != nil {
			_ = pageRows.Close()
			writeError(w, http.StatusInternalServerError, "读取页面使用情况失败")
			return
		}
		stat := pageTotals[pageKey]
		stat.PageKey = pageKey
		stat.Label = usagePageLabels[pageKey]
		if stat.Label == "" {
			stat.Label = pageKey
		}
		stat.Views = views
		stat.Users = users
		pageTotals[pageKey] = stat
	}
	if err := pageRows.Err(); err != nil {
		_ = pageRows.Close()
		writeError(w, http.StatusInternalServerError, "读取页面使用情况失败")
		return
	}
	_ = pageRows.Close()
	for _, pageKey := range usagePageOrder {
		usage.PageStats = append(usage.PageStats, pageTotals[pageKey])
	}

	userRows, err := h.DB.Query(`
		SELECT u.id, u.username, u.display_name, u.department, u.active,
		       COALESCE(v.page_views, 0), COALESCE(v.pages_visited, 0), COALESCE(v.last_visited_at, '')
		FROM users u
		LEFT JOIN (
			SELECT user_id, COUNT(*) AS page_views, COUNT(DISTINCT page_key) AS pages_visited,
			       MAX(visited_at) AS last_visited_at
			FROM user_page_views
			WHERE visited_at >= ?
			GROUP BY user_id
		) v ON v.user_id = u.id
		ORDER BY page_views DESC, last_visited_at DESC, u.display_name ASC`, from)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "查询用户使用记录失败")
		return
	}
	for userRows.Next() {
		var user usageUserStat
		var active int
		if err := userRows.Scan(
			&user.UserID, &user.Username, &user.DisplayName, &user.Department, &active,
			&user.PageViews, &user.PagesVisited, &user.LastVisited,
		); err != nil {
			_ = userRows.Close()
			writeError(w, http.StatusInternalServerError, "读取用户使用记录失败")
			return
		}
		user.Active = active != 0
		usage.UserStats = append(usage.UserStats, user)
	}
	if err := userRows.Err(); err != nil {
		_ = userRows.Close()
		writeError(w, http.StatusInternalServerError, "读取用户使用记录失败")
		return
	}
	_ = userRows.Close()

	recentRows, err := h.DB.Query(`
		SELECT pv.id, u.id, u.username, u.display_name, u.department, pv.page_key, pv.visited_at
		FROM user_page_views pv
		JOIN users u ON u.id = pv.user_id
		WHERE pv.visited_at >= ?
		ORDER BY pv.visited_at DESC, pv.id DESC
		LIMIT 40`, from)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "查询最近访问记录失败")
		return
	}
	for recentRows.Next() {
		var visit usageVisit
		if err := recentRows.Scan(
			&visit.ID, &visit.UserID, &visit.Username, &visit.DisplayName,
			&visit.Department, &visit.PageKey, &visit.VisitedAt,
		); err != nil {
			_ = recentRows.Close()
			writeError(w, http.StatusInternalServerError, "读取最近访问记录失败")
			return
		}
		visit.PageLabel = usagePageLabels[visit.PageKey]
		if visit.PageLabel == "" {
			visit.PageLabel = fmt.Sprint(visit.PageKey)
		}
		usage.RecentVisits = append(usage.RecentVisits, visit)
	}
	if err := recentRows.Err(); err != nil {
		_ = recentRows.Close()
		writeError(w, http.StatusInternalServerError, "读取最近访问记录失败")
		return
	}
	_ = recentRows.Close()

	writeJSON(w, http.StatusOK, usage)
}
