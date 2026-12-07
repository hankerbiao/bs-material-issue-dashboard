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
    toast.push("info", "正在下载 26 列标准导入模板");
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) setResult(null);
        onOpenChange(v);
      }}
      title="Excel 批量导入问题单"
      description="支持标准 26 列 .xlsx 模板；问题单号与标题留空时将自动按规范生成"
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
          hint="拖拽或选择 .xlsx 文件（≤ 20MB），首行表头需包含「部件名称」「部件PN」「短期措施」「长期措施」等字段名"
          onUpload={async (file, onProgress) => {
            const res = await api.importIssuesExcel(file, onProgress);
            setResult(res);
            if (res.imported > 0) {
              toast.push("success", `成功导入 ${res.imported} 条问题单`, res.skipped > 0 ? `跳过 ${res.skipped} 条异常行` : undefined);
              onImported();
            } else {
              toast.push("error", "未导入有效记录", res.errors[0] || "请检查模板字段是否完整");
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
