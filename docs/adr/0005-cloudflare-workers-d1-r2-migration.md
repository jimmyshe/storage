# 0005. 迁移至 Cloudflare Workers、D1 与 R2 边缘全栈架构

系统原设计运行于传统单机 Node.js 环境，强依赖本地物理文件系统（`node:sqlite`、`data/uploads` 与 `config/users.json`）。为实现全自动化免运维部署、全球边缘低延迟访问及无缝本地仿真开发，我们决定全面迁移至 Cloudflare 现代化边缘架构。

## 背景与问题

1. **单机文件系统依赖**：原方案依赖本地目录进行 SQLite 存储与照片上传，在容器化或无服务器（Serverless / Edge）环境下无法持久化存储，扩展与备份成本高。
2. **同步数据库阻塞**：使用同步的 `node:sqlite` / `better-sqlite3` 驱动，无法在 Cloudflare Workers 等纯边缘 workerd 运行时中工作。
3. **缺少自动化云端数据库与对象存储对接**：需要一套与边缘计算契合的分布式关系型数据库（D1）与低成本无外网流出费用的对象存储（R2）。

## 决策

1. **运行时与构建工具链 (OpenNext + Wrangler)**：
   - 采用 Cloudflare 官方标准的 `@opennextjs/cloudflare` 适配器，将 Next.js 14 App Router 打包为 Cloudflare Workers 规范。
   - 使用现代 `wrangler.jsonc` 管理 D1、R2 与环境变量 Bindings。
2. **数据访问层重构 (Cloudflare D1 + Drizzle ORM)**：
   - 数据库引擎切换至 Cloudflare D1（分布式异步 SQLite）。
   - 引入 Drizzle ORM 与 Drizzle Kit，定义强类型数据 Schema，并通过 SQL 迁移脚本规范数据库生命周期管理。
   - 操作成员实体（Active Member）从静态 JSON 迁移至 D1 `users` 表持久化存储。
3. **媒体存储与私有代理 (Cloudflare R2)**：
   - 物品照片存储由本地目录迁移至 Cloudflare R2 存储桶（`home-inventory-images`）。
   - 通过 Worker Binding 私有代理访问，配合 Edge 缓存标头，免除外部公有桶或自定义域名的繁琐配置。
4. **统一凭证与安全配置 (Cloudflare Secrets & .dev.vars)**：
   - 家庭门禁密码（`HOUSEHOLD_PASSWORD`）与 JWT 密钥（`JWT_SECRET`）转由 Cloudflare Secrets / `.dev.vars` 托管。
5. **纯本地仿真与离线开发支持**：
   - 利用 Wrangler 的 D1 / R2 本地仿真能力（`.wrangler/state/v3`），支持 `npm run dev` 纯本地全功能离线开发与调试。

## 影响与效果

- **零运维与边缘加速**：应用及静态资源均部署于 Cloudflare 全球边缘网络，兼具高可用与低延迟。
- **类型安全与标准化迁移**：Drizzle ORM 保障了数据操作的类型安全，D1 迁移脚本保证了环境一致性。
- **本地与线上环境高度一致**：通过 Wrangler 仿真，本地开发行为与云端生产行为 100% 对齐。
