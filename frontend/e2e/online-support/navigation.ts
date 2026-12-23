import { execFileSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { APIRequestContext, Page } from "@playwright/test";
import { expect, test as base } from "@playwright/test";

const supportDir = dirname(fileURLToPath(import.meta.url));

export type OnlineCredentials = { username: string; password: string };

export function onlineBaseUrl(): string {
  const value = process.env.E2E_ONLINE_BASE_URL || "http://10.17.150.235:8095/bytedance-iqc/";
  return value.endsWith("/") ? value : `${value}/`;
}

export function onlineApiUrl(path: string): string {
  return new URL(path.replace(/^\/+/, ""), onlineBaseUrl()).toString();
}

export function onlineCredentials(): OnlineCredentials {
  const username = process.env.E2E_ONLINE_USERNAME;
  const password = process.env.E2E_ONLINE_PASSWORD;
  if (!username || !password) {
    throw new Error("Set E2E_ONLINE_USERNAME and E2E_ONLINE_PASSWORD before running online E2E tests.");
  }
  return { username, password };
}

export class OnlineDataCleanup {
  private token: string | null = null;
  private readonly inspectionMpns = new Set<string>();
  private readonly inspectionIds = new Set<number>();
  private readonly materialIssueTitles = new Set<string>();
  private readonly materialIssueIds = new Set<number>();

  setToken(token: string) {
    this.token = token;
  }

  trackInspectionMpn(mpn: string) {
    this.inspectionMpns.add(mpn);
  }

  trackInspectionId(id: number) {
    this.inspectionIds.add(id);
  }

  trackMaterialIssueTitle(title: string) {
    this.materialIssueTitles.add(title);
  }

  trackMaterialIssueId(id: number) {
    this.materialIssueIds.add(id);
  }

  async run(request: APIRequestContext) {
    if (!this.token) return;
    const headers = { Authorization: `Bearer ${this.token}` };
    const failures: string[] = [];
    const inspectionIds = new Set(this.inspectionIds);
    const materialIssueIds = new Set(this.materialIssueIds);

    for (const mpn of this.inspectionMpns) {
      const response = await request.get(onlineApiUrl(`api/inspections?q=${encodeURIComponent(mpn)}`), { headers });
      if (!response.ok()) {
        failures.push(`Unable to find IQC test data for cleanup (${response.status()}).`);
        continue;
      }
      const result = (await response.json()) as { items?: Array<{ id: number; mpn: string }> };
      for (const item of result.items ?? []) if (item.mpn === mpn) inspectionIds.add(item.id);
    }

    for (const title of this.materialIssueTitles) {
      const response = await request.get(onlineApiUrl(`api/material-issues?q=${encodeURIComponent(title)}`), { headers });
      if (!response.ok()) {
        failures.push(`Unable to find material issue test data for cleanup (${response.status()}).`);
        continue;
      }
      const result = (await response.json()) as { items?: Array<{ id: number; title: string }> };
      for (const item of result.items ?? []) if (item.title === title) materialIssueIds.add(item.id);
    }

    for (const id of inspectionIds) {
      const response = await request.delete(onlineApiUrl(`api/inspections/${id}`), { headers });
      if (!response.ok() && response.status() !== 404) failures.push(`Unable to delete IQC test record ${id} (${response.status()}).`);
    }
    for (const id of materialIssueIds) {
      const response = await request.delete(onlineApiUrl(`api/material-issues/${id}`), { headers });
      if (!response.ok() && response.status() !== 404) failures.push(`Unable to delete material issue test record ${id} (${response.status()}).`);
    }

    if (failures.length > 0) throw new Error(`Online test data cleanup failed:\n${failures.join("\n")}`);
  }
}

type OnlineFixtures = { cleanup: OnlineDataCleanup };

export const test = base.extend<OnlineFixtures>({
  cleanup: async ({ request }, use) => {
    const cleanup = new OnlineDataCleanup();
    await use(cleanup);
    await cleanup.run(request);
  },
});

export { expect };

export async function loginAsOnlineAdmin(page: Page, cleanup?: OnlineDataCleanup) {
  const { username, password } = onlineCredentials();
  await page.goto("./");
  await page.getByRole("textbox", { name: "登录账号" }).fill(username);
  await page.getByLabel("登录密码").fill(password);
  await page.getByRole("button", { name: "进入工作台" }).click();
  await expect(page.getByRole("heading", { name: /你好，/ })).toBeVisible();
  if (cleanup) {
    const token = await page.evaluate(() => localStorage.getItem("bs_portal_token"));
    if (!token) throw new Error("Online login succeeded but the browser token was not stored.");
    cleanup.setToken(token);
  }
}

export async function openOnlineDashboard(page: Page, dashboard: "iqc" | "material-issues") {
  if (dashboard === "iqc") {
    await page.getByRole("button", { name: /进入来料检验看板/ }).click();
    await expect(page.getByRole("button", { name: "Excel 导入导出" })).toBeVisible();
  } else {
    await page.getByRole("button", { name: "查看物料问题单列表" }).click();
    await expect(page.getByRole("button", { name: "创建物料问题单" }).first()).toBeVisible();
  }
}

export async function chooseTodayInDatePicker(page: Page, label: RegExp) {
  await page.getByRole("button", { name: label }).last().click();
  await page.locator('.ui-dpk__panel .ui-dpk__day[aria-current="date"]').click();
}

export async function dismissOnlineNotifications(page: Page) {
  await page.keyboard.press("F8");
  await page.keyboard.press("Escape");
}

export async function createUniqueInspectionWorkbook(outputPath: string, validMpn: string, invalidMpn: string) {
  const sourcePath = resolve(supportDir, "../fixtures/iqc-with-invalid-row.xlsx");
  await mkdir(dirname(outputPath), { recursive: true });
  const script = [
    "import sys, zipfile, xml.etree.ElementTree as ET",
    "src, dst, valid, invalid = sys.argv[1:]",
    "ns = {'x': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}",
    "with zipfile.ZipFile(src, 'r') as zin, zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED) as zout:",
    "    for item in zin.infolist():",
    "        data = zin.read(item.filename)",
    "        if item.filename == 'xl/sharedStrings.xml':",
    "            root = ET.fromstring(data)",
    "            for text in root.findall('.//x:t', ns):",
    "                if text.text == 'E2E-FIXTURE-VALID': text.text = valid",
    "                elif text.text == 'E2E-FIXTURE-INVALID': text.text = invalid",
    "            data = ET.tostring(root, encoding='utf-8', xml_declaration=True)",
    "        zout.writestr(item, data)",
  ].join("\n");
  execFileSync("python3", ["-c", script, sourcePath, outputPath, validMpn, invalidMpn], { stdio: "pipe" });
  return outputPath;
}
