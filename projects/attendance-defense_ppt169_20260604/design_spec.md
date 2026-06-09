# 企业考勤管理系统 - Design Spec

> Human-readable design narrative — rationale, audience, style, color choices, content outline.

## I. Project Information

| Item | Value |
| ---- | ----- |
| **Project Name** | 企业考勤管理系统-答辩PPT |
| **Canvas Format** | PPT 16:9 (1280×720) |
| **Page Count** | 24 |
| **Design Style** | General Consulting + 企业级中后台专业简洁风 |
| **Target Audience** | 答辩评审委员会 / 技术评审 |
| **Use Case** | 项目答辩展示 |
| **Created Date** | 2026-06-04 |

---

## II. Canvas Specification

| Property | Value |
| -------- | ----- |
| **Format** | PPT 16:9 |
| **Dimensions** | 1280×720 |
| **viewBox** | `0 0 1280 720` |
| **Margins** | left/right 60px, top/bottom 50px |
| **Content Area** | 1160×620 |

---

## III. Visual Theme

### Theme Style

- **Style**: General Consulting — 以数据和功能展示为核心，强调信息层次清晰
- **Theme**: Light theme
- **Tone**: 专业、简洁、可信赖，企业级中后台质感

### Color Scheme

| Role | HEX | Purpose |
| ---- | --- | ------- |
| **Background** | `#FFFFFF` | 页面主背景 |
| **Secondary bg** | `#F1F5F9` | 卡片背景、区块背景 |
| **Primary** | `#1e40af` | 标题装饰、重点区块、顶部栏 |
| **Secondary** | `#3b82f6` | 卡片边框、图标、链接、次要强调 |
| **Accent** | `#0d9488` | 数据高亮、关键指标、成功状态 |
| **Body text** | `#1E293B` | 正文文字 |
| **Secondary text** | `#64748B` | 辅助说明、标注 |
| **Tertiary text** | `#94A3B8` | 补充信息、页脚 |
| **Border/divider** | `#E2E8F0` | 卡片边框、分割线 |
| **Success** | `#10B981` | 正向指标（绿） |
| **Warning** | `#F59E0B` | 预警指标（橙） |
| **Danger** | `#EF4444` | 异常指标（红） |

### Gradient Scheme

```xml
<!-- Title bar gradient -->
<linearGradient id="titleBar" x1="0%" y1="0%" x2="100%" y2="0%">
  <stop offset="0%" stop-color="#1e40af"/>
  <stop offset="100%" stop-color="#3b82f6"/>
</linearGradient>

<!-- Background decorative gradient -->
<radialGradient id="bgDecor" cx="90%" cy="10%" r="60%">
  <stop offset="0%" stop-color="#3b82f6" stop-opacity="0.06"/>
  <stop offset="100%" stop-color="#1e40af" stop-opacity="0"/>
</radialGradient>
```

---

## IV. Typography System

### Font Plan

**Typography direction**: 企业级中文无衬线 — 微软雅黑统一，权重区分层次

| Role | Chinese | English | Fallback tail |
| ---- | ------- | ------- | ------------- |
| **Title** | `"Microsoft YaHei", "PingFang SC"` | `Arial` | `sans-serif` |
| **Body** | `"Microsoft YaHei", "PingFang SC"` | `Arial` | `sans-serif` |
| **Emphasis** | same as Body (SemiBold) | — | — |
| **Code** | — | `Consolas, "Courier New"` | `monospace` |

**Per-role font stacks** (CJK-led — deck is Chinese-primary):

- Title: `"Microsoft YaHei", "PingFang SC", Arial, sans-serif`
- Body: `"Microsoft YaHei", "PingFang SC", Arial, sans-serif`
- Emphasis: same as Body
- Code: `Consolas, "Courier New", monospace`

### Font Size Hierarchy

**Baseline**: Body font size = 20px

