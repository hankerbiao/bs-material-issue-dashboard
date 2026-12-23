package handlers

import (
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

// DownloadInspectionTemplate generates a styled 16-column .xlsx import template
// with Excel dropdown validations and a rules/dictionary reference sheet.
func (h *Handler) DownloadInspectionTemplate(w http.ResponseWriter, r *http.Request) {
	f := excelize.NewFile()
	defer f.Close()

	const sheet = "Sheet1"
	const refSheet = "填报说明与枚举"
	_ = f.SetSheetName(f.GetSheetName(0), sheet)
	_, _ = f.NewSheet(refSheet)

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
		Font:      &excelize.Font{Bold: true, Color: "#1E293B", Size: 11, Family: "Microsoft YaHei"},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"#DEE0E3"}, Pattern: 1},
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

	beijingNow := time.Now().In(materialIssuePushLocation())
	today := beijingNow.Format("2006-01-02")
	yymm := beijingNow.Format("0601")
	nowHM := beijingNow.Format("2006-01-02-15:04")

	// Two clean example rows: Pass & Fail with MRB
	examplePass := []any{
		DefaultOXM, "深圳", today, "DRAM", "Samsung",
		"M321R4GA3EB3-CCPEC", "LOT-20261201", yymm, 200, 20, today,
		"Pass", "", "N", "", "",
	}
	exampleFail := []any{
		DefaultOXM, "深圳", today, "SSD", "Kioxia",
		"KCMYXVUG3T84", "", yymm, 100, 13, today,
		"Fail", "外观不良", "Y", nowHM, "",
	}
	_ = f.SetSheetRow(sheet, "A2", &examplePass)
	_ = f.SetSheetRow(sheet, "A3", &exampleFail)
	_ = f.SetPanes(sheet, &excelize.Panes{Freeze: true, YSplit: 1, TopLeftCell: "A2", ActivePane: "bottomLeft"})

	// Populate reference sheet (dropdown options + business rules)
	_ = f.SetCellValue(refSheet, "A1", "物料类别（34项）")
	_ = f.SetCellValue(refSheet, "B1", "检验结果")
	_ = f.SetCellValue(refSheet, "C1", "缺陷类型（10项）")
	_ = f.SetCellValue(refSheet, "D1", "升级MRB（Y/N）")
	_ = f.SetCellValue(refSheet, "F1", "填报规范说明")
	_ = f.SetColWidth(refSheet, "A", "A", 22)
	_ = f.SetColWidth(refSheet, "B", "B", 12)
	_ = f.SetColWidth(refSheet, "C", "C", 20)
	_ = f.SetColWidth(refSheet, "D", "D", 16)
	_ = f.SetColWidth(refSheet, "F", "F", 56)

	for i, v := range MaterialCategories {
		_ = f.SetCellValue(refSheet, fmt.Sprintf("A%d", i+2), v)
	}
	_ = f.SetCellValue(refSheet, "B2", "Pass")
	_ = f.SetCellValue(refSheet, "B3", "Fail")
	for i, v := range DefectTypes {
		_ = f.SetCellValue(refSheet, fmt.Sprintf("C%d", i+2), v)
	}
	_ = f.SetCellValue(refSheet, "D2", "Y")
	_ = f.SetCellValue(refSheet, "D3", "N")

	notes := []string{
		"1. SATA SSD 和 NVME 合并为 SSD。",
		"2. SQE 通知物料质量时间为 MRB 开始，收到物料质量处置结论为 MRB 结束。",
		"3. FW 版本不一致不计入缺陷，随线升级。",
		"4. OXM 默认为「畅快算」；检验地点填工厂所在地。",
		"5. 检验时间、到货时间格式：YYYY-MM-DD；物料D/C 格式：YYMM（没有留空）。",
		"6. 物料批号Lot No 为选填，没有留空。",
		"7. MRB开始时间、MRB结束时间格式：YYYY-MM-DD-HH:MM（升级MRB为Y时开始时间必填）。",
	}
	for i, n := range notes {
		_ = f.SetCellValue(refSheet, fmt.Sprintf("F%d", i+2), n)
	}

	// Add Excel dropdown validations on rows 2..500
	addListValidation := func(sqref, formulaRef string) {
		dv := excelize.NewDataValidation(true)
		dv.Sqref = sqref
		dv.SetSqrefDropList(formulaRef)
		_ = f.AddDataValidation(sheet, dv)
	}
	addListValidation("D2:D500", fmt.Sprintf("'%s'!$A$2:$A$%d", refSheet, len(MaterialCategories)+1))
	addListValidation("L2:L500", fmt.Sprintf("'%s'!$B$2:$B$3", refSheet))
	addListValidation("M2:M500", fmt.Sprintf("'%s'!$C$2:$C$%d", refSheet, len(DefectTypes)+1))
	addListValidation("N2:N500", fmt.Sprintf("'%s'!$D$2:$D$3", refSheet))

	utf8Name := "来料检验记录_导入模板.xlsx"
	w.Header().Set("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="IQC_Inspection_Template.xlsx"; filename*=UTF-8''%s`, url.PathEscape(utf8Name)))
	_ = f.Write(w)
}

func normalizeHeaderKey(raw string) string {
	s := strings.TrimSpace(raw)
	s = strings.TrimSuffix(s, "*")
	s = strings.TrimSpace(s)
	s = strings.ReplaceAll(s, "（", "(")
	s = strings.ReplaceAll(s, "）", ")")
	return s
}

