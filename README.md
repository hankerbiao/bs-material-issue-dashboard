# BS 物料异常问题单看板

面向质量团队的物料异常问题单录入与追踪平台，包含 SCADA 数据查询、第三方推送、账号管理和页面使用记录。

## 功能

- **问题单管理**：维护质量问题字段，支持状态流转、搜索筛选、Excel 导入导出和 8D 报告附件。
- **SCADA 自动采集**：默认使用模拟数据；接入真实数据源时，可由管理员在系统设置中配置接口地址和凭证。
- **第三方推送**：配置 Webhook 目标，预览字段、推送问题单，并查看推送结果与重试记录。
- **页面使用记录**：管理员可查看近 7 天或 30 天的页面访问量、用户访问次数和最近访问时间。记录账号、页面和时间，不记录 IP 地址或页面停留时长。
- **账号与权限**：管理员管理账号、角色和部门；用户可修改自己的密码。

## 技术栈

- 前端：React 19、TypeScript、Vite
- 后端：Go、SQLite
- API：JSON over HTTP，业务接口使用 JWT 鉴权

## 本地运行

环境要求：Node.js、npm 和 Go（Go 版本要求见 [`backend/go.mod`](backend/go.mod)）。

### 一键启动

```bash
npm --prefix frontend ci
chmod +x start.sh
./start.sh
```

- 前端开发服务：<http://localhost:5173>
- 后端 API：<http://localhost:8080>
- Vite 会把 `/api` 请求转发到本地 Go 服务。

首次启动的管理员账号为 `admin`，初始密码为 `admin123`。首次登录后请立即修改密码，并在共享或生产环境中替换为专用凭证。

### 单服务运行

```bash
cd frontend && npm ci && npm run build
cd ../backend && go run ./cmd/server
```

需要在后端托管构建后的前端时，设置 `STATIC_DIR` 指向 `frontend/dist` 后再启动服务。

## 配置

后端支持以下环境变量：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `8080` | HTTP 服务端口 |
| `DB_PATH` | `data/portal.db` | SQLite 数据库文件路径 |
| `STATIC_DIR` | 未设置 | 可选的前端静态文件目录 |

JWT 密钥会在本地数据目录中生成并持久化。SCADA 连接参数和推送目标可在登录后的系统设置中配置。不要提交数据库、JWT 密钥、接口令牌或 Webhook 签名密钥。

## 部署

仓库提供 `deploy.sh`：构建前后端、通过 SSH/rsync 同步到 Linux 服务器、重启服务并检查健康接口。部署前请配置 SSH 免密访问，并显式设置目标服务器：

```bash
REMOTE_USER=deploy \
REMOTE_HOST=your-server.example.com \
REMOTE_DIR=/data/bs-issue-portal \
APP_PORT=8095 \
./deploy.sh
```

脚本会保留服务器上的数据库、上传文件和日志目录。健康检查地址为 `/api/health`。

## 接入文档

登录应用后打开「接入文档」，查看推送 API、事件结构和签名配置说明。健康检查接口：`GET /api/health`。

## 安全提示

- 修改默认管理员密码后再用于共享或生产环境。
- 只通过部署环境或应用设置提供真实系统凭证，不要写入源码、README 或提交记录。
- SCADA 模拟模式用于联调和界面演示，不代表已连接真实生产系统。