| Purpose | Ratio to body | Value | Weight |
| ------- | ------------- | ----- | ------ |
| Cover title (hero headline) | 3x | 60px | Bold |
| Chapter / section opener | 2.2x | 44px | Bold |
| Page title | 1.8x | 36px | Bold |
| Hero number (KPIs) | 2x | 40px | Bold |
| Subtitle | 1.3x | 26px | SemiBold |
| **Body content** | **1x** | **20px** | Regular |
| Annotation / caption | 0.75x | 15px | Regular |
| Page number / footnote | 0.55x | 11px | Regular |
| Cover subtitle | 1.4x | 28px | Regular |

---

## V. Layout Principles

### Page Structure

- **Header area**: Top 0-80px — page title with left accent bar + right section tag
- **Content area**: 80-680px — main content zone
- **Footer area**: 680-720px — page number + project name

### Layout Pattern Library

| Pattern | Suitable Scenarios |
| ------- | ----------------- |
| **Single column centered** | Cover (P01), Q&A (P24) |
| **Symmetric split (5:5)** | Role comparison (P04), Architecture dual-view (P14, P15) |
| **Three/four column cards** | Feature overview (P03), Employee features (P10), Mini program (P11), Improvement directions (P23) |
| **Top-bottom split** | SVG diagram + text (P12, P13) |
| **KPI dashboard grid** | Dashboard stats (P05) |
| **Asymmetric split (3:7 / 2:8)** | Donut chart + legend (P06), Batch actions (P07) |
| **Vertical list with icons** | Approval types (P08), Admin features (P09), Auth design (P16), Tech rationale (P18), Monitoring (P22) |
| **Matrix / table layout** | Tech stack table (P17), Demo accounts (P20) |
| **Numbered steps** | Mini program setup (P21), Startup steps (P19) |

### Spacing Specification

**Universal**:

| Element | Value |
| ------- | ----- |
| Safe margin from canvas edge | 50px |
| Content block gap | 28px |
| Icon-text gap | 12px |

**Card-based**:

| Element | Value |
| ------- | ----- |
| Card gap | 24px |
| Card padding | 24px |
| Card border radius | 12px |
| Single-row card height | 540px |
| Three-column card width | 350px |

---

## VI. Icon Usage Specification

### Source

- **Built-in icon library**: `chunk-filled` (fill, straight-line geometry, solid architectural feel)
- **Usage method**: SVG placeholder `<use data-icon="chunk-filled/icon-name" .../>`

### Recommended Icon List

| Purpose | Icon Path | Pages |
| ------- | --------- | ----- |
| Dashboard / Home | `chunk-filled/home` | P02, P05 |
| Chart / Statistics | `chunk-filled/chart-pie` | P05, P06 |
| Bar Chart / Data | `chunk-filled/chart-bar` | P03, P07 |
| Employees / Users | `chunk-filled/users` | P03, P04, P09 |
| Single User | `chunk-filled/user` | P10, P20 |
| Clock / Attendance | `chunk-filled/clock` | P03, P07, P10 |
| Checkmark / Approval | `chunk-filled/circle-checkmark` | P08 |
| Shield / Security | `chunk-filled/shield-check` | P04, P16 |
| Calendar / Shift | `chunk-filled/calendar` | P09, P10 |
| Building / Department | `chunk-filled/building` | P06, P09 |
| Database | `chunk-filled/database` | P13, P16, P18 |
| Server | `chunk-filled/server` | P13, P14, P15 |
| Code / Tech | `chunk-filled/code` | P14, P17, P18 |
| Layers / Architecture | `chunk-filled/layers` | P13, P14 |
| Terminal / CLI | `chunk-filled/terminal` | P19 |
| Cloud / Deploy | `chunk-filled/cloud` | P15, P19 |
| Mobile / Mini Program | `chunk-filled/mobile` | P03, P11, P21 |
| Eye / Monitor | `chunk-filled/eye` | P22 |
| Star / Highlight | `chunk-filled/star` | P18, P23 |
| Lock / Auth | `chunk-filled/lock-closed` | P04, P16 |
| Bell / Notification | `chunk-filled/bell` | P08, P10 |
| File / Report | `chunk-filled/file` | P09 |
| Cog / Settings | `chunk-filled/cog` | P09, P19 |
| Target / Goal | `chunk-filled/target` | P05, P23 |
| Book / Docs | `chunk-filled/book` | P19 |
| Globe / Web | `chunk-filled/globe` | P03, P13 |
| Grid / Modules | `chunk-filled/grid` | P03, P14 |
| List | `chunk-filled/list` | P02, P22 |
| Folder | `chunk-filled/folder` | P19 |
| Key | `chunk-filled/key` | P16 |
| Tag | `chunk-filled/tag` | P09 |
| Chart Line / Trend | `chunk-filled/chart-line` | P05 |
| Desktop / Web App | `chunk-filled/desktop` | P03, P10 |
| Arrow Trend Up | `chunk-filled/arrow-trend-up` | P05, P23 |
| Arrow Trend Down | `chunk-filled/arrow-trend-down` | P05 |
| Alarm Clock | `chunk-filled/alarm-clock` | P07 |

