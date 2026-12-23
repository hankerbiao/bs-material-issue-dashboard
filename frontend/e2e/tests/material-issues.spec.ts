import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { loginAsAdmin } from "../support/navigation";

test("普通成员看不到管理员设置且无法读取用户管理接口", async ({ page, request }) => {
  const suffix = randomBytes(4).toString("hex");
  const username = `e2e_member_${suffix}`;
  const adminLogin = await request.post("/api/auth/login", {
    data: { username: "admin", password: "admin123" },
  });
  expect(adminLogin.status()).toBe(200);
  const { token } = (await adminLogin.json()) as { token: string };

  const createdUser = await request.post("/api/users", {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      username,
      display_name: "E2E 普通成员",
      password: "member123",
      role: "user",
      department: "E2E",
      active: true,
    },
  });
  expect(createdUser.status()).toBe(201);

  await page.goto("/");
  await page.getByRole("textbox", { name: "登录账号" }).fill(username);
  await page.getByLabel("登录密码").fill("member123");
  await page.getByRole("button", { name: "进入工作台" }).click();
  await expect(page.getByRole("heading", { name: "你好，E2E 普通成员" })).toBeVisible();

  await page.getByRole("button", { name: /E2E 普通成员.*成员/ }).click();
  await expect(page.getByRole("menuitem", { name: "系统设置" })).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: "修改登录密码" })).toBeVisible();

  const userToken = await page.evaluate(() => localStorage.getItem("bs_portal_token"));
  expect(userToken).toBeTruthy();
  const restrictedResponse = await request.get("/api/users", {
    headers: { Authorization: `Bearer ${userToken}` },
  });
  expect(restrictedResponse.status()).toBe(403);
});

test("管理员可以从工作台快捷入口创建并查看物料问题单", async ({ page }) => {
  const title = `E2E 物料问题 ${randomBytes(4).toString("hex")}`;

  await loginAsAdmin(page);

  await page.getByRole("button", { name: "直接创建问题单" }).click();
  await expect(page.getByRole("heading", { name: "创建物料问题单" })).toBeVisible();

  await page.getByRole("combobox", { name: /来源类型/ }).click();
  await page.getByRole("option", { name: /IQC 来料检验/ }).click();
  await page.getByRole("combobox", { name: /严重度/ }).click();
  await page.getByRole("option", { name: /主要 \(major\)/ }).click();

  const textFields: Record<string, string> = {
    title,
    materialName: "E2E 内存模组",
    packageName: "E2E 标准套餐",
    materialCode: "E2E-PN-001",
    supplierName: "E2E 供应商",
    batchNo: "E2E-BATCH-001",
    componentFaultRate: "0.8%",
    serverVendor: "E2E 服务器厂商",
    machineProjectName: "E2E 整机项目",
    projectCode: "E2E-PROJECT-001",
    machineFaultRate: "0.2%",
    sourceRefId: "E2E-SOURCE-ID-001",
    sourceRefNo: "E2E-SOURCE-NO-001",
  };
  for (const [name, value] of Object.entries(textFields)) {
    await page.locator(`[name="${name}"]`).fill(value);
  }
  await page.locator('[name="symptom"]').fill("E2E 测试发现内存初始化失败");
  await page.locator('[name="rootCauseText"]').fill("E2E 测试根因记录");

  await page.getByRole("combobox", { name: /是否影响交付/ }).click();
  await page.getByRole("option", { name: "否，不影响交付" }).click();

  await page.getByRole("button", { name: /问题发生日期/ }).click();
  await page.locator('[role="dialog"] button[aria-current="date"]').click();

  const createResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === "/api/material-issues" && response.request().method() === "POST";
  });
  await page.getByRole("button", { name: "创建问题单" }).click();
  const response = await createResponse;
  expect(response.status()).toBe(201);
  const createdIssue = (await response.json()) as { issueNo: string };
  expect(createdIssue.issueNo).toMatch(/^BDMI-\d{8}-\d{4}$/);

  const row = page.getByRole("row").filter({ hasText: title });
  await expect(row).toBeVisible();
  await expect(row).toContainText(createdIssue.issueNo);
});
