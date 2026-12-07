import { useCallback, useEffect, useState } from "react";
import { api } from "@/api/client";
import type { PushBatch, PushTarget, PushTestResult, User } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { AlertDialog, Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Pagination } from "@/components/ui/pagination";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { TextField } from "@/components/ui/text-field";
import {
  AlertIcon,
  BookOpenIcon,
  CheckCircleIcon,
  CopyIcon,
  EditIcon,
  EyeIcon,
  HistoryIcon,
  PlugIcon,
  PlusIcon,
  RefreshIcon,
  SendIcon,
  TrashIcon,
} from "@/components/Icons";
import { PushDataDialog } from "@/components/PushDataDialog";
import { useToast } from "@/components/Toast";

interface PushCenterPageProps {
  currentUser: User;
  onNavigate?: (tab: "dashboard" | "push" | "docs") => void;
}

interface TargetFormState {
  name: string;
  url: string;
  signing_secret: string;
  auth_token: string;
  public_base_url: string;
  timeout_sec: string;
  enabled: boolean;
  is_default: boolean;
  description: string;
}

const EMPTY_TARGET: TargetFormState = {
  name: "",
  url: "",
  signing_secret: "",
  auth_token: "",
  public_base_url: "",
  timeout_sec: "15",
  enabled: true,
  is_default: false,
  description: "",
};

function modeLabel(mode: string) {
  if (mode === "retry") return "失败重试";
  if (mode === "test") return "连通测试";
  return "手动推送";
}