---

## VII. Visualization Reference List

Catalog read: 71 templates

| Page | Template | Path | Summary-quote (verbatim) | Usage |
| ---- | -------- | ---- | ------------------------------------------------- | ----- |
| P05 | kpi_cards | `templates/charts/kpi_cards.svg` | "Pick for 4-8 standalone numeric metrics shown as overview cards (2x2 or 1x4) — exec summary opener, dashboard headline, quarterly recap, results-at-a-glance. Skip if metrics have target baselines (use bullet_chart) or single hero number (use gauge_chart)." | 仪表盘统计卡片：员工总数、到岗率、部门数、异常数 |
| P06 | donut_chart | `templates/charts/donut_chart.svg` | "Pick for 3-6 part proportions where a center KPI/total deserves emphasis. Skip if no center value to feature (use pie_chart)." | 部门出勤率环形图，每部门一个环形图带中心百分比 |
| P08 | process_flow | `templates/charts/process_flow.svg` | "Pick for 3-8 sequential steps connected by simple arrows — approval workflows, customer onboarding, request handling, lifecycle stages. Skip if cyclical (use circular_stages) or stages produce named outputs (use pipeline_with_stages)." | 审批流程：提交→待审→通过/拒绝→回写→通知 |
| P12 | process_flow | `templates/charts/process_flow.svg` | "Pick for 3-8 sequential steps connected by simple arrows — approval workflows, customer onboarding, request handling, lifecycle stages. Skip if cyclical (use circular_stages) or stages produce named outputs (use pipeline_with_stages)." | 核心业务流程：打卡→申请→审批→薪资→报表 |
| P17 | basic_table | `templates/charts/basic_table.svg` | "Pick for plain tabular text/number grid, 3-8 columns. Skip if cells need visual bars (use consulting_table) or qualitative scores (use harvey_balls_table)." | 技术选型总览表：层级/选型/版本/用途/理由 |
| P20 | basic_table | `templates/charts/basic_table.svg` | "Pick for plain tabular text/number grid, 3-8 columns. Skip if cells need visual bars (use consulting_table) or qualitative scores (use harvey_balls_table)." | 演示账号表：账号/密码/角色/说明 |

**Runners-up considered** (3 entries minimum):

- `icon_grid` | rejected for P05: KPI cards need numeric prominence over icon grids; kpi_cards better suits statistical overview
- `pie_chart` | rejected for P06: donut_chart better for per-department rings with center percentage; pie_chart lacks center emphasis slot
- `numbered_steps` | rejected for P08: process_flow conveys directional workflow with arrows better than static numbered sequence
- `labeled_card` | rejected for P03: three-end overview map benefits more from asymmetry + embedded SVGs than uniform cards
- `vertical_list` | rejected for P17: tech stack data is inherently tabular (columns of tier/name/version/purpose/rationale)
- `comparison_table` | rejected for P20: demo accounts are a simple 4-row reference table, not a feature comparison

