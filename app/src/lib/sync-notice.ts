import type { SyncLatestResponse } from "../contract";

export function syncResultNotice({ status, weight, newActivitiesCount }: SyncLatestResponse) {
  const weightOnly = status === "weight_only";
  const messages = weightOnly ? [] : ["数据同步完成"];
  if (newActivitiesCount > 0) messages.push(`新增 ${newActivitiesCount} 条活动`);
  if (weight?.status === "updated" || weight?.status === "current") {
    const label = weight.status === "updated" ? "今日体重已更新" : "今日体重已同步";
    messages.push(`${label} ${weight.kg.toFixed(1)} kg`);
  } else if (weight?.status === "unavailable") {
    messages.push("体重同步失败，暂未获取今日体重");
  } else if (weight?.status === "missing") {
    messages.push("暂无今日体重，下次同步时重试");
  }
  if (weightOnly) messages.push("活动和体征暂未同步，请稍后重试");
  return {
    tone: weightOnly || weight?.status === "unavailable" ? "warn" : "ok",
    text: messages.join(" · "),
  } as const;
}
