# 🏡 家庭物品管理系统 (Home Inventory Manager)

一个专为现代家庭打造的轻量、高效物品出入库、存放位置与保质期管理系统。采用 **Next.js 14 + TypeScript + Cloudflare Workers (D1 + R2 + OpenNext) + Tailwind CSS** 边缘全栈架构，支持移动端 **PWA（渐进式 Web 应用）**，可像原生 App 一样直接添加到手机主屏幕使用，并内建面向公网部署的**双层安全认证与防爆破防护体系**。

---

## ✨ 核心特性

- ⛅ **Cloudflare 边缘全栈架构 (Serverless / Edge)**：
  - **运行引擎**：Next.js 14 App Router 通过 `@opennextjs/cloudflare` 打包部署至全球分布式 Cloudflare Workers 边缘网络。
  - **关系型数据库 (Cloudflare D1)**：采用基于 SQLite 核心的分布式 D1 数据库配合 Drizzle ORM，支持异步查询与自动化迁移。
  - **对象存储 (Cloudflare R2)**：物品拍摄照片持久化至私有 R2 存储桶，通过 Worker Binding 私有代理访问与边缘缓存加速，免除外网流出费用。
  - **零外部依赖本地仿真**：基于 Wrangler 的本地 D1 与 R2 仿真机制，单机离线即可完整调试全栈功能。
- 🛡️ **公网安全与双层认证防线**：
  - **第一道防线（家庭门禁）**：进入系统前需输入“家庭访问口令”，阻挡公网扫描器探测并隐藏所有家庭成员隐私信息。支持“记住这台设备（90天免口令）”。
  - **第二道防线（操作成员）**：门禁通过后一键切换家庭成员（支持可选 4 位 PIN 码），保障出入库与消耗流水的准确追溯。
  - **全站中间件守门**：Next.js Edge Middleware 拦截所有未授权页面及 API/图片访问，防止私人物品与照片泄露。
  - **持久化防爆破限流**：D1 记录失败频次，连续输错 5 次自动锁定 15 分钟（HTTP 429），并引入恒定耗时防御时序嗅探。
  - **反代 HTTPS 与 Cookie 加固**：自适应 `X-Forwarded-Proto: https` 请求头，强制配置 `HttpOnly; Secure; SameSite=Lax` 及标准 Web 安全响应标头。
- 📱 **移动端 PWA & 原生质感**：支持“添加到主屏幕”，无浏览器地址栏沉浸式操作，针对手机单手手势优化。
- 📷 **实物拍照 & 智能压缩入库**：
  - 支持手机直接拍照或从相册上传多张实物照片，提供常用物品模板快速填充。
  - 内置**前端智能压缩**算法，大幅节省移动网络上传带宽与对象存储空间。
  - 拍摄包装正面与到期标签后，可点「识别并填表」，核对物品名称、分类及带原文的到期日，再采用建议。
- 📦 **快捷生活化消耗与流水撤销**：
  - 一键快速消耗扣减 / 过期损坏丢弃。
  - 完整记录**家庭操作流水日志**，谁在何时操作一目了然，支持对误操作记录一键回滚撤销。
- ⏰ **双重保质期与开封后效期 (PAO) 预警**：
  - 支持常规未开封保质期与开封后保质天数（PAO）双重管理。
  - 首次消耗或手动标记开封时自动按 $\min(\text{原始保质期}, \text{开封日期} + \text{PAO天数})$ 计算实际有效截止日。
  - 红/黄/绿看板倒计时预警，避免食品/药品过期浪费。
- 📍 **多级多维空间管理**：
  - 支持无限层级树状存放空间（如：_厨房 > 冰箱 > 冷冻室上层_）。
  - 物品录入时支持即时快捷新建位置与分类。

---

## 🚀 快速开始与本地开发

### 1. 安装依赖

```bash
npm install
```

### 2. 初始化本地 D1 数据库与预设数据

```bash
# 执行本地 D1 数据库迁移
npm run db:migrate:local

# 灌入默认分类、位置与家庭成员
npm run db:seed:local
```

