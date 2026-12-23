import { onlineApiUrl, onlineCredentials, test, expect, loginAsOnlineAdmin } from "../online-support/navigation";

test("线上健康检查、登录错误提示与管理员登录", async ({ page, request, cleanup }) => {
  const health = await request.get(onlineApiUrl("api/health"));
  expect(health.status()).toBe(200);
  expect(await health.json()).toMatchObject({ status: "ok" });

  const { username, password } = onlineCredentials();
  await page.goto("./");
  await page.getByRole("textbox", { name: "登录账号" }).fill(username);
  await page.getByLabel("登录密码").fill(`${password}-wrong`);
  await page.getByRole("button", { name: "进入工作台" }).click();
  await expect(page.getByText("账号或密码不正确", { exact: true })).toBeVisible();

  await page.getByLabel("登录密码").fill(password);
  await page.getByRole("button", { name: "进入工作台" }).click();
  await expect(page.getByRole("heading", { name: /你好，/ })).toBeVisible();
  const token = await page.evaluate(() => localStorage.getItem("bs_portal_token"));
  expect(token).toBeTruthy();
  cleanup.setToken(token!);
});

test("线上服务可以使用管理员账号登录", async ({ page, cleanup }) => {
  await loginAsOnlineAdmin(page, cleanup);
  await expect(page.getByRole("button", { name: /进入来料检验看板/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "直接创建问题单" })).toBeVisible();
});
