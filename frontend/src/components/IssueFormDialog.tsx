import { Combobox } from "@/components/ui/combobox";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/api/client";
import {
  COMPONENT_OPTIONS,
  IMPACT_OPTIONS,
  PROJECT_OPTIONS,
  RESPONSIBILITY_OPTIONS,
  SERVER_VENDOR_OPTIONS,
  SEVERITY_OPTIONS,
  SOURCE_OPTIONS,
  STATUS_OPTIONS,
  SUPPLIER_OPTIONS,
  SYMPTOM_CHIPS,
  createEmptyIssue,
  generateStandardTitle,
  type Issue,
} from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog } from "@/components/ui/dialog";
import { Dropzone } from "@/components/ui/dropzone";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { StepperForm, type Step } from "@/components/ui/stepper-form";
import { TagInput } from "@/components/ui/tag-input";
import { TextArea } from "@/components/ui/text-area";
import { TextField } from "@/components/ui/text-field";
import { Tooltip } from "@/components/ui/tooltip";
import { InfoIcon, RefreshIcon, SparklesIcon } from "./Icons";
import { useToast } from "./Toast";

interface IssueFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingIssue: Issue | null;
  duplicateFrom?: Issue | null;
  onSaved: () => void;
}

function parseDate(str: string): Date | null {
  if (!str) return null;
  const parts = str.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function formatDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function ReqLabel({
  children,
  required = true,
  autoTag,
  autoFilled,
}: {
  children: string;
  required?: boolean;
  autoTag?: string;
  autoFilled?: boolean;
}) {
  return (
    <span className="req-label">
      <span>{children}</span>
      {required && (
        <span className="req-star" aria-hidden="true">
          *
        </span>
      )}
      {autoTag && (
        <span className="auto-tag" data-filled={autoFilled || undefined}>
          {autoFilled ? `✓ ${autoTag}` : autoTag}
        </span>
      )}
    </span>
  );
}

function ToneDot({ tone }: { tone: "danger" | "warning" | "info" | "success" }) {
  return <span className={`tone-dot tone-dot--${tone}`} aria-hidden="true" />;
}

const REQUIRED_KEYS: (keyof Issue)[] = [
  "issue_no",
  "title",
  "occurred_date",
  "source",
  "component_name",
  "component_supplier",
  "component_pn",
  "defect_symptom",
  "component_defect_rate",
  "component_batch",
  "severity",
  "server_vendor",
  "project_name",
  "system_defect_rate",
  "package_name",
  "short_term_action",
  "long_term_action",
  "report_8d",
  "impact_delivery",
];

type SectionKey = "all" | "basic" | "component" | "system" | "closure";

export function IssueFormDialog({
  open,
  onOpenChange,
  editingIssue,
  duplicateFrom,
  onSaved,
}: IssueFormDialogProps) {
  const toast = useToast();
  const [form, setForm] = useState<Issue>(() => createEmptyIssue());
  const [layoutMode, setLayoutMode] = useState<"wizard" | "full">("wizard");
  const [wizardKey, setWizardKey] = useState(0);
  const [section, setSection] = useState<SectionKey>("all");
  const [errors, setErrors] = useState<Partial<Record<keyof Issue, string>>>({});
  const [saving, setSaving] = useState(false);
  const [generatingNo, setGeneratingNo] = useState(false);
  const [scadaQuery, setScadaQuery] = useState("");
  const [scadaLoading, setScadaLoading] = useState(false);
  const [scadaMode, setScadaMode] = useState<"mock" | "api">("mock");
  const [scadaSamples, setScadaSamples] = useState<string[]>([]);
  const [autoFilled, setAutoFilled] = useState<Record<string, boolean>>({});
  const [pnMatching, setPnMatching] = useState(false);
  const [show8DUpload, setShow8DUpload] = useState(false);

  const isEdit = Boolean(editingIssue?.id);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setSection("all");
    setScadaQuery("");
    setAutoFilled({});
    setShow8DUpload(false);
    setLayoutMode(editingIssue?.id ? "full" : "wizard");
    setWizardKey((k) => k + 1);

    api
      .getScadaConfig()
      .then((cfg) => {
        setScadaMode(cfg.mode);
        if (!editingIssue && !duplicateFrom && cfg.default_server_vendor) {
          setForm((prev) => ({ ...prev, server_vendor: cfg.default_server_vendor }));
          setAutoFilled((prev) => ({ ...prev, server_vendor: true }));
        }
        if (cfg.mode === "mock") {
          api
            .scadaSamples()
            .then((res) => setScadaSamples((res.samples || []).map((s) => s.ref_no)))
            .catch(() => {});
        } else {
          setScadaSamples([]);
        }
      })
      .catch(() => {});

    if (editingIssue) {
      setForm({ ...editingIssue });
    } else if (duplicateFrom) {
      const base = {
        ...duplicateFrom,
        id: undefined,
        issue_no: "",
        status: "处理中" as const,
      };
      setForm(base);
      fetchNextNo(base.occurred_date);
    } else {
      const empty = createEmptyIssue();
      setForm(empty);
      fetchNextNo(empty.occurred_date);
    }
  }, [open, editingIssue, duplicateFrom]);

  async function handleScadaCollect(queryOverride?: string) {
    const q = (queryOverride ?? scadaQuery).trim();
    if (!q) {
      toast.push("error", "请输入检索关键字", "支持输入 SAP 检验批号、部件 PN 或供应商名称");
      return;
    }
    if (queryOverride) setScadaQuery(queryOverride);
    setScadaLoading(true);
    try {
      const rec = await api.scadaLookup(q);
      const nextForm: Issue = {
        ...form,
        occurred_date: rec.occurred_date || form.occurred_date,
        source: rec.source || form.source,
        component_name: rec.component_name || form.component_name,
        component_supplier: rec.component_supplier || form.component_supplier,
        component_pn: rec.component_pn || form.component_pn,
        original_mpn: rec.original_mpn || form.original_mpn,
        defect_symptom: rec.defect_symptom || form.defect_symptom,
        component_defect_rate: rec.component_defect_rate || form.component_defect_rate,
        component_batch: rec.component_batch || form.component_batch,
        server_vendor: rec.server_vendor || form.server_vendor,
        work_order_no: rec.work_order_no || form.work_order_no,
        root_cause: rec.root_cause || form.root_cause,
        responsibility: rec.responsibility || form.responsibility,
        report_8d: rec.report_8d || form.report_8d,
        due_date: rec.due_date || form.due_date,
      };
      if (!nextForm.title.trim()) {
        nextForm.title = generateStandardTitle(nextForm);
      }
      setForm(nextForm);

      const filledMap: Record<string, boolean> = {};
      (rec.auto_fields || []).forEach((f) => {
        filledMap[f] = true;
      });
      setAutoFilled(filledMap);
      setErrors({});
      const isMockRecord = rec.from_mode === "mock" || scadaMode === "mock";
      toast.push(
        "success",
        `${isMockRecord ? "已用模拟样例填充" : "已从 SCADA 自动采集"} ${rec.auto_fields?.length || 12} 项字段`,
        `${isMockRecord ? "样例" : "来源"}单号：${rec.ref_no}（可继续手动补充或微调）`
      );
    } catch (err) {
      toast.push("error", "SCADA 自动采集失败", err instanceof Error ? err.message : "请检查输入或接口配置");
    } finally {
      setScadaLoading(false);
    }
  }

  async function handlePNLookup() {
    const pn = form.component_pn.trim();
    if (!pn) {
      toast.push("info", "请先输入部件 PN", "输入后可自动对应原厂 MPN 与部件信息");
      return;
    }
    setPnMatching(true);
    try {
      const res = await api.scadaPNLookup(pn);
      setForm((prev) => ({
        ...prev,
        component_pn: res.component_pn || prev.component_pn,
        original_mpn: res.original_mpn || prev.original_mpn,
        component_name: res.component_name || prev.component_name,
        component_supplier: res.component_supplier || prev.component_supplier,
      }));
      setAutoFilled((prev) => ({
        ...prev,
        component_pn: true,
        original_mpn: true,
        component_name: true,
        component_supplier: true,
      }));
      toast.push("success", "PN 映射匹配成功", `已自动带出原厂 MPN：${res.original_mpn}`);
    } catch (err) {
      toast.push("error", "未找到 PN 对应关系", err instanceof Error ? err.message : undefined);
    } finally {
      setPnMatching(false);
    }
  }

  async function fetchNextNo(dateStr?: string) {
    setGeneratingNo(true);
    try {
      const res = await api.nextIssueNo(dateStr);
      setForm((prev) => ({ ...prev, issue_no: res.issue_no }));
      setErrors((prev) => ({ ...prev, issue_no: undefined }));
    } catch {
      // Fallback local format
      const d = (dateStr || "").replace(/-/g, "") || new Date().toISOString().slice(0, 10).replace(/-/g, "");
      setForm((prev) => ({ ...prev, issue_no: `BDMI${d}001` }));
    } finally {
      setGeneratingNo(false);
    }
  }

  function updateField<K extends keyof Issue>(key: K, val: Issue[K]) {
    setForm((prev) => ({ ...prev, [key]: val }));
    if (errors[key]) {
      setErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  }

  function applyStandardTitle() {
    const t = generateStandardTitle(form);
    updateField("title", t);
    toast.push("info", "已按规范生成问题单标题", t);
  }

  function fillIqcNotInProduction() {
    setForm((prev) => ({
      ...prev,
      system_defect_rate: prev.system_defect_rate || "N/A",
      package_name: prev.package_name || "N/A",
      project_name: prev.project_name || "非指定项目",
    }));
    setErrors((prev) => ({
      ...prev,
      system_defect_rate: undefined,
      package_name: undefined,
      project_name: undefined,
    }));
    toast.push("info", "已填充来料未投产默认值", "整机不良率与套餐已设为 N/A");
  }

  const requiredStats = useMemo(() => {
    const keys = [...REQUIRED_KEYS];
    if (form.status === "已结案") {
      keys.push("responsibility", "due_date");
    }
    const filled = keys.filter((k) => String(form[k] ?? "").trim().length > 0).length;
    return { filled, total: keys.length };
  }, [form]);

  function validate(): boolean {
    const next: Partial<Record<keyof Issue, string>> = {};
    const labelMap: Partial<Record<keyof Issue, string>> = {
      issue_no: "问题单号",
      title: "问题单标题",
      occurred_date: "发生日期",
      source: "问题来源",
      component_name: "部件名称",
      component_supplier: "部件供应商",
      component_pn: "部件PN",
      defect_symptom: "不良现象",
      component_defect_rate: "部件不良率",
      component_batch: "部件批次",
      severity: "严重度",
      server_vendor: "服务器厂商",
      project_name: "项目名称",
      system_defect_rate: "整机不良率",
      package_name: "套餐",
      short_term_action: "短期措施",
      long_term_action: "长期措施",
      report_8d: "8D报告",
      impact_delivery: "是否影响交付",
      responsibility: "问题定责",
      due_date: "截止日期",
    };

    for (const k of REQUIRED_KEYS) {
      if (!String(form[k] ?? "").trim()) {
        next[k] = `请填写${labelMap[k]}`;
      }
    }
    if (form.status === "已结案") {
      if (!form.responsibility.trim()) next.responsibility = "结案前必须选择问题定责";
      if (!form.due_date.trim()) next.due_date = "结单时必须填写截止日期";
    }
    setErrors(next);
    const errCount = Object.keys(next).length;
    if (errCount > 0) {
      setSection("all");
      toast.push("error", `尚有 ${errCount} 项必填字段未完善`, "请检查标红提示的录入项");
      return false;
    }
    return true;
  }

  async function handleSave() {
    if (!validate()) return;
    setSaving(true);
    try {
      if (isEdit && editingIssue?.id) {
        await api.updateIssue(editingIssue.id, form);
        toast.push("success", "问题单已更新", form.issue_no);
      } else {
        await api.createIssue(form);
        toast.push("success", "问题单已成功录入", form.issue_no);
      }
      onSaved();
      onOpenChange(false);
    } catch (err) {
      toast.push("error", "保存失败", err instanceof Error ? err.message : "请稍后重试");
    } finally {
      setSaving(false);
    }
  }

  const showSection = (key: Exclude<SectionKey, "all">) =>
    layoutMode === "full" && (section === "all" || section === key);
  const pct = Math.round((requiredStats.filled / requiredStats.total) * 100);

  /** 纯函数校验：不触发任何 setState，供 StepperForm 渲染与下一步校验安全调用 */
  function checkStepFields(keys: (keyof Issue)[]): Record<string, string> {
    const labelMap: Partial<Record<keyof Issue, string>> = {
      issue_no: "问题单号",
      title: "问题单标题",
      occurred_date: "发生日期",
      source: "问题来源",
      component_name: "部件名称",
      component_supplier: "部件供应商",
      component_pn: "部件PN",
      defect_symptom: "不良现象",
      component_defect_rate: "部件不良率",
      component_batch: "部件批次",
      severity: "严重度",
      server_vendor: "服务器厂商",
      project_name: "项目名称",
      system_defect_rate: "整机不良率",
      package_name: "套餐",
      short_term_action: "短期措施",
      long_term_action: "长期措施",
      report_8d: "8D报告",
      impact_delivery: "是否影响交付",
      responsibility: "问题定责",
      due_date: "截止日期",
    };
    const next: Record<string, string> = {};
    for (const k of keys) {
      if (!String(form[k] ?? "").trim()) {
        next[k] = `请填写${labelMap[k]}`;
      }
    }
    if (keys.includes("report_8d") && form.status === "已结案") {
      if (!form.responsibility.trim()) next.responsibility = "结案前必须选择问题定责";
      if (!form.due_date.trim()) next.due_date = "结单时必须填写截止日期";
    }
    return next;
  }

  async function submitFromWizard() {
    if (!validate()) {
      throw new Error("请完善当前步骤中的必填字段");
    }
    setSaving(true);
    try {
      if (isEdit && editingIssue?.id) {
        await api.updateIssue(editingIssue.id, form);
        toast.push("success", "问题单已更新", form.issue_no);
      } else {
        await api.createIssue(form);
        toast.push("success", "问题单已成功录入", form.issue_no);
      }
      onSaved();
      onOpenChange(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "保存失败，请重试";
      toast.push("error", "保存失败", msg);
      throw new Error(msg);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={
        <div className="form-dialog-title-row">
          <span>
            {isEdit ? `编辑问题单 · ${editingIssue?.issue_no}` : duplicateFrom ? "复制并新建问题单" : "新建 BS 物料异常问题单"}
          </span>
          <SegmentedControl
            size="sm"
            value={layoutMode}
            onChange={(v) => {
              setLayoutMode(v as "wizard" | "full");
              setErrors({});
            }}
            options={[
              { value: "wizard", label: "分步向导" },
              { value: "full", label: "全量一页" },
            ]}
          />
        </div>
      }
      description={
        layoutMode === "wizard"
          ? "分 4 步聚焦填单，每步仅 5~6 项，支持 SCADA 一键自动采集与分步即时校验"
          : "标有必填校验的字段共 19 项；切换为「已结案」时需补充问题定责与截止日期"
      }
      width={900}
      closeOnBackdrop={false}
      footer={
        <div className="form-dialog-footer">
          <div className="form-progress-pill">
            <span className="progress-label">
              必填进度 <strong>{requiredStats.filled}/{requiredStats.total}</strong>
            </span>
            <span className="progress-bar">
              <span className="progress-fill" style={{ width: `${pct}%` }} data-complete={pct === 100 || undefined} />
            </span>
          </div>
          <div className="form-footer-actions">
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            {layoutMode === "full" && (
              <Button variant="primary" loading={saving} onClick={handleSave}>
                {isEdit ? "保存修改" : "提交录入"}
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="issue-form-shell">
        {layoutMode === "wizard" ? (
          <div className="wizard-host">
            <StepperForm<Record<string, unknown>>
              key={wizardKey}
              initialValues={{}}
              submitLabel={isEdit ? "保存修改" : "提交录入"}
              submittingLabel="正在保存..."
              onStepChange={(nextStep) => {
                if (nextStep === 2 && !form.title.trim()) {
                  updateField("title", generateStandardTitle(form));
                }
              }}
              onComplete={submitFromWizard}
              steps={
                [
                  {
                    id: "basic",
                    title: "单据与采集",
                    heading: "1. 基础单据与 SCADA 自动采集",
                    description: "支持输入 SAP 检验批号一键自动回填 12 项字段，或手动填写基础单据信息",
                    validate: () =>
                      checkStepFields(["issue_no", "occurred_date", "source", "severity", "impact_delivery"]),
                    render: ({ errors: stepErr }) => (
                      <div className="wizard-step-stack">
                        <div className="scada-collect-bar">
                          <div className="scada-collect-head">
                            <div className="scada-collect-title">
                              <SparklesIcon size={15} />
                              <strong>SCADA 自动采集</strong>
                              <Badge tone={scadaMode === "api" ? "info" : "warning"} size="sm">
                                {scadaMode === "api" ? "接口模式" : "模拟模式"}
                              </Badge>
                              <span className="scada-collect-hint">一键回填后续 12 项字段</span>
                            </div>
                          </div>
                          {scadaMode === "mock" && (
                            <div className="scada-demo-note" role="note">
                              <InfoIcon size={14} />
                              <span>当前尚未接入真实 SCADA，检索结果为预置模拟样例，仅用于流程演示和表单联调。</span>
                            </div>
                          )}
                          <div className="scada-collect-controls">
                            <TextField
                              size="sm"
                              placeholder="输入 SAP 检验批号（如 SAP-LOT-882099）或部件 PN"
                              value={scadaQuery}
                              onChange={(e) => setScadaQuery(e.target.value)}
                              clearable
                            />
                            <Button
                              variant="primary"
                              size="sm"
                              loading={scadaLoading}
                              icon={<SparklesIcon size={14} />}
                              onClick={() => handleScadaCollect()}
                            >
                              一键采集
                            </Button>
                          </div>
                          {scadaSamples.length > 0 && (
                            <div className="scada-samples">
                              <span>快速体验：</span>
                              {scadaSamples.map((lot) => (
                                <button
                                  key={lot}
                                  type="button"
                                  className="quick-chip"
                                  onClick={() => handleScadaCollect(lot)}
                                >
                                  {lot}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="form-grid-3">
                          <TextField
                            label={<ReqLabel autoTag="自动生成" autoFilled={Boolean(form.issue_no)}>问题单号</ReqLabel>}
                            value={form.issue_no}
                            readOnly
                            placeholder="自动生成中..."
                            hint="BDMI + 8位日期 + 3位流水号"
                            error={stepErr.issue_no}
                            copyable
                            required
                          />
                          <DatePicker
                            label={<ReqLabel autoTag="SCADA采集" autoFilled={autoFilled.occurred_date}>发生日期</ReqLabel>}
                            locale="zh-CN"
                            value={parseDate(form.occurred_date)}
                            onChange={(d) => {
                              const nextDate = formatDate(d);
                              updateField("occurred_date", nextDate);
                              if (!isEdit) fetchNextNo(nextDate);
                            }}
                            placeholder="选择发生日期"
                            error={stepErr.occurred_date}
                          />
                          <Select
                            label={<ReqLabel autoTag="SCADA采集" autoFilled={autoFilled.source}>问题来源</ReqLabel>}
                            options={SOURCE_OPTIONS}
                            value={form.source || null}
                            onChange={(v) => updateField("source", v)}
                            placeholder="请选择问题来源"
                            error={stepErr.source}
                            required
                          />
                        </div>

                        <div className="form-grid-2">
                          <div className="segmented-field">
                            <label className="custom-field-label"><ReqLabel>严重度</ReqLabel></label>
                            <SegmentedControl
                              size="sm"
                              fullWidth
                              value={form.severity}
                              onChange={(v) => updateField("severity", v)}
                              options={[
                                { value: "严重", label: "严重", icon: <ToneDot tone="danger" /> },
                                { value: "主要", label: "主要", icon: <ToneDot tone="warning" /> },
                                { value: "次要", label: "次要", icon: <ToneDot tone="info" /> },
                              ]}
                            />
                          </div>
                          <div className="segmented-field">
                            <label className="custom-field-label"><ReqLabel>是否影响交付</ReqLabel></label>
                            <SegmentedControl
                              size="sm"
                              fullWidth
                              value={form.impact_delivery}
                              onChange={(v) => updateField("impact_delivery", v)}
                              options={[
                                { value: "否", label: "否", icon: <ToneDot tone="success" /> },
                                { value: "待评估", label: "待评估", icon: <ToneDot tone="warning" /> },
                                { value: "是", label: "是", icon: <ToneDot tone="danger" /> },
                              ]}
                            />
                          </div>
                        </div>
                      </div>
                    ),
                  },
                  {
                    id: "component",
                    title: "部件与不良",
                    heading: "2. 部件信息与异常现象",
                    description: "输入部件 PN 后可点击「匹配」自动带出原厂 MPN 与物料描述",
                    validate: () =>
                      checkStepFields([
                        "component_name",
                        "component_supplier",
                        "component_pn",
                        "component_defect_rate",
                        "component_batch",
                        "defect_symptom",
                      ]),
                    render: ({ errors: stepErr }) => (
                      <div className="wizard-step-stack">
                        <div className="form-grid-3">
                          <div className="segmented-field">
                            <label className="custom-field-label">
                              <ReqLabel autoTag="SCADA采集" autoFilled={autoFilled.component_name}>部件名称</ReqLabel>
                            </label>
                            <Combobox
                              multiple={false}
                              creatable
                              createLabel={(t) => `使用「${t}」`}
                              emptyText="无匹配选项"
                              options={COMPONENT_OPTIONS}
                              value={form.component_name ? [form.component_name] : []}
                              onChange={([v]) => updateField("component_name", v ?? "")}
                              placeholder="选择或输入部件"
                            />
                            {stepErr.component_name && <span className="field-err-txt">{stepErr.component_name}</span>}
                          </div>
                          <div className="segmented-field">
                            <label className="custom-field-label">
                              <ReqLabel autoTag="SCADA采集" autoFilled={autoFilled.component_supplier}>部件供应商</ReqLabel>
                            </label>
                            <Combobox
                              multiple={false}
                              creatable
                              createLabel={(t) => `使用「${t}」`}
                              emptyText="无匹配选项"
                              options={SUPPLIER_OPTIONS}
                              value={form.component_supplier ? [form.component_supplier] : []}
                              onChange={([v]) => updateField("component_supplier", v ?? "")}
                              placeholder="选择或输入供应商"
                            />
                            {stepErr.component_supplier && <span className="field-err-txt">{stepErr.component_supplier}</span>}
                          </div>
                          <div className="field-with-action">
                            <TextField
                              label={<ReqLabel autoTag="PN对应" autoFilled={autoFilled.component_pn}>部件PN</ReqLabel>}
                              value={form.component_pn}
                              onChange={(e) => updateField("component_pn", e.target.value)}
                              placeholder="如 M321R4GA3EB3-CCP"
                              error={stepErr.component_pn}
                              clearable
                              required
                            />
                            <Button
                              variant="secondary"
                              size="sm"
                              className="field-inline-btn smart-action-btn"
                              loading={pnMatching}
                              onClick={handlePNLookup}
                            >
                              匹配
                            </Button>
                          </div>
                        </div>

                        <div className="form-grid-3">
                          <TextField
                            label={<ReqLabel required={false} autoTag="PN对应" autoFilled={autoFilled.original_mpn}>原厂MPN</ReqLabel>}
                            optional
                            value={form.original_mpn}
                            onChange={(e) => updateField("original_mpn", e.target.value)}
                            placeholder="如 M321R4GA3EB3-CCPEC"
                            clearable
                          />
                          <TextField
                            label={<ReqLabel>部件不良率</ReqLabel>}
                            value={form.component_defect_rate}
                            onChange={(e) => updateField("component_defect_rate", e.target.value)}
                            placeholder="如 0.99% 或 100%"
                            error={stepErr.component_defect_rate}
                            clearable
                            required
                          />
                          <TextField
                            label={<ReqLabel>部件批次</ReqLabel>}
                            value={form.component_batch}
                            onChange={(e) => updateField("component_batch", e.target.value)}
                            placeholder="如 2621"
                            error={stepErr.component_batch}
                            clearable
                            required
                          />
                        </div>

                        <TagInput
                          label={<ReqLabel autoTag="SCADA采集" autoFilled={autoFilled.defect_symptom}>不良现象</ReqLabel>}
                          value={
                            form.defect_symptom
                              ? form.defect_symptom
                                  .split(/[&、,，]+/)
                                  .map((s) => s.trim())
                                  .filter(Boolean)
                              : []
                          }
                          onChange={(tags) => updateField("defect_symptom", tags.join("&"))}
                          placeholder="输入不良现象后按回车添加（如 CE、UE、Disable）"
                          hint="常用现象：CE、UE、Disable、LinkDown、掉盘、不认盘、ECC Error"
                          error={stepErr.defect_symptom}
                        />
                      </div>
                    ),
                  },
                  {
                    id: "system",
                    title: "整机与标题",
                    heading: "3. 整机项目关联与规范标题",
                    description: "来料未投产时可一键填充 N/A，并一键按规范拼接问题单标题",
                    validate: () =>
                      checkStepFields([
                        "server_vendor",
                        "project_name",
                        "package_name",
                        "system_defect_rate",
                        "title",
                      ]),
                    render: ({ errors: stepErr }) => (
                      <div className="wizard-step-stack">
                        <div className="wizard-quick-row">
                          <Button variant="secondary" size="sm" className="smart-action-btn" onClick={fillIqcNotInProduction}>
                            来料未投产：一键填 N/A
                          </Button>
                          <Button variant="secondary" size="sm" className="smart-action-btn" icon={<SparklesIcon size={14} />} onClick={applyStandardTitle}>
                            一键规范拼接标题
                          </Button>
                        </div>

                        <div className="form-grid-3">
                          <div className="segmented-field">
                            <label className="custom-field-label">
                              <ReqLabel autoTag="自动默认" autoFilled={autoFilled.server_vendor}>服务器厂商</ReqLabel>
                            </label>
                            <Combobox
                              multiple={false}
                              creatable
                              createLabel={(t) => `使用「${t}」`}
                              emptyText="无匹配选项"
                              options={SERVER_VENDOR_OPTIONS}
                              value={form.server_vendor ? [form.server_vendor] : []}
                              onChange={([v]) => updateField("server_vendor", v ?? "")}
                              placeholder="选择或输入厂商"
                            />
                            {stepErr.server_vendor && <span className="field-err-txt">{stepErr.server_vendor}</span>}
                          </div>
                          <div className="segmented-field">
                            <label className="custom-field-label"><ReqLabel>项目名称</ReqLabel></label>
                            <Combobox
                              multiple={false}
                              creatable
                              createLabel={(t) => `使用「${t}」`}
                              emptyText="无匹配选项"
                              options={PROJECT_OPTIONS}
                              value={form.project_name ? [form.project_name] : []}
                              onChange={([v]) => updateField("project_name", v ?? "")}
                              placeholder="指定项目 / 非指定项目"
                            />
                            {stepErr.project_name && <span className="field-err-txt">{stepErr.project_name}</span>}
                          </div>
                          <TextField
                            label={<ReqLabel>套餐</ReqLabel>}
                            value={form.package_name}
                            onChange={(e) => updateField("package_name", e.target.value)}
                            placeholder="如 S80D1-I9DD2M 或 N/A"
                            error={stepErr.package_name}
                            clearable
                            required
                          />
                        </div>

                        <div className="form-grid-4">
                          <TextField
                            label={<ReqLabel>整机不良率</ReqLabel>}
                            value={form.system_defect_rate}
                            onChange={(e) => updateField("system_defect_rate", e.target.value)}
                            placeholder="如 5% 或 N/A"
                            error={stepErr.system_defect_rate}
                            clearable
                            required
                          />
                          <TextField
                            label="工单号"
                            optional
                            value={form.work_order_no}
                            onChange={(e) => updateField("work_order_no", e.target.value)}
                            placeholder="工单号 / SAP 检验批"
                            clearable
                          />
                          <TextField
                            label="服务器SN"
                            optional
                            value={form.server_sn}
                            onChange={(e) => updateField("server_sn", e.target.value)}
                            placeholder="未投产可留空"
                            clearable
                          />
                          <TextField
                            label="故障代码"
                            optional
                            value={form.fault_code}
                            onChange={(e) => updateField("fault_code", e.target.value)}
                            placeholder="OXM 内部代码"
                            clearable
                          />
                        </div>

                        <div className="title-composer-row">
                          <TextField
                            label={<ReqLabel>问题单标题</ReqLabel>}
                            value={form.title}
                            onChange={(e) => updateField("title", e.target.value)}
                            placeholder="进入本步已自动按规范拼接，也可手动微调"
                            hint="格式：OXM/项目/套餐/整机故障率/部件/PN/部件故障率/不良现象"
                            error={stepErr.title}
                            clearable
                            required
                          />
                          <Button
                            variant="secondary"
                            size="sm"
                            className="field-inline-btn smart-action-btn"
                            icon={<SparklesIcon size={14} />}
                            onClick={applyStandardTitle}
                          >
                            重新拼接
                          </Button>
                        </div>
                      </div>
                    ),
                  },
                  {
                    id: "closure",
                    title: "措施与提交",
                    heading: "4. 根因、改善措施与 8D 闭环",
                    description: "填写围堵/长期措施与 8D 报告后即可提交入库",
                    validate: () => checkStepFields(["short_term_action", "long_term_action", "report_8d"]),
                    render: ({ errors: stepErr }) => (
                      <div className="wizard-step-stack">
                        <div className="form-grid-2">
                          <TextArea
                            label={<ReqLabel>短期措施</ReqLabel>}
                            value={form.short_term_action}
                            onChange={(e) => updateField("short_term_action", e.target.value)}
                            placeholder="隔离异常批次、切换替代批次等围堵措施"
                            error={stepErr.short_term_action}
                            minRows={2}
                            maxRows={5}
                            required
                          />
                          <TextArea
                            label={<ReqLabel>长期措施</ReqLabel>}
                            value={form.long_term_action}
                            onChange={(e) => updateField("long_term_action", e.target.value)}
                            placeholder="优化筛选工艺、增加 IQC 拦截工步等长期改善"
                            error={stepErr.long_term_action}
                            minRows={2}
                            maxRows={5}
                            required
                          />
                        </div>

                        <TextArea
                          label={<ReqLabel required={false} autoTag="SCADA采集" autoFilled={autoFilled.root_cause}>问题根因</ReqLabel>}
                          optional
                          value={form.root_cause}
                          onChange={(e) => updateField("root_cause", e.target.value)}
                          placeholder="填写来料异常原因分析（选填）"
                          minRows={2}
                          maxRows={4}
                        />

                        <div className="form-grid-2">
                          <div className="field-with-action">
                            <TextField
                              label={<ReqLabel autoTag="SCADA采集" autoFilled={autoFilled.report_8d}>8D报告</ReqLabel>}
                              value={form.report_8d}
                              onChange={(e) => updateField("report_8d", e.target.value)}
                              placeholder="填写路径/链接，或点右侧上传"
                              error={stepErr.report_8d}
                              clearable
                              required
                            />
                            <Button
                              variant="secondary"
                              size="sm"
                              className="field-inline-btn smart-action-btn"
                              onClick={() => setShow8DUpload((v) => !v)}
                            >
                              {show8DUpload ? "收起" : "上传"}
                            </Button>
                          </div>

                          <div className="segmented-field">
                            <label className="custom-field-label">单据状态</label>
                            <SegmentedControl
                              size="sm"
                              fullWidth
                              value={form.status}
                              onChange={(v) => updateField("status", v as "处理中" | "已结案")}
                              options={[
                                { value: "处理中", label: "处理中", icon: <ToneDot tone="info" /> },
                                { value: "已结案", label: "已结案", icon: <ToneDot tone="success" /> },
                              ]}
                            />
                          </div>
                        </div>

                        {show8DUpload && (
                          <Dropzone
                            accept={[".pdf", ".ppt", ".pptx", ".xls", ".xlsx", ".doc", ".docx", ".png", ".jpg", ".zip"]}
                            maxSize={25 * 1024 * 1024}
                            hint="拖拽上传 8D 报告（≤25MB），上传后自动回填路径"
                            onUpload={async (file, onProgress) => {
                              const res = await api.upload8DReport(file, onProgress);
                              updateField("report_8d", res.url);
                              toast.push("success", "8D 报告上传成功", res.filename);
                            }}
                          />
                        )}

                        <div className="form-grid-2">
                          <Select
                            label={<ReqLabel required={form.status === "已结案"} autoTag="SCADA采集" autoFilled={autoFilled.responsibility}>问题定责</ReqLabel>}
                            optional={form.status !== "已结案"}
                            options={RESPONSIBILITY_OPTIONS}
                            value={form.responsibility || null}
                            onChange={(v) => updateField("responsibility", v)}
                            placeholder="结案前必填"
                            error={stepErr.responsibility}
                          />
                          <DatePicker
                            label={<ReqLabel required={form.status === "已结案"} autoTag="SCADA采集" autoFilled={autoFilled.due_date}>截止日期</ReqLabel>}
                            optional={form.status !== "已结案"}
                            locale="zh-CN"
                            value={parseDate(form.due_date)}
                            onChange={(d) => updateField("due_date", formatDate(d))}
                            placeholder="问题发生阶段选填，结单必填"
                            error={stepErr.due_date}
                          />
                        </div>
                      </div>
                    ),
                  },
                ] as Step<Record<string, unknown>>[]
              }
            />
          </div>
        ) : (
        <>
        <div className="scada-collect-bar">
          <div className="scada-collect-head">
            <div className="scada-collect-title">
              <SparklesIcon size={15} />
              <strong>SCADA 自动采集</strong>
              <Badge tone={scadaMode === "api" ? "info" : "warning"} size="sm">
                {scadaMode === "api" ? "接口模式" : "模拟模式"}
              </Badge>
              <span className="scada-collect-hint">
                按 SAP 检验批或部件 PN 一键回填 12 项自动采集字段
              </span>
            </div>
          </div>

          {scadaMode === "mock" && (
            <div className="scada-demo-note" role="note">
              <InfoIcon size={14} />
              <span>当前尚未接入真实 SCADA，检索结果为预置模拟样例，仅用于流程演示和表单联调。</span>
            </div>
          )}

          <div className="scada-collect-controls">
            <TextField
              size="sm"
              placeholder="输入 SAP 检验批号（如 SAP-LOT-882099）或部件 PN（如 M321R4GA3EB3-CCP）"
              value={scadaQuery}
              onChange={(e) => setScadaQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleScadaCollect();
                }
              }}
              clearable
            />
            <Button
              variant="primary"
              size="sm"
              loading={scadaLoading}
              icon={<SparklesIcon size={14} />}
              onClick={() => handleScadaCollect()}
            >
              一键采集
            </Button>
          </div>

          {scadaSamples.length > 0 && (
            <div className="scada-samples">
              <span>快速体验批号：</span>
              {scadaSamples.map((lot) => (
                <button
                  key={lot}
                  type="button"
                  className="quick-chip"
                  onClick={() => handleScadaCollect(lot)}
                >
                  {lot}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="form-section-nav">
          <SegmentedControl
            size="sm"
            value={section}
            onChange={(v) => setSection(v as SectionKey)}
            options={[
              { value: "all", label: "全部字段 (26)" },
              { value: "basic", label: "1. 单据与标题" },
              { value: "component", label: "2. 部件异常" },
              { value: "system", label: "3. 整机与项目" },
              { value: "closure", label: "4. 根因与闭环" },
            ]}
          />
        </div>

        {/* 区块 1：基础单据与标题 */}
        {showSection("basic") && (
          <section className="form-block form-block--blue">
            <div className="form-block-head">
              <div className="form-block-title-wrap">
                <span className="section-num section-num--blue">1</span>
                <div>
                  <h4>基础单据信息</h4>
                  <p>BDMI 流水号、问题来源、严重度及交付影响判定</p>
                </div>
              </div>
              <Badge tone={form.status === "已结案" ? "success" : "info"} dot>
                {form.status}
              </Badge>
            </div>

            <div className="form-grid-3">
              <TextField
                label={<ReqLabel autoTag="自动生成" autoFilled={Boolean(form.issue_no)}>问题单号</ReqLabel>}
                value={form.issue_no}
                readOnly
                placeholder="自动生成中..."
                hint="BDMI + 8位日期 + 3位流水号"
                error={errors.issue_no}
                copyable
                required
              />

              <DatePicker
                label={<ReqLabel autoTag="SCADA采集" autoFilled={autoFilled.occurred_date}>发生日期</ReqLabel>}
                locale="zh-CN"
                value={parseDate(form.occurred_date)}
                onChange={(d) => {
                  const formatted = formatDate(d);
                  updateField("occurred_date", formatted);
                  if (!isEdit) fetchNextNo(formatted);
                }}
                placeholder="选择发生日期"
                hint="来料异常管理——录入日期"
                error={errors.occurred_date}
              />

              <Select
                label={<ReqLabel autoTag="SCADA采集" autoFilled={autoFilled.source}>问题来源</ReqLabel>}
                options={SOURCE_OPTIONS}
                value={form.source || null}
                onChange={(v) => updateField("source", v)}
                placeholder="请选择问题来源"
                hint="来料异常管理——事件类型"
                error={errors.source}
                required
              />
            </div>

            <div className="form-grid-3">
              <div className="segmented-field">
                <label className="custom-field-label">
                  <ReqLabel>严重度</ReqLabel>
                </label>
                <SegmentedControl
                  size="sm"
                  fullWidth
                  value={form.severity}
                  onChange={(v) => updateField("severity", v)}
                  options={[
                    { value: "严重", label: "严重", icon: <ToneDot tone="danger" /> },
                    { value: "主要", label: "主要", icon: <ToneDot tone="warning" /> },
                    { value: "次要", label: "次要", icon: <ToneDot tone="info" /> },
                  ]}
                />
                {errors.severity && <span className="field-err-txt">{errors.severity}</span>}
              </div>

              <div className="segmented-field">
                <label className="custom-field-label">
                  <ReqLabel>是否影响交付</ReqLabel>
                </label>
                <SegmentedControl
                  size="sm"
                  fullWidth
                  value={form.impact_delivery}
                  onChange={(v) => updateField("impact_delivery", v)}
                  options={[
                    { value: "否", label: "否", icon: <ToneDot tone="success" /> },
                    { value: "待评估", label: "待评估", icon: <ToneDot tone="warning" /> },
                    { value: "是", label: "是", icon: <ToneDot tone="danger" /> },
                  ]}
                />
                {errors.impact_delivery && <span className="field-err-txt">{errors.impact_delivery}</span>}
              </div>

              <div className="segmented-field">
                <label className="custom-field-label">单据状态</label>
                <SegmentedControl
                  size="sm"
                  fullWidth
                  value={form.status}
                  onChange={(v) => updateField("status", v as "处理中" | "已结案")}
                  options={[
                    { value: "处理中", label: "处理中", icon: <ToneDot tone="info" /> },
                    { value: "已结案", label: "已结案", icon: <ToneDot tone="success" /> },
                  ]}
                />
                <span className="field-hint-txt">
                  {form.status === "已结案" ? "结案需填「问题定责」与「截止日期」" : "流转中可先留空定责与截止日期"}
                </span>
              </div>
            </div>

            <div className="title-composer-row">
              <TextField
                label={<ReqLabel>问题单标题</ReqLabel>}
                value={form.title}
                onChange={(e) => updateField("title", e.target.value)}
                placeholder="OXM名称/项目名称/套餐/整机故障率/部件名称/部件PN/部件故障率/不良现象"
                hint="示例：Maginfra/Yichun/S80D1-I9DD2M/5%/DRAM/M321R4GA3EB3-CCP/0.99%/CE&UE"
                error={errors.title}
                clearable
                required
              />
              <Tooltip content="根据当前已填的 OXM、项目、套餐、不良率、部件、PN、现象自动拼接标准标题">
                <Button
                  variant="secondary"
                  size="sm"
                  className="field-inline-btn smart-action-btn"
                  icon={<SparklesIcon size={14} />}
                  onClick={applyStandardTitle}
                >
                  规范拼接
                </Button>
              </Tooltip>
            </div>
          </section>
        )}

        {/* 区块 2：部件与异常信息 */}
        {showSection("component") && (
          <section className="form-block form-block--purple">
            <div className="form-block-head">
              <div className="form-block-title-wrap">
                <span className="section-num section-num--purple">2</span>
                <div>
                  <h4>部件与不良信息</h4>
                  <p>物料描述、供应商、PN/MPN、DC 批次及异常现象</p>
                </div>
              </div>
            </div>

            <div className="form-grid-3">
              <div className="segmented-field">
                <label className="custom-field-label">
                  <ReqLabel autoTag="SCADA采集" autoFilled={autoFilled.component_name}>部件名称</ReqLabel>
                </label>
                <Combobox
                  multiple={false}
                  creatable
                  createLabel={(text) => `使用「${text}」`}
                  emptyText="无匹配选项"
                  options={COMPONENT_OPTIONS}
                  value={form.component_name ? [form.component_name] : []}
                  onChange={([value]) => updateField("component_name", value ?? "")}
                  placeholder="选择部件类型"
                />
                {errors.component_name ? (
                  <span className="field-err-txt">{errors.component_name}</span>
                ) : (
                  <span className="field-hint-txt">来料异常管理——物料描述</span>
                )}
              </div>

              <div className="segmented-field">
                <label className="custom-field-label">
                  <ReqLabel autoTag="SCADA采集" autoFilled={autoFilled.component_supplier}>部件供应商</ReqLabel>
                </label>
                <Combobox
                  multiple={false}
                  creatable
                  createLabel={(text) => `使用「${text}」`}
                  emptyText="无匹配选项"
                  options={SUPPLIER_OPTIONS}
                  value={form.component_supplier ? [form.component_supplier] : []}
                  onChange={([value]) => updateField("component_supplier", value ?? "")}
                  placeholder="选择或输入供应商"
                />
                {errors.component_supplier ? (
                  <span className="field-err-txt">{errors.component_supplier}</span>
                ) : (
                  <span className="field-hint-txt">来料异常管理——供应商</span>
                )}
              </div>

              <div className="field-with-action">
                <TextField
                  label={<ReqLabel autoTag="PN对应" autoFilled={autoFilled.component_pn}>部件PN</ReqLabel>}
                  value={form.component_pn}
                  onChange={(e) => updateField("component_pn", e.target.value)}
                  placeholder="如 M321R4GA3EB3-CCP"
                  hint="可点击右侧自动对应原厂 MPN"
                  error={errors.component_pn}
                  clearable
                  required
                />
                <Tooltip content="根据部件 PN 自动匹配原厂 MPN 与物料描述">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="field-inline-btn smart-action-btn"
                    loading={pnMatching}
                    onClick={handlePNLookup}
                  >
                    匹配
                  </Button>
                </Tooltip>
              </div>
            </div>

            <div className="form-grid-3">
              <TextField
                label={<ReqLabel required={false} autoTag="PN对应" autoFilled={autoFilled.original_mpn}>原厂MPN</ReqLabel>}
                optional
                value={form.original_mpn}
                onChange={(e) => updateField("original_mpn", e.target.value)}
                placeholder="如 M321R4GA3EB3-CCPEC"
                hint="原厂制造商料号"
                clearable
              />

              <TextField
                label={<ReqLabel>部件不良率</ReqLabel>}
                value={form.component_defect_rate}
                onChange={(e) => updateField("component_defect_rate", e.target.value)}
                placeholder="如 0.99% 或 100%"
                hint="抽检不良率或整批判退 100%"
                error={errors.component_defect_rate}
                clearable
                required
              />

              <TextField
                label={<ReqLabel>部件批次</ReqLabel>}
                value={form.component_batch}
                onChange={(e) => updateField("component_batch", e.target.value)}
                placeholder="如 2621（多批次逗号分隔）"
                hint="来料 DC 批次号"
                error={errors.component_batch}
                clearable
                required
              />
            </div>

            <div className="symptom-block">
              <TagInput
                label={<ReqLabel autoTag="SCADA采集" autoFilled={autoFilled.defect_symptom}>不良现象</ReqLabel>}
                value={
                  form.defect_symptom
                    ? form.defect_symptom
                        .split(/[&、,，]+/)
                        .map((s) => s.trim())
                        .filter(Boolean)
                    : []
                }
                onChange={(tags) => updateField("defect_symptom", tags.join("&"))}
                placeholder="输入不良现象后按回车添加（如 CE、UE、Disable），多项自动用 & 拼接"
                hint="常用现象：CE、UE、Disable、LinkDown、掉盘、不认盘、ECC Error"
                error={errors.defect_symptom}
              />
            </div>
          </section>
        )}

        {/* 区块 3：整机与项目关联 */}
        {showSection("system") && (
          <section className="form-block form-block--teal">
            <div className="form-block-head">
              <div className="form-block-title-wrap">
                <span className="section-num section-num--teal">3</span>
                <div>
                  <h4>服务器与项目关联</h4>
                  <p>OXM 厂商、投入项目、字节套餐及工单/SN 追溯信息</p>
                </div>
              </div>
              <Button variant="secondary" size="sm" className="smart-action-btn" onClick={fillIqcNotInProduction}>
                来料未投产：一键填 N/A
              </Button>
            </div>

            <div className="form-grid-3">
              <div className="segmented-field">
                <label className="custom-field-label">
                  <ReqLabel autoTag="自动默认" autoFilled={autoFilled.server_vendor}>服务器厂商</ReqLabel>
                </label>
                <Combobox
                  multiple={false}
                  creatable
                  createLabel={(text) => `使用「${text}」`}
                  emptyText="无匹配选项"
                  options={SERVER_VENDOR_OPTIONS}
                  value={form.server_vendor ? [form.server_vendor] : []}
                  onChange={([value]) => updateField("server_vendor", value ?? "")}
                  placeholder="选择服务器厂商"
                />
                {errors.server_vendor ? (
                  <span className="field-err-txt">{errors.server_vendor}</span>
                ) : (
                  <span className="field-hint-txt">如 Maginfra、Changkuai、H3C、CKS</span>
                )}
              </div>

              <div className="segmented-field">
                <label className="custom-field-label">
                  <ReqLabel>项目名称</ReqLabel>
                </label>
                <Combobox
                  multiple={false}
                  creatable
                  createLabel={(text) => `使用「${text}」`}
                  emptyText="无匹配选项"
                  options={PROJECT_OPTIONS}
                  value={form.project_name ? [form.project_name] : []}
                  onChange={([value]) => updateField("project_name", value ?? "")}
                  placeholder="指定项目 / 非指定项目"
                />
                {errors.project_name ? (
                  <span className="field-err-txt">{errors.project_name}</span>
                ) : (
                  <span className="field-hint-txt">如 Yichun、Xiangyang、Chengdu</span>
                )}
              </div>

              <TextField
                label={<ReqLabel>套餐</ReqLabel>}
                value={form.package_name}
                onChange={(e) => updateField("package_name", e.target.value)}
                placeholder="字节套餐名称，未投产填 N/A"
                hint="如 S80D1-I9DD2M"
                error={errors.package_name}
                clearable
                required
              />
            </div>

            <div className="form-grid-4">
              <TextField
                label={<ReqLabel>整机不良率</ReqLabel>}
                value={form.system_defect_rate}
                onChange={(e) => updateField("system_defect_rate", e.target.value)}
                placeholder="如 5% 或 N/A"
                error={errors.system_defect_rate}
                clearable
                required
              />

              <div className="field-with-action compact-action">
                <TextField
                  label="工单号"
                  optional
                  value={form.work_order_no}
                  onChange={(e) => updateField("work_order_no", e.target.value)}
                  placeholder="工单号 / SAP 检验批"
                  clearable
                />
                <Tooltip content="一键同步问题单号作为工单号">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="field-inline-btn"
                    onClick={() => updateField("work_order_no", form.issue_no)}
                  >
                    同单号
                  </Button>
                </Tooltip>
              </div>

              <TextField
                label="服务器SN"
                optional
                value={form.server_sn}
                onChange={(e) => updateField("server_sn", e.target.value)}
                placeholder="未投产可留空"
                clearable
              />

              <TextField
                label="故障代码"
                optional
                value={form.fault_code}
                onChange={(e) => updateField("fault_code", e.target.value)}
                placeholder="OXM 内部代码"
                clearable
              />
            </div>
          </section>
        )}

        {/* 区块 4：根因、措施与闭环 */}
        {showSection("closure") && (
          <section className="form-block form-block--emerald">
            <div className="form-block-head">
              <div className="form-block-title-wrap">
                <span className="section-num section-num--emerald">4</span>
                <div>
                  <h4>根因分析、改善措施与结案闭环</h4>
                  <p>8D 报告路径、短期/长期措施及问题定责</p>
                </div>
              </div>
              <Tooltip content="来料问题：有标准但供应商未达成；研发问题：无明确标准无法管控；兼容性问题：均未违反标准但匹配异常">
                <span className="info-badge-trigger">
                  <InfoIcon /> 定责口径说明
                </span>
              </Tooltip>
            </div>

            <div className="form-grid-1">
              <TextArea
                label={<ReqLabel required={false} autoTag="SCADA采集" autoFilled={autoFilled.root_cause}>问题根因</ReqLabel>}
                optional
                value={form.root_cause}
                onChange={(e) => updateField("root_cause", e.target.value)}
                placeholder="填写来料异常原因分析 / 失效机理定位..."
                minRows={2}
                maxRows={5}
                expandable
              />
            </div>

            <div className="form-grid-2">
              <TextArea
                label={<ReqLabel>短期措施</ReqLabel>}
                value={form.short_term_action}
                onChange={(e) => updateField("short_term_action", e.target.value)}
                placeholder="如：隔离异常批次、切换替代批次、整批判退返工等围堵措施"
                error={errors.short_term_action}
                minRows={3}
                maxRows={6}
                required
              />

              <TextArea
                label={<ReqLabel>长期措施</ReqLabel>}
                value={form.long_term_action}
                onChange={(e) => updateField("long_term_action", e.target.value)}
                placeholder="如：优化老化筛选工艺、增加 IQC 拦截工步、固件基线固化等"
                error={errors.long_term_action}
                minRows={3}
                maxRows={6}
                required
              />
            </div>

            <div className="form-grid-3">
              <Select
                label={<ReqLabel required={form.status === "已结案"} autoTag="SCADA采集" autoFilled={autoFilled.responsibility}>问题定责</ReqLabel>}
                optional={form.status !== "已结案"}
                options={RESPONSIBILITY_OPTIONS}
                value={form.responsibility || null}
                onChange={(v) => updateField("responsibility", v)}
                placeholder="结案前必填"
                hint="来料异常管理——责任归属"
                error={errors.responsibility}
              />

              <div className="field-with-action">
                <TextField
                  label={<ReqLabel autoTag="SCADA采集" autoFilled={autoFilled.report_8d}>8D报告</ReqLabel>}
                  value={form.report_8d}
                  onChange={(e) => updateField("report_8d", e.target.value)}
                  placeholder="8D 报告链接 / 路径，或点击右侧上传附件"
                  hint="支持手填链接或拖拽上传 PDF/PPT/Excel"
                  error={errors.report_8d}
                  clearable
                  required
                />
                <Button
                  variant="secondary"
                  size="sm"
                  className="field-inline-btn smart-action-btn"
                  onClick={() => setShow8DUpload((v) => !v)}
                >
                  {show8DUpload ? "收起" : "上传"}
                </Button>
              </div>

              <DatePicker
                label={<ReqLabel required={form.status === "已结案"} autoTag="SCADA采集" autoFilled={autoFilled.due_date}>截止日期</ReqLabel>}
                optional={form.status !== "已结案"}
                locale="zh-CN"
                value={parseDate(form.due_date)}
                onChange={(d) => updateField("due_date", formatDate(d))}
                placeholder="问题发生阶段选填，结单必填"
                hint="来料异常管理——修改/结单日期"
                error={errors.due_date}
              />
            </div>

            {show8DUpload && (
              <div className="dropzone-inline-wrap">
                <Dropzone
                  accept={[".pdf", ".ppt", ".pptx", ".xls", ".xlsx", ".doc", ".docx", ".png", ".jpg", ".zip"]}
                  maxSize={25 * 1024 * 1024}
                  hint="支持拖拽上传 PDF / PPT / Excel / Word / 图片 / ZIP（单文件 ≤ 25MB），上传后自动回填 8D 报告路径"
                  onUpload={async (file, onProgress) => {
                    const res = await api.upload8DReport(file, onProgress);
                    updateField("report_8d", res.url);
                    toast.push("success", "8D 报告上传成功", `已自动回填：${res.filename}`);
                  }}
                />
              </div>
            )}
          </section>
        )}
        </>
        )}
      </div>
    </Dialog>
  );
}
