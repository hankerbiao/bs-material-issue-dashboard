import type { Inspection } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { formatBeijingDateTime } from "@/lib/datetime";
import { CopyIcon, EditIcon } from "./Icons";
import { useToast } from "./Toast";

interface InspectionDetailDialogProps {
  record: Inspection | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: (record: Inspection) => void;
  onDuplicate: (record: Inspection) => void;
}

function DetailItem({ label, value, mono }: { label: string; value?: string | number; mono?: boolean }) {
  const display = value === undefined || value === null || String(value).trim() === "" ? "—" : String(value);
  return (
    <div className="detail-item">
      <span className="detail-label">{label}</span>
      <span className={mono ? "detail-value mono" : "detail-value"}>{display}</span>
    </div>
  );
}

export function InspectionDetailDialog({
  record,
  open,
  onOpenChange,
  onEdit,
  onDuplicate,
}: InspectionDetailDialogProps) {
  const toast = useToast();

  if (!record) return null;

  const sampleRate =
    record.incoming_qty > 0
      ? `${((record.sample_qty / record.incoming_qty) * 100).toFixed(1)}%`
      : "—";

  const copyMPN = async () => {
    try {
      await navigator.clipboard.writeText(record.mpn);
      toast.push("success", "已复制原厂料号 MPN", record.mpn);
    } catch {
      toast.push("info", "原厂料号 MPN", record.mpn);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={
        <span className="detail-title-row">
          <span className="mono">#{record.id}</span>
          <span>{record.material_category}</span>
          <Badge tone={record.inspection_result === "Pass" ? "success" : "danger"} dot>
            {record.inspection_result}
          </Badge>
          {record.escalate_mrb === "Y" && (
            <Badge tone={record.mrb_end_time ? "info" : "warning"}>
              {record.mrb_end_time ? "MRB 已结案" : "MRB 进行中"}
            </Badge>
          )}
        </span>
      }
      description={`${record.oxm} · ${record.inspection_location} · ${record.material_supplier} · ${record.mpn}`}
      width={780}
      footer={
        <>
          <Button variant="ghost" icon={<CopyIcon />} onClick={copyMPN}>
            复制 MPN
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              onOpenChange(false);
              onDuplicate(record);
            }}
          >
            复制新建
          </Button>
          <Button
            variant="primary"
            icon={<EditIcon />}
            onClick={() => {
              onOpenChange(false);
              onEdit(record);
            }}
          >
            编辑记录
          </Button>
        </>
      }
    >
      <div className="detail-shell">
        <div className="detail-section">
          <h5>基础检验信息</h5>
          <div className="detail-grid">
            <DetailItem label="OXM" value={record.oxm} />
            <DetailItem label="检验地点" value={record.inspection_location} />
            <DetailItem label="检验时间" value={record.inspection_date} mono />
            <DetailItem label="到货时间" value={record.arrival_date} mono />
          </div>
        </div>

        <Separator />

        <div className="detail-section">
          <h5>物料与数量信息</h5>
          <div className="detail-grid">
            <DetailItem label="物料类别" value={record.material_category} />
            <DetailItem label="物料供应商" value={record.material_supplier} />
            <DetailItem label="原厂料号MPN" value={record.mpn} mono />
            <DetailItem label="物料批号Lot No" value={record.lot_no} mono />
            <DetailItem label="物料D/C" value={record.date_code} mono />
            <DetailItem label="来料数量" value={record.incoming_qty} mono />
            <DetailItem label="抽样数量" value={`${record.sample_qty}（${sampleRate}）`} mono />
          </div>
        </div>

        <Separator />

        <div className="detail-section">
          <h5>检验结果与 MRB 处置</h5>
          <div className="detail-grid">
            <DetailItem label="检验结果" value={record.inspection_result} />
            <DetailItem label="缺陷类型" value={record.defect_type} />
            <DetailItem label="升级MRB（Y/N）" value={record.escalate_mrb} mono />
            <DetailItem label="MRB开始时间" value={record.mrb_start_time} mono />
            <DetailItem label="MRB结束时间" value={record.mrb_end_time} mono />
          </div>
        </div>

        <div className="detail-meta-foot">
          <span>录入人：{record.created_by_name || "—"}</span>
          <span>创建时间：{formatBeijingDateTime(record.created_at)}</span>
          <span>最后更新：{formatBeijingDateTime(record.updated_at)}</span>
        </div>
      </div>
    </Dialog>
  );
}
