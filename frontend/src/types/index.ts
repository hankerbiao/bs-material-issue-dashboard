export const APP_VERSION = "v2026.12.04";

export const SYSTEM_OWNER = {
  guangquan: "项目维护团队",
  email: "",
};

export interface ScadaConfig {
  mode: "mock" | "api";
  base_url: string;
  api_key: string;
  default_server_vendor: string;
}

export interface ScadaRecord {
  ref_no: string;
  occurred_date: string;
  source: string;
  component_name: string;
  component_supplier: string;
  component_pn: string;
  original_mpn: string;
  defect_symptom: string;
  component_defect_rate: string;
  component_batch: string;
  server_vendor: string;
  work_order_no: string;
  root_cause: string;
  responsibility: string;
  report_8d: string;
  due_date: string;
  auto_fields: string[];
  from_mode: string;
}

export type UsagePageKey =
  | "dashboard"
  | "push"
  | "docs"
  | "settings.users"
  | "settings.security"
  | "settings.about"
  | "settings.usage";

export interface UsagePageStat {
  page_key: UsagePageKey;
  label: string;
  views: number;
  users: number;
}

export interface UsageUserStat {
  user_id: number;
  username: string;
  display_name: string;
  department: string;
  active: boolean;
  page_views: number;
  pages_visited: number;
  last_visited_at: string;
}

export interface UsageVisit {
  id: number;
  user_id: number;
  username: string;
  display_name: string;
  department: string;
  page_key: UsagePageKey;
  page_label: string;
  visited_at: string;
}

export interface OperationsUsage {
  period_days: number;
  total_page_views: number;
  active_users: number;
  total_users: number;
  page_stats: UsagePageStat[];
  user_stats: UsageUserStat[];
  recent_visits: UsageVisit[];
}

