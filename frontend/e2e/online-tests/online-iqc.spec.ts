import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "../online-support/navigation";
import {
  chooseTodayInDatePicker,
  createUniqueInspectionWorkbook,
  dismissOnlineNotifications,
  loginAsOnlineAdmin,
  onlineApiUrl,
  openOnlineDashboard,
} from "../online-support/navigation";

test("线上 IQC 表单校验、创建、详情和编辑完整检验数据", async ({ page, request, cleanup }, testInfo) => {
  const mpn = `E2E-ONLINE-FORM-${randomBytes(5).toString("hex")}`;
  cleanup.trackInspectionMpn(mpn);

  await loginAsOnlineAdmin(page, cleanup);
  await openOnlineDashboard(page, "iqc");
  await page.getByRole("button", { name: "新建检验记录" }).first().click();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: /新建来料检验记录/ })).toBeVisible();
  await dialog.getByRole("button", { name: "提交录入" }).click();
  await expect(dialog.getByText("请填写工厂所在地", { exact: true })).toBeVisible();

  await dialog.getByLabel("检验地点").fill("深圳线上 E2E");
  await chooseTodayInDatePicker(page, /检验时间/);
  await chooseTodayInDatePicker(page, /到货时间/);
  await dialog.getByPlaceholder("搜索或选择物料类别").fill("DRAM");
  await page.getByRole("option", { name: "DRAM", exact: true }).click();
  await dialog.getByLabel("物料供应商").fill("E2E Supplier Online");
  await dialog.getByLabel("原厂料号MPN").fill(mpn);
  await dialog.getByLabel("物料批号Lot No").fill("E2E-ONLINE-BATCH");
  await dialog.getByLabel("物料D/C").fill("2612");
  await dialog.getByLabel("来料数量").fill("10");
  await dialog.getByLabel("抽样数量").fill("11");
  await dialog.getByRole("button", { name: "提交录入" }).click();
  await expect(dialog.getByText("抽样数量不能大于来料数量", { exact: true })).toBeVisible();
  await dialog.getByLabel("抽样数量").fill("2");
  await dialog.getByRole("radio", { name: "Fail" }).click();
  await dialog.getByRole("combobox", { name: /缺陷类型/ }).click();
  await page.getByRole("option", { name: "功能不良", exact: true }).click();
  await dialog.getByRole("radio", { name: "Y（是）" }).click();
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  await dialog.getByLabel("MRB开始时间").fill(`${today}-09:00`);
  await dialog.getByLabel("MRB结束时间").fill(`${today}-10:00`);

  const createResponsePromise = page.waitForResponse((response) =>
    new URL(response.url()).pathname.endsWith("/api/inspections") && response.request().method() === "POST"
  );
  await dialog.getByRole("button", { name: "提交录入" }).click();
  const createResponse = await createResponsePromise;
  expect(createResponse.status()).toBe(201);
  const created = (await createResponse.json()) as { id: number; mpn: string; inspection_result: string; escalate_mrb: string };
  cleanup.trackInspectionId(created.id);
  expect(created).toMatchObject({ mpn, inspection_result: "Fail", escalate_mrb: "Y" });
  await expect(dialog).not.toBeVisible();
  await dismissOnlineNotifications(page);

  await page.getByPlaceholder(/搜索 OXM/).fill(mpn);
  const row = page.getByRole("row").filter({ hasText: mpn });
  await expect(row).toBeVisible();
  await expect(row).toContainText("E2E Supplier Online");
  await row.getByRole("button", { name: "查看详情" }).click();
  const detail = page.getByRole("dialog");
  await expect(detail).toContainText("Fail");
  await expect(detail).toContainText(`${today}-10:00`);
  await detail.getByRole("button", { name: "编辑记录" }).click();

  const editDialog = page.getByRole("dialog");
  await editDialog.getByLabel("物料供应商").fill("E2E Supplier Online Updated");
  const updateResponsePromise = page.waitForResponse((response) =>
    new URL(response.url()).pathname.endsWith(`/api/inspections/${created.id}`) && response.request().method() === "PUT"
  );
  await editDialog.getByRole("button", { name: "保存修改" }).click();
  expect((await updateResponsePromise).status()).toBe(200);
  await dismissOnlineNotifications(page);
  await expect(page.getByRole("row").filter({ hasText: mpn })).toContainText("E2E Supplier Online Updated");

  const detailFromApi = await request.get(onlineApiUrl(`api/inspections?q=${encodeURIComponent(mpn)}`), {
    headers: { Authorization: `Bearer ${await page.evaluate(() => localStorage.getItem("bs_portal_token"))}` },
  });
  expect(detailFromApi.status()).toBe(200);
});

test("线上 Excel 模板下载、混合有效无效行导入和标准导出", async ({ page, cleanup }, testInfo) => {
  const suffix = randomBytes(5).toString("hex");
  const validMpn = `E2E-ONLINE-IMPORT-${suffix}`;
  const invalidMpn = `E2E-ONLINE-INVALID-${suffix}`;
  cleanup.trackInspectionMpn(validMpn);

  await loginAsOnlineAdmin(page, cleanup);
  await openOnlineDashboard(page, "iqc");
  await page.getByRole("button", { name: "Excel 导入导出" }).click();
  const templateDownloadPromise = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "下载 16 列标准模板" }).click();
  const template = await templateDownloadPromise;
  expect(template.suggestedFilename()).toMatch(/\.xlsx$/i);
  const templatePath = await template.path();
  expect(templatePath).not.toBeNull();
  expect((await readFile(templatePath!)).byteLength).toBeGreaterThan(0);

  await page.getByRole("button", { name: "Excel 导入导出" }).click();
  await page.getByRole("menuitem", { name: "批量导入 Excel (.xlsx)" }).click();
  const importDialog = page.getByRole("dialog", { name: "Excel 批量导入检验记录" });
  const workbook = await createUniqueInspectionWorkbook(testInfo.outputPath("online-iqc-import.xlsx"), validMpn, invalidMpn);
  await importDialog.locator('input[type="file"]').setInputFiles(workbook);
  await expect(importDialog.getByText("成功导入：1 条")).toBeVisible();
  await expect(importDialog.getByText("跳过：1 条")).toBeVisible();
  await expect(importDialog.getByText(/第 3 行.*来料数量/)).toBeVisible();
  await importDialog.getByRole("button", { name: "完成" }).click();

  await page.getByPlaceholder(/搜索 OXM/).fill(validMpn);
  await expect(page.getByRole("row").filter({ hasText: validMpn })).toBeVisible();
  await page.getByPlaceholder(/搜索 OXM/).clear();
  await page.getByRole("button", { name: "Excel 导入导出" }).click();
  const exportDownloadPromise = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "导出全部标准 16 列" }).click();
  const exported = await exportDownloadPromise;
  expect(exported.suggestedFilename()).toMatch(/\.xlsx$/i);
  const exportPath = await exported.path();
  expect(exportPath).not.toBeNull();
  expect((await readFile(exportPath!)).byteLength).toBeGreaterThan(0);
});