---

## VIII. Image Resource List

| Filename | Dimensions | Ratio | Purpose | Type | Layout pattern | Acquire Via | Status | Reference |
| -------- | --------- | ----- | ------- | ---- | -------------- | ----------- | ------ | --------- |
| 01-system-overview.svg | SVG | — | 总体架构图，展示客户端层→Express API→SQLite | Diagram | #5 full-width top band + floating text below | user | Existing | System overview architecture: Web + Mini Program → server.js:3001 → company.db |
| 02-react-frontend-modules.svg | SVG | — | React 前端模块划分图 | Diagram | #5 full-width top band + floating text below | user | Existing | React component tree with routing and role guards |
| 03-monolith-api-domains.svg | SVG | — | 单体 API 10 业务域 | Diagram | #5 full-width top band + floating text below | user | Existing | API domain breakdown: auth, employees, attendance, dashboard, applications, approvals, payroll, messages, reports, health |
| 04-miniprogram-structure.svg | SVG | — | 小程序页面结构 | Diagram | #5 full-width top band + floating text below | user | Existing | Mini program page structure: login, index, message, profile, admin |
| 05-core-business-flows.svg | SVG | — | 核心业务流程图 | Diagram | #1 full-bleed with floating title + #29 two-stop scrim | user | Existing | Core flow: clock-in → application → approval → payroll → report |
| 06-microservices-and-deploy.svg | SVG | — | 微服务拓扑与部署 | Diagram | #5 full-width top band + floating text below | user | Existing | Microservices: Nacos, user/attendance/salary services, Redis, Docker Compose |

---

## IX. Content Outline

### Part 1: 功能展示（P01–P12）

#### Slide 01 — 封面

- **Layout**: Full-screen centered, primary gradient background
- **Rhythm**: anchor
- **Title**: 企业考勤管理系统
- **Subtitle**: 功能与技术综合展示
- **Speaker Note**: 欢迎各位，今天我将为大家展示企业考勤管理系统的功能实现与技术架构。

#### Slide 02 — 目录

- **Layout**: Agenda list — numbered sections
- **Rhythm**: anchor
- **Title**: 目录
- **Visualization**: agenda_list
- **Content**: 功能总览 / 管理端 / 员工端 / 小程序 / 架构设计 / 技术选型 / 部署运维 / 监控审计 / 展望
- **Speaker Note**: 演示分为五个部分：首先展示三端功能，然后介绍架构设计与技术选型，最后说明部署运维与后续改进方向。

#### Slide 03 — 系统功能总览

- **Layout**: Three-column cards for three ends (Web Admin / Web Employee / Mini Program)
- **Rhythm**: dense
- **Title**: 系统功能总览
- **Content**:
  - Web 管理端（admin）：仪表盘、考勤运维、审批中心、组织行政、部门看板、月度报表
  - Web 员工端（employee）：打卡、请假/补卡/早退/加班/申诉、月历、薪资看板、消息公告
  - 微信小程序（uni-app）：GPS打卡、消息、个人中心、管理控制台
- **Speaker Note**: 系统覆盖 Web 管理端、Web 员工端和微信小程序三端。管理员拥有完整的考勤运维、审批和行政能力；员工可以自助打卡和发起各类申请；小程序提供移动端打卡和管理入口。

#### Slide 04 — 角色与功能权限

- **Layout**: Symmetric split — left admin, right employee, center divider
- **Rhythm**: dense
- **Title**: 角色与功能权限
- **Content**:
  - admin：仪表盘、考勤管理、审批中心、员工/部门管理、排班设置、公告中心、系统设置、月度导出
  - employee：打卡、月历、请假/休假/补卡/早退/加班/申诉、薪资看板、消息公告
  - 路由隔离：RoleGuard + 菜单 roles 字段；JWT Payload 含 id、username、role
