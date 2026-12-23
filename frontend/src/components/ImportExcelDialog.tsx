import { useState } from "react";
import { api } from "@/api/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Dropzone } from "@/components/ui/dropzone";
import { DownloadIcon } from "./Icons";
import { useToast } from "./Toast";

interface ImportExcelDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: () => void;
}

export function ImportExcelDialog({ open, onOpenChange, onImported }: ImportExcelDialogProps) {
  const toast = useToast();
  const [result, setResult] = useState<{ imported: number; skipped: number; errors: string[] } | null>(null);

  function downloadTemplate() {
    const a = document.createElement("a");
    a.href = api.getTemplateUrl();
    a.download = "";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    toast.push("info", "正在下载 16 列标准导入模板 (.xlsx)");
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) setResult(null);
        onOpenChange(v);
      }}
      title="Excel 批量导入检验记录"
      description="支持标准 16 列 .xlsx 模板（含下拉校验）；OXM 留空默认「畅快算」，SATA SSD / NVME 自动合并为 SSD"
      size="lg"
      footer={
        <>
          <Button variant="secondary" icon={<DownloadIcon />} onClick={downloadTemplate}>
            下载标准模板 (.xlsx)
          </Button>
          <Button variant="primary" onClick={() => onOpenChange(false)}>
            完成
          </Button>
        </>
      }
    >
      <div className="import-dialog-body">
        <Dropzone
          accept={[".xlsx"]}
          maxSize={20 * 1024 * 1024}
          hint="拖拽或选择 .xlsx 文件（≤ 20MB），首行表头需包含「OXM」「检验地点」「检验时间」「物料类别」「原厂料号MPN」「检验结果」等标准字段"
          onUpload={async (file, onProgress) => {
            const res = await api.importInspectionsExcel(file, onProgress);
            setResult(res);
            if (res.imported > 0) {
              toast.push(
                "success",
                `成功导入 ${res.imported} 条检验记录`,
                res.skipped > 0 ? `跳过 ${res.skipped} 条异常行` : undefined
              );
              onImported();
            } else {
              toast.push("error", "未导入有效记录", res.errors[0] || "请检查模板字段与日期格式是否符合规范");
            }
          }}
        />

        {result && (
          <div className="import-result-box">
            <div className="import-result-badges">
              <Badge tone="success" size="md">成功导入：{result.imported} 条</Badge>
              {result.skipped > 0 && <Badge tone="warning" size="md">跳过：{result.skipped} 条</Badge>}
            </div>
            {result.errors.length > 0 && (
              <ul className="import-error-list">
                {result.errors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
