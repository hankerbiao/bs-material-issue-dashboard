import { useEffect, useState } from "react";
import { api } from "@/api/client";
import { PUSH_STATUS_LABELS, type Issue, type PushBatchItem, type PushStatus } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { CopyIcon, EditIcon, SendIcon } from "./Icons";
import { useToast } from "./Toast";

interface IssueDetailDialogProps {
  issue: Issue | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: (issue: Issue) => void;
  onDuplicate: (issue: Issue) => void;
  onPush?: (issue: Issue) => void;
}

function pushTone(st?: PushStatus): "neutral" | "success" | "warning" | "danger" {
  if (st === "pushed") return "success";
  if (st === "outdated") return "warning";
  if (st === "failed") return "danger";
  return "neutral";
}

function severityTone(sev: string): "danger" | "warning" | "info" | "neutral" {
  if (sev === "严重") return "danger";
  if (sev === "主要") return "warning";
  if (sev === "次要") return "info";
  return "neutral";
}

function impactTone(v: string): "danger" | "warning" | "success" | "neutral" {
  if (v === "是") return "danger";
  if (v === "待评估") return "warning";
  if (v === "否") return "success";
  return "neutral";
}

function DetailItem({ label, value, mono }: { label: string; value?: string; mono?: boolean }) {
  return (
    <div className="detail-item">
      <span className="detail-label">{label}</span>
      <span className={mono ? "detail-value mono" : "detail-value"}>{value?.trim() || "—"}</span>
    </div>
  );
}

export function IssueDetailDialog({
  issue,
  open,
  onOpenChange,
  onEdit,
  onDuplicate,
  onPush,
}: IssueDetailDialogProps) {
  const toast = useToast();
  const [pushHistory, setPushHistory] = useState<PushBatchItem[]>([]);

  useEffect(() => {
    if (!open || !issue?.id) {
      setPushHistory([]);
      return;
    }
    api
      .listIssuePushHistory(issue.id)
      .then((res) => setPushHistory(res.items))
      .catch(() => setPushHistory([]));
  }, [open, issue?.id]);

  if (!issue) return null;

  const copyNo = async () => {
    try {
      await navigator.clipboard.writeText(issue.issue_no);
      toast.push("success", "已复制问题单号", issue.issue_no);
    } catch {
      toast.push("info", "问题单号", issue.issue_no);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={
        <span className="detail-title-row">
          <span className="mono">{issue.issue_no}</span>
          <Badge tone={severityTone(issue.severity)} dot>{issue.severity}</Badge>
          <Badge tone={issue.status === "已结案" ? "success" : "info"}>{issue.status}</Badge>
          <Badge tone={impactTone(issue.impact_delivery)}>
            交付影响：{issue.impact_delivery}
          </Badge>
          <Badge tone={pushTone(issue.push_status)}>
            {PUSH_STATUS_LABELS[issue.push_status ?? "unpushed"]}
          </Badge>
        </span>
      }
      description={issue.title}
      width={820}
      footer={
        <>
          <Button variant="ghost" icon={<CopyIcon />} onClick={copyNo}>
            复制单号
          </Button>
          {onPush && (
            <Button
              variant="secondary"
              icon={<SendIcon size={14} />}
              onClick={() => {
                onOpenChange(false);
                onPush(issue);
              }}
            >
              推送此单据
            </Button>
          )}
          <Button
            variant="secondary"
            onClick={() => {
              onOpenChange(false);
              onDuplicate(issue);
            }}
          >
            复制新建
          </Button>
          <Button
            variant="primary"
            icon={<EditIcon />}
            onClick={() => {
              onOpenChange(false);
              onEdit(issue);
            }}
          >
            编辑问题单
          </Button>
        </>
      }
    >
      <div className="detail-shell">
        <div className="detail-section">
          <h5>基础与部件信息</h5>
          <div className="detail-grid">
            <DetailItem label="发生日期" value={issue.occurred_date} mono />
            <DetailItem label="问题来源" value={issue.source} />
            <DetailItem label="部件名称" value={issue.component_name} />
            <DetailItem label="部件供应商" value={issue.component_supplier} />
            <DetailItem label="部件PN" value={issue.component_pn} mono />
            <DetailItem label="原厂MPN" value={issue.original_mpn} mono />
            <DetailItem label="不良现象" value={issue.defect_symptom} />
            <DetailItem label="部件不良率" value={issue.component_defect_rate} mono />
            <DetailItem label="部件批次" value={issue.component_batch} mono />
          </div>
        </div>

        <Separator />

        <div className="detail-section">
          <h5>服务器与项目关联</h5>
          <div className="detail-grid">
            <DetailItem label="服务器厂商" value={issue.server_vendor} />
            <DetailItem label="项目名称" value={issue.project_name} />
            <DetailItem label="套餐" value={issue.package_name} mono />
            <DetailItem label="整机不良率" value={issue.system_defect_rate} mono />
            <DetailItem label="工单号" value={issue.work_order_no} mono />
            <DetailItem label="服务器SN" value={issue.server_sn} mono />
            <DetailItem label="故障代码" value={issue.fault_code} mono />
            <DetailItem label="问题定责" value={issue.responsibility} />
            <DetailItem label="截止日期" value={issue.due_date} mono />
          </div>
        </div>

        <Separator />

        <div className="detail-section">
          <h5>根因、措施与 8D 报告</h5>
          <div className="detail-text-blocks">
            <div className="detail-text-card">
              <span className="detail-label">问题根因</span>
              <p>{issue.root_cause || "暂未填写"}</p>
            </div>
            <div className="detail-text-card">
              <span className="detail-label">短期措施</span>
              <p>{issue.short_term_action}</p>
            </div>
            <div className="detail-text-card">
              <span className="detail-label">长期措施</span>
              <p>{issue.long_term_action}</p>
            </div>
            <div className="detail-text-card">
              <span className="detail-label">8D报告路径</span>
              {issue.report_8d.startsWith("/api/uploads/") || /^https?:\/\//i.test(issue.report_8d) ? (
                <p className="mono break-all">
                  <a href={issue.report_8d} target="_blank" rel="noreferrer" className="issue-no-link">
                    {issue.report_8d}
                  </a>
                </p>
              ) : (
                <p className="mono break-all">{issue.report_8d}</p>
              )}
            </div>
          </div>
        </div>

        <div className="detail-meta-foot">
          <span>录入人：{issue.created_by_name || "—"}</span>
          <span>创建时间：{issue.created_at || "—"}</span>
          <span>最后更新：{issue.updated_at || "—"}</span>
        </div>
        {pushHistory.length > 0 && (
          <>
            <Separator />
            <div className="detail-section">
              <h5>第三方推送历史（最近 {pushHistory.length} 次）</h5>
              <div className="detail-push-history">
                {pushHistory.map((h) => (
                  <div key={h.id} className="detail-push-row">
                    <Badge tone={h.status === "success" ? "success" : "danger"} size="sm">
                      {h.status === "success" ? "成功" : "失败"}
                    </Badge>
                    <span className="detail-push-target">{h.target_name || "第三方目标"}</span>
                    <span className="mono detail-push-time">{h.created_at}</span>
                    {h.external_id && <span className="mono detail-push-ext">外部ID: {h.external_id}</span>}
                    {h.error_message && <span className="detail-push-err">{h.error_message}</span>}
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
