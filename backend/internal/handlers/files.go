package handlers

import (
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/xuri/excelize/v2"

	"bs-issue-portal/internal/auth"
	"bs-issue-portal/internal/models"
)

var unsafeFileChars = regexp.MustCompile(`[^\p{L}\p{N}._-]+`)

func sanitizeFilename(name string) string {
	base := filepath.Base(strings.TrimSpace(name))
	if base == "" || base == "." || base == "/" {
		return "report.bin"
	}
	cleaned := unsafeFileChars.ReplaceAllString(base, "_")
	if len(cleaned) > 120 {
		ext := filepath.Ext(cleaned)
		cleaned = cleaned[:100] + ext
	}
	return cleaned
}

// Upload8DReport handles multipart file upload for 8D reports (max 25MB)
func (h *Handler) Upload8DReport(w http.ResponseWriter, r *http.Request) {
	if err := r.ParseMultipartForm(25 << 20); err != nil {
		writeError(w, http.StatusBadRequest, "解析上传文件失败（单文件上限 25MB）")
		return
	}
	file, header, err := r.FormFile("file")
	if err != nil {
		writeError(w, http.StatusBadRequest, "未检测到上传文件")
		return
	}
	defer file.Close()

	safeName := sanitizeFilename(header.Filename)
	storedName := fmt.Sprintf("%s_%s", time.Now().Format("20060102_150405"), safeName)
	uploadDir := filepath.Join("data", "uploads", "8d")
	if err := os.MkdirAll(uploadDir, 0o755); err != nil {
		writeError(w, http.StatusInternalServerError, "创建附件目录失败")
		return
	}

	destPath := filepath.Join(uploadDir, storedName)
	out, err := os.Create(destPath)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "保存附件失败")
		return
	}
	defer out.Close()

	n, err := io.Copy(out, io.LimitReader(file, 25<<20))
	if err != nil {
		writeError(w, http.StatusInternalServerError, "写入附件失败")
		return
	}

	fileURL := "/api/uploads/8d/" + url.PathEscape(storedName)
	writeJSON(w, http.StatusOK, map[string]any{
		"filename": header.Filename,
		"stored":   storedName,
		"size":     n,
		"url":      fileURL,
	})
}

// Serve8DReport serves uploaded 8D files safely
func (h *Handler) Serve8DReport(w http.ResponseWriter, r *http.Request) {
	name := filepath.Base(r.PathValue("filename"))
	if name == "" || name == "." || strings.Contains(name, "..") {
		http.NotFound(w, r)
		return
	}
	fullPath := filepath.Join("data", "uploads", "8d", name)
	if _, err := os.Stat(fullPath); err != nil {
		http.NotFound(w, r)
		return
	}
	http.ServeFile(w, r, fullPath)
}

