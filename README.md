# 企业考勤管理系统

面向企业内部的 **考勤采集、审批流转、薪资预估、行政公告与运维报表** 一体化平台。当前生产联调路径为：**React Web + 微信小程序 → Node.js 单体 API（`server.js:3001`）→ SQLite（`company.db`）**。仓库另含 Spring Cloud 微服务演示集群，与单体并行存在，不替代主联调流量。

---

## 系统组成

| 组件 | 技术栈 | 地址/路径 |
|------|--------|-----------|
| 单体 API | Express 5 + better-sqlite3 | `http://localhost:3001` |
| Web 端 | React 19 + TypeScript + Vite 8 + antd 6 | `http://localhost:5173` |
| 微信小程序 | uni-app Vue3（`考勤助手/`） | 编译后导入微信开发者工具 |
| 微服务（可选） | Spring Boot + Nacos + Redis | 8081 / 8082 / 8083 |

```mermaid
flowchart LR
  WEB[Web 浏览器] -->|JWT| API[server.js :3001]
  MP[微信小程序] -->|局域网 IP| API
  API --> DB[(company.db)]
  MS[微服务 8081-8083] -. 演示 .-> NACOS[(Nacos)]
```

---

## 功能概览

### Web 管理端（`role = admin`）

| 模块 | 页面 | 能力 |
|------|------|------|
| 仪表盘 | `/dashboard` | 员工统计、今日到岗率、部门人数占比、考勤状态分布、异常预警催办、**各部门出勤率 ECharts 看板** |
| 考勤管理 | `/attendance` | 按日/部门/近一周查询；**一键打卡 / 一键迟到 / 一键重置**；补卡、重置、当日 CSV、月度结转 Excel |
| 审批中心 | `/approval-management` | 请假、补卡、考勤申诉、早退、加班统一待办 |
| 员工/部门 | `/employees`、`/departments` | 员工 CRUD、头像、部门维护 |
| 排班设置 | `/shift-settings` | 班次、节假日、员工班次分配 |
| 公告中心 | `/notice-center` | 发布公告、已读统计 |
| 系统设置 | `/settings` | 全局上下班时间、历法同步 |

### Web 员工端（`role = employee`）

| 模块 | 能力 |
|------|------|
| 个人中心 | 上下班打卡、月历、最近 7 天记录 |
| 流程申请 | 请假（含**延长上次请假**）、休假、补卡、早退、加班、考勤申诉 |
| 薪资看板 | 历史月份预计收入、迟到/缺勤/请假扣款、**满勤奖励**明细 |
| 消息公告 | 系统消息、生效公告提醒 |

### 微信小程序

| 角色 | Tab/页面 | 能力 |
|------|----------|------|
| 员工 | 考勤 / 消息 / 个人中心 | GPS 打卡、动态消息列表、假期余额与历史薪资 |
| 管理员 | `pages/admin/index` | 运维控制台（批量打卡/迟到/重置）、审批中心、部门考勤折叠面板 |

---

## 快速启动

### 前置条件

- Node.js 18+
- npm

### 安装与运行

```bash
npm install
npm run dev          # 同时启动 Vite(5173) 与 server.js(3001)
# 或分别启动：
npm run server       # 仅后端
```

验证后端：

```bash
curl http://localhost:3001/api/health
```

浏览器访问 **http://localhost:5173**，使用管理员账号登录。

### 微信小程序

1. 编辑 `考勤助手/utils/config.js`，将 `API_BASE_URL` 设为本机 **WLAN IPv4**（当前为 `http://10.225.198.116:3001`）
2. HBuilderX 导入 `考勤助手/`，运行到微信开发者工具
3. 开发者工具 → **详情 → 本地设置 → 不校验合法域名**

---

## 演示账号

| 账号 | 密码 | 角色 | 说明 |
|------|------|------|------|
| admin / 管理员 | 123456 | admin | Web 管理端 |
| 王五 | 123456 | employee | 正常打卡、Web/小程序员工端 |
| 钱七 | 123456 | employee | 休假中（免打卡） |
| 孙八 | 123456 | employee | 产假中（免打卡） |

