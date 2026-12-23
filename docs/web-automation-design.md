# Web 自动化设计（Playwright 端到端测试）

**状态：首期核心流程已实现；Push 与部署子路径用例待扩展**  
**范围：** 为现有 IQC 来料检验看板和 BDMI 物料问题单设计浏览器端端到端（E2E）自动化。

## 1. 目标与边界

用真实浏览器验证用户从登录到完成关键业务操作的流程，尽早发现前端、API、鉴权和 Excel 处理之间的集成问题。自动化运行在本机或 CI 的隔离环境中，不连接生产数据库，也不调用真实 Push 接口。

本方案指自动化测试，不会在生产环境替用户登录或代为上传数据。现有 Go handler 测试继续负责细粒度校验；Playwright 补充真实 UI 和跨层流程验证。

## 2. 项目现状与约束

- 前端为 React 19、TypeScript、Vite；本次新增 Playwright E2E 测试依赖和命令。
- 后端为 Go HTTP API + SQLite。服务读取 `DB_PATH`，空数据库启动时会创建默认管理员。
- Vite 将 `/api` 代理到 `VITE_API_PROXY_TARGET`，未设置时使用 `127.0.0.1:8080`；E2E 每次运行分配动态端口。
- IQC 看板已有 16 列检验记录的表单、列表、Excel 模板下载、批量导入和导出。
- BDMI 看板已有物料问题单管理、管理员 Push 设置、手动 Push 和后台批次状态查询。
- 项目已有 Go 层的检验记录和 Excel 流程测试，可与 E2E 分层配合。

## 3. 高层架构

```mermaid
flowchart LR
  PW[Playwright Test<br/>TypeScript] --> B[Chromium 浏览器上下文]
  B --> FE[Vite 前端<br/>本机动态端口]
  FE -->|/api 代理| API[Go API<br/>本机动态端口]
  API --> DB[(每次运行独立的 SQLite DB)]
  FX[测试夹具与 API setup/cleanup] --> API
  API -->|仅 Push 场景| MOCK[本机 Mock Push 接收端]
```

Playwright 同时启动前端和后端，并为两者分配本机空闲端口，避免复用开发服务。后端通过现有 `DB_PATH` 使用临时数据库，Vite 的 `/api` 代理目标通过 `VITE_API_PROXY_TARGET` 指向本次后端。需要验证 Push 的场景使用本机 Mock 接收端，绝不保存生产接口地址或令牌。

## 4. 测试范围与优先级

| 优先级 | 流程 | 主要验收点 |
|---|---|---|
| P0 | 登录与会话 | 已覆盖管理员错误密码提示及成功登录；刷新恢复会话和未登录受保护页行为待补 |
| P0 | IQC 录入 | 已覆盖通过表单创建记录并在列表搜索；详情、必填校验及 Fail/MRB 条件字段待补 |
| P0 | IQC Excel 导入 | 已覆盖含一条有效行和一条非法数量行的 `.xlsx` 导入、跳过提示及有效记录检索 |
| P0 | IQC 下载与导出 | 已覆盖标准模板下载和全量导出，并断言下载文件为非空 `.xlsx` |
| P1 | IQC 修改与删除 | 修改记录后列表显示新值；删除操作需要确认，完成后记录不再出现 |
| P1 | 权限 | 已覆盖普通用户看不到管理员系统设置，且用户管理 API 返回 403；统计与 Push 设置权限待补 |
| P1 | BDMI 问题单 | 已覆盖管理员通过首页快捷入口完成必填表单创建、生成 BDMI 单号并在列表中看到记录；检索、详情和编辑待补 |
| P1 | 手动 Push | 使用本机 Mock 接收端验证批次创建、状态轮询及成功/失败结果反馈 |
| P2 | 部署路径冒烟 | 使用生产子路径构建方式验证静态资源和 API 前缀；作为单独的预览构建检查加入 |

定时 Push 不通过等待真实时钟来验证。第一阶段不测试生产 Nginx 或实际外部系统；定时任务的调度逻辑继续由后端测试负责。部署子路径冒烟在核心流程稳定后再加入，避免把首次落地与部署环境配置耦合。

## 5. 测试代码组织

```text
frontend/
  e2e/
    run.mjs
    fixtures/
      iqc-with-invalid-row.csv
      iqc-with-invalid-row.xlsx
    tests/
      auth.spec.ts
      iqc.spec.ts
      material-issues.spec.ts
    support/
      navigation.ts
  playwright.config.ts
```

- 增加 `@playwright/test` 和 `@types/node` 作为前端开发依赖，以及 `typecheck:e2e`、`test:e2e`、`test:e2e:ui` 命令。
- 首期只以 Chromium headless 为合并门禁；核心流程稳定后，可在定时任务中增加 Firefox/WebKit。
- 使用无环境副作用的测试账号和固定测试夹具。每次运行创建独立临时 SQLite 数据库，动态生成唯一用户名和问题单标题；后端退出后清理数据库。
- 首期设为单 worker，降低共享服务与 SQLite 的并发干扰。需要并行提速时，再按 worker 分配独立数据库和后端端口。
- 管理员由空库的默认种子账号提供；权限用例通过管理员 API 创建普通成员。其余业务数据通过浏览器 UI 创建和断言。
- 单独保留一个 UI 登录用例。其他需鉴权的用例可在 setup 阶段生成管理员/普通用户的 `storageState`，减少重复登录；状态文件放入临时输出目录并加入忽略规则，因为它包含可复用的登录令牌。
- Excel 使用固定的小型 `.xlsx` 测试夹具，覆盖一条有效行及一条非法数量行；CSV 源文件便于审阅和更新夹具。