- **Speaker Note**: 系统通过 JWT 中的 role 字段实现角色隔离。前端使用 RoleGuard 组件保护路由，后端通过 authenticateToken 和 requireAdmin 中间件双重校验。

#### Slide 05 — 管理端 · 仪表盘

- **Layout**: KPI cards row (top) + pie chart + exception list (bottom)
- **Rhythm**: dense
- **Title**: 管理端 · 仪表盘
- **Visualization**: kpi_cards
- **Content**:
  - 统计卡片：员工总数、今日到岗率、部门数量、异常人数
  - 考勤状态饼图：正常/迟到/早退/缺勤/请假分布
  - 异常预警列表 + 一键催办
- **Speaker Note**: 仪表盘是管理员登录后的首页，提供全局考勤概览。统计卡片展示关键指标，饼图直观呈现考勤状态分布，异常列表支持一键催办。

#### Slide 06 — 管理端 · 部门出勤看板

- **Layout**: Asymmetric split — donut charts grid (left 70%) + legend & rules (right 30%)
- **Rhythm**: dense
- **Title**: 管理端 · 部门出勤看板
- **Visualization**: donut_chart
- **Content**:
  - 技术实现：ECharts 环形图 + echarts-for-react
  - 数据接口：GET /api/dashboard/department-attendance
  - 预警规则：≥100% 绿 / <95% 橙 / <80% 红
  - 联动：批量运维后 refreshKey 触发重绘
- **Speaker Note**: 部门出勤看板采用 ECharts 环形图实现，每个部门一个环形图，按出勤率分三级颜色预警。批量操作后通过 refreshKey 自动刷新。

#### Slide 07 — 管理端 · 考勤与批量运维

- **Layout**: Top explanation + three action cards below
- **Rhythm**: dense
- **Title**: 管理端 · 考勤与批量运维
- **Content**:
  - 查询：按日/部门/近一周筛选
  - 单个操作：补卡、重置
  - 批量运维：checkIn（全员09:00-18:00正常）/ late（全员09:15迟到）/ reset（清空当日）
  - 约束：排除 admin 角色，EMPLOYEE_ONLY_WHERE 过滤
- **Speaker Note**: 批量运维是系统亮点功能，支持一键全员正常打卡、全员迟到和清空当日记录三种模式，方便演示和初始化测试数据。

#### Slide 08 — 管理端 · 审批中心

- **Layout**: Flow diagram center + five approval type cards
- **Rhythm**: dense
- **Title**: 管理端 · 审批中心
- **Visualization**: process_flow
- **Content**:
  - 五类待办：请假/补卡/申诉/早退/加班
  - 统一入口：GET /api/admin/approvals/pending
  - 幂等机制：仅 pending 可审批，重复操作返回"已被处理"
  - 通过后：事务回写 attendance + 写入 employee_messages
- **Speaker Note**: 审批中心将五类待办统一聚合，管理员在一个页面即可处理所有审批。审批通过后自动回写考勤记录并推送消息通知员工。

#### Slide 09 — 管理端 · 组织与行政

- **Layout**: Icon grid — 2 rows × 4 columns
- **Rhythm**: dense
- **Title**: 管理端 · 组织与行政
- **Content**:
  - 员工管理：CRUD、搜索、头像上传（multer）
  - 部门管理：部门 CRUD
  - 排班设置：班次、节假日、员工班次分配
  - 历法同步：timor.tech API → holiday_calendars
  - 公告中心：发布公告、已读统计
  - 月度导出：ExcelJS 生成，含扣款/满勤列
  - 系统设置：全局上下班时间配置
- **Speaker Note**: 组织与行政管理模块覆盖员工和部门的完整 CRUD、排班历法配置、公告发布和月度报表导出。

