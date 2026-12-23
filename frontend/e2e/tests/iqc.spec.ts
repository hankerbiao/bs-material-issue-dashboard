import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { loginAsAdmin, openInspectionDashboard } from "../support/navigation";

const invalidRowFixture = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../fixtures/iqc-with-invalid-row.xlsx"
);

test("管理员可以通过表单新建并检索检验记录", async ({ page }) => {
  const mpn = "E2E-FORM-RECORD";

  await loginAsAdmin(page);
  await openInspectionDashboard(page);
  await page.getByRole("button", { name: "新建检验记录" }).first().click();

  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("检验地点").fill("深圳");
  await dialog.getByPlaceholder("搜索或选择物料类别").fill("DRAM");
  await page.getByRole("option", { name: "DRAM", exact: true }).click();
  await dialog.getByLabel("物料供应商").fill("E2E Supplier");
  await dialog.getByLabel("原厂料号MPN").fill(mpn);
  await dialog.getByLabel("来料数量").fill("100");
  await dialog.getByLabel("抽样数量").fill("10");

  const createResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === "/api/inspections" && response.request().method() === "POST";
  });
  await dialog.getByRole("button", { name: "提交录入" }).click();
  expect((await createResponse).status()).toBe(201);
  await expect(dialog).not.toBeVisible();

  await page.getByPlaceholder(/搜索 OXM/).fill(mpn);
  const row = page.getByRole("row").filter({ hasText: mpn });
  await expect(row).toBeVisible();
  await expect(row).toContainText("E2E Supplier");
});

test("模板下载、Excel 导入行校验和标准导出可通过浏览器完成", async ({ page }) => {
  const validMpn = "E2E-FIXTURE-VALID";

  await loginAsAdmin(page);
  await openInspectionDashboard(page);

  await page.getByRole("button", { name: "Excel 导入导出" }).click();
  const templateDownloadPromise = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "下载 16 列标准模板" }).click();
  const templateDownload = await templateDownloadPromise;
  expect(templateDownload.suggestedFilename()).toMatch(/\.xlsx$/i);
  const templatePath = await templateDownload.path();
  expect(templatePath).not.toBeNull();
  expect((await readFile(templatePath!)).byteLength).toBeGreaterThan(0);

  await page.getByRole("button", { name: "Excel 导入导出" }).click();
  await page.getByRole("menuitem", { name: "批量导入 Excel (.xlsx)" }).click();
  const importDialog = page.getByRole("dialog", { name: "Excel 批量导入检验记录" });
  await importDialog.locator('input[type="file"]').setInputFiles(invalidRowFixture);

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
  const exportDownload = await exportDownloadPromise;
  expect(exportDownload.suggestedFilename()).toMatch(/\.xlsx$/i);
  const exportPath = await exportDownload.path();
  expect(exportPath).not.toBeNull();
  expect((await readFile(exportPath!)).byteLength).toBeGreaterThan(0);
});
