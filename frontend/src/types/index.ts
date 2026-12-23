import { beijingYMD } from "@/lib/datetime";

export const APP_VERSION = "v2026.12.11";

export const SYSTEM_OWNER = {
  guangquan: "libiao1",
  email: "",
};

export const DEFAULT_OXM = "畅快算";

export type UsagePageKey =
  | "dashboard"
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

export type InspectionResult = "Pass" | "Fail";
export type EscalateMRB = "Y" | "N";

/** 严格对应参考 Excel 文档 A~P 的 16 个标准字段 */
export interface Inspection {
  id?: number;
  oxm: string;                 // 1. OXM（默认：畅快算）
  inspection_location: string; // 2. 检验地点（工厂所在地）
  inspection_date: string;     // 3. 检验时间（YYYY-MM-DD）
  material_category: string;   // 4. 物料类别（34项）
  material_supplier: string;   // 5. 物料供应商
  mpn: string;                 // 6. 原厂料号MPN
  lot_no: string;              // 7. 物料批号Lot No（可选，没有留空）
  date_code: string;           // 8. 物料D/C（YYMM，没有留空）
  incoming_qty: number;        // 9. 来料数量
  sample_qty: number;          // 10. 抽样数量
  arrival_date: string;        // 11. 到货时间（YYYY-MM-DD）
  inspection_result: InspectionResult; // 12. 检验结果（Pass / Fail）
  defect_type: string;         // 13. 缺陷类型（Fail时必填，10项）
  escalate_mrb: EscalateMRB;   // 14. 升级MRB（Y/N）
  mrb_start_time: string;      // 15. MRB开始时间（YYYY-MM-DD-HH:MM）
  mrb_end_time: string;        // 16. MRB结束时间（YYYY-MM-DD-HH:MM）

  created_by?: number;
  created_by_name?: string;
  created_at?: string;
  updated_at?: string;
}

export interface InspectionStats {
  total: number;
  pass_count: number;
  fail_count: number;
  mrb_count: number;
  mrb_open_count: number;
  by_category: Record<string, number>;
  by_defect: Record<string, number>;
}

/** 严格对应参考表格 D2:D35 的 34 项物料类别 */
export const MATERIAL_CATEGORIES = [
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
] as const;

export const MATERIAL_CATEGORY_OPTIONS = MATERIAL_CATEGORIES.map((v) => ({
  value: v,
  label: v,
}));

/** 严格对应参考表格 M2:M11 的 10 项缺陷类型 */
export const DEFECT_TYPES = [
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
] as const;

export const DEFECT_TYPE_OPTIONS = DEFECT_TYPES.map((v) => ({
  value: v,
  label: v,
}));

export const ESCALATE_MRB_OPTIONS: { value: EscalateMRB; label: string }[] = [
  { value: "N", label: "N（否）" },
  { value: "Y", label: "Y（是）" },
];

export const FORM_BUSINESS_RULES = [
  "SATA SSD 和 NVME 合并为 SSD",
  "SQE 通知物料质量时间为 MRB 开始，收到物料质量处置结论为 MRB 结束",
  "FW 版本不一致不计入缺陷，随线升级",
] as const;

export const DEPARTMENT_OPTIONS = [
  "IQC 来料检验",
  "SQE 供应商质量",
  "物料质量",
  "质量管理中心",
  "计划与交付",
];

export interface ColumnDef {
  key: keyof Inspection;
  label: string;
  required?: boolean;
  compact?: boolean;
  width?: number;
}

/** 严格对应参考 Excel 文档 A~P 的 16 列 */
export const INSPECTION_COLUMNS: ColumnDef[] = [
  { key: "oxm", label: "OXM", required: true, compact: true, width: 108 },
  { key: "inspection_location", label: "检验地点", required: true, compact: true, width: 120 },
  { key: "inspection_date", label: "检验时间", required: true, compact: true, width: 122 },
  { key: "material_category", label: "物料类别", required: true, compact: true, width: 146 },
  { key: "material_supplier", label: "物料供应商", required: true, compact: true, width: 136 },
  { key: "mpn", label: "原厂料号MPN", required: true, compact: true, width: 192 },
  { key: "lot_no", label: "物料批号Lot No", required: false, compact: false, width: 156 },
  { key: "date_code", label: "物料D/C", required: false, compact: false, width: 112 },
  { key: "incoming_qty", label: "来料数量", required: true, compact: true, width: 114 },
  { key: "sample_qty", label: "抽样数量", required: true, compact: true, width: 114 },
  { key: "arrival_date", label: "到货时间", required: true, compact: false, width: 122 },
  { key: "inspection_result", label: "检验结果", required: true, compact: true, width: 112 },
  { key: "defect_type", label: "缺陷类型", required: false, compact: true, width: 140 },
  { key: "escalate_mrb", label: "升级MRB（Y/N）", required: true, compact: true, width: 142 },
  { key: "mrb_start_time", label: "MRB开始时间", required: false, compact: false, width: 164 },
  { key: "mrb_end_time", label: "MRB结束时间", required: false, compact: false, width: 164 },
];

export function formatTodayYMD(): string {
  return beijingYMD();
}

export function formatNowMRBTime(): string {
  const now = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const part = (type: string) => now.find((item) => item.type === type)?.value ?? "00";
  return `${part("year")}-${part("month")}-${part("day")}-${part("hour")}:${part("minute")}`;
}

export function createEmptyInspection(): Inspection {
  const today = formatTodayYMD();
  return {
    oxm: DEFAULT_OXM,
    inspection_location: "",
    inspection_date: today,
    material_category: "",
    material_supplier: "",
    mpn: "",
    lot_no: "",
    date_code: "",
    incoming_qty: 0,
    sample_qty: 0,
    arrival_date: today,
    inspection_result: "Pass",
    defect_type: "",
    escalate_mrb: "N",
    mrb_start_time: "",
    mrb_end_time: "",
  };
}
