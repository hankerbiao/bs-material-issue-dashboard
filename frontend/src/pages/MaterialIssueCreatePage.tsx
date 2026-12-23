import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { api } from "@/api/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DataTable, type DataColumn, type DataRow, type TagTone } from "@/components/ui/data-table";
import { AlertDialog } from "@/components/ui/dialog";
import { DatePicker } from "@/components/ui/date-picker";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import { Pagination } from "@/components/ui/pagination";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { TextArea } from "@/components/ui/text-area";
import { TextField } from "@/components/ui/text-field";
import { Tooltip } from "@/components/ui/tooltip";
import {
  CopyIcon,
  EditIcon,
  EyeIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  TrashIcon,
} from "@/components/Icons";
import { MaterialIssueDetailDialog } from "@/components/MaterialIssueDetailDialog";
import { MaterialIssuePushSettingsDialog } from "@/components/MaterialIssuePushSettingsDialog";
import { useToast } from "@/components/Toast";
import { formatBeijingDateTime } from "@/lib/datetime";
import type { DashboardProps } from "@/dashboards/registry";
import {
  MATERIAL_ISSUE_FAULT_CODE_OPTIONS,
  MATERIAL_ISSUE_PROJECT_STAGE_OPTIONS,
  MATERIAL_ISSUE_RESPONSIBILITY_OPTIONS,
  MATERIAL_ISSUE_SEVERITY_LABELS,
  MATERIAL_ISSUE_SEVERITY_OPTIONS,
  MATERIAL_ISSUE_SOURCE_TYPE_LABELS,
  MATERIAL_ISSUE_SOURCE_TYPE_OPTIONS,
  MATERIAL_ISSUE_STATUS_LABELS,
  MATERIAL_ISSUE_STATUS_OPTIONS,
  type CreateMaterialIssueDto,
  type FileAttachmentPayload,
  type MaterialIssue,
  type MaterialIssueStats,
  type MaterialIssueStatus,
} from "@/types/material-issue";
import type { MaterialIssuePushResponse, MaterialIssuePushSettings, UpdateMaterialIssuePushSettings } from "@/types/material-issue-push";

const DELIVERY_IMPACT_OPTIONS = [
  { value: "true", label: "是，影响交付" },
  { value: "false", label: "否，不影响交付" },
];

const ISSUE_TAG_TONES: Record<string, TagTone> = {
  草稿: "gray",
  待处理: "blue",
  处理中: "amber",
  已结案: "green",
  影响交付: "pink",
  不影响: "gray",
  P0: "pink",
  P1: "amber",
  P2: "blue",
  Critical: "pink",
  Major: "amber",
  Minor: "blue",
  critical: "pink",
  major: "amber",
  minor: "blue",
  "严重 (critical)": "pink",
  "主要 (major)": "amber",
  "次要 (minor)": "blue",
  高: "pink",
  中: "amber",
  低: "blue",
};

type FormValues = {
  status: MaterialIssueStatus;
  sourceType: string;
  severity: string;
  title: string;
  materialName: string;
  packageName: string;
  responsibility: string;
  deliveryImpactFlag: string | null;
  issueOccurredAt: string;
  dueAt: string;
  materialCode: string;
  supplierName: string;
  batchNo: string;
  originalMpn: string;
  componentFaultRate: string;
  serverVendor: string;
  machineProjectName: string;
  woNo: string;
  serverSn: string;
  machineFaultRate: string;
  faultCode: string;
  fru: string;
  projectCode: string;
  projectStage: string;
  symptom: string;
  rootCauseText: string;
  shortTermMeasure: string;
  longTermMeasure: string;
  owner: string;
  sourceRefId: string;
  sourceRefNo: string;
};

type AttachmentItem = {
  id: string;
  name: string;
  url: string;
};

const INITIAL_VALUES: FormValues = {
  status: "draft",
  sourceType: "",
  severity: "",
  title: "",
  materialName: "",
  packageName: "",
  responsibility: "",
  deliveryImpactFlag: null,
  issueOccurredAt: "",
  dueAt: "",
  materialCode: "",
  supplierName: "",
  batchNo: "",
  originalMpn: "",
  componentFaultRate: "",
  serverVendor: "",
  machineProjectName: "",
  woNo: "",
  serverSn: "",
  machineFaultRate: "",
  faultCode: "",
  fru: "",
  projectCode: "",
  projectStage: "",
  symptom: "",
  rootCauseText: "",
  shortTermMeasure: "",
  longTermMeasure: "",
  owner: "",
  sourceRefId: "",
  sourceRefNo: "",
};

type SectionMeta = {
  id: string;
  number: number;
  title: string;
  requiredKeys: (keyof FormValues)[];
};

const DRAFT_STORAGE_KEY = "material_issue_create_draft_v1";

const STANDARD_MATERIAL_CHIPS = ["NIC", "DRAM", "SSD", "CPU", "HDD", "GPU", "HBA", "DPU"];

const SOURCE_TYPE_SEGMENT_OPTIONS = [
  { value: "iqc", label: "IQC" },
  { value: "production_test", label: "产线" },
  { value: "doa", label: "DOA" },
  { value: "supplier_sync", label: "供应商" },
];

const SEVERITY_SEGMENT_OPTIONS = [
  { value: "critical", label: "严重" },
  { value: "major", label: "主要" },
  { value: "minor", label: "次要" },
];

const DELIVERY_IMPACT_SEGMENT_OPTIONS = [
  { value: "false", label: "不影响" },
  { value: "true", label: "影响交付" },
];

function createDefaultFormValues(): FormValues {
  return {
    ...INITIAL_VALUES,
    sourceType: "iqc",
    severity: "major",
    deliveryImpactFlag: "false",
    issueOccurredAt: dateToYmd(new Date()),
  };
}

const SECTIONS: SectionMeta[] = [
  {
    id: "mi-sec-1",
    number: 1,
    title: "问题基本信息",
    requiredKeys: ["sourceType", "severity", "title", "materialName", "issueOccurredAt"],
  },
  {
    id: "mi-sec-2",
    number: 2,
    title: "部件信息",
    requiredKeys: [],
  },
  {
    id: "mi-sec-3",
    number: 3,
    title: "整机信息",
    requiredKeys: [],
  },
  {
    id: "mi-sec-4",
    number: 4,
    title: "问题分析与处理",
    requiredKeys: [],
  },
  {
    id: "mi-sec-5",
    number: 5,
    title: "来源单据与 8D",
    requiredKeys: [],
  },
];

const FIELD_LABELS: Partial<Record<keyof FormValues, string>> = {
  sourceType: "来源类型",
  severity: "严重度",
  title: "问题单标题",
  materialName: "部件名称",
  issueOccurredAt: "问题发生日期",
};

const ApiKeyVisibilityContext = createContext(false);

function ApiFieldLabel({ children, field }: { children: ReactNode; field: string }) {
  const showCode = useContext(ApiKeyVisibilityContext);
  if (!showCode) return <span>{children}</span>;
  return (
    <span className="material-issue-api-label">
      <span>{children}</span>
      <code>{field}</code>
    </span>
  );
}

function RequiredLabel({ children, field }: { children: string; field: string }) {
  return (
    <span className="req-label">
      <ApiFieldLabel field={field}>{children}</ApiFieldLabel>
      <span className="req-star" aria-hidden="true">
        *
      </span>
    </span>
  );
}

function FormSection({
  id,
  number,
  title,
  description,
  tone,
  badge,
  children,
}: {
  id: string;
  number: number;
  title: string;
  description: string;
  tone: "blue" | "purple" | "teal" | "emerald";
  badge?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className={`form-block form-block--${tone} material-issue-section`}>
      <div className="form-block-head">
        <div className="form-block-title-wrap">
          <span className={`section-num section-num--${tone}`}>{number}</span>
          <div>
            <h4>{title}</h4>
            <p>{description}</p>
          </div>
        </div>
        {badge}
      </div>
      {children}
    </section>
  );
}

function dateToIso(value: string): string {
  return `${value}T00:00:00+08:00`;
}

function isoToYmd(value?: string): string {
  if (!value) return "";
  return value.length >= 10 ? value.slice(0, 10) : value;
}

function dateFromYmd(value: string): Date | null {
  if (!value) return null;
  const [year, month, date] = value.slice(0, 10).split("-").map(Number);
  if (!year || !month || !date) return null;
  const parsed = new Date(year, month - 1, date);
  return parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === date
    ? parsed
    : null;
}

