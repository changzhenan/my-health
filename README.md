<div align="center">
  <img src="app/public/icon.svg" width="96" height="96" alt="My Health Logo" />
  <h1>My Health</h1>
  <p><strong>面向移动端的个人运动与恢复看板</strong></p>
  <p>
    React 19 · TypeScript · Vite · ECharts · 深浅色主题 · MIT License
  </p>
  <p>
    <a href="#界面预览">界面预览</a> ·
    <a href="#本地快速体验">本地快速体验</a> ·
    <a href="#接入自己的数据">接入数据（佳明 / 高驰）</a> ·
    <a href="#高德地图-key-获取">高德地图 Key</a> ·
    <a href="docs/api.md">后端接口定义</a>
  </p>
</div>

<br />

<div align="center">
  <img src="docs/assets/preview-overview.png" width="100%" alt="My Health 核心界面预览：概览、训练准备度与周计划、活动日历" />
  <p><sub>概览看板 · 训练准备度与周计划 · 活动日历（均使用内置 42 天合成演示数据渲染）</sub></p>
</div>

---

## 简介

**My Health** 是一款为手机屏幕设计的运动与健康恢复看板，支持按周回看训练计划与负荷、追踪睡眠分期与 HRV 基线、拆解每日热量消耗与体成分变化，并将单次运动或阶段总结生成分享海报。界面采用中文，完整适配深色与浅色主题。

> **开源范围说明**
> - **本仓库包含**：完整 React 前端页面与样式、图表与分享海报、42 天合成演示数据，以及后端 [API 接口定义](docs/api.md) 与 [TypeScript 契约](app/src/contract.ts)。
> - **本仓库不包含**：任何个人健康记录、原始运动文件、账号凭据、后端服务实现、数据库或定时同步任务。默认打开即以本地合成数据运行，开箱即可体验。

## 界面预览

<div align="center">
  <img src="docs/assets/preview-insights.png" width="100%" alt="My Health 恢复与体征、热量消耗浅色主题、体能与疲劳长期分析" />
  <p><sub>恢复与体征基线（深色） · 热量消耗与月度趋势（浅色） · 体能与疲劳长期分析（深色，脱敏长期训练负荷曲线示例）</sub></p>
</div>

### 核心能力

| 模块 | 说明 |
| --- | --- |
| **概览看板** | 今日训练计划、本周运动进度、晨间体重、睡眠与 HRV、热量消耗与训练负荷一屏呈现 |
| **训练与准备度** | 综合电量、睡眠、负荷、HRV 与心率的准备度评分，支持周计划打卡与体能/疲劳长期分析 |
| **恢复与体征** | 睡眠四阶段分期比例条，夜间 HRV 平衡带、静息心率、睡眠时长与身体电量基线对比 |
| **热量与体成分** | 静息/日常/运动三项热量构成与多周期堆叠趋势，支持体重与体脂趋势查看 |
| **活动与海报** | 活动日历与列表双视图、按运动类型筛选、单次活动详情与可定制分享海报 |
| **深浅色主题** | 完整支持深色与浅色外观切换，开箱内置 42 天合成数据，无需后端即可体验全部界面 |

## 本地快速体验

需要 **Node.js 22.13** 或更高版本。在仓库根目录执行：

```sh
cd app
npm ci
npm run dev
```

打开终端提示的本地地址即可体验。页面顶部标有「演示模式 · 合成数据」，不会连接设备或发起真实后端请求，请勿录入个人信息。体检、GPS 地图、逐秒曲线等需要真实文件或后端配合的视图会显示空状态，演示模式中的状态打卡在刷新页面后重置。

常用命令（在 `app/` 目录执行）：

```sh
npm test          # 检查契约样例、合成数据与聚合逻辑
npm run build     # 生成静态演示构建产物
npm run preview   # 本地预览构建产物
```

## 接入自己的数据

1. 阅读 [后端接口定义](docs/api.md) 和 [TypeScript 路由契约](app/src/contract.ts)，可对照 [合成数据生成器](app/src/demo.ts) 核对字段结构。
2. 按 [佳明与高驰接入指南](docs/devices.md) 在你自己的私有服务中拉取并转换数据。高驰部分依据官方 MCP 文档整理，未在真实高驰设备或账号上实测。
3. 在 `app/` 目录构建正式接入模式，将生成的 `dist/` 部署到受保护私有站点的根路径，并由同一来源提供 `/data/` 与 `/api/` 接口：

```sh
cd app
npm run build -- --mode live
```

仅使用前端开发服务器无法完成设备同步。如需切回静态演示构建，重新执行 `npm run build` 即可。

## 高德地图 Key 获取

默认演示与本地轨迹绘制**无需**高德 Key。如果希望在活动详情页启用高德交互底图：

1. 登录 [高德开放平台控制台](https://console.amap.com/)。
2. 进入「应用管理」→「我的应用」→「创建新应用」→「添加 Key」。
3. 服务平台选择 **Web 端（JS API）**，并建议配置域名白名单。

浏览器端仅填写 Web Key，配套的安全密钥须保留在自己的私有服务端。详细代理配置见 [地图配置与代理说明](docs/api.md) 及 [高德官方申请步骤](https://lbs.amap.com/api/javascript-api-v2/prerequisites)。

## 隐私与限制

- **数据与凭据隔离**：真实健康数据、环境变量文件与密钥请放在代码仓库之外，不要放进 `public/`（Vite 会原样复制到构建产物）；所有 `VITE_*` 变量均视为公开值。
- **浏览器存储边界**：默认不加载第三方地图，也不把看板、FIT 文件或待同步打卡持久化到 IndexedDB；刷新前请先确认打卡已同步。体感备注、最大心率与同步时间保存在当前标签页的会话存储中，主题等界面偏好保留在本地存储。
- **单人私有部署**：后端服务须自行实现身份认证与权限校验，切勿让不同用户共用同一浏览器会话；生成分享海报或导出 CSV / JSON 前请确认路线、时间、文字与照片不含隐私信息。
- **指标口径说明**：准备度与训练建议为前端估算值，仅供个人训练记录参考；部分指标沿用佳明口径，其他设备来源可能无对应字段。

## 代码结构

| 内容 | 位置 |
| --- | --- |
| 页面与组件 | [app/src/pages/](app/src/pages/) · [app/src/components/](app/src/components/) |
| 视觉变量与样式 | [app/src/tokens.css](app/src/tokens.css) · [app/src/styles/](app/src/styles/) |
| 请求与演示数据 | [app/src/transport.ts](app/src/transport.ts) · [app/src/data.ts](app/src/data.ts) · [app/src/demo.ts](app/src/demo.ts) |
| 数据结构与契约 | [app/src/contract.ts](app/src/contract.ts) · [app/src/types.ts](app/src/types.ts) · [app/src/types/checkups.ts](app/src/types/checkups.ts) · [app/shared/wellness.d.mts](app/shared/wellness.d.mts) |
| 接入文档 | [docs/api.md](docs/api.md) · [docs/devices.md](docs/devices.md) |

## 许可证

本项目代码采用 [MIT License](LICENSE)。第三方依赖遵循各自许可协议；若在私有服务端使用 FIT SDK，请另行查阅其随包附带的许可条款。