// DownloadIssueTemplate generates a styled 26-column .xlsx import template
func (h *Handler) DownloadIssueTemplate(w http.ResponseWriter, r *http.Request) {
	f := excelize.NewFile()
	defer f.Close()

	const sheet = "问题单导入模板"
	_ = f.SetSheetName(f.GetSheetName(0), sheet)

	headers := []struct {
		title string
		width float64
	}{
		{"问题单号", 20}, {"问题单标题", 44}, {"发生日期", 13}, {"问题来源", 16},
		{"部件名称", 14}, {"部件供应商", 14}, {"部件PN", 20}, {"不良现象", 14},
		{"部件不良率", 13}, {"部件批次", 12}, {"严重度", 10}, {"原厂MPN", 20},
		{"服务器厂商", 14}, {"项目名称", 14}, {"工单号", 16}, {"整机不良率", 13},
		{"套餐", 16}, {"服务器SN", 16}, {"故障代码", 14}, {"问题根因", 28},
		{"短期措施", 28}, {"长期措施", 28}, {"问题定责", 14}, {"8D报告", 26},
		{"截止日期", 13}, {"是否影响交付", 14}, {"单据状态", 11},
	}

	headerStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Bold: true, Color: "#FFFFFF", Size: 11, Family: "Microsoft YaHei"},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"#1E293B"}, Pattern: 1},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center", WrapText: true},
	})
	_ = f.SetRowHeight(sheet, 1, 26)
	for i, c := range headers {
		col, _ := excelize.ColumnNumberToName(i + 1)
		_ = f.SetCellValue(sheet, col+"1", c.title)
		_ = f.SetColWidth(sheet, col, col, c.width)
	}
	lastCol, _ := excelize.ColumnNumberToName(len(headers))
	_ = f.SetCellStyle(sheet, "A1", lastCol+"1", headerStyle)

	// Example row
	example := []any{
		"",
		"",
		time.Now().Format("2006-01-02"),
		"IQC",
		"DRAM",
		"Samsung",
		"M321R4GA3EB3-CCP",
		"CE&UE",
		"0.99%",
		"2621",
		"严重",
		"M321R4GA3EB3-CCPEC",
		"Maginfra",
		"Yichun",
		"SAP-LOT-882099",
		"N/A",
		"N/A",
		"",
		"",
		"高温老化复测触发多位 ECC 纠错异常",
		"隔离异常批次并切换正常批次",
		"供应商加强高温筛选拦截",
		"来料问题",
		"待补充",
		"",
		"否",
		"处理中",
	}
	_ = f.SetSheetRow(sheet, "A2", &example)
	_ = f.SetPanes(sheet, &excelize.Panes{Freeze: true, YSplit: 1, TopLeftCell: "A2", ActivePane: "bottomLeft"})

	utf8Name := "BS物料异常问题单_导入模板.xlsx"
	w.Header().Set("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="BS_Issues_Template.xlsx"; filename*=UTF-8''%s`, url.PathEscape(utf8Name)))
	_ = f.Write(w)
}

func (h *Handler) allocateNextIssueNo(dateStr string) string {
	compact := strings.ReplaceAll(strings.TrimSpace(dateStr), "-", "")
	if len(compact) != 8 {
		compact = time.Now().Format("20060102")
	}
	prefix := "BDMI" + compact
	var maxNo string
	_ = h.DB.QueryRow(`SELECT COALESCE(MAX(issue_no), '') FROM issues WHERE issue_no LIKE ?`, prefix+"%").Scan(&maxNo)
	seq := 1
	if len(maxNo) >= len(prefix)+3 {
		if n, err := strconv.Atoi(maxNo[len(prefix):]); err == nil && n >= 1 {
			seq = n + 1
		}
	}
	return fmt.Sprintf("%s%03d", prefix, seq)
}

