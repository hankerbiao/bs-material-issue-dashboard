import {
  MATERIAL_ISSUE_FAULT_CODE_LABELS,
  MATERIAL_ISSUE_PROJECT_STAGE_LABELS,
  MATERIAL_ISSUE_RESPONSIBILITY_LABELS,
  MATERIAL_ISSUE_SEVERITY_LABELS,
  MATERIAL_ISSUE_SOURCE_TYPE_LABELS,
  MATERIAL_ISSUE_STATUS_LABELS,
  type MaterialIssue,
} from "@/types/material-issue";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { formatBeijingDateTime } from "@/lib/datetime";
import { CopyIcon, EditIcon } from "./Icons";
import { useToast } from "./Toast";

interface MaterialIssueDetailDialogProps {
  issue: MaterialIssue | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: (issue: MaterialIssue) => void;
  onDuplicate: (issue: MaterialIssue) => void;
}

function fmtDate(val?: string): string {
  if (!val) return "—";
  return val.length >= 10 ? val.slice(0, 10) : val;
}

function DetailItem({ label, value, mono }: { label: string; value?: string | number | boolean; mono?: boolean }) {
  const display =
    value === undefined || value === null || String(value).trim() === "" ? "—" : String(value);
  return (
    <div className="detail-item">
      <span className="detail-label">{label}</span>
      <span className={mono ? "detail-value mono" : "detail-value"}>{display}</span>
    </div>
  );
}

