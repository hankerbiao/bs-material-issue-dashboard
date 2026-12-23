# 来料检验数据看板

面向 IQC 质量团队的来料检验记录录入、管理与导出平台，严格遵循 16 列标准检验表格规范，并包含账号权限管理与页面使用记录。

## 功能

- **来料检验管理（16 列标准字段）**：维护 OXM、检验地点、检验时间、物料类别（34 项标准枚举，SATA SSD 与 NVME 统一合并为 SSD）、物料供应商、原厂料号 MPN、物料批号 Lot No、物料 D/C（YYMM）、来料数量、抽样数量、到货时间、检验结果（Pass / Fail）、缺陷类型（10 项枚举）、升级 MRB（Y/N）以及 MRB 起止时间（YYYY-MM-DD-HH:MM）。
- **标准 Excel 模板与导入导出**：支持下载内置下拉校验的标准 `.xlsx` 导入模板、批量导入校验，以及一键导出与参考表格格式完全一致的 16 列 `.xlsx` 文档。
- **页面使用记录**：管理员可查看近 7 天或 30 天的页面访问量、用户访问次数和最近访问时间。
- **账号与权限**：管理员管理账号、角色和部门；用户可修改自己的密码。

## 技术栈

- 前端：React 19、TypeScript 5.8、Vite 6、AffectUI（自包含 UI 组件库）、Canvas-2D 动态背景、Playwright（E2E 测试）
- 后端：Go、SQLite
- 生产架构：Nginx 托管编译后前端静态资源并反向代理 Go 后端 API

## 前端框架与使用说明

### 核心架构

前端位于 [`frontend/`](frontend/) 目录，基于 **React 19 + TypeScript + Vite** 构建，运行时仅依赖 `react` 与 `react-dom`（零额外第三方框架或 CSS 预处理器依赖）：

- **路径别名与代理**：[`frontend/vite.config.ts`](frontend/vite.config.ts) 将 `@` 映射至 `frontend/src`；本地开发时自动将 `/api` 代理至 `VITE_API_PROXY_TARGET`（默认 `http://127.0.0.1:8080`）；生产构建通过 `VITE_BASE_PATH` 控制部署子路径（默认 `/`）。
- **轻量模块路由**：[`frontend/src/App.tsx`](frontend/src/App.tsx) 通过 `window.location.hash` 结合 [`frontend/src/dashboards/registry.tsx`](frontend/src/dashboards/registry.tsx) 切换不同业务看板，无需引入额外路由库。
- **主题与样式**：全局设计令牌定义在 [`frontend/src/styles.css`](frontend/src/styles.css) 中，通过 `html[data-theme="dark"]` 与 `--aui-*` 变量桥接支持浅色 / 深色主题平滑切换（优先使用 View Transitions API，不支持时自动回退为 CSS 过渡）。

### UI 组件体系（AffectUI）

前端 UI 组件基于 **AffectUI**（shadcn 风格源码组件模式），组件源码直接存放在 [`frontend/src/components/ui/`](frontend/src/components/ui/)（包含 `Button`、`Card`、`Dialog` / `AlertDialog`、`DataTable`、`DatePicker`、`DateRangePicker`、`Combobox`、`FilterMenu`、`Select`、`TextField`、`Badge`、`Pagination`、`Toaster` 等）：

- **单文件自包含**：每个组件独立维护逻辑与样式，利用 React 19 原生 `<style href="..." precedence="default">` 自动去重并提升样式至 `<head>`。
- **业务页面使用方式**：直接按需从 `@/components/ui/*` 导入即可，例如：

```tsx
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
```

- **新增 / 更新组件**：[`frontend/components.json`](frontend/components.json) 中配置了 `@affectui` registry（地址 `http://10.32.129.3/affectUI/r/{name}.json`，通过 `Authorization: Bearer ${AFFECTUI_PROXY_KEY}` 鉴权）。在 `frontend/.env` 中配置以下访问密钥：

```dotenv
AFFECTUI_PROXY_KEY=7187d16585880536449b483aad62e6c90a698792fbfdffb7a66e22bbcbff740c
```

配置完成后，可在 `frontend/` 目录通过 shadcn CLI 拉取新组件：

```bash
cd frontend
npx shadcn@latest add @affectui/<component-name>
```

### 常用前端命令

