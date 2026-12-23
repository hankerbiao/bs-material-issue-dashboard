import { randomBytes } from "node:crypto";
import { expect, test } from "../online-support/navigation";
import {
  chooseTodayInDatePicker,
  dismissOnlineNotifications,
  loginAsOnlineAdmin,
  openOnlineDashboard,
} from "../online-support/navigation";

test("线上物料问题单表单校验、完整创建、搜索、详情、编辑和删除", async ({ page, cleanup }) => {
  const suffix = randomBytes(5).toString("hex");
  const title = `E2E 线上物料问题 ${suffix}`;
  cleanup.trackMaterialIssueTitle(title);

  await loginAsOnlineAdmin(page, cleanup);
  await openOnlineDashboard(page, "material-issues");
  await page.getByRole("button", { name: "创建物料问题单" }).first().click();
  await expect(page.getByRole("heading", { name: "创建物料问题单" })).toBeVisible();

  await page.getByRole("button", { name: "创建问题单" }).click();
  await expect(page.getByText("请填写来源类型", { exact: true })).toBeVisible();
  await expect(page.getByText("请填写问题单标题", { exact: true })).toBeVisible();

  await page.getByRole("combobox", { name: /来源类型/ }).click();
  await page.getByRole("option", { name: /IQC 来料检验/ }).click();
  await page.getByRole("combobox", { name: /严重度/ }).click();
  await page.getByRole("option", { name: /主要 \(major\)/ }).click();
  await page.getByLabel("问题单标题").fill(title);
  await page.getByLabel("部件名称").fill("E2E DRAM 模组");
  await page.getByLabel("套餐").fill("E2E 线上验证套餐");
  await page.getByRole("combobox", { name: /问题定责/ }).click();
  await page.getByRole("option", { name: /来料 \(incoming\)/ }).click();
  await page.getByRole("combobox", { name: /是否影响交付/ }).click();
  await page.getByRole("option", { name: "是，影响交付" }).click();
  await chooseTodayInDatePicker(page, /问题发生日期/);

  const fields: Record<string, string> = {
    materialCode: `E2E-PN-${suffix}`,
    supplierName: "E2E Online Supplier",
    batchNo: `E2E-BATCH-${suffix}`,
    originalMpn: `E2E-MPN-${suffix}`,
    componentFaultRate: "0.8%",
    serverVendor: "E2E Server Vendor",
    machineProjectName: "E2E Online Server Project",
    projectCode: `E2E-PROJECT-${suffix}`,
    machineFaultRate: "0.2%",
    woNo: `E2E-WO-${suffix}`,
    serverSn: `E2E-SN-${suffix}`,
    fru: "E2E DIMM FRU",
    sourceRefId: `E2E-SOURCE-ID-${suffix}`,
    sourceRefNo: `E2E-SOURCE-NO-${suffix}`,
    owner: "E2E 测试责任人",
  };
  for (const [name, value] of Object.entries(fields)) await page.locator(`[name="${name}"]`).fill(value);

  await page.getByRole("combobox", { name: /项目阶段/ }).click();
  await page.getByRole("option", { name: /量产 \(mass_production\)/ }).click();
  await page.getByRole("combobox", { name: /故障分类/ }).click();
  await page.getByRole("option", { name: /物料工艺 \(material_process\)/ }).click();
  await page.getByLabel("不良现象").fill("E2E 线上验证中发现内存初始化失败");
  await page.getByLabel("问题根因").fill("E2E 根因：连接器接触异常");
  await page.getByLabel("短期措施").fill("E2E 隔离该批次物料");
  await page.getByLabel("长期措施").fill("E2E 增加供应商出货检验");
  await page.getByRole("button", { name: "添加附件条目" }).click();
  await page.getByPlaceholder("附件名称（如 8D_Report_v1.pdf）").fill("E2E-8D-report.pdf");
  await page.getByPlaceholder("附件链接或文件路径（可选）").fill("https://example.invalid/e2e-8d.pdf");

  const createResponsePromise = page.waitForResponse((response) =>
    new URL(response.url()).pathname.endsWith("/api/material-issues") && response.request().method() === "POST"
  );
  await page.getByRole("button", { name: "创建问题单" }).click();
  const createResponse = await createResponsePromise;
  expect(createResponse.status()).toBe(201);
  const created = (await createResponse.json()) as {
    id: number;
    issueNo: string;
    status: string;
    title: string;
    deliveryImpactFlag: boolean;
    d8Report: Array<{ name?: string }>;
  };
  cleanup.trackMaterialIssueId(created.id);
  expect(created.issueNo).toMatch(/^BDMI-\d{8}-\d{4}$/);
  expect(created).toMatchObject({ status: "draft", title, deliveryImpactFlag: true });
  expect(created.d8Report).toEqual([expect.objectContaining({ name: "E2E-8D-report.pdf" })]);

  await expect(page.locator(".material-issue-success")).toContainText(title);
  await page.getByPlaceholder(/搜索 BDMI 单号/).fill(title);
  const row = page.getByRole("row").filter({ hasText: title });
  await expect(row).toBeVisible();
  await expect(row).toContainText(created.issueNo);
  await row.getByRole("button", { name: "查看详情" }).click();
  const detail = page.getByRole("dialog");
  await expect(detail).toContainText(created.issueNo);
  await expect(detail).toContainText(`E2E-PN-${suffix}`);
  await expect(detail).toContainText("E2E-8D-report.pdf");
  await detail.getByRole("button", { name: "编辑 / 补录" }).click();
  await dismissOnlineNotifications(page);

  await page.getByLabel("问题根因").fill("E2E 根因更新：复核后定位为连接器接触异常");
  const updateResponsePromise = page.waitForResponse((response) =>
    new URL(response.url()).pathname.endsWith(`/api/material-issues/${created.id}`) && response.request().method() === "PUT"
  );
  await page.getByRole("button", { name: "保存修改" }).click();
  expect((await updateResponsePromise).status()).toBe(200);
  await dismissOnlineNotifications(page);
  await expect(page.locator(".material-issue-success")).toContainText(title);

  const updatedRow = page.getByRole("row").filter({ hasText: title });
  await expect(updatedRow).toBeVisible();
  await updatedRow.getByRole("button", { name: "查看详情" }).click();
  await expect(page.getByRole("dialog")).toContainText("E2E 根因更新：复核后定位为连接器接触异常");
  await page.getByRole("button", { name: "Close" }).click();

  await updatedRow.getByRole("button", { name: "删除问题单" }).click();
  const confirmDialog = page.getByRole("alertdialog", { name: "确认删除该物料问题单？" });
  await expect(confirmDialog).toBeVisible();
  const deleteResponsePromise = page.waitForResponse((response) =>
    new URL(response.url()).pathname.endsWith(`/api/material-issues/${created.id}`) && response.request().method() === "DELETE"
  );
  await confirmDialog.getByRole("button", { name: "确认删除" }).click();
  expect((await deleteResponsePromise).status()).toBe(200);
  await expect(page.getByRole("row").filter({ hasText: title })).toHaveCount(0);
});