export function MaterialIssueDetailDialog({
  issue,
  open,
  onOpenChange,
  onEdit,
  onDuplicate,
}: MaterialIssueDetailDialogProps) {
  const toast = useToast();
  if (!issue) return null;

  const statusTone =
    issue.status === "closed"
      ? "success"
      : issue.status === "in_progress"
        ? "warning"
        : issue.status === "open"
          ? "info"
          : "neutral";

  const copyIssueNo = async () => {
    try {
      await navigator.clipboard.writeText(issue.issueNo);
      toast.push("success", "已复制问题单号", issue.issueNo);
    } catch {
      toast.push("info", "问题单号", issue.issueNo);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={
        <span className="detail-title-row">
          <span className="mono">{issue.issueNo}</span>
          <Badge tone={statusTone} dot>
            {MATERIAL_ISSUE_STATUS_LABELS[issue.status] || issue.status}
          </Badge>
          <Badge tone="info">{MATERIAL_ISSUE_SEVERITY_LABELS[issue.severity] || issue.severity}</Badge>
          {issue.deliveryImpactFlag && <Badge tone="danger">影响交付</Badge>}
        </span>
      }
      description={issue.title}
      width={840}
      footer={
        <>
          <Button variant="ghost" icon={<CopyIcon />} onClick={copyIssueNo}>
            复制单号
          </Button>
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
            编辑 / 补录
          </Button>
        </>
      }
    >
      <div className="detail-shell">
        <div className="detail-section">
          <h5>1. 问题基本信息</h5>
          <div className="detail-grid">
            <DetailItem label="来源类型" value={MATERIAL_ISSUE_SOURCE_TYPE_LABELS[issue.sourceType] || issue.sourceType} />
            <DetailItem label="严重度" value={MATERIAL_ISSUE_SEVERITY_LABELS[issue.severity] || issue.severity} />
            <DetailItem label="部件名称" value={issue.materialName} />
            <DetailItem label="套餐" value={issue.packageName} />
            <DetailItem
              label="问题定责"
              value={issue.responsibility ? MATERIAL_ISSUE_RESPONSIBILITY_LABELS[issue.responsibility] || issue.responsibility : ""}
            />
            <DetailItem label="是否影响交付" value={issue.deliveryImpactFlag ? "是，影响交付" : "否，不影响交付"} />
            <DetailItem label="问题发生日期" value={fmtDate(issue.issueOccurredAt)} mono />
            <DetailItem label="截止日期" value={fmtDate(issue.dueAt)} mono />
            <DetailItem label="责任人" value={issue.owner} />
          </div>
        </div>

        <Separator />

        <div className="detail-section">
          <h5>2. 部件信息</h5>
          <div className="detail-grid">
            <DetailItem label="部件 PN" value={issue.materialCode} mono />
            <DetailItem label="部件供应商" value={issue.supplierName} />
            <DetailItem label="部件批次" value={issue.batchNo} mono />
            <DetailItem label="原厂 MPN" value={issue.originalMpn} mono />
            <DetailItem label="部件不良率" value={issue.componentFaultRate} mono />
          </div>
        </div>

        <Separator />

        <div className="detail-section">
          <h5>3. 整机信息</h5>
          <div className="detail-grid">
            <DetailItem label="服务器厂商" value={issue.serverVendor} />
            <DetailItem label="项目名称（整机）" value={issue.machineProjectName} />
            <DetailItem label="项目名称" value={issue.projectCode} mono />
            <DetailItem
              label="项目阶段"
              value={issue.projectStage ? MATERIAL_ISSUE_PROJECT_STAGE_LABELS[issue.projectStage] || issue.projectStage : ""}
            />
            <DetailItem label="整机不良率" value={issue.machineFaultRate} mono />
            <DetailItem label="工单号" value={issue.woNo} mono />
            <DetailItem label="服务器 SN" value={issue.serverSn} mono />
            <DetailItem
              label="故障代码"
              value={issue.faultCode ? MATERIAL_ISSUE_FAULT_CODE_LABELS[issue.faultCode] || issue.faultCode : ""}
              mono
            />
            <DetailItem label="FRU" value={issue.fru} mono />
          </div>
        </div>

        <Separator />

        <div className="detail-section">
          <h5>4. 问题分析与改善措施</h5>
          <div className="detail-text-blocks">
            <div className="detail-text-card">
              <span className="detail-label">不良现象</span>
              <p>{issue.symptom || "—"}</p>
            </div>
            <div className="detail-text-card">
              <span className="detail-label">问题根因</span>
              <p>{issue.rootCauseText || "—"}</p>
            </div>
            <div className="detail-text-card">
              <span className="detail-label">短期措施</span>
              <p>{issue.shortTermMeasure || "暂未补录"}</p>
            </div>
            <div className="detail-text-card">
              <span className="detail-label">长期措施</span>
              <p>{issue.longTermMeasure || "暂未补录"}</p>
            </div>
          </div>
        </div>

        <Separator />

        <div className="detail-section">
          <h5>5. 来源单据与 8D 报告附件</h5>
          <div className="detail-grid">
            <DetailItem label="来源单据 ID" value={issue.sourceRefId} mono />
            <DetailItem label="来源单号" value={issue.sourceRefNo} mono />
            <DetailItem label="8D 附件数量" value={`${issue.d8Report?.length ?? 0} 份`} mono />
          </div>
          {issue.d8Report && issue.d8Report.length > 0 && (
            <div className="detail-attachments-list">
              {issue.d8Report.map((att, idx) => {
                const name = String(att.name ?? att.fileName ?? `附件 #${idx + 1}`);
                const url = String(att.url ?? att.fileUrl ?? att.path ?? "");
                return (
                  <div key={idx} className="detail-attachment-row">
                    <span className="detail-attachment-name">{name}</span>
                    {url ? (
                      /^https?:\/\//i.test(url) ? (
                        <a href={url} target="_blank" rel="noreferrer" className="detail-attachment-link mono">
                          {url}
                        </a>
                      ) : (
                        <span className="detail-attachment-path mono">{url}</span>
                      )
                    ) : (
                      <span className="detail-attachment-path">无链接</span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="detail-meta-foot">
          <span>创建人：{issue.createdByName || "—"}</span>
          <span>创建时间：{formatBeijingDateTime(issue.createdAt)}</span>
          <span>最后更新：{formatBeijingDateTime(issue.updatedAt)}</span>
        </div>
      </div>
    </Dialog>
  );
}
