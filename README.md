# 🏡 家庭物品管理系统 (Home Inventory Manager)

一个专为现代家庭打造的轻量、高效物品出入库、存放位置与保质期管理系统。采用 **Next.js 14 + TypeScript + SQLite + Tailwind CSS** 全栈架构，支持移动端 **PWA（渐进式 Web 应用）**，可像原生 App 一样直接添加到手机主屏幕使用，并内建面向公网部署的**双层安全认证与防爆破防护体系**。

---

## ✨ 核心特性

- 🛡️ **公网安全与双层认证防线**：
  - **第一道防线（家庭门禁）**：进入系统前需输入“家庭访问口令”，阻挡公网扫描器探测并隐藏所有家庭成员隐私信息。支持“记住这台设备（90天免口令）”。
  - **第二道防线（操作成员）**：门禁通过后一键切换家庭成员（支持可选 4 位 PIN 码），保障出入库与消耗流水的准确追溯。
  - **全站中间件守门**：Next.js Edge Middleware 拦截所有未授权页面及 API/图片访问，防止私人物品与照片泄露。
  - **持久化防爆破限流**：SQLite 记录失败频次，连续输错 5 次自动锁定 15 分钟（HTTP 429），并引入恒定耗时防御时序嗅探。
  - **反代 HTTPS 与 Cookie 加固**：自适应 `X-Forwarded-Proto: https` 请求头，强制配置 `HttpOnly; Secure; SameSite=Lax` 及标准 Web 安全响应标头。
- 📱 **移动端 PWA & 原生质感**：支持“添加到主屏幕”，无浏览器地址栏沉浸式操作，针对手机单手手势优化。
- 📷 **实物拍照 & 智能压缩入库**：
  - 支持手机直接拍照或从相册上传多张实物照片，提供常用物品模板快速填充。
  - 内置**前端智能压缩**算法，大幅节省家庭服务器存储与移动网络上传带宽。
- 📦 **快捷生活化消耗与流水撤销**：
  - 一键快速消耗扣减 / 过期损坏丢弃。
  - 完整记录**家庭操作流水日志**，谁在何时操作一目了然，支持对误操作记录一键回滚撤销。
- ⏰ **双重保质期与开封后效期 (PAO) 预警**：
  - 支持常规未开封保质期与开封后保质天数（PAO）双重管理。
  - 首次消耗或手动标记开封时自动按 $\min(\text{原始保质期}, \text{开封日期} + \text{PAO天数})$ 计算实际有效截止日。
  - 红/黄/绿看板倒计时预警，避免食品/药品过期浪费。
- 📍 **多级多维空间管理**：
  - 支持无限层级树状存放空间（如：*厨房 > 冰箱 > 冷冻室上层*）。
  - 物品录入时支持即时快捷新建位置与分类。
- 💾 **极简持久化与零配置迁移**：
  - 嵌入式 SQLite 数据库，所有数据及上传照片均保存在 `./data` 目录，单目录打包即可完成全量冷备份与无缝迁移。

---

## 🚀 部署方式

### 方式一：Docker Compose 部署（推荐公网与 NAS 部署）

1. **配置家庭成员与口令**：
   编辑 `config/users.json`：
   ```json
   {
     "householdPassword": "your-family-password",
     "users": [
       { "id": "dad", "username": "dad", "displayName": "爸爸", "pin": "3093", "avatar": "👨" },
       { "id": "mom", "username": "mom", "displayName": "妈妈", "pin": "8456", "avatar": "👩" },
       { "id": "kid", "username": "kid", "displayName": "宝贝", "pin": "1234", "avatar": "🧒" }
     ]
   }
   ```

2. **编辑 `docker-compose.yml`**：
   ```yaml
   version: '3.8'

   services:
     home-inventory:
       build:
         context: .
         dockerfile: Dockerfile
       container_name: home-inventory
       restart: unless-stopped
       ports:
         - "3000:3000"
       environment:
         - NODE_ENV=production
         # [必填推荐] 用于公网部署签发 Token 的强随机密钥 (建议修改为高强度随机字符串)
         - JWT_SECRET=your-random-uuid-or-secret-key-2026
         # [公网门禁] 家庭统一访问口令 (第一道防线，也可在 config/users.json 中配置)
         - HOUSEHOLD_PASSWORD=your-family-password
         # [反向代理] 若通过反代提供 HTTPS 访问，建议设为 true
         - COOKIE_SECURE=true
       volumes:
         # 数据库与上传图片持久化挂载
         - ./data:/app/data
         # 家庭成员配置文件挂载
         - ./config:/app/config
   ```