---

## 薪资制度（单体后端）

参数存于 `system_settings`，启动时自动迁移：

| 项目 | 默认规则 |
|------|----------|
| 迟到 | 175 元/次 |
| 缺勤 | 200 元/次 |
| 异常早退 | 175 元/次 |
| 请假 | 150 元/工作日 |
| 满勤奖励 | 200 元/月；连续满勤每月 +20 元，上限 300 元 |
| 预计收入 | 基本工资 + 加班费 + 满勤奖励 − 各项扣款 |

接口：`GET /api/payroll`、`GET /api/employee/dashboard-insights`

---

## 单体 API 分组速查

| 域 | 代表接口 |
|----|----------|
| 认证 | `POST /api/login`、`POST /api/mp/login` |
| 员工/部门 | `GET/POST/PUT/DELETE /api/employees`、`/api/departments` |
| 考勤 | `GET /api/attendance`、`POST /api/attendance/clock-in-out`、`POST /api/attendance/batch-action` |
| 看板 | `GET /api/dashboard/department-attendance`、`GET /api/attendance/today-summary` |
| 申请 | `POST /api/applications/leave`、`POST /api/applications/appeal`、`POST /api/employee/overtime` |
| 审批 | `GET /api/admin/approvals/pending`、`POST /api/applications/:kind/:id/handle` |
| 薪资 | `GET /api/payroll`、`GET /api/vacation/balance` |
| 消息/公告 | `GET /api/messages`、`GET /api/notices/active` |
| 报表 | `GET /api/admin/reports/export` |
| 健康检查 | `GET /api/health` |

完整路由见 `server.js` 或浏览器访问 `http://localhost:3001/` 查看 API 文档页。

---

## 项目结构

```
企业考勤管理系统/          # 仓库根目录（原 my-react-app）
├── server.js              # 单体 API（~80 个端点）
├── company.db             # SQLite 数据库
├── lib/holidayCalendar.js # 法定节假日同步
├── src/                   # React Web
│   ├── App.tsx            # 路由、角色守卫、菜单
│   ├── components/        # 页面组件
│   └── utils/apiClient.ts # Web HTTP 封装
├── 考勤助手/               # uni-app 小程序
│   ├── pages/             # login / index / message / profile / admin
│   └── utils/auth.js      # 小程序 HTTP 封装
├── microservices/         # Spring Cloud 演示集群
├── docker-compose.yml
├── docs/                  # 工程技术文档
└── README.md
```

---

## 开发脚本

| 命令 | 说明 |
|------|------|
| `npm run dev` | Vite + server.js 并发启动 |
| `npm run server` | 仅启动后端 |
| `npm run build` | 构建 Web 生产包 |
| `npm run scan:fetch` | 扫描是否绕过 `apiClient` 直接使用 fetch |

---

## 规范文档

| 文档 | 说明 |
|------|------|
| [docs/需求规格说明书.md](./docs/需求规格说明书.md) | 功能矩阵、角色权限、业务规则 |
| [docs/技术架构设计.md](./docs/技术架构设计.md) | 三端架构、鉴权、网络规范 |
| [docs/详细设计.md](./docs/详细设计.md) | 数据库、接口、审批与薪资计算 |
| [docs/微服务API.md](./docs/微服务API.md) | 微服务 Swagger、Feign、Redis |
| [docs/监控方案.md](./docs/监控方案.md) | 审计、健康检查、异常诊断 |

---

## 微服务（可选）

```bash
docker compose up -d redis nacos
cd microservices && mvn clean package -DskipTests
java -jar user-service/target/user-service-1.0.0.jar
java -jar attendance-service/target/attendance-service-1.0.0.jar
java -jar salary-service/target/salary-service-1.0.0.jar
```

详见 [docs/微服务API.md](./docs/微服务API.md)。

---

## 许可证

内部学习与演示用途。
