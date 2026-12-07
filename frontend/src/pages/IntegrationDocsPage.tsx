import { useMemo, useState } from "react";
import { ISSUE_COLUMNS } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  BookOpenIcon,
  CheckCircleIcon,
  CopyIcon,
  DownloadIcon,
  PlugIcon,
  ShieldIcon,
} from "@/components/Icons";
import { useToast } from "@/components/Toast";

interface IntegrationDocsPageProps {
  onNavigate?: (tab: "dashboard" | "push" | "docs") => void;
}

const FIELD_META: Record<string, { example: string; format: string }> = {
  issue_no: { example: "BDMI20261207001", format: "全局唯一业务主键，BDMI+8位日期+3位流水号（强制携带）" },
  title: { example: "Maginfra/Yichun/S80D1-I9DD2M/5%/DRAM/...", format: "标准拼接标题" },
  occurred_date: { example: "2026-12-07", format: "YYYY-MM-DD" },
  source: { example: "产测", format: "枚举：IQC / 产测 / DOA / 部件供应商主动同步" },
  component_name: { example: "DRAM", format: "如 CPU / DRAM / SSD / NVMe / GPU / NIC 等" },
  component_supplier: { example: "Samsung", format: "部件供应商名称" },
  component_pn: { example: "M321R4GA3EB3-CCP", format: "部件料号 PN" },
  defect_symptom: { example: "CE&UE", format: "不良现象描述" },
  component_defect_rate: { example: "0.99%", format: "字符串百分比或 N/A" },
  component_batch: { example: "2621", format: "部件生产批次/DateCode" },
  severity: { example: "严重", format: "枚举：严重 / 主要 / 次要" },
  original_mpn: { example: "M321R4GA3EB3-CCPEC", format: "原厂 MPN（可选）" },
  server_vendor: { example: "Maginfra", format: "服务器厂商 / OXM 名称" },
  project_name: { example: "Yichun", format: "所属项目名称" },
  work_order_no: { example: "WO-202612-0081", format: "生产工单号 / 批次号（可选）" },
  system_defect_rate: { example: "5%", format: "整机不良率或 N/A" },
  package_name: { example: "S80D1-I9DD2M", format: "服务器套餐型号" },
  server_sn: { example: "SN-MG-26120042", format: "服务器整机 SN（可选）" },
  fault_code: { example: "ERR_MEM_UE_04", format: "故障代码（可选）" },
  root_cause: { example: "颗粒特定批次老化筛选漏测...", format: "问题根因分析（可选）" },
  short_term_action: { example: "隔离 2621 批次全部在库物料...", format: "短期围堵措施" },
  long_term_action: { example: "供应商增加 85℃ 高温老化测试...", format: "长期改善措施" },
  responsibility: { example: "来料问题", format: "枚举：来料问题 / 研发问题 / 兼容性问题 / 其他" },
  report_8d: { example: "https://portal.example/api/uploads/8d/xxx.pdf", format: "8D 报告链接或路径（若配置外链基址会自动补全 URL）" },
  due_date: { example: "2026-12-14", format: "YYYY-MM-DD（结单时必填）" },
  impact_delivery: { example: "是", format: "枚举：是 / 否 / 待评估" },
};

const SAMPLE_PUSH_PAYLOAD = `{
  "schema_version": "1.0",
  "delivery_id": "dlv_20261207112000_9f8a7c6b",
  "event": "issue.batch_push",
  "mode": "manual",
  "pushed_at": "2026-12-07T11:20:00+08:00",
  "pushed_by": {
    "username": "quality_user",
    "display_name": "李标",
    "department": "质量管理中心"
  },
  "selected_fields": [
    "issue_no",
    "title",
    "occurred_date",
    "source",
    "component_name",
    "component_supplier",
    "component_pn",
    "defect_symptom",
    "severity",
    "impact_delivery",
    "status"
  ],
  "total_count": 1,
  "items": [
    {
      "issue_no": "BDMI20261207001",
      "updated_at": "2026-12-07 10:15:30",
      "title": "Maginfra/Yichun/S80D1-I9DD2M/5%/DRAM/M321R4GA3EB3-CCP/0.99%/CE&UE",
      "occurred_date": "2026-12-07",
      "source": "产测",
      "component_name": "DRAM",
      "component_supplier": "Samsung",
      "component_pn": "M321R4GA3EB3-CCP",
      "defect_symptom": "CE&UE",
      "severity": "严重",
      "impact_delivery": "是",
      "status": "处理中"
    }
  ]
}`;

