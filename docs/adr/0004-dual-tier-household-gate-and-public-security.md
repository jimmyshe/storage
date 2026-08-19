# 0004. 公网部署双层家庭门禁与全站安全防护架构

系统从局域网环境迁移至公网（配合反向代理提供 HTTPS）部署时，原有的无拦截只读模式、公开成员网格展示及 4 位简易 PIN 码存在严重的数据泄露与暴力破解风险。我们决定建立“家庭门禁 + 操作成员”双层安全防护体系，并通过全站中间件拦截与 SQLite 持久化防爆破机制全面加固。

## 背景与问题

原设计面向纯内网/局域网场景：
1. **无全局路由守门**：未配置 Next.js `middleware`，未登录访客可通过 `GET /api/items`、`GET /api/images/*` 甚至直连页面完整读取家庭物品与照片。
2. **成员信息公开暴露**：登录弹窗向公网未授权访客公开全部家庭成员的姓名、头像与 ID。
3. **爆破防御脆弱**：4 位数字 PIN 码仅有 10,000 种组合，在公网环境下若无频次限制与延时，极易被脚本秒级破解。
4. **反代 HTTPS 缺乏自适应**：Cookie `Secure` 属性依赖手动配置，可能在反代配置疏漏时降级为明文传输。

## 决策

1. **双层安全认证模型 (Dual-Tier Auth Architecture)**：
   - **第一层：家庭门禁 (Household Gate)**
     - 访问者首次进入系统前，必须输入“家庭口令”（通过环境变量 `HOUSEHOLD_PASSWORD` 或 `config/users.json` 配置）。
     - 验证成功后颁发长期可信设备凭据（`household_gate` Cookie，默认 90 天，支持会话级模式）。未通过门禁前，严禁下发任何家庭成员列表及业务数据。
   - **第二层：操作成员 (Active Member)**
     - 进入家庭门禁后，展示家庭成员网格，选择成员（若配置个人 PIN 则输入）激活 `family_session` Cookie。
     - 在家庭共用平板或手机上，支持一键切换操作成员，无需重复输入家庭主口令。
2. **全站强拦截 (Full-Site Route Protection)**：
   - 在 Next.js 中间件（`middleware.ts`）中实施统一门禁拦截。除 `/login`、`/api/auth/*` 及 PWA 必备静态清单（`manifest.json`、图标）外，所有页面、API 及照片资源必须持有合法 `household_gate` 凭据，未授权请求直接重定向至登录页或返回 HTTP 401。
3. **SQLite 持久化防爆破与时序混淆 (Rate Limiting & Lockout)**：
   - 在 SQLite 中建立 `auth_rate_limits` 表，记录 IP 与账号维度的连续失败次数及锁定时间戳。
   - 连续输错 5 次后自动锁定 15 分钟（返回 HTTP 429）。
   - 密码校验过程引入 300~500ms 恒定延迟，抵御高并发扫描与时序侧信道探测。
4. **反代 HTTPS 与安全响应标头 (HTTPS Adaptation & Security Headers)**：
   - 自动识别 `x-forwarded-proto: https` 请求头与协议环境，强制 Cookie 设置 `HttpOnly; Secure; SameSite=Lax`。
   - 全局注入 `X-Frame-Options: SAMEORIGIN`、`X-Content-Type-Options: nosniff`、`Referrer-Policy` 及 `Permissions-Policy: camera=(self)` 等标准安全响应标头。

## 影响与效果

- **安全性极大提升**：公网扫描工具无法获取任何家庭成员隐私及物品照片数据，4 位 PIN 码被保护在家庭门禁内。
- **兼顾家庭使用体验**：日常在家庭设备上仅需一次门禁认证，后续保留老人和儿童一键切换操作人的便捷体验。
