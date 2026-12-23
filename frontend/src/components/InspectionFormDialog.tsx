import { useEffect, useMemo, useState } from "react";
import { api } from "@/api/client";
import {
  DEFAULT_OXM,
  DEFECT_TYPE_OPTIONS,
  FORM_BUSINESS_RULES,
  MATERIAL_CATEGORY_OPTIONS,
  createEmptyInspection,
  formatNowMRBTime,
  type EscalateMRB,
  type Inspection,
  type InspectionResult,
} from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog } from "@/components/ui/dialog";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { TextField } from "@/components/ui/text-field";
import { InfoIcon } from "./Icons";
import { useToast } from "./Toast";

interface InspectionFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingRecord: Inspection | null;
  duplicateFrom?: Inspection | null;
  onSaved: () => void;
}

const DATE_CODE_RE = /^\d{2}(0[1-9]|1[0-2])$/;
const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;
const MRB_TIME_RE = /^\d{4}-\d{2}-\d{2}-\d{2}:\d{2}$/;

function parseDate(str: string): Date | null {
  if (!YMD_RE.test(str)) return null;
  const parts = str.split("-").map(Number);
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function formatDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function isValidMRBTime(val: string): boolean {
  if (!MRB_TIME_RE.test(val)) return false;
  const [y, m, d, hm] = [
    Number(val.slice(0, 4)),
    Number(val.slice(5, 7)),
    Number(val.slice(8, 10)),
    val.slice(11),
  ];
  const [hh, mm] = hm.split(":").map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31 || hh > 23 || mm > 59) return false;
  const dt = new Date(y, m - 1, d, hh, mm);
  return (
    dt.getFullYear() === y &&
    dt.getMonth() === m - 1 &&
    dt.getDate() === d &&
    dt.getHours() === hh &&
    dt.getMinutes() === mm
  );
}

/** Normalize pasted/typed MRB time (e.g. "2026-12-11 14:30" or "2026/12/11T14:30") to "YYYY-MM-DD-HH:MM" */
function normalizeMRBTimeInput(raw: string): string {
  const s = raw.trim().replace(/\//g, "-").replace(/[ T]+/, "-");
  const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})-(\d{1,2}):(\d{1,2})/);
  if (!m) return raw.trim();
  const pad = (n: string) => n.padStart(2, "0");
  return `${m[1]}-${pad(m[2])}-${pad(m[3])}-${pad(m[4])}:${pad(m[5])}`;
}

function toDatetimeLocalValue(mrbTime: string): string {
  if (!MRB_TIME_RE.test(mrbTime)) return "";
  return `${mrbTime.slice(0, 10)}T${mrbTime.slice(11, 16)}`;
}

function fromDatetimeLocalValue(dtLocal: string): string {
  if (!dtLocal || dtLocal.length < 16) return "";
  return `${dtLocal.slice(0, 10)}-${dtLocal.slice(11, 16)}`;
}

function ReqLabel({ children, required = true }: { children: string; required?: boolean }) {
  return (
    <span className="req-label">
      <span>{children}</span>
      {required && (
        <span className="req-star" aria-hidden="true">
          *
        </span>
      )}
    </span>
  );
}

function ToneDot({ tone }: { tone: "danger" | "warning" | "info" | "success" }) {
  return <span className={`tone-dot tone-dot--${tone}`} aria-hidden="true" />;
}