3. **一键启动**：
   ```bash
   docker-compose up -d
   ```

---

### 方式二：反向代理配置参考 (HTTPS)

如果服务部署在公网，建议使用 Nginx / Caddy / Cloudflare Tunnel 提供 HTTPS 加密访问。

#### 1. Nginx 配置示例
```nginx
server {
    listen 443 ssl http2;
    server_name storage.yourfamily.com;

    ssl_certificate     /path/to/cert.pem;
    ssl_certificate_key /path/to/cert.key;

    # 允许上传较大拍摄照片（系统前端虽有压缩，但建议放宽至 20M）
    client_max_body_size 20M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # WebSocket 支持
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

#### 2. Caddy 配置示例
```caddy
storage.yourfamily.com {
    reverse_proxy 127.0.0.1:3000
}
```

---

### 方式三：本地 Node.js 开发与运行

1. **安装依赖**：
   ```bash
   npm install
   ```

2. **开发模式运行**：
   ```bash
   npm run dev
   ```
   访问 `http://localhost:3000`

3. **生产环境编译与启动**：
   ```bash
   npm run build
   npm start
   ```

---

## ⚙️ 环境变量参考

| 变量名 | 说明 | 默认值 | 生产建议 |
| :--- | :--- | :--- | :--- |
| `HOUSEHOLD_PASSWORD` | 第一道防线：家庭门禁主口令 | `config/users.json` 中配置或 `family-secret` | **必须修改** 为高强度口令 |
| `JWT_SECRET` | 签发门禁 Token 与成员 Session 的加密私钥 | 内置默认测试密钥 | **必须修改** 为随机长字符串 |
| `COOKIE_SECURE` | Cookie 强制启用 `Secure` 标记 | 自动探测 `X-Forwarded-Proto` | HTTPS 下设为 `true` |
| `PORT` | Node.js HTTP 监听端口 | `3000` | 按需配置 |

---

## 📲 如何在手机上安装为 PWA App

1. **苹果手机 (iOS / Safari)**：
   - 使用 Safari 浏览器打开系统网址并完成家庭门禁登录。
   - 点击浏览器底部的 **分享** 按钮（带向上箭头的方框图标）。
   - 在弹出的菜单中下滑找到并点击 **“添加到主屏幕” (Add to Home Screen)**。
   - 点击右上角“添加”完成，之后即可从桌面像普通原生 App 一样点击进入。

2. **安卓手机 (Android / Chrome / 夸克 / 各种系统浏览器)**：
   - 使用 Chrome 或主流浏览器打开系统网址并登录。
   - 点击右上角或底部的 **设置菜单 (三点图标)**。
   - 选择 **“添加到主屏幕”** 或 **“安装应用”**。

---

## 📂 目录结构与数据备份

```text
storage/
├── config/
│   └── users.json            # 家庭成员与门禁配置文件 (可随时修改成员姓名/PIN码/门禁密码)
├── data/
│   ├── app.db                # SQLite 数据库文件 (包含物品、分类、位置、流水与防爆破记录)
│   └── uploads/              # 物品拍摄照片目录
├── docs/
│   └── adr/                  # 架构决策记录 (Architecture Decision Records)
├── src/
│   ├── app/                  # Next.js App Router (登录/入库/消耗/看板/API路由)
│   ├── components/           # UI 组件 (图片智能压缩上传、位置与分类选择器、导航)
│   ├── lib/                  # 数据库访问层、双层认证、防爆破限流、工具类
│   ├── middleware.ts         # Edge 中间件全站门禁拦截与安全标头注入
│   └── types/                # TypeScript 领域类型定义
├── Dockerfile                # Docker 镜像多阶段构建
└── docker-compose.yml        # Docker 编排配置
```

> 💾 **备份建议**：只需定期复制备份 `./data` 目录和 `./config` 目录即可完整备份家庭所有数据。