#### Slide 10 — 员工端功能

- **Layout**: Icon cards — 2 rows × 4 columns
- **Rhythm**: dense
- **Title**: 员工端功能
- **Content**:
  - 打卡：上下班打卡，结合班次宽限判定
  - 月历：含请假覆盖、状态 Badge
  - 请假：常规 7 天内 / 续假锁定上次结束日
  - 休假：7 工作日提前规则 + 年假余额校验
  - 补卡/早退/加班/申诉：进入待审批
  - 薪资看板：预计收入、满勤奖励、扣款明细
  - 消息公告：审批结果通知、未读提醒
- **Speaker Note**: 员工端提供完整的自助服务。打卡自动结合班次判定迟到早退；请假支持常规和续假两种模式；薪资看板展示预计收入及各项扣款明细。

#### Slide 11 — 微信小程序功能

- **Layout**: Two-row layout — top: phone mockup area, bottom: feature cards
- **Rhythm**: dense
- **Title**: 微信小程序功能
- **Content**:
  - 登录：工号密码 + 可选微信 code 绑定
  - 员工打卡：GPS 定位 + clockIn 接口
  - 消息 Tab：动态消息列表
  - 个人中心：假期余额、历史薪资
  - 管理控制台：批量运维、审批、部门看板
  - 网络容错：8s 超时、失败 Modal、normalizeApiPayload
- **Speaker Note**: 小程序采用 uni-app Vue3 框架开发。员工端支持 GPS 打卡；管理端提供完整的运维控制台。网络层实现了 8 秒超时和友好的错误提示。

#### Slide 12 — 核心业务流程

- **Layout**: Full-width embedded SVG diagram with text annotation below
- **Rhythm**: breathing
- **Title**: 核心业务流程
- **Content**:
  - 嵌入 05-core-business-flows.svg
  - 流程链：打卡→异常申请→审批→考勤修正→薪资计算→报表导出
- **Speaker Note**: 核心业务流程从员工每日打卡开始，异常情况触发补卡或申诉申请，经管理员审批后回写考勤记录。月末系统自动扫描考勤数据计算薪资。

---

### Part 2: 架构设计（P13–P16）

#### Slide 13 — 总体架构

- **Layout**: Full-width embedded SVG + key path description below
- **Rhythm**: breathing
- **Title**: 总体架构
- **Content**:
  - 嵌入 01-system-overview.svg
  - 主联调：Web(5173) + 小程序 → server.js:3001 → SQLite company.db
  - 微服务：Spring Cloud 集群（8081-83）+ Nacos + Redis（并行演示）
- **Speaker Note**: 系统主联调路径为 Web 和小程序直连 Express 单体 API，共享 SQLite 数据库。微服务集群为可选架构演示，与单体并行存在不替代主路径。

#### Slide 14 — 前端与 API 架构

- **Layout**: Top-bottom split — two SVGs stacked vertically
- **Rhythm**: breathing
- **Title**: 前端与 API 架构
- **Content**:
  - 上：02-react-frontend-modules.svg（React 模块划分）
  - 下：03-monolith-api-domains.svg（10 业务域）
  - 约 80 端点，统一经 apiClient.ts 请求
- **Speaker Note**: React 前端按功能模块划分组件，路由通过 RoleGuard 做权限隔离。单体 API 涵盖 10 个业务域约 80 个端点。

#### Slide 15 — 小程序与微服务

- **Layout**: Top-bottom split — two SVGs stacked vertically
- **Rhythm**: breathing
- **Title**: 小程序与微服务
- **Content**:
  - 上：04-miniprogram-structure.svg（小程序页面结构）
  - 下：06-microservices-and-deploy.svg（微服务拓扑）
  - 微服务：user-service:8081 / attendance-service:8082 / salary-service:8083 + Redis 缓存
