import { useState, type FormEvent } from "react";
import { api } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { TextField } from "@/components/ui/text-field";
import { useToast } from "./Toast";

interface ChangePasswordDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ChangePasswordDialog({ open, onOpenChange }: ChangePasswordDialogProps) {
  const toast = useToast();
  const [oldPw, setOldPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setOldPw("");
    setNewPw("");
    setConfirmPw("");
    setError(null);
  };

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (newPw.length < 6) {
      setError("新密码至少 6 位");
      return;
    }
    if (newPw !== confirmPw) {
      setError("两次输入的新密码不一致");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await api.changePassword(oldPw, newPw);
      toast.push("success", "密码已更新", "下次登录请使用新密码");
      reset();
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "修改失败");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) reset();
        onOpenChange(v);
      }}
      title="修改登录密码"
      description="请先输入当前密码以验证身份"
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            variant="primary"
            loading={loading}
            disabled={!oldPw || !newPw || !confirmPw}
            onClick={(e) => handleSubmit(e as unknown as FormEvent)}
          >
            确认修改
          </Button>
        </>
      }
    >
      <form className="modal-form" onSubmit={handleSubmit}>
        <TextField
          label="当前密码"
          type="password"
          value={oldPw}
          onChange={(e) => setOldPw(e.target.value)}
          placeholder="请输入原密码"
          required
        />
        <TextField
          label="新密码"
          type="password"
          value={newPw}
          onChange={(e) => setNewPw(e.target.value)}
          placeholder="至少 6 位字符"
          required
        />
        <TextField
          label="确认新密码"
          type="password"
          value={confirmPw}
          onChange={(e) => setConfirmPw(e.target.value)}
          placeholder="再次输入新密码"
          error={confirmPw && confirmPw !== newPw ? "两次密码不一致" : null}
          required
        />
        {error && <p className="inline-error">{error}</p>}
      </form>
    </Dialog>
  );
}
