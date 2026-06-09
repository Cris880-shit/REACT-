# 微服务 API 文档

| 项目 | 企业考勤管理系统 — 微服务演示集群 |
|------|-----------------------------------|
| 代码目录 | `microservices/` |
| 编排文件 | `docker-compose.yml` |
| 文档版本 | v2.0 |

> **说明**：微服务集群与单体 `server.js` **并行存在**，使用独立 H2 数据库，**不替代** Web/小程序当前联调路径。单体已实现的完整业务（申诉、加班、满勤薪资、部门看板等）以 `server.js` 为准。

---

## 1. 服务拓扑

```
                    ┌─────────────┐
                    │   Nacos     │
                    │   :8848     │
                    └──────┬──────┘
           ┌───────────────┼───────────────┐
           ▼               ▼               ▼
   user-service    attendance-service   salary-service
      :8081              :8082              :8083
                              │                ▲
                              │ OpenFeign      │
                              └────────────────┘
                                       Redis :6379
```

---

## 2. 启动方式

### 2.1 Docker Compose（推荐）

```bash
docker compose up -d redis nacos
# 等待 Nacos healthy 后
docker compose up -d --build user-service attendance-service salary-service
```

### 2.2 本地 JAR

```bash
cd microservices
mvn clean package -DskipTests
java -jar user-service/target/user-service-1.0.0.jar
java -jar salary-service/target/salary-service-1.0.0.jar
java -jar attendance-service/target/attendance-service-1.0.0.jar
```

---

## 3. Swagger UI

| 服务 | 端口 | Swagger UI | OpenAPI JSON |
|------|------|------------|--------------|
| user-service | 8081 | http://localhost:8081/swagger-ui.html | http://localhost:8081/v3/api-docs |
| attendance-service | 8082 | http://localhost:8082/swagger-ui.html | http://localhost:8082/v3/api-docs |
| salary-service | 8083 | http://localhost:8083/swagger-ui.html | http://localhost:8083/v3/api-docs |

---

## 4. 环境变量

| 变量 | 默认值 | Docker 内 |
|------|--------|-----------|
| `NACOS_SERVER_ADDR` | `127.0.0.1:8848` | `nacos:8848` |
| `REDIS_HOST` | `127.0.0.1` | `redis` |
| `REDIS_PORT` | `6379` | `6379` |

Nacos 控制台：http://localhost:8848/nacos（默认 `nacos/nacos`，Compose 已关闭鉴权）

---

## 5. user-service（8081）

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/login` | Web 登录 |
| POST | `/api/mp/login` | 小程序登录（拒绝 admin） |
| GET | `/api/employees` | 员工列表 |
| GET | `/api/employees/{id}` | 员工详情 |
| POST | `/api/employees` | 新建员工 |
| PUT | `/api/employees/{id}` | 更新员工 |
| POST | `/api/leaves/apply` | 休假申请 |

**登录请求**：

```json
{ "username": "王五", "password": "123456" }
```

**响应**：

```json
{ "success": true, "token": "<jwt>", "user": { "id": 1, "name": "王五", "role": "employee" } }
```

---

## 6. attendance-service（8082）

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/attendance/punch` | 打卡，`type`: `in` / `out` |
| GET | `/api/attendance/calendar` | 日历，`employeeId`, `start`, `end` |
| POST | `/api/requests/correction` | 提交补卡 |
| GET | `/api/requests/correction` | 我的补卡列表 |
| GET | `/api/admin/pending-corrections` | 待审批补卡 |
| PUT | `/api/applications/correction/{id}/{action}` | 审批 `approve` / `reject` |
| POST | `/api/attendance/batch-action` | 批量运维（演示：`checkIn` / `absent` / `reset`） |

> 微服务批量接口 action 为 `absent`（缺勤），与单体 `late`（迟到）**不一致**，属演示代码差异。

**补卡提交**：

```json
{
  "employeeId": 1,
  "correction_date": "2026-05-10",
  "correction_time": "09:05",
  "reason": "漏打卡"
}
```

**Feign 联动**：补卡审批 `approve` → 调用 salary-service `POST /internal/payroll/recalculate`

---

## 7. salary-service（8083）

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/internal/payroll/recalculate` | 内部重算（Feign） |
| GET | `/api/payroll/insights` | 历史月份薪资洞察 |

**重算请求**：

```json
{
  "employeeId": 1,
  "month": "2026-05",
  "correctionDate": "2026-05-10"
}
```

**洞察查询**：

```
GET /api/payroll/insights?employeeId=1&month=2026-05
```

缓存策略：Redis 键 `payroll:{employeeId}:{month}`，TTL 24 小时；未命中则读 H2 并回写。

---

## 8. 端到端演示（Feign + Redis）

```powershell
# 1. 提交补卡
$corr = Invoke-RestMethod -Uri http://localhost:8082/api/requests/correction `
  -Method Post -ContentType application/json `
  -Body '{"employeeId":1,"correction_date":"2026-05-10","correction_time":"09:05","reason":"漏打卡"}'

# 2. 审批通过（触发 Feign → salary-service）
Invoke-RestMethod -Uri "http://localhost:8082/api/applications/correction/$($corr.id)/approve" -Method Put

# 3. 查询薪资
Invoke-RestMethod -Uri "http://localhost:8083/api/payroll/insights?employeeId=1&month=2026-05"
```

---

## 9. 与单体 API 差异对照

| 能力 | 单体 server.js | 微服务演示 |
|------|----------------|------------|
| 数据库 | SQLite 共享 | 各服务 H2 独立 |
| 批量运维 late | ✅ `action: late` | ❌ 仍为 `absent` |
| 申诉/加班/早退 | ✅ 完整 | ❌ 未拆分 |
| 满勤/请假扣款 | ✅ system_settings | 简化扣款模型 |
| 部门出勤看板 | ✅ | ❌ |
| 小程序联调 | ✅ 主路径 | ❌ 未对接 |

集成新功能时以单体为准；微服务仅作架构演示参考。