## 6. 定位器与稳定性规则

- 优先使用可访问角色、可见名称和表单标签（如 `getByRole`、`getByLabel`）。
- 对无可访问名称的图标按钮、表格行操作和文件上传控件，少量补充稳定的 `data-testid`。
- 不使用脆弱的 DOM 层级/CSS 结构选择器，不用固定 `sleep` 等待页面；等待用户可见状态、下载事件或对应 API 响应。
- 每个测试独立创建数据，命名中带运行 ID，避免测试依赖执行顺序。
- 失败时保留截图和 Trace，成功时不保留视频；报告与浏览器状态放在临时目录，不提交到仓库。
- 默认不允许测试访问外网；Push 测试的后端 endpoint 必须指向本机 Mock 接收端。

## 7. 本地与 CI 运行方式

建议提供统一入口：

```bash
npm --prefix frontend run test:e2e
```

运行器负责分配唯一 `DB_PATH`，启动 Go API 和 Vite，等待 `/api/health` 与前端页面就绪，运行 Playwright，然后关闭服务并清理临时数据库。启动服务时禁止复用用户已经运行的前后端实例，避免测试误连开发库或旧进程。

CI 流程：安装锁定版本的 Node 和 Go 依赖 → 安装 Chromium → 执行 `go test ./...` → 执行 `npm --prefix frontend run build` → 执行 `npm --prefix frontend run test:e2e` → 失败时上传 Playwright HTML 报告和 Trace。CI 环境不得注入生产账号、数据库路径或 Push 凭据。

## 8. 关键决策（ADR-001）

**状态：提议**  
**决策：使用 Playwright Test + TypeScript 为本项目建立 E2E 测试。**

**背景：** 前端已有 TypeScript；需要跨越 React 页面、Go API、SQLite 和文件下载/上传的真实浏览器验证。当前项目没有 E2E 测试框架。

**理由：** Playwright 与现有语言栈一致，浏览器上下文隔离适合按角色测试，内建的服务启动和测试夹具机制适合同时拉起 Vite 与 Go API。保留 Go 测试处理服务层和数据层，不用浏览器测试替代它们。

**代价：** 增加浏览器依赖和 CI 安装时间；少量缺少语义标签的控件需要补充稳定定位器；首次维护 `.xlsx` 夹具和隔离数据库脚本。

**考虑过的方案：**

- **继续只用 Go handler 测试：** 运行快，但无法验证真实表单、文件选择、下载及页面权限呈现，因此不够覆盖用户流程。
- **Selenium：** 可以实现浏览器自动化，但与 TypeScript/React 现有栈相比需要更多驱动与运行环境维护。
- **Cypress：** 可完成主要 UI 流程；此处优先 Playwright 的多浏览器项目和独立 BrowserContext 模型，便于后续加角色及浏览器矩阵。

## 9. 风险与缓解

| 风险 | 缓解方式 |
|---|---|
| 测试连接到开发或生产数据库 | 每次生成唯一临时 `DB_PATH`；启动时拒绝复用已有后端；只允许本机测试 URL |
| 登录状态或 token 泄漏 | `storageState` 仅保存在临时目录；不提交、不作为公开 CI artifact；测试使用专用账号 |
| Push 误发到真实服务 | 使用新建空库和本机 Mock；校验 endpoint 主机；CI 不保存真实 Push 配置 |
| UI 文案或结构调整导致测试脆弱 | 优先语义定位器；将 `data-testid` 限定在缺少语义的控件 |
| SQLite 并行写入导致偶发失败 | 首期单 worker；后续并行时一 worker 一数据库 |
| 后端自动启动定时任务 | 空库默认 Push 关闭；E2E 不启用每日计划，调度逻辑使用后端测试验证 |

## 10. 完成标准

- 一条命令可在干净环境中启动隔离的前后端并运行 Chromium E2E。
- P0 流程在本地和 CI 结果一致，失败报告能定位失败步骤。
- 测试结束后没有遗留前后端进程、测试数据库或可复用的认证状态文件。
- 所有上传、导出和 Push 用例都只触及测试数据与本机 Mock。

## 参考

- 项目说明：[README.md](../README.md)
- API 与 SQLite 配置：[backend/cmd/server/main.go](../backend/cmd/server/main.go)、[backend/internal/db/db.go](../backend/internal/db/db.go)
- Vite API 代理：[frontend/vite.config.ts](../frontend/vite.config.ts)
- Playwright [Web Server 配置](https://playwright.dev/docs/test-webserver)、[认证状态](https://playwright.dev/docs/auth)、[测试夹具](https://playwright.dev/docs/test-fixtures)