- **Speaker Note**: 小程序页面结构清晰，员工三 Tab 加管理员专属控制台。微服务集群演示了 Nacos 服务注册、OpenFeign 跨服务调用和 Redis 缓存策略。

#### Slide 16 — 鉴权与数据设计

- **Layout**: Two-column split — left auth, right database schema
- **Rhythm**: dense
- **Title**: 鉴权与数据设计
- **Content**:
  - JWT 鉴权：Bearer Token，7 天；authenticateToken + requireAdmin
  - 18 张核心表：employees / attendance / shifts / leave_requests / correction_requests / attendance_appeals / early_leave_requests / overtime_requests / payroll_snapshots / leave_balances / system_settings / notices / audit_logs 等
  - 审批状态机：pending → approved | rejected
  - 薪资公式：预计收入 = 基本工资 + 加班费 + 满勤奖励 − 迟到(175) − 缺勤(200) − 早退(175) − 请假(150)
  - 满勤奖励：200元/月，连续满勤+20元/月，上限300元
- **Speaker Note**: 系统采用 JWT 7 天 Token 鉴权。数据库共 18 张表。薪资计算综合考虑四种扣款和满勤奖励，满勤奖励支持连续满勤递增机制。

---

### Part 3: 技术选型（P17–P18）

#### Slide 17 — 技术选型总览

- **Layout**: Full-width table
- **Rhythm**: dense
- **Title**: 技术选型总览
- **Visualization**: basic_table
- **Content**:
  - 表格列：层级 / 选型 / 版本 / 用途 / 选型理由
  - Web 前端：React 19 / TypeScript 5.9 / Vite 8 / antd 6 / react-router-dom 7 / ECharts
  - 小程序：uni-app Vue3
  - 后端：Express 5 / better-sqlite3 / jsonwebtoken / exceljs / multer
  - 微服务：Spring Boot / Spring Cloud / Nacos / OpenFeign / Redis
  - 数据库：SQLite（单体）/ H2（微服务）
- **Speaker Note**: 技术选型以轻量高效为原则。React 19 + Vite 8 提供极快的开发体验；Express 5 + better-sqlite3 零配置即可运行；uni-app 实现一套代码编译多端。

#### Slide 18 — 关键技术选型说明

- **Layout**: Vertical list with icons and rationale
- **Rhythm**: dense
- **Title**: 关键技术选型说明
- **Content**:
  - SQLite：零配置、单文件部署；better-sqlite3 同步 API 简化事务
  - ECharts：部门出勤看板环形图，动态更新、响应式
  - Express 5：轻量 HTTP 框架，约 80 端点
  - JWT：无状态鉴权，适合多端统一认证
  - ExcelJS：服务端生成月度报表，支持样式
  - 演进路径：单体→拆分→Nacos→Feign→Redis
- **Speaker Note**: SQLite 的零配置特性使系统开箱即用；better-sqlite3 的同步 API 在审批事务中保证数据一致性；ECharts 提供专业的部门出勤可视化。

---

### Part 4: 部署与运维（P19–P22）

#### Slide 19 — 环境要求与启动

- **Layout**: Numbered steps + project structure tree
- **Rhythm**: dense
- **Title**: 环境要求与启动
- **Content**:
  - 前置条件：Node.js 18+、npm
  - npm install → npm run dev（Vite :5173 + server.js :3001）
  - 验证：curl localhost:3001/api/health
  - 构建：npm run build / npm run scan:fetch
  - API 文档页：http://localhost:3001/
  - 项目结构：server.js / src/ / 考勤助手/ / microservices/ / docs/
- **Speaker Note**: 系统仅需 Node.js 18 以上环境，一条 npm install 完成依赖安装，npm run dev 同时启动前后端。

#### Slide 20 — 演示账号

