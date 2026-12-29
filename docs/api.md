# 前端需要哪些接口

[路由与请求体](../app/src/contract.ts) 引用 [指标类型](../app/src/types.ts)、[体检类型](../app/src/types/checkups.ts) 和 [打卡类型](../app/shared/wellness.d.mts)。下文约定服务行为。接入模式只访问同源地址，默认演示直接在前端响应。

## 首屏读取

全部使用 GET，路径前缀为 `/data/dashboard/`，忽略防缓存参数 `v`。成功返回 200 和 JSON。前六项都要响应，即使尚无记录。不要将整份设备响应透传到前端，数据浏览页可以导出收到的字段。

| 文件 | 响应类型 | 约定 |
| --- | --- | --- |
| overview.json | Overview | 总次数、跑量、最新活动和最新日记录，无记录时两项 latest 为 null |
| activities.json | ListData&lt;Activity&gt; | 按开始时间降序，稳定唯一的字符串 ID |
| daily-trends.json | ListData&lt;DailyRecord&gt; | 每个本地日期一行，升序 |
| weekly-summary.json | ListData&lt;PeriodSummary&gt; | 周一开始，ISO 周年和周数 YYYY-Www |
| monthly-summary.json | ListData&lt;PeriodSummary&gt; | 自然月 YYYY-MM |
| body-composition.json | BodyCompositionData | items 为测量明细，daily 为每日代表记录 |
| journal.json | JournalData | 可选，计划和活动通过 activity_id 关联 |
| running-records.json | RunningRecordsData | 可选，分段最佳成绩 |
| efficiency.json | EfficiencySnapshot | 可选，按需加载跑步效率 |
| map-diary.json | { cities: City[] } | 可选，nodes 为经度、纬度各乘十万后的整数对，edges 为两端节点下标和一个或多个 ids 下标 |

通用列表为空时返回 `{"schema_version":"1.0","count":0,"items":[]}`。体成分不用通用列表，空响应为

```json
{"schema_version":"1.0","generated_from":"adapter","measurement_count":0,"day_count":0,"items":[],"daily":[]}
```

日期用本地 YYYY-MM-DD。开始时间带时区偏移，体成分的晨间窗口按 UTC+8 的 04:00 至 12:00 前计算。数值用 JSON number，未知用 null 或省略可选字段。每日的 `resting_kcal_per_day` 表示全天静息热量，前端对今天按已过时间折算。不要填入已累计的静息热量或总热量。

## 按需读取与写入

| 方法和路径 | 成功响应 | 说明 |
| --- | --- | --- |
| GET /api/health/daily/{date} | DailyDetail | 单日 HRV 序列和分期睡眠，可选 |
| GET /api/checkups | CheckupsData | 无报告时返回 schema_version 和空 reports |
| GET /api/checkups/pdf/{id}.pdf | application/pdf | 可选，仅接受字母、数字、下划线和短横线组成的匿名 ID |
| GET /api/wellness | WellnessData | 初始化、回到前台及定时刷新。空响应为 {"checkins":[],"conditions":[]} |
| POST /api/wellness | WellnessData | JSON 请求体为 Operation，成功返回最新全集 |
| GET /api/sync/status | SyncStatusResponse | 最近同步时间、运行状态和剩余冷却秒数 |
| POST /api/sync/latest | SyncLatestResponse | 无请求体，由后端执行增量同步 |
| GET /data/raw/garmin/activities/{YYYY}/{MM}/activity_{id}.zip | application/zip | 可选，单个 FIT 文件的 ZIP，月份取活动本地日期 |

- 活动的 `detail_file` 非空时才请求 ZIP。路径按表中模板构造，忽略该字段中的实际地址。高驰可复用同一兼容路径。没有 FIT 时省略该字段即可查看摘要。只按已授权的活动 ID 提供文件，限制文件大小及解压后体积，禁止开放目录浏览。
- 打卡按操作 id 幂等，按 date 覆盖 checkin，按 entry.id 更新 condition。首次写入的 baseUpdatedAt 为 null。版本冲突返回 409 和 `{"error":"记录已被其他设备更新"}`，客户端保留待同步操作。仅做只读展示时写入应明确返回失败。
- 同步响应至少包含 status、syncedAt 和 newActivitiesCount。时间为带时区的 ISO 字符串或 null。ok 和 weight_only 触发重新读取，cooldown 可附 retryAfterSeconds，in_progress 表示稍后再试，error 附脱敏错误文案。同步完成后再返回 ok。
- 缺失的可选数据可以返回 404。受保护的响应设置 `Cache-Control: private, no-store`，对所有读写做鉴权，对写请求核验来源并防止跨站请求。错误响应仅返回安全文案，避免记录请求体、令牌或真实路径。不要让单页应用回退逻辑把缺失接口改成 200 HTML。

## 高德地图配置（可选）

接入模式下，`VITE_ENABLE_MAPS=true` 会开启第三方底图请求，服务商可能获知查看区域。默认仅在本地绘制轨迹。请先确认地图服务许可和隐私要求。

如需活动详情页的高德 JS API 交互地图，按以下步骤配置。

1. 登录 [高德开放平台控制台](https://console.amap.com/)，首次使用先注册开发者。进入应用管理，创建或选择应用，点击「添加 Key」。服务平台选择 **Web 端（JS API）**，建议限定允许使用的站点域名。[官方申请指南](https://lbs.amap.com/api/javascript-api-v2/prerequisites)
2. 创建后会得到 Web Key 和配套的安全密钥。按 [高德安全密钥代理指南](https://lbs.amap.com/api/javascript-api-v2/guide/abc/jscode) 在自己的服务端配置同源 `/_AMapService` 代理。客户端会在加载 JS API 前设置这个地址。安全密钥只由代理附加，禁止写入前端变量、仓库或访问日志。本仓不提供代理实现。
3. 在本地 `app/.env.live.local` 写入以下两项并替换占位值。Web Key 会出现在浏览器中，安全密钥不能填在这里。

```dotenv
VITE_ENABLE_MAPS=true
VITE_AMAP_KEY=替换为你的Web端Key
```

4. 在 `app/` 运行 `npm run build -- --mode live`，部署后打开有轨迹的活动验证地图。地图日记和分享图使用单独的底图请求，受相同的地图开关控制。开启后第三方服务可能获知查看区域，交互地图还会将轨迹交给第三方脚本处理。要保持纯本地绘制，请关闭开关并重新构建。

## 离线缓存（可选）

仅在单人、专用设备上考虑设置 `VITE_OFFLINE_CACHE=true`。它会在浏览器 IndexedDB 中保留看板快照、活动包和打卡队列，可能在网络或鉴权失败时显示旧数据。切换用户、退出或停用缓存时务必清理站点存储。更改开关后需要重新构建。