const SAMPLE_PING_PAYLOAD = `{
  "schema_version": "1.0",
  "delivery_id": "dlv_ping_20261207112000_a1b2c3d4",
  "event": "issue.test_ping",
  "mode": "test",
  "pushed_at": "2026-12-07T11:20:00+08:00",
  "message": "BS Issue Portal webhook connectivity check"
}`;

const SAMPLE_RESPONSE_DETAIL = `{
  "code": 0,
  "message": "ok",
  "request_id": "tp-req-882910",
  "results": [
    {
      "issue_no": "BDMI20261207001",
      "status": "accepted",
      "external_id": "TP-2026-00912"
    },
    {
      "issue_no": "BDMI20261207002",
      "status": "rejected",
      "error": "部件PN在第三方主数据中不存在"
    }
  ]
}`;

const SAMPLE_RESPONSE_MINIMAL = `{
  "code": 0,
  "message": "ok"
}`;

const VERIFY_CODE: Record<"go" | "python" | "node" | "java", string> = {
  go: `package webhook

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"math"
	"strconv"
	"time"
)

func VerifySignature(secret, timestamp, signatureHeader string, rawBody []byte) bool {
	ts, err := strconv.ParseInt(timestamp, 10, 64)
	if err != nil || math.Abs(float64(time.Now().Unix()-ts)) > 300 {
		return false // 拒绝超过 ±5 分钟的重放请求
	}
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(timestamp))
	mac.Write([]byte("."))
	mac.Write(rawBody)
	expected := "sha256=" + hex.EncodeToString(mac.Sum(nil))
	return hmac.Equal([]byte(expected), []byte(signatureHeader))
}`,
  python: `import hashlib
import hmac
import time

def verify_signature(secret: str, timestamp: str, signature_header: str, raw_body: bytes) -> bool:
    try:
        ts = int(timestamp)
    except ValueError:
        return False
    if abs(time.time() - ts) > 300:
        return False  # 拒绝超过 ±5 分钟的重放请求

    msg = timestamp.encode("utf-8") + b"." + raw_body
    digest = hmac.new(secret.encode("utf-8"), msg, hashlib.sha256).hexdigest()
    expected = f"sha256={digest}"
    return hmac.compare_digest(expected, signature_header)`,
  node: `import crypto from "node:crypto";

export function verifySignature(secret, timestamp, signatureHeader, rawBodyBuffer) {
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300) {
    return false; // 拒绝超过 ±5 分钟的重放请求
  }
  const hmac = crypto.createHmac("sha256", secret);
  hmac.update(timestamp + ".");
  hmac.update(rawBodyBuffer);
  const expected = "sha256=" + hmac.digest("hex");

  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signatureHeader || "", "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}`,
  java: `import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

public class BsWebhookVerifier {
    public static boolean verify(String secret, String timestamp, String signatureHeader, byte[] rawBody) throws Exception {
        long ts = Long.parseLong(timestamp);
        if (Math.abs(System.currentTimeMillis() / 1000 - ts) > 300) {
            return false; // 拒绝超过 ±5 分钟的重放请求
        }
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        mac.update((timestamp + ".").getBytes(StandardCharsets.UTF_8));
        byte[] digest = mac.doFinal(rawBody);

        StringBuilder hex = new StringBuilder("sha256=");
        for (byte b : digest) hex.append(String.format("%02x", b));
        return MessageDigest.isEqual(
            hex.toString().getBytes(StandardCharsets.UTF_8),
            (signatureHeader == null ? "" : signatureHeader).getBytes(StandardCharsets.UTF_8)
        );
    }
}`,
};

