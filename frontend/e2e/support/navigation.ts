import { expect, type Page } from "@playwright/test";

export async function loginAsAdmin(page: Page) {
  await page.goto("/");
  await page.getByRole("textbox", { name: "登录账号" }).fill("admin");
  await page.getByLabel("登录密码").fill("admin123");
  await page.getByRole("button", { name: "进入工作台" }).click();
  await expect(page.getByRole("heading", { name: "你好，系统管理员" })).toBeVisible();
}

export async function openInspectionDashboard(page: Page) {
  await page.getByRole("button", { name: /进入来料检验看板/ }).click();
  await expect(page.getByRole("button", { name: "Excel 导入导出" })).toBeVisible();
}