export function InspectionFormDialog({
  open,
  onOpenChange,
  editingRecord,
  duplicateFrom,
  onSaved,
}: InspectionFormDialogProps) {
  const toast = useToast();
  const [form, setForm] = useState<Inspection>(() => createEmptyInspection());
  const [incomingInput, setIncomingInput] = useState("");
  const [sampleInput, setSampleInput] = useState("");
  const [errors, setErrors] = useState<Partial<Record<keyof Inspection, string>>>({});
  const [saving, setSaving] = useState(false);

  const isEdit = Boolean(editingRecord?.id);
  const isFail = form.inspection_result === "Fail";
  const isMRB = isFail && form.escalate_mrb === "Y";

  useEffect(() => {
    if (!open) return;
    setErrors({});
    if (editingRecord) {
      setForm({ ...editingRecord });
      setIncomingInput(editingRecord.incoming_qty > 0 ? String(editingRecord.incoming_qty) : "");
      setSampleInput(editingRecord.sample_qty > 0 ? String(editingRecord.sample_qty) : "");
    } else if (duplicateFrom) {
      const cloned: Inspection = {
        ...duplicateFrom,
        id: undefined,
        created_by: undefined,
        created_by_name: undefined,
        created_at: undefined,
        updated_at: undefined,
      };
      setForm(cloned);
      setIncomingInput(cloned.incoming_qty > 0 ? String(cloned.incoming_qty) : "");
      setSampleInput(cloned.sample_qty > 0 ? String(cloned.sample_qty) : "");
    } else {
      const empty = createEmptyInspection();
      setForm(empty);
      setIncomingInput("");
      setSampleInput("");
    }
  }, [open, editingRecord, duplicateFrom]);

  function updateField<K extends keyof Inspection>(key: K, val: Inspection[K]) {
    setForm((prev) => ({ ...prev, [key]: val }));
    if (errors[key]) {
      setErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  }

  function handleResultChange(next: InspectionResult) {
    if (next === "Pass") {
      setForm((prev) => ({
        ...prev,
        inspection_result: "Pass",
        defect_type: "",
        escalate_mrb: "N",
        mrb_start_time: "",
        mrb_end_time: "",
      }));
      setErrors((prev) => ({
        ...prev,
        inspection_result: undefined,
        defect_type: undefined,
        escalate_mrb: undefined,
        mrb_start_time: undefined,
        mrb_end_time: undefined,
      }));
    } else {
      setForm((prev) => ({
        ...prev,
        inspection_result: "Fail",
      }));
      setErrors((prev) => ({ ...prev, inspection_result: undefined }));
    }
  }

  function handleMRBChange(next: EscalateMRB) {
    if (next === "N") {
      setForm((prev) => ({
        ...prev,
        escalate_mrb: "N",
        mrb_start_time: "",
        mrb_end_time: "",
      }));
      setErrors((prev) => ({
        ...prev,
        escalate_mrb: undefined,
        mrb_start_time: undefined,
        mrb_end_time: undefined,
      }));
    } else {
      setForm((prev) => ({
        ...prev,
        escalate_mrb: "Y",
        mrb_start_time: prev.mrb_start_time || formatNowMRBTime(),
      }));
      setErrors((prev) => ({ ...prev, escalate_mrb: undefined }));
    }
  }

  const requiredStats = useMemo(() => {
    const checks: boolean[] = [
      Boolean(form.oxm.trim()),
      Boolean(form.inspection_location.trim()),
      YMD_RE.test(form.inspection_date),
      Boolean(form.material_category.trim()),
      Boolean(form.material_supplier.trim()),
      Boolean(form.mpn.trim()),
      /^\d+$/.test(incomingInput.trim()) && Number(incomingInput) > 0,
      /^\d+$/.test(sampleInput.trim()) && Number(sampleInput) > 0,
      YMD_RE.test(form.arrival_date),
      form.inspection_result === "Pass" || form.inspection_result === "Fail",
    ];
    if (isFail) {
      checks.push(Boolean(form.defect_type.trim()));
      if (isMRB) {
        checks.push(isValidMRBTime(form.mrb_start_time));
      }
    }
    const filled = checks.filter(Boolean).length;
    return { filled, total: checks.length };
  }, [form, incomingInput, sampleInput, isFail, isMRB]);

  function validate(): Inspection | null {
    const next: Partial<Record<keyof Inspection, string>> = {};

    const oxm = form.oxm.trim() || DEFAULT_OXM;
    const location = form.inspection_location.trim();
    const inspDate = form.inspection_date.trim();
    const category = form.material_category.trim();
    const supplier = form.material_supplier.trim();
    const mpn = form.mpn.trim();
    const lotNo = form.lot_no.trim();
    const dateCode = form.date_code.trim();
    const arrivalDate = form.arrival_date.trim();
    const defectType = isFail ? form.defect_type.trim() : "";
    const escalateMRB: EscalateMRB = isFail ? form.escalate_mrb : "N";
    const mrbStart = isMRB ? normalizeMRBTimeInput(form.mrb_start_time) : "";
    const mrbEnd = isMRB ? normalizeMRBTimeInput(form.mrb_end_time) : "";

    if (!location) next.inspection_location = "请填写工厂所在地";
    if (!YMD_RE.test(inspDate)) next.inspection_date = "请按 YYYY-MM-DD 选择检验时间";
    if (!category) next.material_category = "请选择物料类别";
    if (!supplier) next.material_supplier = "请填写物料供应商";
    if (!mpn) next.mpn = "请填写原厂料号 MPN";
    if (dateCode && !DATE_CODE_RE.test(dateCode)) {
      next.date_code = "格式须为 YYMM（4位数字，月份 01~12），没有请留空";
    }

    const incomingQty = /^\d+$/.test(incomingInput.trim()) ? Number(incomingInput.trim()) : 0;
    const sampleQty = /^\d+$/.test(sampleInput.trim()) ? Number(sampleInput.trim()) : 0;
    if (incomingQty <= 0) next.incoming_qty = "请填写大于 0 的整数";
    if (sampleQty <= 0) next.sample_qty = "请填写大于 0 的整数";
    else if (incomingQty > 0 && sampleQty > incomingQty) {
      next.sample_qty = "抽样数量不能大于来料数量";
    }

    if (!YMD_RE.test(arrivalDate)) next.arrival_date = "请按 YYYY-MM-DD 选择到货时间";

    if (isFail) {
      if (!defectType) next.defect_type = "检验结果为 Fail 时必须选择缺陷类型";
      if (isMRB) {
        if (!isValidMRBTime(mrbStart)) {
          next.mrb_start_time = "请按 YYYY-MM-DD-HH:MM 填写 MRB 开始时间";
        }
        if (mrbEnd) {
          if (!isValidMRBTime(mrbEnd)) {
            next.mrb_end_time = "格式须为 YYYY-MM-DD-HH:MM";
          } else if (isValidMRBTime(mrbStart) && mrbEnd < mrbStart) {
            next.mrb_end_time = "MRB 结束时间不能早于开始时间";
          }
        }
      }
    }

    setErrors(next);
    const errCount = Object.keys(next).length;
    if (errCount > 0) {
      toast.push("error", `尚有 ${errCount} 项字段需修正`, "请检查标红提示的录入项");
      return null;
    }

    return {
      ...form,
      oxm,
      inspection_location: location,
      inspection_date: inspDate,
      material_category: category,
      material_supplier: supplier,
      mpn,
      lot_no: lotNo,
      date_code: dateCode,
      incoming_qty: incomingQty,
      sample_qty: sampleQty,
      arrival_date: arrivalDate,
      defect_type: defectType,
      escalate_mrb: escalateMRB,
      mrb_start_time: mrbStart,
      mrb_end_time: mrbEnd,
    };
  }

  async function handleSave() {
    const payload = validate();
    if (!payload) return;
    setSaving(true);
    try {
      if (isEdit && editingRecord?.id) {
        await api.updateInspection(editingRecord.id, payload);
        toast.push("success", "检验记录已更新", `${payload.material_category} · ${payload.mpn}`);
      } else {
        await api.createInspection(payload);
        toast.push("success", "检验记录已录入", `${payload.material_category} · ${payload.mpn}`);
      }
      onSaved();
      onOpenChange(false);
    } catch (err) {
      toast.push("error", "保存失败", err instanceof Error ? err.message : "请稍后重试");
    } finally {
      setSaving(false);
    }
  }

  const pct = Math.round((requiredStats.filled / Math.max(1, requiredStats.total)) * 100);

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={
        <div className="form-dialog-title-row">
          <span>
            {isEdit
              ? `编辑来料检验记录 · #${editingRecord?.id}`
              : duplicateFrom
                ? "复制并新建来料检验记录"
                : "新建来料检验记录"}
          </span>
          <Badge tone={isFail ? "danger" : "success"} dot>
            {form.inspection_result}
          </Badge>
        </div>
      }
      description="按标准 16 列来料检验规范录入；检验结果为 Fail 时需填缺陷类型，升级 MRB 时需记录 MRB 时间"
      width={880}
      closeOnBackdrop={false}
      footer={
        <div className="form-dialog-footer">
          <div className="form-progress-pill">
            <span className="progress-label">
              必填进度 <strong>{requiredStats.filled}/{requiredStats.total}</strong>
            </span>
            <span className="progress-bar">
              <span
                className="progress-fill"
                style={{ width: `${pct}%` }}
                data-complete={pct === 100 || undefined}
              />
            </span>
          </div>
          <div className="form-footer-actions">
            <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={saving}>
              取消
            </Button>
            <Button variant="primary" loading={saving} onClick={handleSave}>
              {isEdit ? "保存修改" : "提交录入"}
            </Button>
          </div>
        </div>
      }
    >
      <div className="issue-form-shell">
        <div className="iqc-rules-banner" role="note">
          <InfoIcon size={15} />
          <div className="iqc-rules-list">
            {FORM_BUSINESS_RULES.map((rule, idx) => (
              <span key={idx}>
                {idx + 1}. {rule}
              </span>
            ))}
          </div>
        </div>

        {/* 区块 1：基础检验信息 */}
        <section className="form-block form-block--blue">
          <div className="form-block-head">
            <div className="form-block-title-wrap">
              <span className="section-num section-num--blue">1</span>
              <div>
                <h4>基础检验信息</h4>
                <p>OXM 默认畅快算，检验地点填工厂所在地，日期按 YYYY-MM-DD 格式</p>
              </div>
            </div>
          </div>

          <div className="form-grid-4">
            <TextField
              label={<ReqLabel>OXM</ReqLabel>}
              value={form.oxm}
              onChange={(e) => updateField("oxm", e.target.value)}
              placeholder={DEFAULT_OXM}
              hint="默认：畅快算"
              error={errors.oxm}
              clearable
              required
            />
            <TextField
              label={<ReqLabel>检验地点</ReqLabel>}
              value={form.inspection_location}
              onChange={(e) => updateField("inspection_location", e.target.value)}
              placeholder="填工厂所在地（如 深圳、苏州）"
              hint="填工厂所在地"
              error={errors.inspection_location}
              clearable
              required
            />
            <DatePicker
              label={<ReqLabel>检验时间</ReqLabel>}
              locale="zh-CN"
              value={parseDate(form.inspection_date)}
              onChange={(d) => updateField("inspection_date", formatDate(d))}
              placeholder="YYYY-MM-DD"
              hint="格式：YYYY-MM-DD"
              error={errors.inspection_date}
            />
            <DatePicker
              label={<ReqLabel>到货时间</ReqLabel>}
              locale="zh-CN"
              value={parseDate(form.arrival_date)}
              onChange={(d) => updateField("arrival_date", formatDate(d))}
              placeholder="YYYY-MM-DD"
              hint="格式：YYYY-MM-DD"
              error={errors.arrival_date}
            />
          </div>
        </section>

        {/* 区块 2：物料与数量信息 */}
        <section className="form-block form-block--purple">
          <div className="form-block-head">
            <div className="form-block-title-wrap">
              <span className="section-num section-num--purple">2</span>
              <div>
                <h4>物料与数量信息</h4>
                <p>物料类别（34项）、供应商、MPN、批次/D/C 与来料抽样数量</p>
              </div>
            </div>
          </div>

          <div className="form-grid-3">
            <div className="segmented-field">
              <label className="custom-field-label">
                <ReqLabel>物料类别</ReqLabel>
              </label>
              <Combobox
                multiple={false}
                emptyText="无匹配物料类别"
                options={MATERIAL_CATEGORY_OPTIONS}
                value={form.material_category ? [form.material_category] : []}
                onChange={([val]) => updateField("material_category", val ?? "")}
                placeholder="搜索或选择物料类别"
              />
              {errors.material_category ? (
                <span className="field-err-txt">{errors.material_category}</span>
              ) : (
                <span className="field-hint-txt">SATA SSD 和 NVME 统一合并为 SSD</span>
              )}
            </div>

            <TextField
              label={<ReqLabel>物料供应商</ReqLabel>}
              value={form.material_supplier}
              onChange={(e) => updateField("material_supplier", e.target.value)}
              placeholder="如 Samsung、Kioxia、立讯等"
              error={errors.material_supplier}
              clearable
              required
            />

            <TextField
              label={<ReqLabel>原厂料号MPN</ReqLabel>}
              value={form.mpn}
              onChange={(e) => updateField("mpn", e.target.value)}
              placeholder="输入原厂制造商料号 MPN"
              error={errors.mpn}
              clearable
              required
            />
          </div>

          <div className="form-grid-4">
            <TextField
              label="物料批号Lot No"
              optional
              value={form.lot_no}
              onChange={(e) => updateField("lot_no", e.target.value)}
              placeholder="可选，没有留空"
              hint="可选，没有留空"
              clearable
            />

            <TextField
              label="物料D/C"
              optional
              value={form.date_code}
              onChange={(e) => updateField("date_code", e.target.value.replace(/\D/g, "").slice(0, 4))}
              placeholder="YYMM（如 2612）"
              hint="D/C 格式按 YYMM，没有留空"
              error={errors.date_code}
              clearable
            />

            <TextField
              label={<ReqLabel>来料数量</ReqLabel>}
              type="number"
              min={1}
              step={1}
              value={incomingInput}
              onChange={(e) => {
                setIncomingInput(e.target.value);
                if (errors.incoming_qty) setErrors((p) => ({ ...p, incoming_qty: undefined }));
              }}
              placeholder="如 200"
              error={errors.incoming_qty}
              required
            />

            <TextField
              label={<ReqLabel>抽样数量</ReqLabel>}
              type="number"
              min={1}
              step={1}
              value={sampleInput}
              onChange={(e) => {
                setSampleInput(e.target.value);
                if (errors.sample_qty) setErrors((p) => ({ ...p, sample_qty: undefined }));
              }}
              placeholder="如 20"
              hint={
                Number(incomingInput) > 0 && Number(sampleInput) > 0 && Number(sampleInput) <= Number(incomingInput)
                  ? `抽检比例 ${((Number(sampleInput) / Number(incomingInput)) * 100).toFixed(1)}%`
                  : "须 ≤ 来料数量"
              }
              error={errors.sample_qty}
              required
            />
          </div>
        </section>

        {/* 区块 3：检验结果与 MRB 处置 */}
        <section className="form-block form-block--emerald">
          <div className="form-block-head">
            <div className="form-block-title-wrap">
              <span className="section-num section-num--emerald">3</span>
              <div>
                <h4>检验结果与 MRB 处置</h4>
                <p>FW 版本不一致不计入缺陷，随线升级；升级 MRB 时记录起止时间</p>
              </div>
            </div>
          </div>

          <div className="form-grid-3">
            <div className="segmented-field">
              <label className="custom-field-label">
                <ReqLabel>检验结果</ReqLabel>
              </label>
              <SegmentedControl
                size="sm"
                fullWidth
                value={form.inspection_result}
                onChange={(v) => handleResultChange(v as InspectionResult)}
                options={[
                  { value: "Pass", label: "Pass", icon: <ToneDot tone="success" /> },
                  { value: "Fail", label: "Fail", icon: <ToneDot tone="danger" /> },
                ]}
              />
              <span className="field-hint-txt">FW 版本不一致不计入缺陷，随线升级</span>
            </div>

            <Select
              label={<ReqLabel required={isFail}>缺陷类型</ReqLabel>}
              optional={!isFail}
              disabled={!isFail}
              options={DEFECT_TYPE_OPTIONS}
              value={form.defect_type || null}
              onChange={(v) => updateField("defect_type", v)}
              placeholder={isFail ? "请选择缺陷类型（10项）" : "Pass 无需填写"}
              error={errors.defect_type}
            />

            <div className="segmented-field">
              <label className="custom-field-label">
                <ReqLabel>升级MRB（Y/N）</ReqLabel>
              </label>
              <SegmentedControl
                size="sm"
                fullWidth
                disabled={!isFail}
                value={form.escalate_mrb}
                onChange={(v) => handleMRBChange(v as EscalateMRB)}
                options={[
                  { value: "N", label: "N（否）", icon: <ToneDot tone="info" /> },
                  { value: "Y", label: "Y（是）", icon: <ToneDot tone="warning" /> },
                ]}
              />
              <span className="field-hint-txt">
                {isFail ? "Fail 时选择是否升级至 MRB 评审" : "仅检验结果为 Fail 时可升级 MRB"}
              </span>
            </div>
          </div>

          {isMRB && (
            <div className="form-grid-2 mrb-time-grid">
              <div className="mrb-time-field">
                <div className="field-with-action">
                  <TextField
                    label={<ReqLabel>MRB开始时间</ReqLabel>}
                    value={form.mrb_start_time}
                    onChange={(e) => updateField("mrb_start_time", e.target.value)}
                    onBlur={() => {
                      if (form.mrb_start_time.trim()) {
                        updateField("mrb_start_time", normalizeMRBTimeInput(form.mrb_start_time));
                      }
                    }}
                    placeholder="YYYY-MM-DD-HH:MM"
                    hint="SQE 通知物料质量时间（格式 YYYY-MM-DD-HH:MM）"
                    error={errors.mrb_start_time}
                    clearable
                    required
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    className="field-inline-btn"
                    onClick={() => updateField("mrb_start_time", formatNowMRBTime())}
                  >
                    当前时间
                  </Button>
                </div>
                <label className="mrb-native-picker">
                  <span>日期时间快速选择：</span>
                  <input
                    type="datetime-local"
                    value={toDatetimeLocalValue(form.mrb_start_time)}
                    onChange={(e) => {
                      const v = fromDatetimeLocalValue(e.target.value);
                      if (v) updateField("mrb_start_time", v);
                    }}
                  />
                </label>
              </div>

              <div className="mrb-time-field">
                <div className="field-with-action">
                  <TextField
                    label="MRB结束时间"
                    optional
                    value={form.mrb_end_time}
                    onChange={(e) => updateField("mrb_end_time", e.target.value)}
                    onBlur={() => {
                      if (form.mrb_end_time.trim()) {
                        updateField("mrb_end_time", normalizeMRBTimeInput(form.mrb_end_time));
                      }
                    }}
                    placeholder="YYYY-MM-DD-HH:MM（未闭环可留空）"
                    hint="收到物料质量处置结论时间（格式 YYYY-MM-DD-HH:MM）"
                    error={errors.mrb_end_time}
                    clearable
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    className="field-inline-btn"
                    onClick={() => updateField("mrb_end_time", formatNowMRBTime())}
                  >
                    当前时间
                  </Button>
                </div>
                <label className="mrb-native-picker">
                  <span>日期时间快速选择：</span>
                  <input
                    type="datetime-local"
                    value={toDatetimeLocalValue(form.mrb_end_time)}
                    onChange={(e) => {
                      const v = fromDatetimeLocalValue(e.target.value);
                      updateField("mrb_end_time", v);
                    }}
                  />
                </label>
              </div>
            </div>
          )}
        </section>
      </div>
    </Dialog>
  );
}
