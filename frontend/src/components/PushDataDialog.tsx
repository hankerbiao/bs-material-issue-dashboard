import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/api/client";
import {
  ALL_PUSH_FIELD_KEYS,
  PUSH_FIELD_GROUPS,
  PUSH_STATUS_LABELS,
  type Issue,
  type PushExecuteResult,
  type PushPreviewMode,
  type PushStatus,
  type PushTarget,
} from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { TextField } from "@/components/ui/text-field";
import {
  AlertIcon,
  BookOpenIcon,
  CheckCircleIcon,
  CodeIcon,
  PlugIcon,
  SearchIcon,
  SendIcon,
} from "./Icons";
import { useToast } from "./Toast";

const STORAGE_FIELDS_KEY = "bs_push_selected_fields_v1";

export interface ActiveDashboardFilters {
  q?: string;
  source?: string;
  severity?: string;
  impact_delivery?: string;
  status?: string;
  push_status?: string;
  date_from?: string;
  date_to?: string;
}

interface PushDataDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialSelectedIds?: number[];
  initialMode?: PushPreviewMode;
  activeFilters?: ActiveDashboardFilters;
  onPushed?: () => void;
  onNavigate?: (tab: "dashboard" | "push" | "docs") => void;
}

function pushStatusTone(st?: PushStatus): "neutral" | "success" | "warning" | "danger" {
  if (st === "pushed") return "success";
  if (st === "outdated") return "warning";
  if (st === "failed") return "danger";
  return "neutral";
}