### 3. 本地开发与仿真调试

```bash
# 启动本地仿真预览 (Wrangler + 本地 D1 / R2 仿真)
npm run preview
```

本地访问 `http://127.0.0.1:8787`（默认家庭门禁密码为 `family-secret`，成员默认 PIN 为 `1234`）。

照片识别通过 `AI` 绑定调用 [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/configuration/bindings/)。本地试用识别需先用 `npx wrangler login` 登录，推理使用 Cloudflare 账户的额度。离线调试可在构建后运行 `npx wrangler dev --local`，入库表单可继续手填。

#### 照片识别的 TLS 排查

1. 如果本地能上传照片，但点「识别并填表」失败，先看运行 `npm run preview` 的 Wrangler 终端日志。出现 `SSLV3_ALERT_HANDSHAKE_FAILURE` 时，先检查本机到 Cloudflare 的连接。
2. 用一张无隐私内容的示例图，按 [Workers AI REST API 指南](https://developers.cloudflare.com/workers-ai/get-started/rest-api/) 直调同一模型。模型 ID 见 [识别服务](src/lib/photoRecognition.ts)。如果直调成功，说明账户能运行该模型，可优先排查本地 Wrangler 的远程绑定转发。部署后的应用仍需单独验证。
3. 部署后到 GitHub 仓库 **Settings → Secrets and variables → Actions → Variables** 查看 `SMOKE_CHECK_URL`，它是 [部署工作流](.github/workflows/deploy.yml) 用于 HTTP 冒烟检查的线上地址。打开该地址的入库页，登录后上传示例图，确认能返回识别建议。CI 的 HTTP 检查只覆盖站点响应与门禁。

---

## ☁️ 部署至 Cloudflare Workers

### 1. 创建 Cloudflare D1 数据库与 R2 存储桶

```bash
# 创建 D1 数据库
npx wrangler d1 create home-inventory-db

# 创建 R2 存储桶
npx wrangler r2 bucket create home-inventory-images
```

### 2. 在 `wrangler.jsonc` 中填入你的 database_id

将 `npx wrangler d1 create` 输出的 `database_id` 填入 `wrangler.jsonc`：

```jsonc
"d1_databases": [
  {
    "binding": "DB",
    "database_name": "home-inventory-db",
    "database_id": "你的真实-d1-database-id",
    "migrations_dir": "drizzle/migrations"
  }
]
```

### 3. 设置生产环境敏感密钥 (Secrets)

```bash
# 设置家庭门禁主密码 (建议设置为高强度家庭密码)
npx wrangler secret put HOUSEHOLD_PASSWORD

# 设置 JWT 签发私钥 (随机长字符串)
npx wrangler secret put JWT_SECRET
```

### 4. 执行云端 D1 数据库迁移与初始化

```bash
# 执行远端数据库迁移
npm run db:migrate:remote

# 初始化预设分类、位置与成员数据
npm run db:seed:remote
```

### 5. 一键编译并部署到 Cloudflare

```bash
npm run deploy
```

---

## 🤖 方式二：通过 GitHub Actions 自动构建与部署（推荐）

本项目已预置 [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)，当你向 `main` 分支提交代码时，GitHub 会自动在 Linux 环境中执行 D1 迁移并完成打包部署。

### 1. 获取 Cloudflare 凭证

1. **Account ID**：登录 [Cloudflare Dashboard](https://dash.cloudflare.com/)，在右侧侧边栏复制 **Account ID**。
2. **API Token**：进入 **My Profile -> API Tokens -> Create Token**，选择 **Edit Cloudflare Workers** 模板（确保具有 Workers/D1/R2 的编辑权限），生成并复制 Token。

### 2. 在 GitHub 仓库中配置 Secrets

进入你的 GitHub 仓库 -> **Settings -> Secrets and variables -> Actions -> New repository secret**，添加以下两项：

- `CLOUDFLARE_API_TOKEN`：你的 Cloudflare API Token
- `CLOUDFLARE_ACCOUNT_ID`：你的 Cloudflare Account ID

配置完成后，每次 `git push` 到 `main` 分支就会全自动部署上线！

---

## 📜 常用命令一览

| 命令                        | 说明                                                       |
| :-------------------------- | :--------------------------------------------------------- |
| `npm run dev`               | 启动标准 Next.js 开发服务器                                |
| `npm run build`             | Next.js 生产环境类型检查与编译                             |
| `npm run build:worker`      | 使用 OpenNext 生成 Cloudflare Worker 产物                  |
| `npm run preview`           | 本地编译并启动 Wrangler 仿真环境 (`http://127.0.0.1:8787`) |
| `npm run deploy`            | 编译并部署至 Cloudflare Workers 全球边缘网络               |
| `npm run db:generate`       | 根据 `src/db/schema.ts` 生成 D1 SQL 迁移脚本               |
| `npm run db:migrate:local`  | 将 Drizzle 迁移应用到本地仿真 D1 数据库                    |
| `npm run db:migrate:remote` | 将 Drizzle 迁移应用到 Cloudflare 线上 D1 数据库            |
| `npm run db:seed:local`     | 灌入初始种子数据到本地 D1 数据库                           |
| `npm run db:seed:remote`    | 灌入初始种子数据到 Cloudflare 线上 D1 数据库               |

---

## ⚙️ 配置文件与环境变量

| 配置项               | 所在文件                        | 说明                                              |
| :------------------- | :------------------------------ | :------------------------------------------------ |
| `HOUSEHOLD_PASSWORD` | Cloudflare Secret / `.dev.vars` | 家庭门禁主口令（**必填**，未配置时登录直接报错）  |
| `JWT_SECRET`         | Cloudflare Secret / `.dev.vars` | 签发 Token 密钥（**必填**，未配置时登录直接报错） |
| `COOKIE_SECURE`      | `.dev.vars` / Cloudflare Vars   | 是否强制启用 Cookie `Secure` 标记                 |
| `DB`                 | `wrangler.jsonc`                | Cloudflare D1 数据库 Binding                      |
| `BUCKET`             | `wrangler.jsonc`                | Cloudflare R2 对象存储 Binding                    |

---

## 📲 如何在手机上安装为 PWA App

1. **苹果手机 (iOS / Safari)**：
   - 使用 Safari 浏览器打开系统网址并完成家庭门禁登录。
   - 点击浏览器底部的 **分享** 按钮（带向上箭头的方框图标）。
   - 在弹出的菜单中下滑找到并点击 **“添加到主屏幕” (Add to Home Screen)**。
   - 点击右上角“添加”完成，之后即可从桌面像普通原生 App 一样点击进入。

2. **安卓手机 (Android / Chrome / 各种系统浏览器)**：
   - 使用 Chrome 或主流浏览器打开系统网址并登录。
   - 点击右上角或底部的 **设置菜单 (三点图标)**。
   - 选择 **“添加到主屏幕”** 或 **“安装应用”**。

---

## 📂 目录结构

```text
storage/
├── drizzle/
│   ├── migrations/           # Drizzle 生成的 D1 SQL 迁移文件
│   └── seed.sql              # 预设分类、存放位置与家庭成员种子 SQL
├── drizzle.config.ts         # Drizzle Kit 配置文件
├── open-next.config.ts       # OpenNext Cloudflare 适配器配置
├── wrangler.jsonc            # Cloudflare Workers 配置 (D1 / R2 / Assets 绑定)
├── .dev.vars                 # 本地开发环境变量配置
├── docs/
│   └── adr/                  # 架构决策记录 (ADR 0001 - 0005)
├── src/
│   ├── app/                  # Next.js App Router (页面与 API 路由)
│   ├── components/           # UI 组件 (图片智能压缩上传、位置与分类选择器、导航)
│   ├── db/
│   │   └── schema.ts         # Drizzle ORM 数据表模型定义
│   ├── lib/                  # D1 数据访问层、R2 客户端、双层认证、防爆破限流、工具类
│   ├── middleware.ts         # Edge 中间件全站门禁拦截与安全标头注入
│   └── types/                # TypeScript 领域类型定义
```
