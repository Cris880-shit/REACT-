---
name: start-attendance-miniapp
description: 启动考勤助手 uni-app Vue3 微信小程序并联调后端。当用户要运行、预览、调试「考勤助手」小程序，或提到 mp-weixin、微信开发者工具、小程序登录/打卡时使用。
---

# 启动考勤助手微信小程序

本项目考勤小程序为 **uni-app Vue3**，源码在 `考勤助手/`，后端为根目录 **Express `server.js`（端口 3001）**。

## 关键路径

| 项目 | 路径 |
|------|------|
| 小程序源码 | `考勤助手/` |
| API 配置 | `考勤助手/utils/config.js` → `API_BASE_URL` |
| 已编译产物（HBuilderX） | `考勤助手/unpackage/dist/dev/mp-weixin/` |
| 后端入口 | `server.js` |
| 微信 appid | `wx1f812a3549818be4`（见 `考勤助手/manifest.json`） |

## 执行顺序

### 1. 启动后端 API

在项目根目录（`my-react-app/`）执行：

```bash
node server.js
```

确认 3001 端口已监听。若端口占用，先结束占用进程再重启。

快速自检：

```bash
curl -s http://localhost:3001/api/mp/login
```

应返回 JSON（非连接拒绝）。

### 2. 同步本机局域网 IP 到小程序配置

小程序真机/模拟器需通过局域网访问后端，不能用 `localhost`。

1. 查询本机 WLAN IP：
   - Windows: `ipconfig`，取当前联网网卡的 IPv4
   - macOS/Linux: `ip addr` 或 `ifconfig`
2. 编辑 `考勤助手/utils/config.js`，将 `API_BASE_URL` 设为：

```js
export const API_BASE_URL = 'http://<本机IP>:3001';
```

3. 若修改了源码且需重新编译，见下方「编译小程序」；若仅用已有产物预览，也需确认 `考勤助手/unpackage/dist/dev/mp-weixin/utils/config.js` 中的地址一致（或重新编译）。

### 3. 编译小程序（按需）

**方式 A — 快速预览（已有编译产物）**

若 `考勤助手/unpackage/dist/dev/mp-weixin/` 存在且 `config.js` 地址正确，可跳过编译，直接进入步骤 4。

**方式 B — HBuilderX（推荐）**

1. HBuilderX → 文件 → 导入 → 从本地目录导入 → 选择 `考勤助手/`
2. 运行 → 运行到小程序模拟器 → 微信开发者工具
3. 微信开发者工具需开启：**设置 → 安全 → 服务端口**

**方式 C — CLI**

当前 `考勤助手/package.json` 仅有 `sass` 依赖，**没有** `dev:mp-weixin` 脚本。若用户要用 CLI：

1. 检查并补全 uni-app 构建脚本与 `@dcloudio/*` 依赖，或告知用户安装 HBuilderX
2. 编译成功后产物通常在 `考勤助手/unpackage/dist/dev/mp-weixin/`（以实际输出为准）

### 4. 用微信开发者工具打开

导入目录（优先）：

```
考勤助手/unpackage/dist/dev/mp-weixin/
```

开发阶段勾选：**不校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书**。

确认 AppID 与 `manifest.json` 中 `mp-weixin.appid` 一致（`wx1f812a3549818be4`）。

### 5. 联调验证

按顺序确认：

1. 后端 `node server.js` 运行中
2. `API_BASE_URL` 为本机局域网 IP + `:3001`
3. 小程序打开登录页 `pages/login/login`
4. 完成登录后进入考勤页 `pages/index/index`
5. 测试定位与打卡；失败时查微信控制台 + 后端终端日志

演示账号可参考项目已有配置；`settings.local.json` 中曾有测试 curl：

```bash
curl -s -X POST "http://localhost:3001/api/mp/login" -H "Content-Type: application/json" -d "{\"username\":\"3\",\"password\":\"123456\"}"
```

## 常见问题

| 现象 | 处理 |
|------|------|
| 网络请求失败 | 检查 `API_BASE_URL` IP、后端是否启动、微信域名校验是否已关闭 |
| 登录 400 / 空响应 | 查看 `server.js` 日志；小程序登录走 `/api/mp/login` |
| 修改源码不生效 | 需 HBuilderX 重新运行到微信开发者工具，或重新编译 |
| 定位失败 | 模拟器可手动选位置；真机需授权 `scope.userLocation` |

## 约束

- 只处理考勤小程序与 `server.js` 联调，不改动无关微服务/React 代码
- 每步报告：执行的命令、修改的文件、验证结果
- 完成后输出：**后端启动命令**、**微信开发者工具导入路径**、**当前 API_BASE_URL**