const SAMPLE_CURL = `# 1. 设置双方约定的密钥与本地接收地址
SECRET="your_signing_secret_here"
TARGET_URL="http://127.0.0.1:9000/api/v1/bs-issues/receive"
TS=$(date +%s)
BODY='{"schema_version":"1.0","delivery_id":"dlv_local_001","event":"issue.test_ping","mode":"test","pushed_at":"2026-12-07T11:20:00+08:00","message":"BS Issue Portal webhook connectivity check"}'

# 2. 计算 HMAC-SHA256 签名
SIG="sha256=$(printf '%s.%s' "$TS" "$BODY" | openssl dgst -sha256 -hmac "$SECRET" -hex | awk '{print $NF}')"

# 3. 发送模拟请求
curl -i -X POST "$TARGET_URL" \\
  -H "Content-Type: application/json; charset=utf-8" \\
  -H "X-BS-Event: issue.test_ping" \\
  -H "X-BS-Delivery-Id: dlv_local_001" \\
  -H "X-BS-Timestamp: $TS" \\
  -H "X-BS-Signature: $SIG" \\
  -d "$BODY"`;

const TOC = [
  { id: "overview", label: "1. 接入总览与架构" },
  { id: "quickstart", label: "2. 5 步快速接入清单" },
  { id: "security", label: "3. HTTP 协议与安全验签" },
  { id: "payload", label: "4. 请求体与按需字段规范" },
  { id: "fields", label: "5. 26 项业务字段字典" },
  { id: "response", label: "6. 响应契约与错误处理" },
  { id: "debug", label: "7. 本地联调与 cURL 自测" },
];

