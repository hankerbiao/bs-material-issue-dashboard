package models

type User struct {
	ID          int64  `json:"id"`
	Username    string `json:"username"`
	DisplayName string `json:"display_name"`
	PasswordHash string `json:"-"`
	Role        string `json:"role"`       // "admin" | "user"
	Department  string `json:"department"` // e.g. IQC / 产测 / DOA / 质量管理
	Active      bool   `json:"active"`
	CreatedAt   string `json:"created_at"`
	UpdatedAt   string `json:"updated_at"`
}

type Issue struct {
	ID                  int64  `json:"id"`
	IssueNo             string `json:"issue_no"`              // 1. 问题单号 (Y) BDMI+8位日期+3位流水号
	Title               string `json:"title"`                 // 2. 问题单标题 (Y)
	OccurredDate        string `json:"occurred_date"`         // 3. 发生日期 (Y) YYYY-MM-DD
	Source              string `json:"source"`                // 4. 问题来源 (Y) IQC/产测/DOA/部件供应商主动同步
	ComponentName       string `json:"component_name"`        // 5. 部件名称 (Y)
	ComponentSupplier   string `json:"component_supplier"`    // 6. 部件供应商 (Y)
	ComponentPN         string `json:"component_pn"`          // 7. 部件PN (Y)
	DefectSymptom       string `json:"defect_symptom"`        // 8. 不良现象 (Y)
	ComponentDefectRate string `json:"component_defect_rate"` // 9. 部件不良率 (Y)
	ComponentBatch      string `json:"component_batch"`       // 10. 部件批次 (Y)
	Severity            string `json:"severity"`              // 11. 严重度 (Y) 严重/主要/次要
	OriginalMPN         string `json:"original_mpn"`          // 12. 原厂MPN
	ServerVendor        string `json:"server_vendor"`         // 13. 服务器厂商 (Y)
	ProjectName         string `json:"project_name"`          // 14. 项目名称 (Y)
	WorkOrderNo         string `json:"work_order_no"`         // 15. 工单号
	SystemDefectRate    string `json:"system_defect_rate"`    // 16. 整机不良率 (Y)
	PackageName         string `json:"package_name"`          // 17. 套餐 (Y)
	ServerSN            string `json:"server_sn"`             // 18. 服务器SN
	FaultCode           string `json:"fault_code"`            // 19. 故障代码
	RootCause           string `json:"root_cause"`            // 20. 问题根因
	ShortTermAction     string `json:"short_term_action"`     // 21. 短期措施 (Y)
	LongTermAction      string `json:"long_term_action"`      // 22. 长期措施 (Y)
	Responsibility      string `json:"responsibility"`        // 23. 问题定责 (结案前必填)
	Report8D            string `json:"report_8d"`             // 24. 8D报告 (Y)
	DueDate             string `json:"due_date"`              // 25. 截止日期 (结单时必填)
	ImpactDelivery      string `json:"impact_delivery"`       // 26. 是否影响交付 (Y) 是/否/待评估

	// 系统管理字段
	Status        string `json:"status"` // "处理中" | "已结案"
	CreatedBy     int64  `json:"created_by"`
	CreatedByName string `json:"created_by_name"`
	CreatedAt     string `json:"created_at"`
	UpdatedAt     string `json:"updated_at"`

	// 第三方推送状态（动态聚合，不持久化在 issues 表）
	PushStatus    string `json:"push_status"`     // "unpushed" | "pushed" | "outdated" | "failed"
	LastPushedAt  string `json:"last_pushed_at"`  // 最近一次尝试/成功推送时间
	LastPushError string `json:"last_push_error"` // 最近一次失败原因
}

type IssueStats struct {
	Total            int            `json:"total"`
	OpenCount        int            `json:"open_count"`
	ClosedCount      int            `json:"closed_count"`
	SevereCount      int            `json:"severe_count"`
	ImpactCount      int            `json:"impact_count"`
	PendingPushCount int            `json:"pending_push_count"`
	BySource         map[string]int `json:"by_source"`
	BySeverity       map[string]int `json:"by_severity"`
	ByComponent      map[string]int `json:"by_component"`
}

type PushTarget struct {
	ID            int64  `json:"id"`
	Name          string `json:"name"`
	URL           string `json:"url"`
	SigningSecret string `json:"signing_secret"`
	AuthToken     string `json:"auth_token"`
	PublicBaseURL string `json:"public_base_url"`
	TimeoutSec    int    `json:"timeout_sec"`
	Enabled       bool   `json:"enabled"`
	IsDefault     bool   `json:"is_default"`
	Description   string `json:"description"`
	CreatedAt     string `json:"created_at"`
	UpdatedAt     string `json:"updated_at"`
}

type PushBatch struct {
	ID             int64           `json:"id"`
	DeliveryID     string          `json:"delivery_id"`
	TargetID       int64           `json:"target_id"`
	TargetName     string          `json:"target_name"`
	TargetURL      string          `json:"target_url"`
	Event          string          `json:"event"`
	Mode           string          `json:"mode"` // "manual" | "retry" | "test"
	SelectedFields []string        `json:"selected_fields"`
	TotalCount     int             `json:"total_count"`
	SuccessCount   int             `json:"success_count"`
	FailedCount    int             `json:"failed_count"`
	HTTPStatus     int             `json:"http_status"`
	DurationMs     int64           `json:"duration_ms"`
	RequestBody    string          `json:"request_body,omitempty"`
	ResponseBody   string          `json:"response_body,omitempty"`
	ErrorMessage   string          `json:"error_message"`
	PushedBy       int64           `json:"pushed_by"`
	PushedByName   string          `json:"pushed_by_name"`
	CreatedAt      string          `json:"created_at"`
	Items          []PushBatchItem `json:"items,omitempty"`
}

type PushBatchItem struct {
	ID             int64  `json:"id"`
	BatchID        int64  `json:"batch_id"`
	IssueID        int64  `json:"issue_id"`
	IssueNo        string `json:"issue_no"`
	Status         string `json:"status"` // "success" | "failed"
	ExternalID     string `json:"external_id"`
	ErrorMessage   string `json:"error_message"`
	IssueUpdatedAt string `json:"issue_updated_at"`
	CreatedAt      string `json:"created_at"`
	// 用于单据维度历史展示
	TargetName string `json:"target_name,omitempty"`
	DeliveryID string `json:"delivery_id,omitempty"`
}