export interface User {
  id: number;
  username: string;
  display_name: string;
  role: "admin" | "user";
  department: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Issue {
  id?: number;
  issue_no: string;
  title: string;
  occurred_date: string;
  source: string;
  component_name: string;
  component_supplier: string;
  component_pn: string;
  defect_symptom: string;
  component_defect_rate: string;
  component_batch: string;
  severity: string;
  original_mpn: string;
  server_vendor: string;
  project_name: string;
  work_order_no: string;
  system_defect_rate: string;
  package_name: string;
  server_sn: string;
  fault_code: string;
  root_cause: string;
  short_term_action: string;
  long_term_action: string;
  responsibility: string;
  report_8d: string;
  due_date: string;
  impact_delivery: string;
  status: "处理中" | "已结案";
  created_by?: number;
  created_by_name?: string;
  created_at?: string;
  updated_at?: string;
  push_status?: PushStatus;
  last_pushed_at?: string;
  last_push_error?: string;
}

export type PushStatus = "unpushed" | "pushed" | "outdated" | "failed";

export interface IssueStats {
  total: number;
  open_count: number;
  closed_count: number;
  severe_count: number;
  impact_count: number;
  pending_push_count: number;
  by_source: Record<string, number>;
  by_severity: Record<string, number>;
  by_component: Record<string, number>;
}

export interface PushTarget {
  id: number;
  name: string;
  url: string;
  signing_secret: string;
  auth_token: string;
  public_base_url: string;
  timeout_sec: number;
  enabled: boolean;
  is_default: boolean;
  description: string;
  created_at?: string;
  updated_at?: string;
}

export interface PushBatchItem {
  id: number;
  batch_id: number;
  issue_id: number;
  issue_no: string;
  status: "success" | "failed";
  external_id: string;
  error_message: string;
  issue_updated_at: string;
  created_at: string;
  target_name?: string;
  delivery_id?: string;
}

export interface PushBatch {
  id: number;
  delivery_id: string;
  target_id: number;
  target_name: string;
  target_url: string;
  event: string;
  mode: "manual" | "retry" | "test";
  selected_fields: string[];
  total_count: number;
  success_count: number;
  failed_count: number;
  http_status: number;
  duration_ms: number;
  request_body?: string;
  response_body?: string;
  error_message: string;
  pushed_by: number;
  pushed_by_name: string;
  created_at: string;
  items?: PushBatchItem[];
}

export interface PushTestResult {
  ok: boolean;
  delivery_id: string;
  http_status: number;
  duration_ms: number;
  request_headers: Record<string, string>;
  request_body: string;
  response_body: string;
  error_message: string;
}

export interface PushExecuteResult {
  total_count: number;
  success_count: number;
  failed_count: number;
  batches: PushBatch[];
}

export type PushPreviewMode = "selected" | "pending" | "filtered" | "failed";

export const PUSH_STATUS_LABELS: Record<PushStatus, string> = {
  unpushed: "未推送",
  pushed: "已推送",
  outdated: "有更新",
  failed: "推送失败",
};

export const PUSH_STATUS_OPTIONS = [
  { value: "pending", label: "待推送（未推/有更新/失败）" },
  { value: "unpushed", label: "未推送" },
  { value: "outdated", label: "有更新" },
  { value: "failed", label: "推送失败" },
  { value: "pushed", label: "已推送" },
];

export interface PushFieldGroup {
  id: string;
  label: string;
  fields: { key: string; label: string; locked?: boolean; desc?: string }[];
}

export const PUSH_FIELD_GROUPS: PushFieldGroup[] = [
  {
    id: "basic",
    label: "基础信息",
    fields: [
      { key: "issue_no", label: "问题单号", locked: true, desc: "全局唯一业务主键（强制携带）" },
      { key: "title", label: "问题单标题" },
      { key: "occurred_date", label: "发生日期" },
      { key: "source", label: "问题来源" },
      { key: "severity", label: "严重度" },
      { key: "impact_delivery", label: "是否影响交付" },
      { key: "status", label: "单据状态" },
    ],
  },
  {
    id: "component",
    label: "部件与不良信息",
    fields: [
      { key: "component_name", label: "部件名称" },
      { key: "component_supplier", label: "部件供应商" },
      { key: "component_pn", label: "部件PN" },
      { key: "original_mpn", label: "原厂MPN" },
      { key: "defect_symptom", label: "不良现象" },
      { key: "component_defect_rate", label: "部件不良率" },
      { key: "component_batch", label: "部件批次" },
    ],
  },
  {
    id: "system",
    label: "整机与项目信息",
    fields: [
      { key: "server_vendor", label: "服务器厂商" },
      { key: "project_name", label: "项目名称" },
      { key: "work_order_no", label: "工单号" },
      { key: "system_defect_rate", label: "整机不良率" },
      { key: "package_name", label: "套餐" },
      { key: "server_sn", label: "服务器SN" },
      { key: "fault_code", label: "故障代码" },
    ],
  },
  {
    id: "resolution",
    label: "根因、措施与闭环",
    fields: [
      { key: "root_cause", label: "问题根因" },
      { key: "short_term_action", label: "短期措施" },
      { key: "long_term_action", label: "长期措施" },
      { key: "responsibility", label: "问题定责" },
      { key: "report_8d", label: "8D报告" },
      { key: "due_date", label: "截止日期" },
    ],
  },
];

export const ALL_PUSH_FIELD_KEYS: string[] = PUSH_FIELD_GROUPS.flatMap((g) => g.fields.map((f) => f.key));

export const CORE_PUSH_FIELD_KEYS: string[] = [
  "issue_no",
  "title",
  "occurred_date",
  "source",
  "component_name",
  "component_supplier",
  "component_pn",
  "defect_symptom",
  "severity",
  "impact_delivery",
  "status",
];

export const SOURCE_OPTIONS = [
  { value: "IQC", label: "IQC", description: "来料检验异常（BS物料）" },
  { value: "产测", label: "产测", description: "产线测试阶段发现" },
  { value: "DOA", label: "DOA", description: "到货即损 / 现场初期不良" },
  { value: "部件供应商主动同步", label: "部件供应商主动同步", description: "供应商主动通报的批次/质量风险" },
];

export const COMPONENT_OPTIONS = [
  "CPU",
  "DRAM",
  "SSD",
  "NVMe",
  "HDD",
  "GPU",
  "GPU_Module_Group",
  "HCU",
  "NIC",
  "SmartNIC",
  "HBA",
  "RAID",
  "ASIC",
].map((v) => ({ value: v, label: v }));

export const SUPPLIER_OPTIONS = [
  "Intel",
  "AMD",
  "Nvidia",
  "Samsung",
  "Hynix",
  "CXMT",
  "Micron",
  "Kioxia",
  "WD",
  "Seagate",
  "Broadcom",
  "Solidigm",
  "YMTC",
].map((v) => ({ value: v, label: v }));

export const SEVERITY_OPTIONS = [
  { value: "严重", label: "严重" },
  { value: "主要", label: "主要" },
  { value: "次要", label: "次要" },
];

export const SERVER_VENDOR_OPTIONS = [
  "Maginfra",
  "Changkuai",
  "H3C",
  "CKS",
  "Inspur",
  "Lenovo",
  "xFusion",
].map((v) => ({ value: v, label: v }));

export const PROJECT_OPTIONS = [
  "Yichun",
  "Xiangyang",
  "Chengdu",
  "Chongqing",
  "非指定项目",
].map((v) => ({ value: v, label: v }));

export const RESPONSIBILITY_OPTIONS = [
  {
    value: "来料问题",
    label: "来料问题",
    description: "有标准，但部件供应商未达成要求",
  },
  {
    value: "研发问题",
    label: "研发问题",
    description: "无明确标准，部件供应商无法进行相关管控执行",
  },
  {
    value: "兼容性问题",
    label: "兼容性问题",
    description: "各方均未违反标准，但出现匹配性功能问题",
  },
  {
    value: "其他",
    label: "其他",
    description: "其他归因情况",
  },
];

export const IMPACT_OPTIONS = [
  { value: "否", label: "否" },
  { value: "待评估", label: "待评估" },
  { value: "是", label: "是" },
];

export const STATUS_OPTIONS = [
  { value: "处理中", label: "处理中" },
  { value: "已结案", label: "已结案" },
];

export const SYMPTOM_CHIPS = ["CE", "UE", "CE&UE", "Disable", "LinkDown", "掉盘", "不认盘", "过温降频", "ECC Error"];

export const DEPARTMENT_OPTIONS = [
  "IQC 来料检验",
  "产测工程",
  "DOA / 客诉",
  "部件供应商质量",
  "质量管理中心",
  "计划与交付",
];

export interface ColumnDef {
  key: keyof Issue;
  label: string;
  required?: boolean;
  compact?: boolean;
  width?: number;
}

/** 严格对应需求文档第一列的 26 个数据字段 */
export const ISSUE_COLUMNS: ColumnDef[] = [
  { key: "issue_no", label: "问题单号", required: true, compact: true, width: 156 },
  { key: "title", label: "问题单标题", required: true, compact: true, width: 340 },
  { key: "occurred_date", label: "发生日期", required: true, compact: true, width: 106 },
  { key: "source", label: "问题来源", required: true, compact: true, width: 112 },
  { key: "component_name", label: "部件名称", required: true, compact: true, width: 104 },
  { key: "component_supplier", label: "部件供应商", required: true, compact: false, width: 116 },
  { key: "component_pn", label: "部件PN", required: true, compact: false, width: 170 },
  { key: "defect_symptom", label: "不良现象", required: true, compact: false, width: 120 },
  { key: "component_defect_rate", label: "部件不良率", required: true, compact: false, width: 100 },
  { key: "component_batch", label: "部件批次", required: true, compact: false, width: 100 },
  { key: "severity", label: "严重度", required: true, compact: true, width: 84 },
  { key: "original_mpn", label: "原厂MPN", required: false, compact: false, width: 170 },
  { key: "server_vendor", label: "服务器厂商", required: true, compact: false, width: 116 },
  { key: "project_name", label: "项目名称", required: true, compact: false, width: 112 },
  { key: "work_order_no", label: "工单号", required: false, compact: false, width: 140 },
  { key: "system_defect_rate", label: "整机不良率", required: true, compact: false, width: 100 },
  { key: "package_name", label: "套餐", required: true, compact: false, width: 140 },
  { key: "server_sn", label: "服务器SN", required: false, compact: false, width: 140 },
  { key: "fault_code", label: "故障代码", required: false, compact: false, width: 130 },
  { key: "root_cause", label: "问题根因", required: false, compact: false, width: 220 },
  { key: "short_term_action", label: "短期措施", required: true, compact: false, width: 220 },
  { key: "long_term_action", label: "长期措施", required: true, compact: false, width: 220 },
  { key: "responsibility", label: "问题定责", required: false, compact: false, width: 112 },
  { key: "report_8d", label: "8D报告", required: true, compact: false, width: 200 },
  { key: "due_date", label: "截止日期", required: false, compact: false, width: 112 },
  { key: "impact_delivery", label: "是否影响交付", required: true, compact: true, width: 128 },
];

export function createEmptyIssue(issueNo = ""): Issue {
  const today = new Date();
  const y = today.getFullYear();
  const m = String(today.getMonth() + 1).padStart(2, "0");
  const d = String(today.getDate()).padStart(2, "0");
  return {
    issue_no: issueNo,
    title: "",
    occurred_date: `${y}-${m}-${d}`,
    source: "IQC",
    component_name: "",
    component_supplier: "",
    component_pn: "",
    defect_symptom: "",
    component_defect_rate: "",
    component_batch: "",
    severity: "主要",
    original_mpn: "",
    server_vendor: "Maginfra",
    project_name: "",
    work_order_no: "",
    system_defect_rate: "",
    package_name: "",
    server_sn: "",
    fault_code: "",
    root_cause: "",
    short_term_action: "",
    long_term_action: "",
    responsibility: "",
    report_8d: "",
    due_date: "",
    impact_delivery: "否",
    status: "处理中",
  };
}

/** 按规范拼接问题单标题：OXM名称/项目名称/套餐/整机故障率/部件名称/部件PN/部件故障率/不良现象 */
export function generateStandardTitle(f: Partial<Issue>): string {
  const seg = (v?: string) => (v && v.trim() ? v.trim() : "N/A");
  return [
    seg(f.server_vendor),
    seg(f.project_name),
    seg(f.package_name),
    seg(f.system_defect_rate),
    seg(f.component_name),
    seg(f.component_pn),
    seg(f.component_defect_rate),
    seg(f.defect_symptom),
  ].join("/");
}