export function IntegrationDocsPage({ onNavigate }: IntegrationDocsPageProps) {
  const toast = useToast();
  const [lang, setLang] = useState<"go" | "python" | "node" | "java">("go");

  async function copyCode(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.push("success", `已复制${label}`);
    } catch {
      toast.push("info", label, "请手动选中复制");
    }
  }

  const markdownExport = useMemo(() => {
    const fieldRows = ISSUE_COLUMNS.map((c, idx) => {
      const meta = FIELD_META[String(c.key)] || { example: "", format: "" };
      return `| ${idx + 1} | ${c.label} | \`${c.key}\` | string | ${c.required ? "是" : "否"} | ${meta.format} | \`${meta.example}\` |`;
    }).join("\n");

    return `# BS 物料异常问题单系统 — 第三方主动推送接入文档 (v1.0)

> **同步模式**：仅支持我方主动推送（Server-to-Server HTTP POST Webhook），暂不支持第三方主动拉取（Pull）。

## 1. 接入概览
- **推送方式**：HTTPS / HTTP \`POST\`，\`Content-Type: application/json; charset=utf-8\`
- **单批上限**：每批最多 100 条（超量时我方自动分批推送）
- **幂等主键**：以 \`issue_no\`（问题单号）作为全局唯一业务主键执行 Upsert；以 \`X-BS-Delivery-Id\` 做请求级日志追踪与防重。

## 2. 5 步快速接入清单
1. 第三方准备一个可被我方后端访问的 \`POST\` 接收接口 URL。
2. 我方管理员在「推送中心 → 第三方目标配置」中录入 URL，获取系统生成的 \`Signing Secret\` 并分发给第三方。
3. 第三方实现时间戳校验（±300s）与 \`HMAC-SHA256\` 签名校验，优先兼容 \`issue.test_ping\` 连通性测试事件。
4. 第三方实现 \`issue.batch_push\` 处理逻辑：按 \`issue_no\` 做 Upsert，且**仅更新 \`selected_fields\` 数组中声明的字段**，避免误覆盖未推送字段。
5. 我方在「推送中心」点击「测试连通性」及发起正式测试单据推送，完成端到端联调验收。

## 3. HTTP 请求头与签名规范

| Header | 必填 | 说明 |
| :--- | :---: | :--- |
| \`Content-Type\` | 是 | \`application/json; charset=utf-8\` |
| \`X-BS-Event\` | 是 | \`issue.batch_push\`（正式推送）或 \`issue.test_ping\`（连通性测试） |
| \`X-BS-Delivery-Id\` | 是 | 本次推送唯一流水号 |
| \`X-BS-Timestamp\` | 是 | Unix 秒级时间戳（允许 ±300 秒偏差） |
| \`X-BS-Signature\` | 是 | \`sha256=<hex>\`，对 \`"{X-BS-Timestamp}.{RawBody}"\` 做 HMAC-SHA256 |
| \`Authorization\` | 否 | \`Bearer <token>\`（若配置了附加 Token） |

### 验签代码示例（Python）
\`\`\`python
${VERIFY_CODE.python}
\`\`\`

## 4. 请求体示例

### 4.1 正式推送 (\`issue.batch_push\`)
\`\`\`json
${SAMPLE_PUSH_PAYLOAD}
\`\`\`

### 4.2 连通性测试 (\`issue.test_ping\`)
\`\`\`json
${SAMPLE_PING_PAYLOAD}
\`\`\`

## 5. 26 项标准业务字段字典

| # | 中文字段名 | JSON Key | 类型 | 必填 | 格式与枚举说明 | 示例值 |
| :---: | :--- | :--- | :---: | :---: | :--- | :--- |
${fieldRows}
| 27 | 单据状态 | \`status\` | string | 否 | 枚举：处理中 / 已结案 | \`处理中\` |
| 28 | 更新时间 | \`updated_at\` | string | 强制 | YYYY-MM-DD HH:mm:ss（数据版本时间） | \`2026-12-07 10:15:30\` |

## 6. 响应契约

### 标准格式（逐条回执，支持部分成功）
\`\`\`json
${SAMPLE_RESPONSE_DETAIL}
\`\`\`

### 极简格式（整批成功）
\`\`\`json
${SAMPLE_RESPONSE_MINIMAL}
\`\`\`

## 7. 本地 cURL 自测脚本
\`\`\`bash
${SAMPLE_CURL}
\`\`\`
`;
  }, []);

  function downloadMarkdown() {
    const blob = new Blob([markdownExport], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "BS问题单第三方推送接入文档_v1.0.md";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.push("success", "已导出接入文档 (.md)", "可直接发送给第三方研发团队");
  }

  function scrollTo(id: string) {
    document.getElementById(`doc-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="page-container page-container--compact anim-fade-up">
      <header className="page-header page-header--compact">
        <div className="docs-header-title">
          <BookOpenIcon size={18} />
          <div>
            <h2>第三方主动推送接入文档</h2>
            <p>Protocol v1.0 · 仅支持主动推送（Webhook POST），暂不支持主动拉取</p>
          </div>
        </div>

        <div className="page-actions">
          {onNavigate && (
            <Button
              variant="secondary"
              size="sm"
              icon={<PlugIcon size={14} />}
              onClick={() => onNavigate("push")}
            >
              前往推送中心
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            icon={<DownloadIcon size={14} />}
            onClick={downloadMarkdown}
          >
            导出 Markdown 文档
          </Button>
        </div>
      </header>

      <div className="docs-layout">
        {/* Sticky TOC */}
        <aside className="docs-toc" aria-label="文档目录">
          <div className="docs-toc-title">文档目录</div>
          <nav className="docs-toc-nav">
            {TOC.map((item) => (
              <button
                key={item.id}
                type="button"
                className="docs-toc-link"
                onClick={() => scrollTo(item.id)}
              >
                {item.label}
              </button>
            ))}
          </nav>
          <div className="docs-toc-meta">
            <Badge tone="info" size="sm">Push Only</Badge>
            <Badge tone="success" size="sm">HMAC-SHA256</Badge>
          </div>
        </aside>

        {/* Main Content */}
        <div className="docs-content">
          {/* 1. Overview */}
          <Card id="doc-overview" className="docs-card">
            <CardContent className="docs-card-body">
              <h3>1. 接入总览与架构说明</h3>
              <p className="docs-lead">
                本系统采用<strong>服务端主动推送（Server-to-Server HTTP POST Webhook）</strong>方式将问题单数据同步至第三方系统，
                <strong>当前暂不支持第三方主动拉取（Pull API）</strong>。用户在看板选择单据与字段后，由我方 Go 后端统一组装 JSON 报文、计算 HMAC-SHA256 签名并推送至第三方接收接口。
              </p>

              <div className="docs-arch-flow">
                <div className="docs-flow-node">
                  <strong>1. 看板选数</strong>
                  <span>支持勾选 / 待推送增量 / 筛选结果跨页选单 + 按需选字段</span>
                </div>
                <span className="docs-flow-arrow">→</span>
                <div className="docs-flow-node">
                  <strong>2. 签名推送 (POST)</strong>
                  <span>每批最多 100 条，附带 Timestamp 与 HMAC-SHA256 签名</span>
                </div>
                <span className="docs-flow-arrow">→</span>
                <div className="docs-flow-node">
                  <strong>3. 第三方验签落库</strong>
                  <span>校验 ±5 分钟时间窗与签名，按 issue_no 幂等 Upsert</span>
                </div>
                <span className="docs-flow-arrow">→</span>
                <div className="docs-flow-node">
                  <strong>4. 回执与重试</strong>
                  <span>返回整批或逐条回执，失败项可在推送中心一键补推</span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* 2. Quickstart */}
          <Card id="doc-quickstart" className="docs-card">
            <CardContent className="docs-card-body">
              <h3>2. 5 步快速接入清单（给第三方研发）</h3>
              <ol className="docs-steps">
                <li>
                  <CheckCircleIcon size={16} />
                  <div>
                    <strong>提供接收接口 URL</strong>
                    <p>准备一个可被本系统后端访问的 HTTP/HTTPS <code>POST</code> 接口（如 <code>https://your-host/api/v1/bs-issues/receive</code>）。</p>
                  </div>
                </li>
                <li>
                  <CheckCircleIcon size={16} />
                  <div>
                    <strong>获取签名密钥（Signing Secret）</strong>
                    <p>由我方管理员在「推送中心 → 第三方目标配置」中录入 URL，系统自动生成 <code>Signing Secret</code> 并安全交付给第三方。</p>
                  </div>
                </li>
                <li>
                  <CheckCircleIcon size={16} />
                  <div>
                    <strong>实现验签与 Ping 心跳</strong>
                    <p>先校验时间戳与 <code>X-BS-Signature</code>；若 <code>X-BS-Event == "issue.test_ping"</code>，直接返回 <code>{`{"code":0,"message":"pong"}`}</code>。</p>
                  </div>
                </li>
                <li>
                  <CheckCircleIcon size={16} />
                  <div>
                    <strong>实现按 issue_no 幂等 Upsert 与部分字段更新</strong>
                    <p>收到 <code>issue.batch_push</code> 后，以 <code>issue_no</code> 为唯一键新增或更新；更新时仅覆盖 <code>selected_fields</code> 中列出的字段。</p>
                  </div>
                </li>
                <li>
                  <CheckCircleIcon size={16} />
                  <div>
                    <strong>联调验收</strong>
                    <p>我方点击「测试连通性」验证签名，再勾选 1~2 条测试单据发起正式推送，在推送记录中确认 HTTP 200 与回执无误即可上线。</p>
                  </div>
                </li>
              </ol>
            </CardContent>
          </Card>

          {/* 3. Security */}
          <Card id="doc-security" className="docs-card">
            <CardContent className="docs-card-body">
              <div className="docs-title-with-icon">
                <ShieldIcon size={18} />
                <h3>3. HTTP 协议与安全验签规范</h3>
              </div>

              <div className="docs-table-wrap">
                <table className="push-table">
                  <thead>
                    <tr>
                      <th>HTTP Header</th>
                      <th>必填</th>
                      <th>示例值</th>
                      <th>说明</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="mono">Content-Type</td>
                      <td>是</td>
                      <td className="mono">application/json; charset=utf-8</td>
                      <td>固定 UTF-8 JSON</td>
                    </tr>
                    <tr>
                      <td className="mono">X-BS-Event</td>
                      <td>是</td>
                      <td className="mono">issue.batch_push</td>
                      <td><code>issue.batch_push</code>（正式推送）或 <code>issue.test_ping</code>（连通测试）</td>
                    </tr>
                    <tr>
                      <td className="mono">X-BS-Delivery-Id</td>
                      <td>是</td>
                      <td className="mono">dlv_20261207112000_9f8a7c6b</td>
                      <td>本次请求全局唯一流水号，用于全链路日志排查与防重</td>
                    </tr>
                    <tr>
                      <td className="mono">X-BS-Timestamp</td>
                      <td>是</td>
                      <td className="mono">1796613255</td>
                      <td>Unix 秒级时间戳，建议拒绝与服务器时间偏差超过 ±300 秒的请求</td>
                    </tr>
                    <tr>
                      <td className="mono">X-BS-Signature</td>
                      <td>是</td>
                      <td className="mono">sha256=3b8e9a...</td>
                      <td>对 <code>{"{X-BS-Timestamp}.{RawRequestBody}"}</code> 计算 HMAC-SHA256 小写十六进制</td>
                    </tr>
                    <tr>
                      <td className="mono">Authorization</td>
                      <td>否</td>
                      <td className="mono">Bearer &lt;token&gt;</td>
                      <td>仅当目标配置中填写了附加 Token 时发送</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="docs-code-header">
                <SegmentedControl
                  size="sm"
                  value={lang}
                  onChange={(v) => setLang(v as "go" | "python" | "node" | "java")}
                  options={[
                    { value: "go", label: "Go" },
                    { value: "python", label: "Python" },
                    { value: "node", label: "Node.js" },
                    { value: "java", label: "Java" },
                  ]}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<CopyIcon size={13} />}
                  onClick={() => copyCode(`${lang.toUpperCase()} 验签代码`, VERIFY_CODE[lang])}
                >
                  复制代码
                </Button>
              </div>
              <pre className="code-block">{VERIFY_CODE[lang]}</pre>
            </CardContent>
          </Card>

          {/* 4. Payload */}
          <Card id="doc-payload" className="docs-card">
            <CardContent className="docs-card-body">
              <h3>4. 请求体结构与部分字段更新规范</h3>
              <p className="docs-lead">
                用户在前端可以按需勾选要推送的字段。我方会在顶层 <code>selected_fields</code> 中声明本次推送包含的字段名，
                且每条记录强制携带 <code>issue_no</code>（唯一主键）与 <code>updated_at</code>（数据更新时间）。
                <strong>第三方执行更新时请只更新 <code>selected_fields</code> 中出现的字段</strong>，切勿用空值覆盖未推送字段。
              </p>

              <div className="docs-code-header">
                <strong>4.1 正式数据推送示例（issue.batch_push）</strong>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<CopyIcon size={13} />}
                  onClick={() => copyCode("正式推送 JSON 示例", SAMPLE_PUSH_PAYLOAD)}
                >
                  复制 JSON
                </Button>
              </div>
              <pre className="code-block">{SAMPLE_PUSH_PAYLOAD}</pre>

              <div className="docs-code-header" style={{ marginTop: 14 }}>
                <strong>4.2 连通性测试示例（issue.test_ping）</strong>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<CopyIcon size={13} />}
                  onClick={() => copyCode("Ping 测试 JSON 示例", SAMPLE_PING_PAYLOAD)}
                >
                  复制 JSON
                </Button>
              </div>
              <pre className="code-block">{SAMPLE_PING_PAYLOAD}</pre>
            </CardContent>
          </Card>

          {/* 5. 26 Fields Dictionary */}
          <Card id="doc-fields" className="docs-card">
            <CardContent className="docs-card-body">
              <h3>5. 26 项业务字段字典（与系统实时同步）</h3>
              <div className="docs-table-wrap">
                <table className="push-table">
                  <thead>
                    <tr>
                      <th style={{ width: 44 }}>#</th>
                      <th>中文字段名</th>
                      <th>JSON Key</th>
                      <th>必填</th>
                      <th>格式与枚举说明</th>
                      <th>示例值</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ISSUE_COLUMNS.map((col, idx) => {
                      const meta = FIELD_META[String(col.key)] || { example: "—", format: "字符串" };
                      return (
                        <tr key={String(col.key)}>
                          <td className="mono">{idx + 1}</td>
                          <td><strong>{col.label}</strong></td>
                          <td className="mono">{String(col.key)}</td>
                          <td>
                            {col.key === "issue_no" ? (
                              <Badge tone="purple" size="sm">主键</Badge>
                            ) : col.required ? (
                              <Badge tone="info" size="sm">必填</Badge>
                            ) : (
                              <Badge tone="neutral" size="sm">可选</Badge>
                            )}
                          </td>
                          <td>{meta.format}</td>
                          <td className="mono docs-example-cell">{meta.example}</td>
                        </tr>
                      );
                    })}
                    <tr>
                      <td className="mono">27</td>
                      <td><strong>单据状态</strong></td>
                      <td className="mono">status</td>
                      <td><Badge tone="neutral" size="sm">系统</Badge></td>
                      <td>枚举：处理中 / 已结案</td>
                      <td className="mono">处理中</td>
                    </tr>
                    <tr>
                      <td className="mono">28</td>
                      <td><strong>更新时间</strong></td>
                      <td className="mono">updated_at</td>
                      <td><Badge tone="purple" size="sm">强制</Badge></td>
                      <td>YYYY-MM-DD HH:mm:ss，用于判断数据版本</td>
                      <td className="mono">2026-12-07 10:15:30</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {/* 6. Response Contract */}
          <Card id="doc-response" className="docs-card">
            <CardContent className="docs-card-body">
              <h3>6. 响应契约与错误处理</h3>
              <p className="docs-lead">
                第三方收到请求后应尽快完成处理并返回 <strong>HTTP 200</strong> 及 JSON 响应（默认超时 15 秒）。
                为降低最小接入成本，我方同时兼容「逐条回执」与「极简成功」两种格式：
              </p>

              <div className="docs-two-col">
                <div>
                  <div className="docs-code-header">
                    <strong>标准格式（支持逐条部分成功）</strong>
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={<CopyIcon size={13} />}
                      onClick={() => copyCode("标准响应格式", SAMPLE_RESPONSE_DETAIL)}
                    >
                      复制
                    </Button>
                  </div>
                  <pre className="code-block">{SAMPLE_RESPONSE_DETAIL}</pre>
                </div>
                <div>
                  <div className="docs-code-header">
                    <strong>极简格式（整批视为成功）</strong>
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={<CopyIcon size={13} />}
                      onClick={() => copyCode("极简响应格式", SAMPLE_RESPONSE_MINIMAL)}
                    >
                      复制
                    </Button>
                  </div>
                  <pre className="code-block">{SAMPLE_RESPONSE_MINIMAL}</pre>
                  <div className="docs-callout">
                    <strong>状态码约定：</strong>
                    <ul>
                      <li><code>HTTP 200</code> + <code>code === 0</code>：接收成功（如有 <code>results</code> 则按逐条 <code>accepted</code>/<code>rejected</code> 记录）。</li>
                      <li><code>HTTP 401</code>：验签失败或时间戳过期。</li>
                      <li><code>HTTP 400</code>：JSON 或字段校验错误。</li>
                      <li><code>HTTP 5xx</code> / 超时：我方标记批次失败，支持在「推送中心」一键重试。</li>
                    </ul>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* 7. cURL Debug */}
          <Card id="doc-debug" className="docs-card">
            <CardContent className="docs-card-body">
              <div className="docs-code-header">
                <h3>7. 本地联调与 cURL 自测脚本</h3>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<CopyIcon size={13} />}
                  onClick={() => copyCode("cURL 自测脚本", SAMPLE_CURL)}
                >
                  复制脚本
                </Button>
              </div>
              <p className="docs-lead">
                第三方研发在开发完接收接口后，可直接运行以下脚本在本地验证 HMAC-SHA256 签名逻辑与响应格式：
              </p>
              <pre className="code-block">{SAMPLE_CURL}</pre>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