function dateToYmd(value: Date): string {
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${String(value.getFullYear()).padStart(4, "0")}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

function parseAttachments(value: string): FileAttachmentPayload[] {
  if (!value.trim()) return [];
  const parsed: unknown = JSON.parse(value);
  if (
    !Array.isArray(parsed) ||
    parsed.some((item) => item === null || typeof item !== "object" || Array.isArray(item))
  ) {
    throw new Error("8D 报告附件必须是对象数组；没有附件时填写 []");
  }
  return parsed as FileAttachmentPayload[];
}

function isFieldFilled(values: FormValues, key: keyof FormValues): boolean {
  const v = values[key];
  if (v === null || v === undefined) return false;
  return String(v).trim().length > 0;
}

function issueToFormValues(issue: MaterialIssue): FormValues {
  const status: MaterialIssueStatus =
    issue.status === "open" || issue.status === "in_progress" || issue.status === "closed"
      ? issue.status
      : "draft";
  return {
    status,
    sourceType: issue.sourceType || "",
    severity: issue.severity || "",
    title: issue.title || "",
    materialName: issue.materialName || "",
    packageName: issue.packageName || "",
    responsibility: issue.responsibility || "",
    deliveryImpactFlag: issue.deliveryImpactFlag ? "true" : "false",
    issueOccurredAt: isoToYmd(issue.issueOccurredAt),
    dueAt: isoToYmd(issue.dueAt),
    materialCode: issue.materialCode || "",
    supplierName: issue.supplierName || "",
    batchNo: issue.batchNo || "",
    originalMpn: issue.originalMpn || "",
    componentFaultRate: issue.componentFaultRate || "",
    serverVendor: issue.serverVendor || "",
    machineProjectName: issue.machineProjectName || "",
    woNo: issue.woNo || "",
    serverSn: issue.serverSn || "",
    machineFaultRate: issue.machineFaultRate || "",
    faultCode: issue.faultCode || "",
    fru: issue.fru || "",
    projectCode: issue.projectCode || "",
    projectStage: issue.projectStage || "",
    symptom: issue.symptom || "",
    rootCauseText: issue.rootCauseText || "",
    shortTermMeasure: issue.shortTermMeasure || "",
    longTermMeasure: issue.longTermMeasure || "",
    owner: issue.owner || "",
    sourceRefId: issue.sourceRefId || "",
    sourceRefNo: issue.sourceRefNo || "",
  };
}

function issueToAttachments(issue: MaterialIssue): AttachmentItem[] {
  if (!Array.isArray(issue.d8Report)) return [];
  return issue.d8Report.map((obj, idx) => ({
    id: `att-${issue.id}-${idx}`,
    name: String(obj.name ?? obj.fileName ?? ""),
    url: String(obj.url ?? obj.fileUrl ?? obj.path ?? ""),
  }));
}

export function MaterialIssueCreatePage({ initialPreset, onPresetConsumed, isAdmin = false }: DashboardProps) {
  const toast = useToast();

  // Workspace mode: independent list view vs form view
  const [mode, setMode] = useState<"list" | "form">("list");

  // List state
  const [stats, setStats] = useState<MaterialIssueStats | null>(null);
  const [items, setItems] = useState<MaterialIssue[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [deliveryFilter, setDeliveryFilter] = useState<"all" | "true">("all");
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Detail & delete dialogs
  const [detailIssue, setDetailIssue] = useState<MaterialIssue | null>(null);
  const [deletingIssue, setDeletingIssue] = useState<MaterialIssue | null>(null);
  const [lastSavedIssue, setLastSavedIssue] = useState<MaterialIssue | null>(null);
  const [selectedIssueIds, setSelectedIssueIds] = useState<string[]>([]);
  const [pushSettings, setPushSettings] = useState<MaterialIssuePushSettings | null>(null);
  const [pushSettingsLoading, setPushSettingsLoading] = useState(false);
  const [pushSettingsOpen, setPushSettingsOpen] = useState(false);
  const [manualPushOpen, setManualPushOpen] = useState(false);
  const [pushForce, setPushForce] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushReport, setPushReport] = useState<MaterialIssuePushResponse | null>(null);
  const pushPollingActive = useRef(true);

  // Form state (create / edit / duplicate)
  const [editingIssue, setEditingIssue] = useState<MaterialIssue | null>(null);
  const [duplicatingFrom, setDuplicatingFrom] = useState<MaterialIssue | null>(null);
  const [values, setValues] = useState<FormValues>(createDefaultFormValues);
  const [errors, setErrors] = useState<Partial<Record<keyof FormValues, string>>>({});
  const [attachmentMode, setAttachmentMode] = useState<"visual" | "json">("visual");
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [d8Json, setD8Json] = useState("[]");
  const [attachmentError, setAttachmentError] = useState("");
  const [saving, setSaving] = useState(false);
  const [showApiKeys, setShowApiKeys] = useState(false);
  const [sec5Expanded, setSec5Expanded] = useState(false);

  const suggestionLists = useMemo(() => {
    const uniq = (arr: (string | undefined)[]) =>
      Array.from(new Set(arr.map((s) => (s ?? "").trim()).filter(Boolean))).slice(0, 20);
    return {
      suppliers: uniq(items.map((it) => it.supplierName)),
      packages: uniq(items.map((it) => it.packageName)),
      vendors: uniq(["Lenovo", "H3C", "Inventec", "Inspur", ...items.map((it) => it.serverVendor)]),
      machineProjects: uniq(items.map((it) => it.machineProjectName)),
      projectCodes: uniq(items.map((it) => it.projectCode)),
    };
  }, [items]);

  const openCreateForm = useCallback(() => {
    setEditingIssue(null);
    setDuplicatingFrom(null);
    let initial = createDefaultFormValues();
    let restored = false;
    try {
      const savedDraft = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (savedDraft) {
        const parsed = JSON.parse(savedDraft) as Partial<FormValues>;
        if (parsed && typeof parsed === "object" && (parsed.title || parsed.materialName || parsed.materialCode || parsed.symptom)) {
          initial = { ...initial, ...parsed };
          restored = true;
        }
      }
    } catch {
      // ignore invalid draft
    }
    setValues(initial);
    setErrors({});
    setAttachments([]);
    setD8Json("[]");
    setAttachmentMode("visual");
    setAttachmentError("");
    setSec5Expanded(Boolean(initial.sourceRefId || initial.sourceRefNo || initial.owner));
    setMode("form");
    if (restored) {
      toast.push("info", "已恢复上次未提交草稿", "如需重新填写可点击底部「重置」");
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [toast]);

  const openEditForm = useCallback((issue: MaterialIssue) => {
    setEditingIssue(issue);
    setDuplicatingFrom(null);
    setValues(issueToFormValues(issue));
    setErrors({});
    const mapped = issueToAttachments(issue);
    setAttachments(mapped);
    setD8Json(issue.d8Report && issue.d8Report.length > 0 ? JSON.stringify(issue.d8Report, null, 2) : "[]");
    setAttachmentMode("visual");
    setAttachmentError("");
    setSec5Expanded(true);
    setMode("form");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const openDuplicateForm = useCallback((issue: MaterialIssue) => {
    setEditingIssue(null);
    setDuplicatingFrom(issue);
    setValues({ ...issueToFormValues(issue), status: "draft" });
    setErrors({});
    const mapped = issueToAttachments(issue);
    setAttachments(mapped);
    setD8Json(issue.d8Report && issue.d8Report.length > 0 ? JSON.stringify(issue.d8Report, null, 2) : "[]");
    setAttachmentMode("visual");
    setAttachmentError("");
    setSec5Expanded(Boolean(issue.sourceRefId || issue.sourceRefNo || issue.d8Report?.length));
    setMode("form");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  // Consume preset from Workbench Home
  useEffect(() => {
    if (!initialPreset) return;
    if (initialPreset.openCreate) {
      openCreateForm();
    }
    onPresetConsumed?.();
  }, [initialPreset, onPresetConsumed, openCreateForm]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQ(q.trim());
      setPage(1);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [q]);

  // '/' keyboard shortcut focuses search in list mode
  useEffect(() => {
    if (mode !== "list") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || detailIssue || deletingIssue) return;
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (!isInput) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mode, detailIssue, deletingIssue]);

  const loadStats = useCallback(async () => {
    try {
      setStats(await api.getMaterialIssueStats());
    } catch {
      // ignore background stats failure
    }
  }, []);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listMaterialIssues({
        q: debouncedQ,
        status: statusFilter,
        delivery_impact: deliveryFilter === "true" ? "true" : undefined,
        page,
        page_size: pageSize,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      toast.push("error", "加载物料问题单失败", err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [debouncedQ, statusFilter, deliveryFilter, page, pageSize, toast]);

  const loadAll = useCallback(async () => {
    await Promise.all([loadList(), loadStats()]);
  }, [loadList, loadStats]);

  const loadPushSettings = useCallback(async () => {
    setPushSettingsLoading(true);
    try {
      setPushSettings(await api.getMaterialIssuePushSettings());
      return true;
    } catch {
      setPushSettings(null);
      return false;
    } finally {
      setPushSettingsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPushSettings();
  }, [loadPushSettings]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const resetFilters = useCallback(() => {
    setQ("");
    setDebouncedQ("");
    setStatusFilter("all");
    setDeliveryFilter("all");
    setPage(1);
  }, []);

  const activeChips = useMemo(() => {
    const chips: { key: string; label: string; onRemove: () => void }[] = [];
    if (debouncedQ) {
      chips.push({
        key: "q",
        label: `关键词：${debouncedQ}`,
        onRemove: () => {
          setQ("");
          setDebouncedQ("");
          setPage(1);
        },
      });
    }
    if (statusFilter !== "all") {
      const label =
        statusFilter === "active"
          ? "处理中"
          : MATERIAL_ISSUE_STATUS_LABELS[statusFilter] || statusFilter;
      chips.push({
        key: "status",
        label: `状态：${label}`,
        onRemove: () => {
          setStatusFilter("all");
          setPage(1);
        },
      });
    }
    if (deliveryFilter === "true") {
      chips.push({
        key: "delivery",
        label: "仅看影响交付",
        onRemove: () => {
          setDeliveryFilter("all");
          setPage(1);
        },
      });
    }
    return chips;
  }, [debouncedQ, statusFilter, deliveryFilter]);

  const hasActiveFilter = activeChips.length > 0;

  const listColumns: DataColumn[] = useMemo(
    () => [
      { key: "issueNo", label: "问题单号", type: "text", width: "194px", editable: false },
      { key: "status_label", label: "状态", type: "tag", width: "92px", editable: false },
      { key: "severity", label: "严重度", type: "tag", width: "96px", editable: false },
      { key: "title", label: "问题单标题", type: "text", width: "220px", editable: false },
      { key: "sourceType", label: "来源类型", type: "text", width: "110px", editable: false },
      { key: "materialName", label: "部件名称", type: "text", width: "120px", editable: false },
      { key: "materialCode", label: "部件 PN", type: "text", width: "148px", editable: false },
      { key: "supplierName", label: "部件供应商", type: "text", width: "130px", editable: false },
      { key: "delivery_label", label: "影响交付", type: "tag", width: "102px", editable: false },
      { key: "owner", label: "责任人", type: "text", width: "104px", editable: false },
      { key: "occurred_date", label: "发生日期", type: "text", width: "118px", editable: false },
      { key: "createdAt", label: "创建时间", type: "text", width: "162px", editable: false },
      {
        key: "_actions",
        label: "操作",
        type: "actions",
        width: "152px",
        pinned: "right",
        sortable: false,
        editable: false,
      },
    ],
    []
  );

  const listRows: DataRow[] = useMemo(
    () =>
      items.map((it) => ({
        id: String(it.id),
        issueNo: it.issueNo,
        status_label: MATERIAL_ISSUE_STATUS_LABELS[it.status] || it.status,
        severity: MATERIAL_ISSUE_SEVERITY_LABELS[it.severity] || it.severity,
        title: it.title,
        sourceType: MATERIAL_ISSUE_SOURCE_TYPE_LABELS[it.sourceType] || it.sourceType,
        materialName: it.materialName,
        materialCode: it.materialCode,
        supplierName: it.supplierName,
        delivery_label: it.deliveryImpactFlag ? "影响交付" : "不影响",
        owner: it.owner || "—",
        occurred_date: isoToYmd(it.issueOccurredAt) || "—",
        createdAt: formatBeijingDateTime(it.createdAt),
        _actions: (
          <div className="row-actions" onClick={(e) => e.stopPropagation()}>
            <Tooltip content="查看详情">
              <IconButton
                icon={<EyeIcon size={14} />}
                label="查看详情"
                variant="ghost"
                size="sm"
                onClick={() => setDetailIssue(it)}
              />
            </Tooltip>
            <Tooltip content="编辑 / 补录">
              <IconButton
                icon={<EditIcon size={14} />}
                label="编辑 / 补录"
                variant="ghost"
                size="sm"
                onClick={() => openEditForm(it)}
              />
            </Tooltip>
            <Tooltip content="复制新建">
              <IconButton
                icon={<CopyIcon size={14} />}
                label="复制新建"
                variant="ghost"
                size="sm"
                onClick={() => openDuplicateForm(it)}
              />
            </Tooltip>
            <Tooltip content="删除问题单">
              <IconButton
                icon={<TrashIcon size={14} />}
                label="删除问题单"
                variant="ghost"
                size="sm"
                className="row-action-danger"
                onClick={() => setDeletingIssue(it)}
              />
            </Tooltip>
          </div>
        ),
      })),
    [items, openEditForm, openDuplicateForm]
  );

  async function confirmDelete() {
    if (!deletingIssue) return;
    try {
      await api.deleteMaterialIssue(deletingIssue.id);
      toast.push("success", "已删除物料问题单", `${deletingIssue.issueNo} · ${deletingIssue.title}`);
      if (lastSavedIssue?.id === deletingIssue.id) setLastSavedIssue(null);
      setSelectedIssueIds((current) => current.filter((id) => id !== String(deletingIssue.id)));
      setDeletingIssue(null);
      loadAll();
    } catch (err) {
      toast.push("error", "删除失败", err instanceof Error ? err.message : undefined);
    }
  }

  async function openPushSettings() {
    if (!isAdmin) return;
    if (!(await loadPushSettings())) {
      toast.push("error", "读取 Push 设置失败", "请刷新页面后重试");
      return;
    }
    setPushSettingsOpen(true);
  }

  async function savePushSettings(payload: UpdateMaterialIssuePushSettings) {
    try {
      const saved = await api.updateMaterialIssuePushSettings(payload);
      setPushSettings(saved);
      setPushSettingsOpen(false);
      toast.push("success", "Push 设置已保存", saved.dailyEnabled ? `每日 ${saved.dailyTime}（北京时间）` : "每日自动 Push 已关闭");
    } catch (err) {
      toast.push("error", "保存 Push 设置失败", err instanceof Error ? err.message : undefined);
      throw err;
    }
  }

  function openManualPush() {
    if (selectedIssueIds.length === 0) return;
    if (!pushSettings?.endpointUrl) {
      toast.push("error", "尚未配置 Push 接口", isAdmin ? "先配置目标接口，再执行手动 Push" : "请联系管理员配置目标接口");
      if (isAdmin) void openPushSettings();
      return;
    }
    setPushForce(false);
    setManualPushOpen(true);
  }

  async function followPushJob(jobId: string) {
    setPushBusy(true);
    try {
      let progress = await api.getMaterialIssuePushJob(jobId);
      setPushReport(progress.result);
      while (progress.status !== "completed" && pushPollingActive.current) {
        await new Promise((resolve) => window.setTimeout(resolve, 1500));
        progress = await api.getMaterialIssuePushJob(jobId);
        setPushReport(progress.result);
      }
      if (!pushPollingActive.current) return;
      const result = progress.result;
      localStorage.removeItem("material_issue_push_job");
      const detail = `成功 ${result.successCount} 条 · 失败 ${result.failedCount} 条 · 跳过 ${result.skippedCount} 条`;
      toast.push(result.failedCount > 0 ? "error" : "success", "手动 Push 完成", detail);
      setSelectedIssueIds(result.results.filter((item) => item.status === "failed").map((item) => String(item.id)));
    } catch (err) {
      toast.push("error", "读取批次进度失败", "后台任务继续执行，刷新页面可恢复查询");
    } finally { setPushBusy(false); }
  }

  useEffect(() => {
    pushPollingActive.current = true;
    const jobId = localStorage.getItem("material_issue_push_job");
    if (jobId) void followPushJob(jobId);
    return () => { pushPollingActive.current = false; };
  }, []);

  async function confirmManualPush() {
    setPushBusy(true);
    try {
      const job = await api.pushMaterialIssues(selectedIssueIds.map(Number), pushForce);
      toast.push("info", "Push 批次已创建", "后台正在处理，关闭页面不会中断发送");
      localStorage.setItem("material_issue_push_job", job.jobId);
      void followPushJob(job.jobId);
      setManualPushOpen(false);
    } catch (err) {
      setPushBusy(false);
      toast.push("error", "手动 Push 失败", err instanceof Error ? err.message : undefined);
      setManualPushOpen(false);
    }
  }

  // Form helpers
  function setField<K extends keyof FormValues>(key: K, val: FormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: val }));
    if (errors[key]) {
      setErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  }

  const sectionProgress = useMemo(() => {
    return SECTIONS.map((sec) => {
      const filled = sec.requiredKeys.filter((k) => isFieldFilled(values, k)).length;
      const totalReq = sec.requiredKeys.length;
      return {
        ...sec,
        filled,
        total: totalReq,
        complete: filled === totalReq,
      };
    });
  }, [values]);

  const totalRequired = sectionProgress.reduce((acc, s) => acc + s.total, 0);
  const totalFilled = sectionProgress.reduce((acc, s) => acc + s.filled, 0);
  const pct = Math.round((totalFilled / Math.max(1, totalRequired)) * 100);

  function handleSwitchAttachmentMode(nextMode: "visual" | "json") {
    if (nextMode === attachmentMode) return;
    setAttachmentError("");
    if (nextMode === "json") {
      const payload = attachments
        .filter((a) => a.name.trim() || a.url.trim())
        .map((a) => ({
          name: a.name.trim(),
          ...(a.url.trim() ? { url: a.url.trim() } : {}),
        }));
      setD8Json(payload.length > 0 ? JSON.stringify(payload, null, 2) : "[]");
      setAttachmentMode("json");
    } else {
      try {
        const parsed = parseAttachments(d8Json);
        const mapped: AttachmentItem[] = parsed.map((obj, idx) => ({
          id: `att-${Date.now()}-${idx}`,
          name: String(obj.name ?? obj.fileName ?? ""),
          url: String(obj.url ?? obj.fileUrl ?? obj.path ?? ""),
        }));
        setAttachments(mapped);
        setAttachmentMode("visual");
      } catch (err) {
        setAttachmentError(err instanceof Error ? err.message : "JSON 格式错误，无法切换为条目模式");
      }
    }
  }

  function addAttachmentRow() {
    setAttachments((prev) => [...prev, { id: `att-${Date.now()}-${Math.random()}`, name: "", url: "" }]);
  }

  function updateAttachmentRow(id: string, field: "name" | "url", val: string) {
    setAttachments((prev) => prev.map((item) => (item.id === id ? { ...item, [field]: val } : item)));
    if (attachmentError) setAttachmentError("");
  }

  function removeAttachmentRow(id: string) {
    setAttachments((prev) => prev.filter((item) => item.id !== id));
  }

  useEffect(() => {
    if (mode === "form" && !editingIssue && !duplicatingFrom) {
      try {
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(values));
      } catch {
        // ignore storage quota errors
      }
    }
  }, [mode, editingIssue, duplicatingFrom, values]);

  function autoGenerateTitle() {
    const parts = [
      values.materialName.trim(),
      values.batchNo.trim() ? `${values.batchNo.trim()} 批次` : "",
      values.symptom.trim() ? values.symptom.trim().slice(0, 48) : "功能/质量异常",
    ].filter(Boolean);
    if (parts.length === 0) {
      toast.push("info", "请先填写部件名称或不良现象");
      return;
    }
    setField("title", parts.join(" ").slice(0, 255));
  }

  function autoGenerateSourceRef() {
    const stamp = `${dateToYmd(new Date()).replace(/-/g, "")}-${String(Math.floor(1000 + Math.random() * 9000))}`;
    const prefix = (values.sourceType || "SUP").toUpperCase();
    const refNo = `${prefix}-${stamp}`;
    setValues((prev) => ({
      ...prev,
      sourceRefNo: prev.sourceRefNo.trim() || refNo,
      sourceRefId: prev.sourceRefId.trim() || refNo,
    }));
  }

  function copyFromLatestIssue() {
    const latest = items[0];
    if (!latest) return;
    setValues((prev) => ({
      ...prev,
      materialName: prev.materialName || latest.materialName || "",
      materialCode: prev.materialCode || latest.materialCode || "",
      supplierName: prev.supplierName || latest.supplierName || "",
      packageName: prev.packageName || latest.packageName || "",
      serverVendor: prev.serverVendor || latest.serverVendor || "",
      machineProjectName: prev.machineProjectName || latest.machineProjectName || "",
      projectCode: prev.projectCode || latest.projectCode || "",
      projectStage: prev.projectStage || latest.projectStage || "",
    }));
    toast.push("success", "已沿用上一条问题单的基础信息", `${latest.issueNo} · ${latest.materialName}`);
  }

  function handleResetForm() {
    if (editingIssue) {
      setValues(issueToFormValues(editingIssue));
    } else {
      setValues(createDefaultFormValues());
      try {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {
        // ignore
      }
    }
    setErrors({});
    setAttachments(editingIssue ? issueToAttachments(editingIssue) : []);
    setD8Json(
      editingIssue?.d8Report?.length ? JSON.stringify(editingIssue.d8Report, null, 2) : "[]"
    );
    setAttachmentError("");
    toast.push("info", editingIssue ? "已还原为编辑前内容" : "已重置为默认表单");
  }

  function scrollToSection(id: string) {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAttachmentError("");

    const nextErrors: Partial<Record<keyof FormValues, string>> = {};
    let firstMissingKey: keyof FormValues | null = null;

    for (const sec of SECTIONS) {
      for (const key of sec.requiredKeys) {
        if (!isFieldFilled(values, key)) {
          nextErrors[key] = `请填写${FIELD_LABELS[key] ?? key}`;
          if (!firstMissingKey) firstMissingKey = key;
        }
      }
    }

    setErrors(nextErrors);
    const errCount = Object.keys(nextErrors).length;
    if (errCount > 0) {
      if (firstMissingKey) {
        const target = event.currentTarget.querySelector<HTMLElement>(`[name="${firstMissingKey}"]`);
        target?.scrollIntoView({ behavior: "smooth", block: "center" });
        target?.focus();
      }
      toast.push("error", `尚有 ${errCount} 项必填字段未完成`, "已定位至首个缺失字段");
      return;
    }

    let d8Report: FileAttachmentPayload[] = [];
    if (attachmentMode === "json") {
      try {
        d8Report = parseAttachments(d8Json);
      } catch (error) {
        const message = error instanceof Error ? error.message : "请检查附件 JSON 格式";
        setAttachmentError(message);
        toast.push("error", "8D 附件格式不正确", message);
        return;
      }
    } else {
      d8Report = attachments
        .filter((a) => a.name.trim() || a.url.trim())
        .map((a) => ({
          name: a.name.trim(),
          ...(a.url.trim() ? { url: a.url.trim() } : {}),
        }));
    }

    const v = (key: keyof FormValues) => String(values[key] ?? "").trim();
    const dueAt = v("dueAt");

    const payload: CreateMaterialIssueDto = {
      ...(editingIssue ? { status: values.status } : {}),
      sourceType: v("sourceType"),
      severity: v("severity"),
      title: v("title"),
      materialName: v("materialName"),
      responsibility: v("responsibility") || undefined,
      packageName: v("packageName"),
      deliveryImpactFlag: values.deliveryImpactFlag === "true",
      rootCauseText: v("rootCauseText"),
      issueOccurredAt: dateToIso(v("issueOccurredAt")),
      dueAt: dueAt || undefined,
      materialCode: v("materialCode"),
      supplierName: v("supplierName"),
      batchNo: v("batchNo"),
      originalMpn: v("originalMpn") || undefined,
      componentFaultRate: v("componentFaultRate"),
      serverVendor: v("serverVendor"),
      machineProjectName: v("machineProjectName"),
      woNo: v("woNo") || undefined,
      serverSn: v("serverSn") || undefined,
      machineFaultRate: v("machineFaultRate"),
      faultCode: v("faultCode") || undefined,
      symptom: v("symptom"),
      fru: v("fru") || undefined,
      projectCode: v("projectCode"),
      projectStage: v("projectStage") || undefined,
      shortTermMeasure: v("shortTermMeasure"),
      longTermMeasure: v("longTermMeasure"),
      d8Report,
      owner: v("owner") || undefined,
      sourceRefId: v("sourceRefId"),
      sourceRefNo: v("sourceRefNo"),
    };

    setSaving(true);
    try {
      let saved: MaterialIssue;
      if (editingIssue) {
        saved = await api.updateMaterialIssue(editingIssue.id, payload);
        toast.push("success", "物料问题单已更新", `${saved.issueNo} · ${saved.title}`);
      } else {
        saved = await api.createMaterialIssue(payload);
        try {
          localStorage.removeItem(DRAFT_STORAGE_KEY);
        } catch {
          // ignore
        }
        toast.push(
          "success",
          "物料问题单创建成功",
          `${saved.issueNo} · 状态 ${MATERIAL_ISSUE_STATUS_LABELS[saved.status] || saved.status}`
        );
      }
      setLastSavedIssue(saved);
      setEditingIssue(null);
      setDuplicatingFrom(null);
      setMode("list");
      setPage(1);
      await loadAll();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      toast.push("error", "提交失败", error instanceof Error ? error.message : "请稍后重试");
    } finally {
      setSaving(false);
    }
  }

  // ---------- LIST VIEW (Default) ----------
  if (mode === "list") {
    const tableKey = `${page}-${pageSize}-${items.map((i) => `${i.id}:${i.updatedAt}`).join("|")}`;
    return (
      <div className="page-container page-container--compact anim-fade-up">
        <header className="page-header page-header--compact">
          <div className="header-left-cluster">
            <div className="metric-strip" role="region" aria-label="物料问题单统计与快速筛选">
              <button
                type="button"
                className="metric-pill"
                data-active={!hasActiveFilter || undefined}
                aria-pressed={!hasActiveFilter}
                onClick={resetFilters}
                title="查看全部物料问题单"
              >
                <span className="metric-pill-label">全部问题单</span>
                <strong className="metric-pill-val">
                  {stats ? stats.total.toLocaleString("zh-CN") : "—"}
                </strong>
              </button>

              <button
                type="button"
                className="metric-pill"
                data-active={statusFilter === "draft" || undefined}
                aria-pressed={statusFilter === "draft"}
                onClick={() => {
                  setStatusFilter(statusFilter === "draft" ? "all" : "draft");
                  setPage(1);
                }}
                title="筛选草稿状态问题单"
              >
                <span className="tone-dot tone-dot--info" />
                <span className="metric-pill-label">草稿</span>
                <strong className="metric-pill-val">
                  {stats ? stats.draftCount.toLocaleString("zh-CN") : "—"}
                </strong>
              </button>

              <button
                type="button"
                className="metric-pill metric-pill--warn"
                data-active={statusFilter === "active" || undefined}
                aria-pressed={statusFilter === "active"}
                onClick={() => {
                  setStatusFilter(statusFilter === "active" ? "all" : "active");
                  setPage(1);
                }}
                title="筛选待处理与处理中问题单"
              >
                <span className="tone-dot tone-dot--warning" />
                <span className="metric-pill-label">处理中</span>
                <strong className="metric-pill-val">
                  {stats ? stats.openCount.toLocaleString("zh-CN") : "—"}
                </strong>
              </button>

              <button
                type="button"
                className="metric-pill metric-pill--danger"
                data-active={deliveryFilter === "true" || undefined}
                aria-pressed={deliveryFilter === "true"}
                onClick={() => {
                  setDeliveryFilter(deliveryFilter === "true" ? "all" : "true");
                  setPage(1);
                }}
                title="仅看影响交付的问题单"
              >
                <span className="tone-dot tone-dot--danger" />
                <span className="metric-pill-label">影响交付</span>
                <strong className="metric-pill-val">
                  {stats ? stats.deliveryImpactCount.toLocaleString("zh-CN") : "—"}
                </strong>
              </button>

              <button
                type="button"
                className="metric-pill metric-pill--success"
                data-active={statusFilter === "closed" || undefined}
                aria-pressed={statusFilter === "closed"}
                onClick={() => {
                  setStatusFilter(statusFilter === "closed" ? "all" : "closed");
                  setPage(1);
                }}
                title="筛选已结案问题单"
              >
                <span className="tone-dot tone-dot--success" />
                <span className="metric-pill-label">已结案</span>
                <strong className="metric-pill-val">
                  {stats ? stats.closedCount.toLocaleString("zh-CN") : "—"}
                </strong>
              </button>
            </div>
          </div>

          <div className="page-actions">
            <Button variant="primary" size="sm" icon={<PlusIcon size={15} />} onClick={openCreateForm}>
              创建物料问题单
            </Button>
          </div>
        </header>

        <div className="material-issue-push-status" role="status">
          <span className="material-issue-push-status__dot" data-active={pushSettings?.dailyEnabled || undefined} />
          <div className="material-issue-push-status__copy">
            <strong>每日自动 Push</strong>
            <span>
              {pushSettingsLoading
                ? "正在读取设置…"
                : !pushSettings
                  ? "设置暂不可用"
                  : pushSettings.dailyEnabled
                    ? `已开启 · 每天 ${pushSettings.dailyTime}（北京时间），推送当天创建的记录`
                    : "已关闭 · 可由管理员启用当天数据推送"}
              {pushSettings?.lastRunAt ? ` · 最近执行 ${pushSettings.lastRunAt}：${pushSettings.lastRunSummary}` : ""}
            </span>
          </div>
          <span className="material-issue-push-status__endpoint" data-configured={Boolean(pushSettings?.endpointUrl) || undefined}>
            {pushSettings?.endpointUrl ? "接口已配置" : "接口未配置"}
          </span>
          {isAdmin && (
            <Button variant="secondary" size="sm" onClick={openPushSettings} disabled={pushSettingsLoading}>
              Push 设置
            </Button>
          )}
        </div>

        {pushReport && (
          <details className="material-issue-push-status" style={{display:"block"}}>
            <summary>{pushBusy ? "后台 Push 进行中" : "最近 Push 结果"} · 成功 {pushReport.successCount || 0} · 失败 {pushReport.failedCount || 0} · 跳过 {pushReport.skippedCount || 0}</summary>
            <ul>{(pushReport.results || []).map((result) => <li key={result.id}>{result.issueNo || result.id} · {result.status === "success" ? "成功" : result.status === "failed" ? "失败" : "跳过"} · {result.message}</li>)}</ul>
          </details>
        )}

        {lastSavedIssue && (
          <div className="material-issue-success" role="status">
            <span className="material-issue-success__mark" aria-hidden="true">✓</span>
            <div className="material-issue-success__body">
              <strong>已保存物料问题单：{lastSavedIssue.title}</strong>
              <span>
                单号 <span className="mono">{lastSavedIssue.issueNo}</span> · 状态{" "}
                {MATERIAL_ISSUE_STATUS_LABELS[lastSavedIssue.status] || lastSavedIssue.status} · 部件{" "}
                {lastSavedIssue.materialName} ({lastSavedIssue.materialCode})
              </span>
            </div>
            <div className="material-issue-success__actions">
              <Button
                variant="secondary"
                size="sm"
                icon={<EyeIcon size={13} />}
                onClick={() => setDetailIssue(lastSavedIssue)}
              >
                查看详情
              </Button>
              <Button
                variant="secondary"
                size="sm"
                icon={<CopyIcon size={13} />}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(lastSavedIssue.issueNo);
                    toast.push("success", "已复制问题单号", lastSavedIssue.issueNo);
                  } catch {
                    toast.push("info", "问题单号", lastSavedIssue.issueNo);
                  }
                }}
              >
                复制单号
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setLastSavedIssue(null)}>
                关闭
              </Button>
            </div>
          </div>
        )}

        <Card className="table-card table-card--fill">
          <CardContent className="table-card-body">
            <div className="toolbar">
              <div className="toolbar-left">
                <TextField
                  ref={searchInputRef}
                  className="toolbar-search"
                  size="sm"
                  prefix={<SearchIcon size={15} />}
                  suffix={!q ? <kbd className="search-kbd-hint">/</kbd> : undefined}
                  placeholder="搜索 BDMI 单号、标题、部件 PN、供应商、批次、来源单号或责任人..."
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  clearable
                />
              </div>

              <div className="toolbar-right">
                <SegmentedControl
                  size="sm"
                  value={statusFilter}
                  onChange={(v) => {
                    setStatusFilter(v);
                    setPage(1);
                  }}
                  options={[
                    { value: "all", label: "全部状态" },
                    { value: "draft", label: "草稿" },
                    { value: "active", label: "处理中" },
                    { value: "closed", label: "已结案" },
                  ]}
                />

                {selectedIssueIds.length > 0 && (
                  <span className="material-issue-selection-count">
                    已选 {selectedIssueIds.length} 条{selectedIssueIds.length > 100 ? " · 单次上限 100 条" : ""}
                  </span>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={openManualPush}
                  disabled={selectedIssueIds.length === 0 || selectedIssueIds.length > 100 || !pushSettings?.endpointUrl || pushBusy}
                >
                  手动 Push ({selectedIssueIds.length})
                </Button>
                {selectedIssueIds.length > 0 && (
                  <Button variant="ghost" size="sm" onClick={() => setSelectedIssueIds([])}>
                    清空选择
                  </Button>
                )}

                <Tooltip content="刷新列表">
                  <IconButton
                    icon={<RefreshIcon size={15} />}
                    label="刷新列表"
                    variant="secondary"
                    size="sm"
                    onClick={loadAll}
                  />
                </Tooltip>
              </div>
            </div>

            {hasActiveFilter && (
              <div className="active-filters-bar" role="region" aria-label="当前已启用筛选条件">
                <span className="active-filters-bar__label">当前筛选</span>
                <div className="active-filters-bar__chips">
                  {activeChips.map((chip) => (
                    <span key={chip.key} className="active-filter-chip">
                      <span>{chip.label}</span>
                      <button
                        type="button"
                        className="active-filter-chip__remove"
                        aria-label={`移除筛选 ${chip.label}`}
                        onClick={chip.onRemove}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                <button type="button" className="active-filters-bar__clear" onClick={resetFilters}>
                  清空全部
                </button>
              </div>
            )}

            <div
              className="table-scroll-wrap dt-host inspections-dt-host"
              onClick={(e) => {
                const td = (e.target as HTMLElement).closest('td[data-cell$="-0"]');
                if (!td) return;
                const tr = td.closest("tr[data-row-id]");
                const rowId = tr?.getAttribute("data-row-id");
                const found = items.find((it) => String(it.id) === rowId);
                if (found) setDetailIssue(found);
              }}
            >
              {loading ? (
                <div className="table-skeleton">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div key={idx} className="skeleton-row">
                      <Skeleton width="15%" height={16} />
                      <Skeleton width="10%" height={16} />
                      <Skeleton width="24%" height={16} />
                      <Skeleton width="15%" height={16} />
                      <Skeleton width="14%" height={16} />
                      <Skeleton width="12%" height={16} />
                    </div>
                  ))}
                </div>
              ) : items.length === 0 ? (
                <EmptyState
                  bare
                  tall
                  title={hasActiveFilter ? "未找到匹配的物料问题单" : "暂无物料问题单记录"}
                  text={
                    hasActiveFilter
                      ? "请尝试调整筛选条件或清空搜索关键词"
                      : "点击「创建物料问题单」手动录入部件、整机与问题分析，提交后将自动生成 BDMI 单号并在此处展示"
                  }
                  action={
                    hasActiveFilter ? (
                      <Button variant="secondary" size="sm" onClick={resetFilters}>
                        清空筛选条件
                      </Button>
                    ) : (
                      <Button variant="primary" size="sm" icon={<PlusIcon />} onClick={openCreateForm}>
                        创建物料问题单
                      </Button>
                    )
                  }
                />
              ) : (
                <DataTable
                  key={tableKey}
                  className="portal-data-table"
                  title="物料问题单列表"
                  columns={listColumns}
                  rows={listRows}
                  tagTones={ISSUE_TAG_TONES}
                  editable={false}
                  selectable
                  selectedIds={selectedIssueIds}
                  hideHeader
                  hideFooter
                  onSelectionChange={(ids) => {
                    const visibleIds = new Set(items.map((item) => String(item.id)));
                    setSelectedIssueIds((current) => {
                      const next = new Set(current.filter((id) => !visibleIds.has(id)));
                      ids.forEach((id) => next.add(id));
                      return [...next];
                    });
                  }}
                  onRowDoubleClick={(rowId) => {
                    const found = items.find((it) => String(it.id) === rowId);
                    if (found) setDetailIssue(found);
                  }}
                />
              )}
            </div>

            {total > 0 && (
              <div className="table-pagination">
                <span className="pagination-meta">
                  共 <strong>{total.toLocaleString("zh-CN")}</strong> 条物料问题单 · 点击单号、双击行或使用右侧图标查看详情与补录措施
                </span>
                <Pagination
                  page={page}
                  onPageChange={setPage}
                  total={total}
                  pageSize={pageSize}
                  pageSizes={[15, 20, 30, 50]}
                  onPageSizeChange={(nextSize) => {
                    setPageSize(nextSize);
                    setPage(1);
                  }}
                />
              </div>
            )}
          </CardContent>
        </Card>

        <MaterialIssueDetailDialog
          issue={detailIssue}
          open={Boolean(detailIssue)}
          onOpenChange={(v) => {
            if (!v) setDetailIssue(null);
          }}
          onEdit={openEditForm}
          onDuplicate={openDuplicateForm}
        />

        <AlertDialog
          open={Boolean(deletingIssue)}
          onOpenChange={(v) => {
            if (!v) setDeletingIssue(null);
          }}
          title="确认删除该物料问题单？"
          description={`问题单 ${deletingIssue?.issueNo ?? ""}（${deletingIssue?.title ?? ""}）删除后将无法恢复，请谨慎操作。`}
          confirmLabel="确认删除"
          cancelLabel="取消"
          danger
          onConfirm={confirmDelete}
        />

        <AlertDialog
          open={manualPushOpen}
          onOpenChange={(open) => !pushBusy && setManualPushOpen(open)}
          title={`手动 Push ${selectedIssueIds.length} 条物料问题单？`}
          description="系统会按 CreateMaterialIssueDto 格式逐条发送；成功后相同接口会自动跳过重复记录。"
          confirmLabel={pushBusy ? "正在 Push…" : "确认 Push"}
          cancelLabel="取消"
          onConfirm={confirmManualPush}
        >
          <label className="material-issue-push-force">
            <input type="checkbox" checked={pushForce} onChange={(event) => setPushForce(event.target.checked)} />
            <span>重复推送已成功发送过的记录</span>
          </label>
        </AlertDialog>

        <MaterialIssuePushSettingsDialog
          open={pushSettingsOpen}
          settings={pushSettings}
          loadingSettings={pushSettingsLoading}
          onOpenChange={setPushSettingsOpen}
          onSave={savePushSettings}
        />
      </div>
    );
  }

  // ---------- FORM VIEW (Create / Edit / Duplicate) ----------
  const todayYmd = dateToYmd(new Date());
  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterdayYmd = dateToYmd(yesterdayDate);

  return (
    <ApiKeyVisibilityContext.Provider value={showApiKeys}>
    <div className="page-container page-container--compact anim-fade-up material-issue-page">
      <header className="material-issue-page__header">
        <div className="material-issue-page__title-wrap">
          <div className="material-issue-form-title-left">
            <button
              type="button"
              className="dashboard-back-button"
              onClick={() => setMode("list")}
            >
              <span className="dashboard-back-button__arrow" aria-hidden="true">←</span>
              返回问题单列表
            </button>
            <div>
              <h1>
                {editingIssue
                  ? `编辑物料问题单 · ${editingIssue.issueNo}`
                  : duplicatingFrom
                    ? "复制并创建物料问题单"
                    : "创建物料问题单"}
              </h1>
              <p>
                {editingIssue
                  ? "可修改问题单状态，或补录定责、短期/长期措施与 8D 报告附件。"
                  : "仅需 5 项核心信息即可快速建单，其余分析、措施与来源单据可在建单后随时补录。"}
              </p>
            </div>
          </div>

          <div className="material-issue-header-meta">
            {!editingIssue && items.length > 0 && (
              <Button variant="secondary" size="sm" onClick={copyFromLatestIssue}>
                沿用上一条基础信息
              </Button>
            )}
            <Button
              variant={showApiKeys ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setShowApiKeys((v) => !v)}
              title="切换是否显示接口英文参数名"
            >
              {showApiKeys ? "隐藏字段名" : "显示字段名"}
            </Button>
            <Badge tone="info" size="md">
              {editingIssue
                ? `状态：${MATERIAL_ISSUE_STATUS_LABELS[values.status] || values.status}`
                : "初始状态：draft"}
            </Badge>
            <Badge tone={pct === 100 ? "success" : "neutral"} size="md">
              必填进度 {totalFilled}/{totalRequired}
            </Badge>
          </div>
        </div>
      </header>

      <div className="material-issue-layout">
        {/* Sticky Outline & Progress Sidebar */}
        <aside className="material-issue-aside" aria-label="表单填写目录">
          <div className="material-issue-outline-card">
            <div className="material-issue-outline-head">
              <strong>填写导航</strong>
              <span className="mono">{pct}%</span>
            </div>
            <div className="material-issue-outline-bar" aria-hidden="true">
              <span
                className="material-issue-outline-bar__fill"
                style={{ width: `${pct}%` }}
                data-complete={pct === 100 || undefined}
              />
            </div>

            <nav className="material-issue-outline-nav">
              {sectionProgress.map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  className="material-issue-outline-item"
                  data-complete={sec.complete || undefined}
                  onClick={() => scrollToSection(sec.id)}
                >
                  <span className="material-issue-outline-num">
                    {sec.complete && sec.total > 0 ? "✓" : sec.number}
                  </span>
                  <span className="material-issue-outline-title">{sec.title}</span>
                  <span className="material-issue-outline-count mono">
                    {sec.total > 0 ? `${sec.filled}/${sec.total}` : "可选"}
                  </span>
                </button>
              ))}
            </nav>

            <div className="material-issue-outline-tip">
              已开启本地草稿自动暂存；支持 <kbd>⌘/Ctrl</kbd> + <kbd>Enter</kbd> 快速提交。
            </div>
          </div>
        </aside>

        {/* Main Form Column */}
        <form
          className="issue-form-shell material-issue-form"
          onSubmit={handleSubmit}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !saving) {
              e.preventDefault();
              e.currentTarget.requestSubmit();
            }
          }}
          noValidate
        >
          <datalist id="mi-supplier-list">
            {suggestionLists.suppliers.map((s) => <option key={s} value={s} />)}
          </datalist>
          <datalist id="mi-package-list">
            {suggestionLists.packages.map((s) => <option key={s} value={s} />)}
          </datalist>
          <datalist id="mi-vendor-list">
            {suggestionLists.vendors.map((s) => <option key={s} value={s} />)}
          </datalist>
          <datalist id="mi-machine-project-list">
            {suggestionLists.machineProjects.map((s) => <option key={s} value={s} />)}
          </datalist>
          <datalist id="mi-project-code-list">
            {suggestionLists.projectCodes.map((s) => <option key={s} value={s} />)}
          </datalist>

          <FormSection
            id="mi-sec-1"
            number={1}
            title="问题基本信息"
            description={
              editingIssue
                ? "可更新问题单流转状态及基础归类信息。"
                : "核心必填项已预设默认值，补全标题与部件名称即可提交。"
            }
            tone="blue"
            badge={
              <Badge tone={sectionProgress[0].complete ? "success" : "neutral"} size="sm">
                必填 {sectionProgress[0].filled}/{sectionProgress[0].total}
              </Badge>
            }
          >
            {editingIssue && (
              <div className="form-grid-3">
                <Select
                  label={<ApiFieldLabel field="status">问题单状态</ApiFieldLabel>}
                  name="status"
                  options={MATERIAL_ISSUE_STATUS_OPTIONS}
                  value={values.status}
                  onChange={(val) => setField("status", val as MaterialIssueStatus)}
                />
              </div>
            )}
            <div className="form-grid-3">
              <div className="material-issue-field-stack">
                <div className="material-issue-field-label-row">
                  <span className="material-issue-field-label-txt">
                    <RequiredLabel field="sourceType">来源类型</RequiredLabel>
                  </span>
                </div>
                <SegmentedControl
                  value={values.sourceType || "iqc"}
                  onChange={(val) => setField("sourceType", val)}
                  options={SOURCE_TYPE_SEGMENT_OPTIONS}
                />
                {errors.sourceType && <span className="field-error-txt">{errors.sourceType}</span>}
              </div>

              <div className="material-issue-field-stack">
                <div className="material-issue-field-label-row">
                  <span className="material-issue-field-label-txt">
                    <RequiredLabel field="severity">严重度</RequiredLabel>
                  </span>
                </div>
                <SegmentedControl
                  value={values.severity || "major"}
                  onChange={(val) => setField("severity", val)}
                  options={SEVERITY_SEGMENT_OPTIONS}
                />
                {errors.severity && <span className="field-error-txt">{errors.severity}</span>}
              </div>

              <div className="material-issue-field-stack">
                <div className="material-issue-field-label-row">
                  <span className="material-issue-field-label-txt">
                    <RequiredLabel field="deliveryImpactFlag">是否影响交付</RequiredLabel>
                  </span>
                </div>
                <SegmentedControl
                  value={values.deliveryImpactFlag ?? "false"}
                  onChange={(val) => setField("deliveryImpactFlag", val)}
                  options={DELIVERY_IMPACT_SEGMENT_OPTIONS}
                />
              </div>
            </div>

            <div className="form-grid-2">
              <div className="material-issue-field-stack">
                <TextField
                  label={
                    <span className="material-issue-field-label-row" style={{ width: "100%" }}>
                      <RequiredLabel field="title">问题单标题</RequiredLabel>
                      <button
                        type="button"
                        className="material-issue-inline-action"
                        onClick={autoGenerateTitle}
                      >
                        ✨ 自动组合标题
                      </button>
                    </span>
                  }
                  name="title"
                  value={values.title}
                  onChange={(e) => setField("title", e.target.value)}
                  maxLength={255}
                  counter
                  placeholder="概括问题现象，例如：HMCG94 内存条 D/C 23/31 批次功能不良"
                  error={errors.title}
                  clearable
                  required
                />
              </div>

              <div className="material-issue-field-stack">
                <TextField
                  label={<RequiredLabel field="materialName">部件名称</RequiredLabel>}
                  name="materialName"
                  value={values.materialName}
                  onChange={(e) => setField("materialName", e.target.value)}
                  maxLength={255}
                  placeholder="选择下方标准品类或手动输入"
                  error={errors.materialName}
                  clearable
                  required
                />
                <div className="material-issue-quick-chips" role="group" aria-label="常用部件品类快捷选择">
                  {STANDARD_MATERIAL_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      className="material-issue-chip-btn"
                      data-active={values.materialName.trim().toUpperCase() === chip || undefined}
                      onClick={() => setField("materialName", chip)}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="form-grid-3">
              <div className="material-issue-field-stack">
                <DatePicker
                  label={<RequiredLabel field="issueOccurredAt">问题发生日期</RequiredLabel>}
                  name="issueOccurredAt"
                  locale="zh-CN"
                  weekStartsOn={1}
                  size="lg"
                  placeholder="选择发生日期"
                  value={dateFromYmd(values.issueOccurredAt)}
                  onChange={(date) => setField("issueOccurredAt", dateToYmd(date))}
                  error={errors.issueOccurredAt}
                  required
                />
                <div className="material-issue-quick-chips">
                  <button
                    type="button"
                    className="material-issue-chip-btn"
                    data-active={values.issueOccurredAt === todayYmd || undefined}
                    onClick={() => setField("issueOccurredAt", todayYmd)}
                  >
                    今天
                  </button>
                  <button
                    type="button"
                    className="material-issue-chip-btn"
                    data-active={values.issueOccurredAt === yesterdayYmd || undefined}
                    onClick={() => setField("issueOccurredAt", yesterdayYmd)}
                  >
                    昨天
                  </button>
                </div>
              </div>

              <DatePicker
                label={<ApiFieldLabel field="dueAt">要求关闭日期</ApiFieldLabel>}
                name="dueAt"
                locale="zh-CN"
                weekStartsOn={1}
                size="lg"
                placeholder="可选，选择截止日期"
                value={dateFromYmd(values.dueAt)}
                onChange={(date) => setField("dueAt", dateToYmd(date))}
              />

              <TextField
                label={<ApiFieldLabel field="packageName">套餐名称</ApiFieldLabel>}
                name="packageName"
                value={values.packageName}
                onChange={(e) => setField("packageName", e.target.value)}
                maxLength={255}
                list="mi-package-list"
                placeholder="可选，如 GAXT9-A6MDAM"
                optional
                clearable
              />
            </div>
          </FormSection>

          <FormSection
            id="mi-sec-2"
            number={2}
            title="部件信息"
            description="填写部件料号、供应商、批次及不良率（均为可选，支持历史输入联想）。"
            tone="purple"
            badge={<Badge tone="neutral" size="sm">可选</Badge>}
          >
            <div className="form-grid-3">
              <TextField
                label={<ApiFieldLabel field="materialCode">部件 PN</ApiFieldLabel>}
                name="materialCode"
                value={values.materialCode}
                onChange={(e) => setField("materialCode", e.target.value)}
                maxLength={100}
                placeholder="内部物料 PN"
                optional
                clearable
              />
              <TextField
                label={<ApiFieldLabel field="supplierName">部件供应商</ApiFieldLabel>}
                name="supplierName"
                value={values.supplierName}
                onChange={(e) => setField("supplierName", e.target.value)}
                maxLength={255}
                list="mi-supplier-list"
                placeholder="供应商名称"
                optional
                clearable
              />
              <TextField
                label={<ApiFieldLabel field="batchNo">部件批次</ApiFieldLabel>}
                name="batchNo"
                value={values.batchNo}
                onChange={(e) => setField("batchNo", e.target.value)}
                maxLength={100}
                placeholder="如 LOT20261201A"
                optional
                clearable
              />
            </div>
            <div className="form-grid-2">
              <TextField
                label={<ApiFieldLabel field="originalMpn">原厂 MPN</ApiFieldLabel>}
                name="originalMpn"
                value={values.originalMpn}
                onChange={(e) => setField("originalMpn", e.target.value)}
                maxLength={255}
                placeholder="原厂制造商料号"
                optional
                clearable
              />
              <TextField
                label={<ApiFieldLabel field="componentFaultRate">部件不良率</ApiFieldLabel>}
                name="componentFaultRate"
                value={values.componentFaultRate}
                onChange={(e) => setField("componentFaultRate", e.target.value)}
                maxLength={64}
                placeholder="例如 0.8%"
                optional
                clearable
              />
            </div>
          </FormSection>

          <FormSection
            id="mi-sec-3"
            number={3}
            title="整机信息"
            description="补充服务器厂商、整机项目、阶段与工单 / SN 追踪信息（均为可选）。"
            tone="teal"
            badge={<Badge tone="neutral" size="sm">可选</Badge>}
          >
            <div className="form-grid-3">
              <TextField
                label={<ApiFieldLabel field="serverVendor">服务器厂商</ApiFieldLabel>}
                name="serverVendor"
                value={values.serverVendor}
                onChange={(e) => setField("serverVendor", e.target.value)}
                maxLength={255}
                list="mi-vendor-list"
                placeholder="如 Lenovo / H3C / Inventec"
                optional
                clearable
              />
              <TextField
                label={<ApiFieldLabel field="machineProjectName">整机项目名称</ApiFieldLabel>}
                name="machineProjectName"
                value={values.machineProjectName}
                onChange={(e) => setField("machineProjectName", e.target.value)}
                maxLength={255}
                list="mi-machine-project-list"
                placeholder="整机项目名称"
                optional
                clearable
              />
              <TextField
                label={<ApiFieldLabel field="projectCode">项目编码</ApiFieldLabel>}
                name="projectCode"
                value={values.projectCode}
                onChange={(e) => setField("projectCode", e.target.value)}
                maxLength={64}
                list="mi-project-code-list"
                placeholder="项目编码"
                optional
                clearable
              />
            </div>
            <div className="form-grid-3">
              <Select
                label={<ApiFieldLabel field="projectStage">项目阶段</ApiFieldLabel>}
                name="projectStage"
                options={MATERIAL_ISSUE_PROJECT_STAGE_OPTIONS}
                value={values.projectStage}
                onChange={(val) => setField("projectStage", val)}
                optional
              />
              <TextField
                label={<ApiFieldLabel field="machineFaultRate">整机不良率</ApiFieldLabel>}
                name="machineFaultRate"
                value={values.machineFaultRate}
                onChange={(e) => setField("machineFaultRate", e.target.value)}
                maxLength={64}
                placeholder="例如 0.2%"
                optional
                clearable
              />
              <TextField
                label={<ApiFieldLabel field="woNo">工单号</ApiFieldLabel>}
                name="woNo"
                value={values.woNo}
                onChange={(e) => setField("woNo", e.target.value)}
                maxLength={80}
                placeholder="工单号"
                optional
                clearable
              />
            </div>
            <div className="form-grid-3">
              <TextField
                label={<ApiFieldLabel field="serverSn">服务器 SN</ApiFieldLabel>}
                name="serverSn"
                value={values.serverSn}
                onChange={(e) => setField("serverSn", e.target.value)}
                maxLength={100}
                placeholder="关联整机 SN"
                optional
                clearable
              />
              <Select
                label={<ApiFieldLabel field="faultCode">故障分类</ApiFieldLabel>}
                name="faultCode"
                options={MATERIAL_ISSUE_FAULT_CODE_OPTIONS}
                value={values.faultCode}
                onChange={(val) => setField("faultCode", val)}
                optional
              />
              <TextField
                label={<ApiFieldLabel field="fru">FRU</ApiFieldLabel>}
                name="fru"
                value={values.fru}
                onChange={(e) => setField("fru", e.target.value)}
                maxLength={120}
                placeholder="FRU 位号 / 板卡号"
                optional
                clearable
              />
            </div>
          </FormSection>

          <FormSection
            id="mi-sec-4"
            number={4}
            title="问题分析与处理"
            description="描述不良现象、根因与改善措施；根因与措施可在建单后补录。"
            tone="emerald"
            badge={<Badge tone="neutral" size="sm">可选 · 可后补</Badge>}
          >
            <div className="form-grid-2">
              <TextArea
                label={<ApiFieldLabel field="symptom">不良现象</ApiFieldLabel>}
                name="symptom"
                value={values.symptom}
                onChange={(e) => setField("symptom", e.target.value)}
                minRows={3}
                maxRows={8}
                optional
                placeholder="描述复现条件、影响范围和观察到的现象"
              />
              <TextArea
                label={<ApiFieldLabel field="rootCauseText">问题根因</ApiFieldLabel>}
                name="rootCauseText"
                value={values.rootCauseText}
                onChange={(e) => setField("rootCauseText", e.target.value)}
                minRows={3}
                maxRows={8}
                optional
                placeholder="分析明确后填写"
              />
            </div>
            <div className="form-grid-3">
              <Select
                label={<ApiFieldLabel field="responsibility">问题定责</ApiFieldLabel>}
                name="responsibility"
                options={MATERIAL_ISSUE_RESPONSIBILITY_OPTIONS}
                value={values.responsibility}
                onChange={(val) => setField("responsibility", val)}
                optional
              />
              <TextArea
                label={<ApiFieldLabel field="shortTermMeasure">短期措施（围堵）</ApiFieldLabel>}
                name="shortTermMeasure"
                value={values.shortTermMeasure}
                onChange={(e) => setField("shortTermMeasure", e.target.value)}
                minRows={2}
                maxRows={6}
                optional
                placeholder="结案前补齐"
              />
              <TextArea
                label={<ApiFieldLabel field="longTermMeasure">长期措施（改善）</ApiFieldLabel>}
                name="longTermMeasure"
                value={values.longTermMeasure}
                onChange={(e) => setField("longTermMeasure", e.target.value)}
                minRows={2}
                maxRows={6}
                optional
                placeholder="结案前补齐"
              />
            </div>
          </FormSection>

          <FormSection
            id="mi-sec-5"
            number={5}
            title="来源单据与 8D 附件"
            description="用于关联上游来源工单号（SMOP 业务幂等键）与 8D 附件，新建时可按需展开。"
            tone="blue"
            badge={
              <div className="material-issue-section-toggle">
                <Badge tone="neutral" size="sm">可选</Badge>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSec5Expanded((v) => !v)}
                >
                  {sec5Expanded ? "收起" : "展开填写"}
                </Button>
              </div>
            }
          >
            {sec5Expanded && (
              <>
                <div className="form-grid-3">
                  <TextField
                    label={
                      <span className="material-issue-field-label-row" style={{ width: "100%" }}>
                        <ApiFieldLabel field="sourceRefNo">来源单号（幂等键）</ApiFieldLabel>
                        <button
                          type="button"
                          className="material-issue-inline-action"
                          onClick={autoGenerateSourceRef}
                        >
                          生成流水号
                        </button>
                      </span>
                    }
                    name="sourceRefNo"
                    value={values.sourceRefNo}
                    onChange={(e) => setField("sourceRefNo", e.target.value)}
                    maxLength={80}
                    placeholder="推送 SMOP 时强烈建议填写"
                    optional
                    clearable
                  />
                  <TextField
                    label={<ApiFieldLabel field="sourceRefId">来源单据 ID</ApiFieldLabel>}
                    name="sourceRefId"
                    value={values.sourceRefId}
                    onChange={(e) => setField("sourceRefId", e.target.value)}
                    maxLength={80}
                    placeholder="上游系统记录 ID"
                    optional
                    clearable
                  />
                  <TextField
                    label={<ApiFieldLabel field="owner">内部跟进人</ApiFieldLabel>}
                    name="owner"
                    value={values.owner}
                    onChange={(e) => setField("owner", e.target.value)}
                    optional
                    placeholder="仅本地展示，推送 SMOP 时不传"
                    clearable
                  />
                </div>

                <div className="d8-attachment-box">
                  <div className="d8-attachment-box__head">
                    <div>
                      <span className="custom-field-label">
                        <ApiFieldLabel field="d8Report">8D 报告附件</ApiFieldLabel>
                      </span>
                      <span className="field-hint-txt">（可选，本地记录附件信息）</span>
                    </div>
                    <SegmentedControl
                      size="sm"
                      value={attachmentMode}
                      onChange={(v) => handleSwitchAttachmentMode(v as "visual" | "json")}
                      options={[
                        { value: "visual", label: "条目列表" },
                        { value: "json", label: "JSON 高级" },
                      ]}
                    />
                  </div>

                  {attachmentMode === "visual" ? (
                    <div className="d8-visual-list">
                      {attachments.length === 0 ? (
                        <div className="d8-visual-empty">
                          <span>暂未添加 8D 报告附件</span>
                          <Button variant="secondary" size="sm" icon={<PlusIcon size={14} />} onClick={addAttachmentRow}>
                            添加附件条目
                          </Button>
                        </div>
                      ) : (
                        <>
                          {attachments.map((item, idx) => (
                            <div key={item.id} className="d8-visual-row">
                              <span className="d8-visual-index mono">#{idx + 1}</span>
                              <TextField
                                size="sm"
                                placeholder="附件名称（如 8D_Report_v1.pdf）"
                                value={item.name}
                                onChange={(e) => updateAttachmentRow(item.id, "name", e.target.value)}
                              />
                              <TextField
                                size="sm"
                                placeholder="附件链接或文件路径（可选）"
                                value={item.url}
                                onChange={(e) => updateAttachmentRow(item.id, "url", e.target.value)}
                              />
                              <IconButton
                                icon={<TrashIcon size={14} />}
                                label="移除该附件"
                                variant="ghost"
                                size="sm"
                                className="row-action-danger"
                                onClick={() => removeAttachmentRow(item.id)}
                              />
                            </div>
                          ))}
                          <div>
                            <Button variant="secondary" size="sm" icon={<PlusIcon size={14} />} onClick={addAttachmentRow}>
                              继续添加附件
                            </Button>
                          </div>
                        </>
                      )}
                    </div>
                  ) : (
                    <TextArea
                      name="d8Report"
                      value={d8Json}
                      onChange={(e) => {
                        setD8Json(e.target.value);
                        if (attachmentError) setAttachmentError("");
                      }}
                      minRows={4}
                      maxRows={12}
                      hint='无附件填 []；有附件时填写对象数组，例如 [{"name":"8D.pdf","url":"https://..."}]'
                      error={attachmentError}
                      inputClassName="material-issue-json-input"
                      spellCheck={false}
                    />
                  )}
                </div>
              </>
            )}
          </FormSection>

          <footer className="material-issue-sticky-bar">
            <div className="form-progress-pill">
              <span className="progress-label">
                核心必填 <strong>{totalFilled}/{totalRequired}</strong>
              </span>
              <span className="progress-bar">
                <span
                  className="progress-fill"
                  style={{ width: `${pct}%` }}
                  data-complete={pct === 100 || undefined}
                />
              </span>
            </div>

            <div className="material-issue-sticky-actions">
              <Button variant="ghost" size="sm" onClick={() => setMode("list")} disabled={saving}>
                取消
              </Button>
              <Button variant="secondary" size="sm" onClick={handleResetForm} disabled={saving}>
                {editingIssue ? "还原" : "重置"}
              </Button>
              <Button type="submit" variant="primary" loading={saving}>
                {editingIssue ? "保存修改" : "创建问题单"}
              </Button>
            </div>
          </footer>
        </form>
      </div>
    </div>
    </ApiKeyVisibilityContext.Provider>
  );
}
