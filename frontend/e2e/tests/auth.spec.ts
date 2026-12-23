import { expect, test } from "@playwright/test";

test("管理员可以登录，错误密码会显示提示", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("textbox", { name: "登录账号" }).fill("admin");
  await page.getByLabel("登录密码").fill("incorrect-password");
  await page.getByRole("button", { name: "进入工作台" }).click();

  await expect(page.getByText("账号或密码不正确", { exact: true })).toBeVisible();

  await page.getByLabel("登录密码").fill("admin123");
  await page.getByRole("button", { name: "进入工作台" }).click();
  await expect(page.getByRole("heading", { name: "你好，系统管理员" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "来料检验明细" })).toBeVisible();
});