```bash
# 安装依赖
npm --prefix frontend ci

# 启动开发服务器（默认端口 5173）
npm --prefix frontend run dev

# TypeScript 类型检查并构建生产包
npm --prefix frontend run build

# 预览生产构建产物
npm --prefix frontend run preview

# 运行 Playwright E2E 测试
npm --prefix frontend run test:e2e
```

## 动态背景使用说明

项目根目录内置了 [`animated-backgrounds/`](animated-backgrounds/README.md) 动态背景套件，提供 36 种零依赖 React 动态背景效果（Canvas-2D 与 WebGL）。本项目按需抽取所需引擎与效果放入 [`frontend/src/components/backgrounds/`](frontend/src/components/backgrounds/)：

- **共享渲染引擎（[`FxCanvas.tsx`](frontend/src/components/backgrounds/FxCanvas.tsx)）**：封装 `ResizeObserver` 尺寸自适应、约 24fps 帧率上限以降低 CPU 占用、`IntersectionObserver` 离屏自动暂停、浏览器标签页切换暂停，以及 `prefers-reduced-motion` 无障碍降级（仅渲染静态帧）。
- **光纤光束效果（[`light-strands.tsx`](frontend/src/components/backgrounds/effects/light-strands.tsx)）**：基于 Canvas-2D 叠加绘制流动光束，支持 `colors`（色板数组）、`background`（底色，支持 CSS 变量）和 `speed`（动画速率）参数。

### 项目中的接入方式

登录页 [`frontend/src/pages/LoginPage.tsx`](frontend/src/pages/LoginPage.tsx) 在固定背景层 `.login-backdrop` 中渲染 `<LightStrands />`，并根据当前深浅色主题动态切换底色：

```tsx
import { LightStrands } from "@/components/backgrounds/effects/light-strands";

<div className="login-backdrop" aria-hidden="true">
  <div className="login-light-strands">
    <LightStrands
      colors={["#345a9b", "#5d9fdb", "#706ed8"]}
      background={theme === "dark" ? "#0c0d10" : "#d5e0f2"}
      speed={0.4}
    />
  </div>
</div>
```

配合 [`frontend/src/styles.css`](frontend/src/styles.css) 中的 `.login-light-strands` 控制透明度（浅色 `0.22` / 深色 `0.28`）与向右渐隐遮罩（`mask-image`），背景层设置了 `pointer-events: none`，不会遮挡或干扰上层表单交互。

### 更换或新增其他动态背景

- **手动集成**：从 `animated-backgrounds/backgrounds/effects/` 复制所需效果文件到 `frontend/src/components/backgrounds/effects/`（若选用 WebGL 效果，还需同步复制 `animated-backgrounds/backgrounds/ShaderCanvas.tsx` 到 `frontend/src/components/backgrounds/`），然后在 `position: relative; overflow: hidden` 的容器内挂载组件，并将前景内容置于更高的 `z-index` 层级即可。
- **通过 AI Skill 集成**：完整效果清单与 Props 说明见 [`animated-backgrounds/SKILL.md`](animated-backgrounds/SKILL.md)，可直接在 AI 编程工具中引用该文件并描述目标效果、配色与速度，由 Agent 自动完成接入。

## 本地运行

环境要求：Node.js、npm 和 Go（Go 版本要求见 [`backend/go.mod`](backend/go.mod)）。

```bash
npm --prefix frontend ci
chmod +x start.sh
./start.sh
```

- 前端开发服务：<http://localhost:5173>
- 后端 API：<http://localhost:8080>

首次启动的管理员账号为 `admin`，初始密码为 `admin123`。首次登录后请立即修改密码。

## 部署

仓库提供 `deploy.sh`：构建编译后的前端包（默认子路径 `/bytedance-iqc/`）、交叉编译 Go 后端、将前端静态资源同步至 Nginx 目录（默认 `/srv/www/bytedance-iqc`）、重启本机后端（`127.0.0.1:18095`）、配置并重载 Nginx（监听 `8095` 并反向代理 `/bytedance-iqc/api/`）：

```bash
REMOTE_USER=deploy \
REMOTE_HOST=your-server.example.com \
REMOTE_DIR=/data/bs-issue-portal \
APP_SUBPATH=bytedance-iqc \
APP_PORT=8095 \
BACKEND_PORT=18095 \
./deploy.sh
```

脚本会保留服务器上的数据库和日志目录。访问地址：`http://<REMOTE_HOST>:8095/bytedance-iqc/`，健康检查地址：`/bytedance-iqc/api/health`。
