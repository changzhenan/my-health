# 把运动数据接入 My Health

数据流为「手表 → 厂商服务 → 自己的私有适配器 → 同源接口 → 前端」。同步、鉴权、去重与存储都在你控制的服务内完成。先用一条活动检查单位和日期，再同步更长时间段。请勿在公开仓库、Issue 或截图中附上真实响应。

## 佳明 Garmin Connect

1. 先让手表同步至 Garmin Connect，核对网站上能看到目标活动。只想验证单次活动时，可按 [官方导出指南](https://support.garmin.com/zh-TW/?faq=W1TvTPW8JZ6LfJSfK512Q8) 在网页版活动详情导出原始文件。原始格式因设备而异，只有 FIT 文件适合这里的逐秒详情解析。
2. 个人自动同步可查看 [Personal API FAQ](https://developer.garmin.com/gc-developer-program/personal/personal-faq/)。在支持该功能的 Garmin Connect 网页账号中生成 Personal API Key。仅在私有服务端按官方说明换取访问令牌。令牌到期重新换取，密钥到期则需重新生成。多用户产品请另查 [Garmin 开发者计划](https://developer.garmin.com/gc-developer-program/)。
3. 按 [Personal API Swagger](https://developer.garmin.com/gc-developer-program/personal/swagger-docs) 对应账号区域的定义分页读取活动列表（`GET /activitylist-service/activities/search/activities`），按需下载单次文件（`GET /download-service/files/activity/{activityId}`）。按日期分别请求日摘要、睡眠、HRV 等可用数据。不要假设每个账号都能获取相同字段。
4. 第一次只取最近几天，后续从上次成功日期向前重叠一两天，按来源和活动 ID 更新，按本地日期合并日记录。限流时退避，部分失败时保留旧值，不把失败的请求当成空数据。
5. 将结果转换为下表的字段，重算周/月统计，再统一发布 [首屏六个响应](api.md)。由私有服务的 `POST /api/sync/latest` 触发此流程。在跑通前保持演示模式。

## 高驰 COROS MCP

**按官方文档整理，未使用高驰账号或设备实测。** 具体工具名、字段、单位和权限以连接后列出的定义为准。

1. 将手表同步到 COROS App。在可信 MCP 客户端里添加官方 COROS 连接器，或按 [中文接入指南](https://github.com/coroslab/COROS-MCP/blob/main/docs/zh/getting-started.md) 添加 `https://mcp.coros.com/mcp`。中国大陆账号若通用地址不可用，可使用 `https://mcpcn.coros.com/mcp`。通过官方授权页面登录。
2. 核对客户端对健康数据的处理方式和授权范围。只使用查询类工具，关闭不需要的写入能力。MCP 也可能支持修改训练计划，接入看板不需要此操作。详见 [COROS 官方说明](https://support.coros.com/hc/en-us/articles/53181619102996-Build-on-COROS-MCP)。
3. 先查询一条活动和同一天的日摘要。可以给客户端以下指令。

   > 只读查询最近一次跑步及当日睡眠、静息心率和步数。列出返回字段、单位和时区。不要调用写入工具，不要返回账号标识、轨迹坐标或设备信息。未知值保留为空。

4. 在私有适配器内根据实际结构取值，用下表转换后再交给同一组接口。先与 App 核对日期、距离和时长，再扩大查询窗口。MCP 连接本身不会自动更新网页，定时查询及发布需要自行实现。

## 共用映射

| 含义 | 佳明常见字段 | 高驰按实际工具输出取值 | 前端字段 |
| --- | --- | --- | --- |
| 活动标识 | activityId | 稳定活动 ID | id，转成字符串，加来源前缀或映射为不透明 ID |
| 本地开始时间 | startTimeLocal | 开始时间与时区 | started_at 和 date，跨午夜按开始日 |
| 运动项目 | activityType.typeKey | 运动类型或枚举 | sport，如 run、trail_run、cycling、strength |
| 距离 | distance | 确认米或公里 | distance_meters，公里乘 1000 |
| 计时时长 | duration | 确认秒或毫秒 | duration_seconds，毫秒除 1000 |
| 平均心率 | averageHR | 平均心率 | average_heart_rate_bpm |
| 睡眠时长 | sleepTimeSeconds | 总睡眠时长 | sleep_duration_seconds，按来源归属日 |
| 夜间 HRV | 夜间平均值 | 仅使用同口径夜间均值 | hrv_last_night_average_ms |
| 每日步数、静息心率 | 日摘要 | 日健康数据 | steps、resting_heart_rate_bpm |

以下为虚构的转换结果。假设原始距离为 5 公里、计时为 1,800,000 毫秒，配速为 1800 ÷ 5 = 360 秒/公里。距离为零或时长缺失时配速留空。

```json
{
  "schema_version": "1.0",
  "count": 1,
  "items": [{
    "id": "sample-1",
    "date": "2030-01-01",
    "started_at": "2030-01-01T07:00:00+08:00",
    "sport": "run",
    "name": "示例跑步",
    "distance_meters": 5000,
    "duration_seconds": 1800,
    "average_pace_seconds_per_km": 360
  }]
}
```

用白名单挑选字段。未知值不补零，不把高驰的恢复指标冒充佳明 Body Battery、HRV 平衡带或原生训练负荷。没有体成分时仍然返回约定的空对象。最后连续同步两次，检查活动数不会重复增长，周、月跑量与活动明细一致。