// ImportIssuesExcel parses an uploaded .xlsx file and batch inserts valid issue rows
func (h *Handler) ImportIssuesExcel(w http.ResponseWriter, r *http.Request) {
	if err := r.ParseMultipartForm(20 << 20); err != nil {
		writeError(w, http.StatusBadRequest, "解析 Excel 文件失败")
		return
	}
	file, _, err := r.FormFile("file")
	if err != nil {
		writeError(w, http.StatusBadRequest, "未检测到上传的 Excel 文件")
		return
	}
	defer file.Close()

	wb, err := excelize.OpenReader(file)
	if err != nil {
		writeError(w, http.StatusBadRequest, "无法读取该 Excel 文件，请确认格式为 .xlsx")
		return
	}
	defer wb.Close()

	sheets := wb.GetSheetList()
	if len(sheets) == 0 {
		writeError(w, http.StatusBadRequest, "Excel 文件中无工作表")
		return
	}

	rows, err := wb.GetRows(sheets[0])
	if err != nil || len(rows) < 2 {
		writeError(w, http.StatusBadRequest, "Excel 文件中没有可导入的数据行")
		return
	}

	// Build header index map (normalize spaces)
	colIdx := map[string]int{}
	for i, cell := range rows[0] {
		key := strings.TrimSpace(strings.TrimSuffix(strings.TrimSpace(cell), "*"))
		key = strings.TrimSpace(key)
		if key != "" {
			colIdx[key] = i
		}
	}

	get := func(row []string, name string) string {
		idx, ok := colIdx[name]
		if !ok || idx >= len(row) {
			return ""
		}
		return strings.TrimSpace(row[idx])
	}

	claims := auth.GetClaims(r.Context())
	now := time.Now().Format("2006-01-02 15:04:05")
	today := time.Now().Format("2006-01-02")

	imported := 0
	skipped := 0
	rowErrors := make([]string, 0)

	for i := 1; i < len(rows); i++ {
		row := rows[i]
		// Skip completely empty rows
		nonEmpty := false
		for _, c := range row {
			if strings.TrimSpace(c) != "" {
				nonEmpty = true
				break
			}
		}
		if !nonEmpty {
			continue
		}

		occurred := get(row, "发生日期")
		if occurred == "" {
			occurred = today
		}
		issueNo := get(row, "问题单号")
		if issueNo == "" {
			issueNo = h.allocateNextIssueNo(occurred)
		}

		it := models.Issue{
			IssueNo:             issueNo,
			Title:               get(row, "问题单标题"),
			OccurredDate:        occurred,
			Source:              get(row, "问题来源"),
			ComponentName:       get(row, "部件名称"),
			ComponentSupplier:   get(row, "部件供应商"),
			ComponentPN:         get(row, "部件PN"),
			DefectSymptom:       get(row, "不良现象"),
			ComponentDefectRate: get(row, "部件不良率"),
			ComponentBatch:      get(row, "部件批次"),
			Severity:            get(row, "严重度"),
			OriginalMPN:         get(row, "原厂MPN"),
			ServerVendor:        get(row, "服务器厂商"),
			ProjectName:         get(row, "项目名称"),
			WorkOrderNo:         get(row, "工单号"),
			SystemDefectRate:    get(row, "整机不良率"),
			PackageName:         get(row, "套餐"),
			ServerSN:            get(row, "服务器SN"),
			FaultCode:           get(row, "故障代码"),
			RootCause:           get(row, "问题根因"),
			ShortTermAction:     get(row, "短期措施"),
			LongTermAction:      get(row, "长期措施"),
			Responsibility:      get(row, "问题定责"),
			Report8D:            get(row, "8D报告"),
			DueDate:             get(row, "截止日期"),
			ImpactDelivery:      get(row, "是否影响交付"),
			Status:              get(row, "单据状态"),
		}

		if it.Source == "" {
			it.Source = "IQC"
		}
		if it.Severity == "" {
			it.Severity = "主要"
		}
		if it.ServerVendor == "" {
			it.ServerVendor = h.loadScadaConfig().DefaultServerVendor
		}
		if it.ProjectName == "" {
			it.ProjectName = "非指定项目"
		}
		if it.SystemDefectRate == "" {
			it.SystemDefectRate = "N/A"
		}
		if it.PackageName == "" {
			it.PackageName = "N/A"
		}
		if it.ImpactDelivery == "" {
			it.ImpactDelivery = "否"
		}
		if it.Report8D == "" {
			it.Report8D = "待补充"
		}
		if it.Status != "已结案" {
			it.Status = "处理中"
		}
		if it.Title == "" {
			seg := func(s string) string {
				if strings.TrimSpace(s) == "" {
					return "N/A"
				}
				return strings.TrimSpace(s)
			}
			it.Title = strings.Join([]string{
				seg(it.ServerVendor), seg(it.ProjectName), seg(it.PackageName), seg(it.SystemDefectRate),
				seg(it.ComponentName), seg(it.ComponentPN), seg(it.ComponentDefectRate), seg(it.DefectSymptom),
			}, "/")
		}

		if msg := validateIssue(&it); msg != "" {
			skipped++
			if len(rowErrors) < 10 {
				rowErrors = append(rowErrors, fmt.Sprintf("第 %d 行：%s", i+1, msg))
			}
			continue
		}

		_, err := h.DB.Exec(`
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
			skipped++
			if len(rowErrors) < 10 {
				if strings.Contains(err.Error(), "UNIQUE") {
					rowErrors = append(rowErrors, fmt.Sprintf("第 %d 行：问题单号 %s 已存在", i+1, it.IssueNo))
				} else {
					rowErrors = append(rowErrors, fmt.Sprintf("第 %d 行：保存失败", i+1))
				}
			}
			continue
		}
		imported++
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"imported": imported,
		"skipped":  skipped,
		"errors":   rowErrors,
	})
}
