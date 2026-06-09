# 考勤助手（uni-app Vue3 小程序）

## 页面结构

| Tab | 路径 | 说明 |
|-----|------|------|
| 考勤 | `pages/index/index` | 定位考勤 + 圆形打卡按钮 |
| 消息 | `pages/message/message` | 系统通知列表 |
| 个人中心 | `pages/profile/profile` | 收入/年假/申请休假（演示） |

## 运行方式

### 方式一：HBuilderX（推荐）

1. 安装 [HBuilderX](https://www.dcloud.io/hbuilderx.html)
2. 菜单 **文件 → 导入 → 从本地目录导入**，选择本 `考勤助手` 文件夹
3. 在 `manifest.json` → **微信小程序** 中填写你的 `appid`（测试可先用测试号）
4. 菜单 **运行 → 运行到小程序模拟器 → 微信开发者工具**
5. 首次需在微信开发者工具中开启服务端口：**设置 → 安全 → 服务端口开启**

### 方式二：CLI

```bash
cd 考勤助手
npm install
npm run dev:mp-weixin
```

编译产物目录：`dist/dev/mp-weixin`，用微信开发者工具打开该目录即可预览。

生产构建：

```bash
npm run build:mp-weixin
```

## 说明

- 入口为 `main.js` + `App.vue`（标准 Vue3 uni-app）
- TabBar 图标位于 `static/tabbar/`
- 个人中心支持演示切换 **王五（正常）** / **孙八（产假中）**