- **Layout**: Table + role status badges
- **Rhythm**: dense
- **Title**: 演示账号
- **Visualization**: basic_table
- **Content**:
  - admin / 123456 / admin / Web 管理端，不参与考勤统计
  - 王五 / 123456 / employee / 正常打卡，Web+小程序
  - 钱七 / 123456 / employee / 休假中(ON_LEAVE)，免打卡
  - 孙八 / 123456 / employee / 产假中(PREGNANT)，免打卡
- **Speaker Note**: 系统预置四组演示账号，分别覆盖管理员、正常员工、休假员工和产假员工四种状态。

#### Slide 21 — 小程序联调配置

- **Layout**: Numbered steps (1-4) + key notes
- **Rhythm**: dense
- **Title**: 小程序联调配置
- **Content**:
  - 步骤1：config.js 设 API_BASE_URL 为 WLAN IPv4
  - 步骤2：HBuilderX 导入，运行到微信开发者工具
  - 步骤3：开发者工具关闭域名校验
  - 步骤4：修改配置后重新编译
  - 关键：手机与 PC 同一 WiFi，禁止 localhost
- **Speaker Note**: 小程序联调的关键在于使用局域网 IP 而非 localhost。修改配置后必须重新编译才能生效。

#### Slide 22 — 监控与审计方案

- **Layout**: Vertical list — three monitoring tiers
- **Rhythm**: dense
- **Title**: 监控与审计方案
- **Content**:
  - 审计日志：audit_logs 表，12 种动作码，记录操作者+变更前后
  - 健康检查：GET /api/health → JSON 200
  - Web 异常：apiClient 401/403 清 Token；4xx/5xx 全局提示
  - 小程序异常：8s 超时识别、网络错误 Modal
  - 告警分级：P0 服务不可用 / P1 核心 5xx / P2 报表失败 / P3 超时频发
- **Speaker Note**: 系统实现了应用内观测体系，包括审计日志表、后端请求日志、Web 端全局错误提示和小程序网络错误处理。

---

### Part 5: 展望（P23–P24）

#### Slide 23 — 后续改进方向

- **Layout**: 2×3 icon cards grid
- **Rhythm**: dense
- **Title**: 后续改进方向
- **Content**:
  - 安全加固：bcrypt 哈希、JWT Secret 环境变量、HTTPS
  - 数据库升级：SQLite → PostgreSQL，支持并发
  - 统一网关：Nginx / Spring Cloud Gateway
  - 可观测性：Prometheus + Grafana + ELK
  - CI/CD：GitHub Actions / Jenkins
  - 微服务演进：逐步拆分 + 消息队列解耦
- **Speaker Note**: 后续改进方向主要集中在安全加固、数据库升级和可观测性完善三个方面。微服务化将按业务域逐步拆分。

#### Slide 24 — Q&A

- **Layout**: Centered text with decorative elements
- **Rhythm**: anchor
- **Title**: 感谢聆听
- **Subtitle**: 欢迎提问
- **Speaker Note**: 以上就是企业考勤管理系统的完整展示，感谢各位的聆听，欢迎大家提问。

---

## X. Speaker Notes Requirements

- **File naming**: `notes/<NN>_<slug>.md` matching SVG output names
- **Style**: 简短演讲备注，每页 2-4 句，提示讲解要点与过渡
- **Duration**: 总时长约 15-20 分钟

---

## XI. Technical Constraints Reminder

### SVG Generation Must Follow:

1. viewBox: `0 0 1280 720`
2. Background uses `<rect>` elements
3. Text wrapping uses `<tspan>` (`<foreignObject>` FORBIDDEN)
4. Transparency uses `fill-opacity` / `stroke-opacity`; `rgba()` FORBIDDEN
5. FORBIDDEN: `mask`, `<style>`, `class`, `foreignObject`
6. FORBIDDEN: `textPath`, `animate*`, `script`
7. Text characters: raw Unicode only; HTML named entities FORBIDDEN
8. `clipPath` allowed only on `<image>` elements
9. `<g opacity="...">` FORBIDDEN — set opacity on each child individually