func normalizeExcelYMD(raw string) string {
	s := strings.TrimSpace(raw)
	if s == "" {
		return ""
	}
	if validateYMD(s) {
		return s
	}
	layouts := []string{
		"2006/1/2",
		"2006/01/02",
		"2006-1-2",
		"01-02-06",
		"1/2/06",
		"01/02/2006",
		"2006-01-02 15:04:05",
		"2006/01/02 15:04:05",
		time.RFC3339,
	}
	for _, layout := range layouts {
		if t, err := time.Parse(layout, s); err == nil {
			return t.Format("2006-01-02")
		}
	}
	if serial, err := strconv.ParseFloat(s, 64); err == nil && serial > 20000 && serial < 90000 {
		if t, err := excelize.ExcelDateToTime(serial, false); err == nil {
			return t.Format("2006-01-02")
		}
	}
	return s
}

func normalizeExcelMRBTime(raw string) string {
	s := strings.TrimSpace(raw)
	if s == "" {
		return ""
	}
	if _, ok := validateMRBTimestamp(s); ok {
		return s
	}
	layouts := []string{
		"2006-01-02 15:04",
		"2006-01-02 15:04:05",
		"2006/01/02 15:04",
		"2006/01/02 15:04:05",
		"2006-01-02T15:04",
		"2006-01-02T15:04:05",
		"2006/1/2 15:04",
		"2006-1-2-15:04",
	}
	for _, layout := range layouts {
		if t, err := time.Parse(layout, s); err == nil {
			return t.Format("2006-01-02-15:04")
		}
	}
	if serial, err := strconv.ParseFloat(s, 64); err == nil && serial > 20000 && serial < 90000 {
		if t, err := excelize.ExcelDateToTime(serial, false); err == nil {
			return t.Format("2006-01-02-15:04")
		}
	}
	return s
}

func normalizeMaterialCategory(raw string) string {
	s := strings.TrimSpace(raw)
	upper := strings.ToUpper(s)
	// Business rule 1: SATA SSD 和 NVME 合并为 SSD
	if upper == "SATA SSD" || upper == "NVME" || upper == "NVME SSD" {
		return "SSD"
	}
	return s
}

// ImportInspectionsExcel parses an uploaded .xlsx file and batch inserts valid inspection rows.
func (h *Handler) ImportInspectionsExcel(w http.ResponseWriter, r *http.Request) {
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

	colIdx := map[string]int{}
	for i, cell := range rows[0] {
		key := normalizeHeaderKey(cell)
		if key != "" {
			colIdx[key] = i
		}
	}

	get := func(row []string, names ...string) string {
		for _, name := range names {
			if idx, ok := colIdx[normalizeHeaderKey(name)]; ok && idx < len(row) {
				return strings.TrimSpace(row[idx])
			}
		}
		return ""
	}

	claims := auth.GetClaims(r.Context())
	now := time.Now().UTC().Format("2006-01-02 15:04:05")

	imported := 0
	skipped := 0
	rowErrors := make([]string, 0)

	for i := 1; i < len(rows); i++ {
		row := rows[i]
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

		incomingRaw := get(row, "来料数量")
		sampleRaw := get(row, "抽样数量")
		incomingQty, inErr := strconv.Atoi(incomingRaw)
		sampleQty, saErr := strconv.Atoi(sampleRaw)
		if inErr != nil {
			skipped++
			if len(rowErrors) < 10 {
				rowErrors = append(rowErrors, fmt.Sprintf("第 %d 行：「来料数量」必须为整数（当前：%q）", i+1, incomingRaw))
			}
			continue
		}
		if saErr != nil {
			skipped++
			if len(rowErrors) < 10 {
				rowErrors = append(rowErrors, fmt.Sprintf("第 %d 行：「抽样数量」必须为整数（当前：%q）", i+1, sampleRaw))
			}
			continue
		}

		oxm := get(row, "OXM")
		if oxm == "" {
			oxm = DefaultOXM
		}

		it := models.Inspection{
			OXM:                oxm,
			InspectionLocation: get(row, "检验地点"),
			InspectionDate:     normalizeExcelYMD(get(row, "检验时间")),
			MaterialCategory:   normalizeMaterialCategory(get(row, "物料类别")),
			MaterialSupplier:   get(row, "物料供应商"),
			MPN:                get(row, "原厂料号MPN", "MPN"),
			LotNo:              get(row, "物料批号Lot No", "Lot No"),
			DateCode:           get(row, "物料D/C", "D/C"),
			IncomingQty:        incomingQty,
			SampleQty:          sampleQty,
			ArrivalDate:        normalizeExcelYMD(get(row, "到货时间")),
			InspectionResult:   get(row, "检验结果"),
			DefectType:         get(row, "缺陷类型"),
			EscalateMRB:        get(row, "升级MRB（Y/N）", "升级MRB(Y/N)", "升级MRB"),
			MRBStartTime:       normalizeExcelMRBTime(get(row, "MRB开始时间")),
			MRBEndTime:         normalizeExcelMRBTime(get(row, "MRB结束时间")),
		}

		if msg := validateInspection(&it); msg != "" {
			skipped++
			if len(rowErrors) < 10 {
				rowErrors = append(rowErrors, fmt.Sprintf("第 %d 行：%s", i+1, msg))
			}
			continue
		}

		_, err := h.DB.Exec(`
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
			skipped++
			if len(rowErrors) < 10 {
				rowErrors = append(rowErrors, fmt.Sprintf("第 %d 行：保存失败", i+1))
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