function prettyJSON(raw?: string) {
  if (!raw) return "（空）";
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

export function PushCenterPage({ currentUser, onNavigate }: PushCenterPageProps) {
  const toast = useToast();
  const isAdmin = currentUser.role === "admin";

  const [subTab, setSubTab] = useState<"logs" | "targets">("logs");

  // Logs state
  const [logs, setLogs] = useState<PushBatch[]>([]);
  const [logsTotal, setLogsTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [detailLog, setDetailLog] = useState<PushBatch | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [retryingId, setRetryingId] = useState<number | null>(null);

  // Targets state
  const [targets, setTargets] = useState<PushTarget[]>([]);
  const [loadingTargets, setLoadingTargets] = useState(true);
  const [targetDialogOpen, setTargetDialogOpen] = useState(false);
  const [editingTarget, setEditingTarget] = useState<PushTarget | null>(null);
  const [targetForm, setTargetForm] = useState<TargetFormState>(EMPTY_TARGET);
  const [savingTarget, setSavingTarget] = useState(false);
  const [deletingTarget, setDeletingTarget] = useState<PushTarget | null>(null);
  const [testingId, setTestingId] = useState<number | null>(null);
  const [testResult, setTestResult] = useState<{ target: PushTarget; result: PushTestResult } | null>(null);

  // Quick Push Dialog
  const [pushDialogOpen, setPushDialogOpen] = useState(false);

  const loadLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const res = await api.listPushLogs({ page, page_size: pageSize });
      setLogs(res.items);
      setLogsTotal(res.total);
    } catch (err) {
      toast.push("error", "加载推送记录失败", err instanceof Error ? err.message : undefined);
    } finally {
      setLoadingLogs(false);
    }
  }, [page, pageSize, toast]);

  const loadTargets = useCallback(async () => {
    setLoadingTargets(true);
    try {
      const res = await api.listPushTargets();
      setTargets(res.items);
    } catch (err) {
      toast.push("error", "加载推送目标失败", err instanceof Error ? err.message : undefined);
    } finally {
      setLoadingTargets(false);
    }
  }, [toast]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  useEffect(() => {
    loadTargets();
  }, [loadTargets]);

  async function openLogDetail(id: number) {
    setLoadingDetail(true);
    try {
      const full = await api.getPushLog(id);
      setDetailLog(full);
    } catch (err) {
      toast.push("error", "加载推送详情失败", err instanceof Error ? err.message : undefined);
    } finally {
      setLoadingDetail(false);
    }
  }

  async function handleRetry(id: number) {
    setRetryingId(id);
    try {
      const res = await api.retryPushLog(id);
      if (res.failed_count === 0) {
        toast.push("success", `重试成功（${res.success_count} 条）`);
      } else {
        toast.push("info", `重试完成：成功 ${res.success_count} / 失败 ${res.failed_count}`);
      }
      loadLogs();
    } catch (err) {
      toast.push("error", "重试失败", err instanceof Error ? err.message : undefined);
    } finally {
      setRetryingId(null);
    }
  }

  function openCreateTarget() {
    setEditingTarget(null);
    setTargetForm(EMPTY_TARGET);
    setTargetDialogOpen(true);
  }

  function openEditTarget(t: PushTarget) {
    setEditingTarget(t);
    setTargetForm({
      name: t.name,
      url: t.url,
      signing_secret: t.signing_secret,
      auth_token: t.auth_token,
      public_base_url: t.public_base_url,
      timeout_sec: String(t.timeout_sec || 15),
      enabled: t.enabled,
      is_default: t.is_default,
      description: t.description,
    });
    setTargetDialogOpen(true);
  }

  async function saveTarget() {
    if (!targetForm.name.trim() || !targetForm.url.trim()) {
      toast.push("error", "请填写目标名称和推送 URL");
      return;
    }
    setSavingTarget(true);
    try {
      const payload = {
        name: targetForm.name.trim(),
        url: targetForm.url.trim(),
        signing_secret: targetForm.signing_secret.trim(),
        auth_token: targetForm.auth_token.trim(),
        public_base_url: targetForm.public_base_url.trim(),
        timeout_sec: Math.max(5, Math.min(60, Number(targetForm.timeout_sec) || 15)),
        enabled: targetForm.enabled,
        is_default: targetForm.is_default,
        description: targetForm.description.trim(),
      };
      if (editingTarget) {
        await api.updatePushTarget(editingTarget.id, payload);
        toast.push("success", "推送目标已更新");
      } else {
        await api.createPushTarget(payload);
        toast.push("success", "推送目标已创建", "若未填写签名密钥，系统已自动生成");
      }
      setTargetDialogOpen(false);
      loadTargets();
    } catch (err) {
      toast.push("error", "保存目标失败", err instanceof Error ? err.message : undefined);
    } finally {
      setSavingTarget(false);
    }
  }

  async function confirmDeleteTarget() {
    if (!deletingTarget) return;
    try {
      await api.deletePushTarget(deletingTarget.id);
      toast.push("success", "已删除推送目标", deletingTarget.name);
      setDeletingTarget(null);
      loadTargets();
    } catch (err) {
      toast.push("error", "删除失败", err instanceof Error ? err.message : undefined);
    }
  }

  async function handleTestTarget(t: PushTarget) {
    setTestingId(t.id);
    try {
      const res = await api.testPushTarget(t.id);
      setTestResult({ target: t, result: res });
      if (res.ok) {
        toast.push("success", `连通性测试通过 (${res.duration_ms}ms)`, t.name);
      } else {
        toast.push("error", "连通性测试未通过", res.error_message);
      }
      loadLogs();
    } catch (err) {
      toast.push("error", "测试请求失败", err instanceof Error ? err.message : undefined);
    } finally {
      setTestingId(null);
    }
  }

  async function copyVal(label: string, val: string) {
    try {
      await navigator.clipboard.writeText(val);
      toast.push("success", `已复制${label}`);
    } catch {
      toast.push("info", label, val);
    }
  }

  return (
    <div className="page-container page-container--compact anim-fade-up">
      <header className="page-header page-header--compact">
        <div className="header-left-cluster">
          <SegmentedControl
            size="sm"
            value={subTab}
            onChange={(v) => setSubTab(v as "logs" | "targets")}
            options={[
              { value: "logs", label: `推送记录 (${logsTotal})` },
              { value: "targets", label: `第三方目标配置 (${targets.length})` },
            ]}
          />
        </div>

        <div className="page-actions">
          <Button
            variant="ghost"
            size="sm"
            icon={<BookOpenIcon size={14} />}
            onClick={() => onNavigate?.("docs")}
          >
            接入文档
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={<RefreshIcon size={14} />}
            onClick={() => {
              loadLogs();
              loadTargets();
            }}
          >
            刷新
          </Button>
          {subTab === "targets" && isAdmin ? (
            <Button variant="primary" size="sm" icon={<PlusIcon />} onClick={openCreateTarget}>
              新增推送目标
            </Button>
          ) : (
            <Button
              variant="primary"
              size="sm"
              icon={<SendIcon size={14} />}
              onClick={() => setPushDialogOpen(true)}
            >
              发起推送
            </Button>
          )}
        </div>
      </header>

      {subTab === "logs" ? (
        <Card className="table-card table-card--fill">
          <CardContent className="table-card-body">
            {loadingLogs ? (
              <div className="push-inline-loading" style={{ padding: "48px 0" }}>
                <Spinner size={20} /> 正在加载推送记录...
              </div>
            ) : logs.length === 0 ? (
              <EmptyState
                bare
                tall
                title="暂无第三方推送记录"
                text="在「问题单看板」勾选单据或点击「发起推送」，即可将表单数据主动推送至第三方系统"
                action={
                  <Button
                    variant="primary"
                    size="sm"
                    icon={<SendIcon size={14} />}
                    onClick={() => setPushDialogOpen(true)}
                  >
                    立即发起推送
                  </Button>
                }
              />
            ) : (
              <>
                <div className="push-logs-table-wrap">
                  <table className="push-table">
                    <thead>
                      <tr>
                        <th>推送时间</th>
                        <th>流水号 (Delivery ID)</th>
                        <th>目标系统</th>
                        <th>类型</th>
                        <th>推送结果</th>
                        <th>HTTP / 耗时</th>
                        <th>操作人</th>
                        <th style={{ textAlign: "right" }}>操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {logs.map((log) => {
                        const isTest = log.event === "issue.test_ping";
                        const allOk = log.failed_count === 0;
                        return (
                          <tr key={log.id}>
                            <td className="mono">{log.created_at}</td>
                            <td className="mono push-delivery-cell">{log.delivery_id}</td>
                            <td>
                              <div className="push-target-cell">
                                <strong>{log.target_name || "—"}</strong>
                                <span className="mono">{log.target_url}</span>
                              </div>
                            </td>
                            <td>
                              <Badge tone={isTest ? "neutral" : log.mode === "retry" ? "warning" : "info"} size="sm">
                                {modeLabel(log.mode)}
                              </Badge>
                            </td>
                            <td>
                              {isTest ? (
                                <Badge tone={allOk ? "success" : "danger"} size="sm">
                                  {allOk ? "Ping 通过" : "Ping 失败"}
                                </Badge>
                              ) : (
                                <div className="push-count-cell">
                                  <Badge
                                    tone={allOk ? "success" : log.success_count > 0 ? "warning" : "danger"}
                                    size="sm"
                                  >
                                    成功 {log.success_count} / 共 {log.total_count}
                                  </Badge>
                                  {log.error_message && (
                                    <span className="push-err-snippet" title={log.error_message}>
                                      {log.error_message}
                                    </span>
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="mono">
                              {log.http_status > 0 ? `HTTP ${log.http_status}` : "连接失败"} · {log.duration_ms}ms
                            </td>
                            <td>{log.pushed_by_name || "—"}</td>
                            <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                              <div className="push-row-actions">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  icon={<EyeIcon size={14} />}
                                  onClick={() => openLogDetail(log.id)}
                                >
                                  详情
                                </Button>
                                {!isTest && log.failed_count > 0 && (
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    icon={<HistoryIcon size={14} />}
                                    loading={retryingId === log.id}
                                    onClick={() => handleRetry(log.id)}
                                  >
                                    重试失败 ({log.failed_count})
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {logsTotal > 0 && (
                  <div className="table-pagination">
                    <span className="pagination-meta">共 {logsTotal} 条推送批次记录</span>
                    <Pagination
                      page={page}
                      onPageChange={setPage}
                      total={logsTotal}
                      pageSize={pageSize}
                      pageSizes={[15, 20, 50]}
                      onPageSizeChange={(next) => {
                        setPageSize(next);
                        setPage(1);
                      }}
                    />
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="push-targets-pane">
          {loadingTargets ? (
            <div className="push-inline-loading" style={{ padding: "48px 0" }}>
              <Spinner size={20} /> 正在加载推送目标...
            </div>
          ) : targets.length === 0 ? (
            <Card>
              <CardContent style={{ padding: "40px 24px" }}>
                <EmptyState
                  bare
                  title="尚未配置第三方推送目标"
                  text={
                    isAdmin
                      ? "点击「新增推送目标」，录入第三方服务的接收 URL 与签名密钥即可开始联调推送"
                      : "请联系系统管理员在「推送中心」添加第三方接收服务配置"
                  }
                  action={
                    isAdmin ? (
                      <Button variant="primary" size="sm" icon={<PlusIcon />} onClick={openCreateTarget}>
                        新增推送目标
                      </Button>
                    ) : undefined
                  }
                />
              </CardContent>
            </Card>
          ) : (
            <div className="push-target-grid">
              {targets.map((t) => (
                <Card key={t.id} className="push-target-card">
                  <CardContent className="push-target-card-body">
                    <div className="push-target-card-head">
                      <div className="push-target-title-row">
                        <PlugIcon size={16} />
                        <strong>{t.name}</strong>
                        {t.is_default && <Badge tone="purple" size="sm">默认目标</Badge>}
                        <Badge tone={t.enabled ? "success" : "neutral"} size="sm">
                          {t.enabled ? "已启用" : "已停用"}
                        </Badge>
                      </div>
                      {isAdmin && (
                        <div className="push-row-actions">
                          <Button
                            variant="secondary"
                            size="sm"
                            loading={testingId === t.id}
                            onClick={() => handleTestTarget(t)}
                          >
                            测试连通性
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            icon={<EditIcon size={14} />}
                            onClick={() => openEditTarget(t)}
                          >
                            编辑
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            icon={<TrashIcon size={14} />}
                            onClick={() => setDeletingTarget(t)}
                          />
                        </div>
                      )}
                    </div>

                    {t.description && <p className="push-target-desc">{t.description}</p>}

                    <div className="push-target-meta-grid">
                      <div className="push-meta-item">
                        <span>接收 URL</span>
                        <code className="mono">{t.url}</code>
                      </div>
                      <div className="push-meta-item">
                        <span>签名密钥 (HMAC-SHA256)</span>
                        <div className="push-secret-row">
                          <code className="mono">
                            {isAdmin ? (t.signing_secret || "未设置") : "••••••••"}
                          </code>
                          {isAdmin && t.signing_secret && (
                            <button
                              type="button"
                              className="push-copy-mini"
                              onClick={() => copyVal("签名密钥", t.signing_secret)}
                            >
                              <CopyIcon size={12} /> 复制
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="push-meta-item">
                        <span>超时 / 附加鉴权</span>
                        <span className="mono">
                          {t.timeout_sec}s · {t.auth_token ? "已配置 Bearer Token" : "仅 HMAC 签名"}
                        </span>
                      </div>
                      {t.public_base_url && (
                        <div className="push-meta-item">
                          <span>8D 附件外链基址</span>
                          <code className="mono">{t.public_base_url}</code>
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Push Batch Detail Dialog */}
      <Dialog
        open={Boolean(detailLog) || loadingDetail}
        onOpenChange={(v) => {
          if (!v) setDetailLog(null);
        }}
        title={detailLog ? `推送详情 · ${detailLog.delivery_id}` : "加载中..."}
        description={detailLog ? `${detailLog.target_name} (${detailLog.target_url})` : undefined}
        width={880}
      >
        {loadingDetail ? (
          <div className="push-inline-loading" style={{ padding: "32px 0" }}>
            <Spinner size={18} /> 正在加载推送快照...
          </div>
        ) : detailLog ? (
          <div className="push-detail-shell">
            <div className="push-detail-summary">
              <Badge tone={detailLog.failed_count === 0 ? "success" : "danger"}>
                {detailLog.event === "issue.test_ping"
                  ? detailLog.failed_count === 0
                    ? "Ping 通过"
                    : "Ping 失败"
                  : `成功 ${detailLog.success_count} / 失败 ${detailLog.failed_count}`}
              </Badge>
              <span className="mono">HTTP {detailLog.http_status || "ERR"}</span>
              <span className="mono">{detailLog.duration_ms}ms</span>
              <span>操作人：{detailLog.pushed_by_name}</span>
              <span className="mono">{detailLog.created_at}</span>
            </div>

            {detailLog.error_message && (
              <div className="push-result-banner" data-tone="danger">
                <AlertIcon size={16} />
                <span>{detailLog.error_message}</span>
              </div>
            )}

            {detailLog.items && detailLog.items.length > 0 && (
              <div className="push-detail-section">
                <h5>单据回执明细（{detailLog.items.length} 条）</h5>
                <div className="push-detail-items-list">
                  {detailLog.items.map((it) => (
                    <div key={it.id} className="detail-push-row">
                      <Badge tone={it.status === "success" ? "success" : "danger"} size="sm">
                        {it.status === "success" ? "成功" : "失败"}
                      </Badge>
                      <span className="mono">{it.issue_no}</span>
                      {it.external_id && <span className="mono detail-push-ext">外部ID: {it.external_id}</span>}
                      {it.error_message && <span className="detail-push-err">{it.error_message}</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="push-detail-section">
              <div className="push-detail-code-head">
                <h5>请求报文快照 (Request Body)</h5>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<CopyIcon size={13} />}
                  onClick={() => copyVal("请求报文", prettyJSON(detailLog.request_body))}
                >
                  复制
                </Button>
              </div>
              <pre className="code-block">{prettyJSON(detailLog.request_body)}</pre>
            </div>

            <div className="push-detail-section">
              <div className="push-detail-code-head">
                <h5>第三方响应 (Response Body)</h5>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<CopyIcon size={13} />}
                  onClick={() => copyVal("响应报文", prettyJSON(detailLog.response_body))}
                >
                  复制
                </Button>
              </div>
              <pre className="code-block">{prettyJSON(detailLog.response_body)}</pre>
            </div>
          </div>
        ) : null}
      </Dialog>

      {/* Target Create/Edit Dialog */}
      <Dialog
        open={targetDialogOpen}
        onOpenChange={setTargetDialogOpen}
        title={editingTarget ? "编辑第三方推送目标" : "新增第三方推送目标"}
        description="配置第三方服务接收 Webhook 的地址、签名密钥与超时参数"
        width={620}
        footer={
          <>
            <Button variant="secondary" onClick={() => setTargetDialogOpen(false)}>
              取消
            </Button>
            <Button variant="primary" loading={savingTarget} onClick={saveTarget}>
              保存配置
            </Button>
          </>
        }
      >
        <div className="push-target-form">
          <TextField
            label="目标名称 *"
            placeholder="例如：第三方质量中台（生产环境）"
            value={targetForm.name}
            onChange={(e) => setTargetForm((p) => ({ ...p, name: e.target.value }))}
          />
          <TextField
            label="第三方接收 URL *"
            placeholder="https://third-party.example.com/api/v1/bs-issues/receive"
            value={targetForm.url}
            onChange={(e) => setTargetForm((p) => ({ ...p, url: e.target.value }))}
          />
          <TextField
            label="HMAC-SHA256 签名密钥 (Signing Secret)"
            placeholder="留空保存时自动生成随机密钥（建议分发给第三方用于验签）"
            value={targetForm.signing_secret}
            onChange={(e) => setTargetForm((p) => ({ ...p, signing_secret: e.target.value }))}
          />
          <TextField
            label="可选 Bearer Token（附加在 Authorization 请求头）"
            placeholder="若第三方网关需要额外 Token 鉴权可填写，否则留空"
            value={targetForm.auth_token}
            onChange={(e) => setTargetForm((p) => ({ ...p, auth_token: e.target.value }))}
          />
          <div className="push-form-row-2">
            <TextField
              label="8D 附件外链基址（可选）"
              placeholder="如 http://10.x.x.x:8080"
              value={targetForm.public_base_url}
              onChange={(e) => setTargetForm((p) => ({ ...p, public_base_url: e.target.value }))}
            />
            <TextField
              label="请求超时（秒，5~60）"
              type="number"
              value={targetForm.timeout_sec}
              onChange={(e) => setTargetForm((p) => ({ ...p, timeout_sec: e.target.value }))}
            />
          </div>
          <TextField
            label="备注说明"
            placeholder="记录对接人、环境用途或特殊约定"
            value={targetForm.description}
            onChange={(e) => setTargetForm((p) => ({ ...p, description: e.target.value }))}
          />
          <div className="push-form-switches">
            <label className="push-switch-item">
              <Switch
                checked={targetForm.enabled}
                onChange={(e) => setTargetForm((p) => ({ ...p, enabled: e.target.checked }))}
              />
              <span>启用该目标</span>
            </label>
            <label className="push-switch-item">
              <Switch
                checked={targetForm.is_default}
                onChange={(e) => setTargetForm((p) => ({ ...p, is_default: e.target.checked }))}
              />
              <span>设为默认推送目标</span>
            </label>
          </div>
        </div>
      </Dialog>

      {/* Test Ping Result Dialog */}
      <Dialog
        open={Boolean(testResult)}
        onOpenChange={(v) => {
          if (!v) setTestResult(null);
        }}
        title={testResult ? `连通性测试结果 · ${testResult.target.name}` : ""}
        width={760}
      >
        {testResult && (
          <div className="push-detail-shell">
            <div
              className="push-result-banner"
              data-tone={testResult.result.ok ? "success" : "danger"}
            >
              {testResult.result.ok ? <CheckCircleIcon size={18} /> : <AlertIcon size={18} />}
              <div className="push-result-text">
                <strong>
                  {testResult.result.ok
                    ? `测试通过 · HTTP ${testResult.result.http_status} (${testResult.result.duration_ms}ms)`
                    : `测试失败 · ${testResult.result.error_message || `HTTP ${testResult.result.http_status}`}`}
                </strong>
                <span className="mono">Delivery-Id: {testResult.result.delivery_id}</span>
              </div>
            </div>

            <div className="push-detail-section">
              <h5>发送的请求头 (Headers)</h5>
              <pre className="code-block">
                {JSON.stringify(testResult.result.request_headers, null, 2)}
              </pre>
            </div>
            <div className="push-detail-section">
              <h5>发送的测试报文 (Request Body)</h5>
              <pre className="code-block">{prettyJSON(testResult.result.request_body)}</pre>
            </div>
            <div className="push-detail-section">
              <h5>第三方返回内容 (Response Body)</h5>
              <pre className="code-block">{prettyJSON(testResult.result.response_body)}</pre>
            </div>
          </div>
        )}
      </Dialog>

      {/* Delete Target Alert */}
      <AlertDialog
        open={Boolean(deletingTarget)}
        onOpenChange={(v) => {
          if (!v) setDeletingTarget(null);
        }}
        title="确认删除该推送目标？"
        description={`删除「${deletingTarget?.name}」后，历史推送记录仍会保留，但无法再向该地址发起新推送。`}
        confirmLabel="确认删除"
        cancelLabel="取消"
        danger
        onConfirm={confirmDeleteTarget}
      />

      <PushDataDialog
        open={pushDialogOpen}
        onOpenChange={setPushDialogOpen}
        onPushed={loadLogs}
        onNavigate={onNavigate}
      />
    </div>
  );
}
