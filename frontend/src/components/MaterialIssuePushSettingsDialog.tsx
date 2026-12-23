import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { TextField } from "@/components/ui/text-field";
import type { MaterialIssuePushSettings, UpdateMaterialIssuePushSettings } from "@/types/material-issue-push";

type Props = {
  open: boolean;
  settings: MaterialIssuePushSettings | null;
  loadingSettings?: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (settings: UpdateMaterialIssuePushSettings) => Promise<void>;
};

export function MaterialIssuePushSettingsDialog({
  open,
  settings,
  loadingSettings = false,
  onOpenChange,
  onSave,
}: Props) {
  const [dailyEnabled, setDailyEnabled] = useState(false);
  const [dailyTime, setDailyTime] = useState("18:00");
  const [endpointUrl, setEndpointUrl] = useState("");
  const [bearerToken, setBearerToken] = useState("");
  const [clearToken, setClearToken] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !settings) return;
    setDailyEnabled(settings.dailyEnabled);
    setDailyTime(settings.dailyTime || "18:00");
    setEndpointUrl(settings.endpointUrl);
    setBearerToken("");
    setClearToken(false);
  }, [open, settings]);

  async function save() {
    setSaving(true);
    try {
      await onSave({ dailyEnabled, dailyTime, endpointUrl, bearerToken, clearToken });
    } catch {
      // The parent shows the request error and keeps the dialog open for correction.
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !saving && onOpenChange(next)}
      title="每日 Push 设置"
      description="配置目标 CreateMaterialIssueDto 接口；自动任务按北京时间执行。"
      size="md"
      closeButton={!saving}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={saving}>
            取消
          </Button>
          <Button variant="primary" onClick={save} loading={saving} disabled={!settings || loadingSettings}>
            保存设置
          </Button>
        </>
      }
    >
      {loadingSettings || !settings ? (
        <div className="material-issue-push-settings__loading">正在读取 Push 设置…</div>
      ) : (
        <div className="material-issue-push-settings">
          <div className="material-issue-push-settings__note">
            手动 Push 和每日任务使用同一个接口。接口应接收单条 JSON 请求体并返回 2xx；Token 会加密后保存在服务器。
          </div>

          <TextField
            label="目标接口 URL"
            type="url"
            value={endpointUrl}
            onChange={(event) => setEndpointUrl(event.target.value)}
            placeholder="https://example.com/api/material-issues"
            hint="填写完整的 HTTP 或 HTTPS 地址"
            required
          />

          <TextField
            label="Bearer Token"
            type="password"
            value={bearerToken}
            onChange={(event) => {
              setBearerToken(event.target.value);
              if (event.target.value) setClearToken(false);
            }}
            placeholder={settings.tokenConfigured ? "已配置；留空则保持不变" : "接口不需要鉴权时留空"}
            hint={settings.tokenConfigured ? "已保存的 Token 不会回显" : "如接口要求 Bearer 鉴权，请在此填写"}
            disabled={clearToken}
          />

          {settings.tokenConfigured && (
            <label className="material-issue-push-settings__check">
              <input
                type="checkbox"
                checked={clearToken}
                onChange={(event) => setClearToken(event.target.checked)}
              />
              <span>清除已保存的 Token</span>
            </label>
          )}

          <div className="material-issue-push-settings__schedule">
            <label className="material-issue-push-settings__check">
              <input
                type="checkbox"
                checked={dailyEnabled}
                onChange={(event) => setDailyEnabled(event.target.checked)}
              />
              <span>启用每日自动 Push</span>
            </label>
            <TextField
              label="每日执行时间（北京时间）"
              type="time"
              value={dailyTime}
              onChange={(event) => setDailyTime(event.target.value)}
              disabled={!dailyEnabled}
              required={dailyEnabled}
            />
            <p>任务会推送创建时间属于当天的记录。已成功推送到当前接口的数据会自动跳过。</p>
          </div>

          {settings.lastRunAt && (
            <div className="material-issue-push-settings__last-run">
              <strong>最近执行</strong>
              <span>{settings.lastRunAt} · {settings.lastRunSummary || "已完成"}</span>
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}