export function PushDataDialog({
  open,
  onOpenChange,
  initialSelectedIds = [],
  initialMode,
  activeFilters,
  onPushed,
  onNavigate,
}: PushDataDialogProps) {
  const toast = useToast();

  const [targets, setTargets] = useState<PushTarget[]>([]);
  const [targetId, setTargetId] = useState<string>("");
  const [loadingTargets, setLoadingTargets] = useState(false);

  const [mode, setMode] = useState<PushPreviewMode>("pending");
  const [previewItems, setPreviewItems] = useState<Issue[]>([]);
  const [previewTotal, setPreviewTotal] = useState(0);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [checkedIds, setCheckedIds] = useState<number[]>([]);
  const [listSearch, setListSearch] = useState("");

  const [selectedFields, setSelectedFields] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_FIELDS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.includes("issue_no") ? parsed : ["issue_no", ...parsed];
        }
      }
    } catch {
      // ignore
    }
    return ALL_PUSH_FIELD_KEYS;
  });
  const [fieldsExpanded, setFieldsExpanded] = useState(false);
  const [payloadPreviewOpen, setPayloadPreviewOpen] = useState(false);

  const [pushing, setPushing] = useState(false);
  const [lastResult, setLastResult] = useState<PushExecuteResult | null>(null);

  // Persist field selection
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_FIELDS_KEY, JSON.stringify(selectedFields));
    } catch {
      // ignore
    }
  }, [selectedFields]);

  // Load targets & decide initial mode when dialog opens
  useEffect(() => {
    if (!open) return;
    setLastResult(null);
    setListSearch("");
    setPayloadPreviewOpen(false);

    const nextMode: PushPreviewMode =
      initialMode ?? (initialSelectedIds.length > 0 ? "selected" : "pending");
    setMode(nextMode);

    setLoadingTargets(true);
    api
      .listPushTargets()
      .then((res) => {
        const enabled = res.items.filter((t) => t.enabled);
        setTargets(enabled);
        if (enabled.length > 0) {
          const def = enabled.find((t) => t.is_default) ?? enabled[0];
          setTargetId(String(def.id));
        } else {
          setTargetId("");
        }
      })
      .catch((err) => {
        toast.push("error", "加载推送目标失败", err instanceof Error ? err.message : undefined);
      })
      .finally(() => setLoadingTargets(false));
  }, [open, initialMode, initialSelectedIds.length, toast]);

  const loadPreview = useCallback(async () => {
    if (!open) return;
    setLoadingPreview(true);
    try {
      const res = await api.previewPush({
        mode,
        selected_ids: mode === "selected" ? initialSelectedIds : undefined,
        filters: mode === "filtered" ? activeFilters : undefined,
      });
      setPreviewItems(res.items);
      setPreviewTotal(res.total);
      setCheckedIds(res.items.map((it) => it.id!).filter(Boolean));
    } catch (err) {
      toast.push("error", "加载待推送单据失败", err instanceof Error ? err.message : undefined);
      setPreviewItems([]);
      setPreviewTotal(0);
      setCheckedIds([]);
    } finally {
      setLoadingPreview(false);
    }
  }, [open, mode, initialSelectedIds, activeFilters, toast]);

  useEffect(() => {
    loadPreview();
  }, [loadPreview]);

  const filteredPreviewItems = useMemo(() => {
    const kw = listSearch.trim().toLowerCase();
    if (!kw) return previewItems;
    return previewItems.filter(
      (it) =>
        it.issue_no.toLowerCase().includes(kw) ||
        it.title.toLowerCase().includes(kw) ||
        it.component_name.toLowerCase().includes(kw)
    );
  }, [previewItems, listSearch]);

  const checkedSet = useMemo(() => new Set(checkedIds), [checkedIds]);

  const currentTarget = useMemo(
    () => targets.find((t) => String(t.id) === targetId) ?? null,
    [targets, targetId]
  );

  const fieldPreset = useMemo(() => {
    if (selectedFields.length === ALL_PUSH_FIELD_KEYS.length) return "all";
    return "custom";
  }, [selectedFields]);

  function applyFieldPreset(preset: "all" | "custom") {
    if (preset === "all") {
      setSelectedFields(ALL_PUSH_FIELD_KEYS);
      setFieldsExpanded(false);
    } else {
      setFieldsExpanded(true);
    }
  }

  function toggleField(key: string) {
    if (key === "issue_no") return;
    setSelectedFields((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  }

  function toggleGroup(groupKeys: string[]) {
    const editable = groupKeys.filter((k) => k !== "issue_no");
    const allChecked = editable.every((k) => selectedFields.includes(k));
    if (allChecked) {
      setSelectedFields((prev) => prev.filter((k) => !editable.includes(k)));
    } else {
      setSelectedFields((prev) => Array.from(new Set([...prev, ...editable])));
    }
  }

  function toggleItem(id: number) {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  const samplePayloadJson = useMemo(() => {
    const first = previewItems.find((it) => it.id && checkedSet.has(it.id)) ?? previewItems[0];
    const itemObj: Record<string, unknown> = first
      ? { issue_no: first.issue_no, updated_at: first.updated_at || "2026-12-07 11:20:00" }
      : { issue_no: "BDMI20261207001", updated_at: "2026-12-07 11:20:00" };

    for (const k of selectedFields) {
      if (first) {
        itemObj[k] = (first as unknown as Record<string, unknown>)[k] ?? "";
      } else {
        itemObj[k] = `<${k}>`;
      }
    }

    return JSON.stringify(
      {
        schema_version: "1.0",
        delivery_id: "dlv_20261207_preview",
        event: "issue.batch_push",
        mode: "manual",
        pushed_at: new Date().toISOString(),
        selected_fields: selectedFields,
        total_count: checkedIds.length,
        items: [itemObj],
      },
      null,
      2
    );
  }, [previewItems, checkedSet, selectedFields, checkedIds.length]);

  async function handleExecutePush() {
    if (!currentTarget) {
      toast.push("error", "请先配置并选择第三方推送目标");
      return;
    }
    if (checkedIds.length === 0) {
      toast.push("error", "请至少选择一条问题单");
      return;
    }
    setPushing(true);
    setLastResult(null);
    try {
      const res = await api.executePush({
        target_id: currentTarget.id,
        issue_ids: checkedIds,
        selected_fields: selectedFields,
        mode: mode === "failed" ? "retry" : "manual",
      });
      setLastResult(res);
      if (res.failed_count === 0) {
        toast.push(
          "success",
          `推送成功（${res.success_count} 条）`,
          `已推送至 ${currentTarget.name}`
        );
      } else if (res.success_count > 0) {
        toast.push(
          "info",
          `部分推送成功（成功 ${res.success_count} / 失败 ${res.failed_count}）`,
          "可在「推送中心」查看失败原因并一键重试"
        );
      } else {
        const firstErr = res.batches[0]?.error_message || "第三方接口未接受请求";
        toast.push("error", `推送失败（${res.failed_count} 条）`, firstErr);
      }
      onPushed?.();
      loadPreview();
    } catch (err) {
      toast.push("error", "发起推送失败", err instanceof Error ? err.message : undefined);
    } finally {
      setPushing(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="推送问题单至第三方系统"
      description="主动推送模式（Webhook POST + HMAC-SHA256 签名），支持跨分页快选与按需选字段"
      width={900}
      footer={
        <>
          <Button
            variant="ghost"
            size="sm"
            icon={<BookOpenIcon size={14} />}
            onClick={() => {
              onOpenChange(false);
              onNavigate?.("docs");
            }}
          >
            查看接入文档
          </Button>
          <div style={{ flex: 1 }} />
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={pushing}>
            关闭
          </Button>
          <Button
            variant="primary"
            icon={<SendIcon size={14} />}
            loading={pushing}
            disabled={!currentTarget || checkedIds.length === 0}
            onClick={handleExecutePush}
          >
            {checkedIds.length > 0 ? `确认推送 (${checkedIds.length} 条)` : "确认推送"}
          </Button>
        </>
      }
    >
      <div className="push-dialog-body">
        {/* 1. Target Selection */}
        <section className="push-section">
          <div className="push-section-head">
            <span className="push-step-badge">1</span>
            <strong>选择第三方接收目标</strong>
            {currentTarget && (
              <span className="push-target-url mono">{currentTarget.url}</span>
            )}
          </div>

          {loadingTargets ? (
            <div className="push-inline-loading">
              <Spinner size={16} /> 正在加载推送目标...
            </div>
          ) : targets.length === 0 ? (
            <div className="push-empty-target">
              <AlertIcon size={16} />
              <div>
                <strong>尚未配置可用的第三方推送目标</strong>
                <p>请先前往「推送中心」添加第三方接收 URL 与签名密钥后再发起推送。</p>
              </div>
              {onNavigate && (
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<PlugIcon size={14} />}
                  onClick={() => {
                    onOpenChange(false);
                    onNavigate("push");
                  }}
                >
                  去配置目标
                </Button>
              )}
            </div>
          ) : (
            <Select
              value={targetId}
              onChange={(val) => setTargetId(val)}
              options={targets.map((t) => ({
                value: String(t.id),
                label: t.is_default ? `${t.name}（默认）` : t.name,
                description: t.url,
              }))}
            />
          )}
        </section>

        {/* 2. Data Scope Selection */}
        <section className="push-section">
          <div className="push-section-head">
            <span className="push-step-badge">2</span>
            <strong>高效选择推送数据</strong>
            <span className="push-section-meta">
              已选 <strong>{checkedIds.length}</strong> / 匹配 {previewTotal} 条
              {previewTotal > 500 ? "（单次上限 500 条）" : ""}
            </span>
          </div>

          <div className="push-mode-grid">
            <button
              type="button"
              className="push-mode-card"
              data-active={mode === "pending" || undefined}
              onClick={() => setMode("pending")}
            >
              <strong>全部待推送</strong>
              <span>未推送 + 有更新 + 失败单据，跨分页一键增量同步</span>
            </button>
            <button
              type="button"
              className="push-mode-card"
              data-active={mode === "selected" || undefined}
              disabled={initialSelectedIds.length === 0}
              onClick={() => setMode("selected")}
            >
              <strong>表格已勾选 ({initialSelectedIds.length})</strong>
              <span>推送刚才在看板列表中手动勾选的单据</span>
            </button>
            <button
              type="button"
              className="push-mode-card"
              data-active={mode === "filtered" || undefined}
              onClick={() => setMode("filtered")}
            >
              <strong>当前筛选全部</strong>
              <span>按当前看板搜索/日期/来源/严重度筛选结果跨页推送</span>
            </button>
            <button
              type="button"
              className="push-mode-card"
              data-active={mode === "failed" || undefined}
              onClick={() => setMode("failed")}
            >
              <strong>仅推送失败</strong>
              <span>一键选中上次推送失败的单据进行补推重试</span>
            </button>
          </div>

          <div className="push-list-box">
            <div className="push-list-toolbar">
              <TextField
                size="sm"
                prefix={<SearchIcon size={14} />}
                placeholder="在当前清单中搜索单号、标题或部件..."
                value={listSearch}
                onChange={(e) => setListSearch(e.target.value)}
                clearable
              />
              <div className="push-list-toolbar-actions">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setCheckedIds(previewItems.map((it) => it.id!).filter(Boolean))
                  }
                  disabled={previewItems.length === 0}
                >
                  全选
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setCheckedIds([])}
                  disabled={checkedIds.length === 0}
                >
                  清空
                </Button>
              </div>
            </div>

            {loadingPreview ? (
              <div className="push-inline-loading">
                <Spinner size={16} /> 正在匹配符合条件的问题单...
              </div>
            ) : filteredPreviewItems.length === 0 ? (
              <div className="push-list-empty">
                当前模式下没有匹配的问题单
              </div>
            ) : (
              <div className="push-list-scroll">
                {filteredPreviewItems.map((it) => {
                  const id = it.id!;
                  const isChecked = checkedSet.has(id);
                  const st = it.push_status ?? "unpushed";
                  return (
                    <label
                      key={id}
                      className="push-list-row"
                      data-checked={isChecked || undefined}
                    >
                      <Checkbox
                        checked={isChecked}
                        onChange={() => toggleItem(id)}
                      />
                      <span className="push-list-no mono">{it.issue_no}</span>
                      <span className="push-list-title" title={it.title}>
                        {it.title}
                      </span>
                      <Badge tone={pushStatusTone(st)} size="sm">
                        {PUSH_STATUS_LABELS[st]}
                      </Badge>
                      <Badge tone={it.status === "已结案" ? "success" : "info"} size="sm">
                        {it.status}
                      </Badge>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* 3. Field Selection */}
        <section className="push-section">
          <div className="push-section-head">
            <span className="push-step-badge">3</span>
            <strong>选择推送字段</strong>
            <span className="push-section-meta">
              已选 <strong>{selectedFields.length}</strong> / {ALL_PUSH_FIELD_KEYS.length} 个字段（记住上次选择）
            </span>
          </div>

          <div className="push-preset-row">
            <Button
              variant={fieldPreset === "all" && !fieldsExpanded ? "primary" : "secondary"}
              size="sm"
              onClick={() => applyFieldPreset("all")}
            >
              全量推送
            </Button>
            <Button
              variant={fieldsExpanded || fieldPreset === "custom" ? "primary" : "secondary"}
              size="sm"
              onClick={() => setFieldsExpanded((v) => !v)}
            >
              {fieldsExpanded ? "收起自定义勾选字段" : "自定义勾选字段"}
            </Button>
            <div style={{ flex: 1 }} />
            <Button
              variant="ghost"
              size="sm"
              icon={<CodeIcon size={14} />}
              onClick={() => setPayloadPreviewOpen((v) => !v)}
            >
              {payloadPreviewOpen ? "隐藏报文预览" : "预览 JSON 报文"}
            </Button>
          </div>

          {fieldsExpanded && (
            <div className="push-field-groups">
              {PUSH_FIELD_GROUPS.map((group) => {
                const groupKeys = group.fields.map((f) => f.key);
                const checkedCount = groupKeys.filter((k) => selectedFields.includes(k)).length;
                return (
                  <div key={group.id} className="push-field-group">
                    <div className="push-field-group-head">
                      <strong>
                        {group.label} ({checkedCount}/{group.fields.length})
                      </strong>
                      <button
                        type="button"
                        className="push-group-toggle"
                        onClick={() => toggleGroup(groupKeys)}
                      >
                        {checkedCount === group.fields.length ? "取消本组" : "全选本组"}
                      </button>
                    </div>
                    <div className="push-field-chips">
                      {group.fields.map((f) => {
                        const checked = selectedFields.includes(f.key);
                        return (
                          <label
                            key={f.key}
                            className="push-field-chip"
                            data-checked={checked || undefined}
                            data-locked={f.locked || undefined}
                            title={f.desc || f.key}
                          >
                            <Checkbox
                              checked={checked}
                              disabled={f.locked}
                              onChange={() => toggleField(f.key)}
                            />
                            <span>{f.label}</span>
                            {f.locked && <Badge tone="info" size="sm">主键</Badge>}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {payloadPreviewOpen && (
            <div className="push-payload-preview">
              <div className="push-payload-preview-head">
                <span>即将发送的 JSON 报文预览（仅展示第 1 条样例，实际按每批最多 100 条分批推送）</span>
              </div>
              <pre className="code-block">{samplePayloadJson}</pre>
            </div>
          )}
        </section>

        {/* Push Result Banner */}
        {lastResult && (
          <div
            className="push-result-banner"
            data-tone={lastResult.failed_count === 0 ? "success" : lastResult.success_count > 0 ? "warning" : "danger"}
          >
            {lastResult.failed_count === 0 ? <CheckCircleIcon size={18} /> : <AlertIcon size={18} />}
            <div className="push-result-text">
              <strong>
                推送完成：成功 {lastResult.success_count} 条，失败 {lastResult.failed_count} 条
                （共 {lastResult.batches.length} 个批次）
              </strong>
              <span>
                流水号：{lastResult.batches.map((b) => b.delivery_id).join("、")}
                {lastResult.batches[0]?.error_message ? ` · ${lastResult.batches[0].error_message}` : ""}
              </span>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}
