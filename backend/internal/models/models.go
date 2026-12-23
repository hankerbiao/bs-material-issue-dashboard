package models

type User struct {
	ID           int64  `json:"id"`
	Username     string `json:"username"`
	DisplayName  string `json:"display_name"`
	PasswordHash string `json:"-"`
	Role         string `json:"role"`       // "admin" | "user"
	Department   string `json:"department"` // e.g. IQC / SQE / 质量管理
	Active       bool   `json:"active"`
	CreatedAt    string `json:"created_at"`
	UpdatedAt    string `json:"updated_at"`
}

// Inspection represents a single 16-field IQC incoming material inspection record.
type Inspection struct {
	ID                 int64  `json:"id"`
	OXM                string `json:"oxm"`                 // 1. OXM (默认：畅快算)
	InspectionLocation string `json:"inspection_location"` // 2. 检验地点（工厂所在地）
	InspectionDate     string `json:"inspection_date"`     // 3. 检验时间（YYYY-MM-DD）
	MaterialCategory   string `json:"material_category"`   // 4. 物料类别（34 项标准枚举；SATA SSD 和 NVME 合并为 SSD）
	MaterialSupplier   string `json:"material_supplier"`   // 5. 物料供应商
	MPN                string `json:"mpn"`                 // 6. 原厂料号MPN
	LotNo              string `json:"lot_no"`              // 7. 物料批号Lot No（可选，没有留空）
	DateCode           string `json:"date_code"`           // 8. 物料D/C（YYMM，没有留空）
	IncomingQty        int    `json:"incoming_qty"`        // 9. 来料数量
	SampleQty          int    `json:"sample_qty"`          // 10. 抽样数量
	ArrivalDate        string `json:"arrival_date"`        // 11. 到货时间（YYYY-MM-DD）
	InspectionResult   string `json:"inspection_result"`   // 12. 检验结果（Pass / Fail）
	DefectType         string `json:"defect_type"`         // 13. 缺陷类型（Fail 时必填，10 项枚举）
	EscalateMRB        string `json:"escalate_mrb"`        // 14. 升级MRB（Y/N）
	MRBStartTime       string `json:"mrb_start_time"`      // 15. MRB开始时间（YYYY-MM-DD-HH:MM）
	MRBEndTime         string `json:"mrb_end_time"`        // 16. MRB结束时间（YYYY-MM-DD-HH:MM）

	// 系统审计字段
	CreatedBy     int64  `json:"created_by"`
	CreatedByName string `json:"created_by_name"`
	CreatedAt     string `json:"created_at"`
	UpdatedAt     string `json:"updated_at"`
}

type InspectionStats struct {
	Total        int            `json:"total"`
	PassCount    int            `json:"pass_count"`
	FailCount    int            `json:"fail_count"`
	MRBCount     int            `json:"mrb_count"`
	MRBOpenCount int            `json:"mrb_open_count"`
	ByCategory   map[string]int `json:"by_category"`
	ByDefect     map[string]int `json:"by_defect"`
}

type MaterialIssue struct {
	ID                 int64            `json:"id"`
	IssueNo            string           `json:"issueNo"`
	Status             string           `json:"status"`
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
	Owner              string           `json:"owner,omitempty"`
	SourceRefId        string           `json:"sourceRefId"`
	SourceRefNo        string           `json:"sourceRefNo"`
	CreatedBy          int64            `json:"createdBy"`
	CreatedByName      string           `json:"createdByName"`
	CreatedAt          string           `json:"createdAt"`
	UpdatedAt          string           `json:"updatedAt"`
}

type MaterialIssueStats struct {
	Total               int `json:"total"`
	DraftCount          int `json:"draftCount"`
	OpenCount           int `json:"openCount"`
	ClosedCount         int `json:"closedCount"`
	DeliveryImpactCount int `json:"deliveryImpactCount"`
}
