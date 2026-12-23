export type FileAttachmentPayload = Record<string, unknown>;

export type MaterialIssueStatus = "draft" | "open" | "in_progress" | "closed";

export const MATERIAL_ISSUE_STATUS_OPTIONS: { value: MaterialIssueStatus; label: string }[] = [
  { value: "draft", label: "草稿 (draft)" },
  { value: "open", label: "待处理 (open)" },
  { value: "in_progress", label: "处理中 (in_progress)" },
  { value: "closed", label: "已结案 (closed)" },
];

export const MATERIAL_ISSUE_STATUS_LABELS: Record<string, string> = {
  draft: "草稿",
  open: "待处理",
  in_progress: "处理中",
  closed: "已结案",
};

export const MATERIAL_ISSUE_SOURCE_TYPE_OPTIONS = [
  { value: "iqc", label: "IQC 来料检验 (iqc)" },
  { value: "production_test", label: "产线测试 (production_test)" },
  { value: "doa", label: "DOA 到货不良 (doa)" },
  { value: "supplier_sync", label: "供应商同步 (supplier_sync)" },
];

export const MATERIAL_ISSUE_SOURCE_TYPE_LABELS: Record<string, string> = {
  iqc: "IQC 来料检验",
  production_test: "产线测试",
  doa: "DOA 到货不良",
  supplier_sync: "供应商同步",
};

export const MATERIAL_ISSUE_SEVERITY_OPTIONS = [
  { value: "critical", label: "严重 (critical)" },
  { value: "major", label: "主要 (major)" },
  { value: "minor", label: "次要 (minor)" },
];

export const MATERIAL_ISSUE_SEVERITY_LABELS: Record<string, string> = {
  critical: "严重 (critical)",
  major: "主要 (major)",
  minor: "次要 (minor)",
};

export const MATERIAL_ISSUE_PROJECT_STAGE_OPTIONS = [
  { value: "", label: "暂不指定" },
  { value: "gray", label: "灰度 (gray)" },
  { value: "mass_production", label: "量产 (mass_production)" },
];

export const MATERIAL_ISSUE_PROJECT_STAGE_LABELS: Record<string, string> = {
  gray: "灰度 (gray)",
  mass_production: "量产 (mass_production)",
};

export const MATERIAL_ISSUE_FAULT_CODE_OPTIONS = [
  { value: "", label: "暂不指定" },
  { value: "material_process", label: "物料工艺 (material_process)" },
  { value: "material_hardware_design", label: "硬件设计 (material_hardware_design)" },
  { value: "material_software", label: "软件/固件 (material_software)" },
  { value: "compatibility", label: "兼容性 (compatibility)" },
  { value: "pcn", label: "PCN 变更 (pcn)" },
];

export const MATERIAL_ISSUE_FAULT_CODE_LABELS: Record<string, string> = {
  material_process: "物料工艺",
  material_hardware_design: "硬件设计",
  material_software: "软件/固件",
  compatibility: "兼容性",
  pcn: "PCN 变更",
};

export const MATERIAL_ISSUE_RESPONSIBILITY_OPTIONS = [
  { value: "", label: "暂不指定" },
  { value: "incoming", label: "来料 (incoming)" },
  { value: "rd", label: "研发 (rd)" },
  { value: "compatibility", label: "兼容性 (compatibility)" },
  { value: "other", label: "其他 (other)" },
];

export const MATERIAL_ISSUE_RESPONSIBILITY_LABELS: Record<string, string> = {
  incoming: "来料",
  rd: "研发",
  compatibility: "兼容性",
  other: "其他",
};

export type CreateMaterialIssueDto = {
  status?: MaterialIssueStatus;
  sourceType: string;
  severity: string;
  title: string;
  materialName: string;
  responsibility?: string;
  packageName: string;
  deliveryImpactFlag: boolean;
  rootCauseText: string;
  issueOccurredAt: string;
  dueAt?: string;
  materialCode: string;
  supplierName: string;
  batchNo: string;
  originalMpn?: string;
  componentFaultRate: string;
  serverVendor: string;
  machineProjectName: string;
  woNo?: string;
  serverSn?: string;
  machineFaultRate: string;
  faultCode?: string;
  symptom: string;
  fru?: string;
  projectCode: string;
  projectStage?: string;
  shortTermMeasure: string;
  longTermMeasure: string;
  d8Report: FileAttachmentPayload[];
  owner?: string;
  sourceRefId: string;
  sourceRefNo: string;
};

export type MaterialIssue = CreateMaterialIssueDto & {
  id: number;
  issueNo: string;
  status: MaterialIssueStatus | string;
  createdBy?: number;
  createdByName?: string;
  createdAt?: string;
  updatedAt?: string;
};

export type MaterialIssueStats = {
  total: number;
  draftCount: number;
  openCount: number;
  closedCount: number;
  deliveryImpactCount: number;
};

export type MaterialIssueListParams = {
  q?: string;
  status?: string;
  severity?: string;
  delivery_impact?: string;
  page?: number;
  page_size?: number;
};
