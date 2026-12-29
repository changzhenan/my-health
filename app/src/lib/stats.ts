import type { Activity, DailyRecord, DateWindow, RangeKey } from "../types";

export const RUN_SPORTS = new Set(["run", "trail_run", "treadmill_run", "track_running"]);

export const SPORT_LABELS: Record<string, string> = {
  run: "跑步",
  track_running: "操场跑",
  trail_run: "越野跑",
  treadmill_run: "跑步机跑",
  strength: "力量训练",
  pilates: "普拉提",
  badminton: "羽毛球",
  cycling: "骑行",
  hike: "徒步",
  hiit: "HIIT",
  indoor_cardio: "室内有氧",
  lap_swimming: "泳池游泳",
  pool_swim: "泳池游泳",
  breathwork: "呼吸引导",
  stair_climbing: "爬楼机",
  jump_rope: "跳绳",
  multi_sport: "复合运动",
  table_tennis: "乒乓球",
  yoga: "瑜伽",
  walk: "步行",
  fitness: "健身",
};

export const SPORT_COLORS: Record<string, string> = {
  run: "#ea580c",
  trail_run: "#0d9488",
  treadmill_run: "#f97316",
  strength: "#7c3aed",
  pilates: "#db2777",
  badminton: "#059669",
  cycling: "#0284c7",
  hike: "#92400e",
  hiit: "#e11d48",
  indoor_cardio: "#6366f1",
  lap_swimming: "#2563eb",
  pool_swim: "#2563eb",
  breathwork: "#14b8a6",
  table_tennis: "#d97706",
  yoga: "#a855f7",
  walk: "#64748b",
  fitness: "#4f46e5",
};

export function sportName(sport: string, fallback?: string | null): string {
  return SPORT_LABELS[sport] ?? fallback ?? sport;
}

export function sportColor(sport: string): string {
  return SPORT_COLORS[sport] ?? "#64748b";
}

export function isRun(activity: Activity): boolean {
  return RUN_SPORTS.has(activity.sport);
}

export function isOutdoorRun(activity: Activity): boolean {
  return isRun(activity) && activity.sport !== "treadmill_run";
}

/** 本地 YYYY-MM-DD 解析，避免 UTC 跨日偏移 */
export function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.slice(0, 10).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function formatLocalDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function shiftDays(dateStr: string, delta: number): string {
  const d = parseLocalDate(dateStr);
  d.setDate(d.getDate() + delta);
  return formatLocalDate(d);
}

export function daysBetween(start: string, end: string): number {
  const s = parseLocalDate(start);
  const e = parseLocalDate(end);
  return Math.max(1, Math.round((e.getTime() - s.getTime()) / 86400000) + 1);
}

export function weekStart(date: string): string {
  return shiftDays(date, -((parseLocalDate(date).getDay() + 6) % 7));
}

export const RANGE_PRESETS = [
  { value: "week", label: "周" },
  { value: "month", label: "月" },
  { value: "year", label: "年" },
  { value: "all", label: "全部" },
] as const;

export const ROLLING_PRESETS = [
  { value: "30", label: "近 30 天" },
  { value: "90", label: "近 90 天" },
] as const;

export function computeDateWindow(
  range: RangeKey,
  latestDate: string,
  earliestDate: string,
  offset = 0,
  customStart?: string,
  customEnd?: string,
  plans?: { date: string; plan?: string | null }[],
): DateWindow {
  let end = latestDate;
  let start = earliestDate;
  let label = "全部";
  const natural = range === "week" || range === "month" || range === "year";
  const lastPlan = range === "week" && plans?.reduce(
    (last, entry) => entry.plan?.trim() && entry.date > last ? entry.date : last, latestDate,
  );
  const maxOffset = lastPlan ? Math.floor((daysBetween(weekStart(latestDate), lastPlan) - 1) / 7) : 0;
  offset = natural ? Math.min(maxOffset, offset) : 0;
  let prevStart: string | null = null;
  if (natural) {
    const anchor = parseLocalDate(latestDate);
    const periodStart = (delta: number) => {
      if (range === "week") return shiftDays(weekStart(latestDate), delta * 7);
      const year = anchor.getFullYear();
      return formatLocalDate(range === "month"
        ? new Date(year, anchor.getMonth() + delta, 1)
        : new Date(year + delta, 0, 1));
    };
    start = periodStart(offset);
    if (offset !== 0) end = shiftDays(periodStart(offset + 1), -1);
    prevStart = periodStart(offset - 1);
    const unit = range === "week" ? "周" : range === "month" ? "月" : "年";
    if (offset === 0) label = "本" + unit;
    else if (offset === -1) label = range === "year" ? "去年" : "上" + unit;
    else if (range === "week") label = start.slice(5) + " 至 " + end.slice(5);
    else label = range === "month" ? start.slice(0, 7) : start.slice(0, 4) + "年";
  } else if (range === "custom") {
    end = customEnd || latestDate;
    start = customStart && customStart <= end ? customStart : shiftDays(end, -29);
    label = "自定义区间";
  } else if (range !== "all") {
    start = shiftDays(end, 1 - Number(range));
    label = `近 ${range} 天`;
  }

  const dayCount = daysBetween(start, end);
  let prevEnd = range === "all" ? null : shiftDays(start, -1);
  if (prevEnd && !prevStart) prevStart = shiftDays(prevEnd, 1 - dayCount);
  // Compare the current partial period with the same elapsed days in the previous period.
  if (natural && offset === 0 && prevStart && prevEnd) {
    const through = shiftDays(prevStart, dayCount - 1);
    if (through < prevEnd) prevEnd = through;
  }
  return { range, offset, canNext: offset < maxOffset, start, end, prevStart, prevEnd, dayCount, label,
    displayRange: `${start} 至 ${end}` };
}

export function inDateWindow<T extends { date: string }>(items: T[], start: string, end: string): T[] {
  return items.filter((item) => item.date >= start && item.date <= end);
}

/** 兼容旧调用 */
export function inRange<T extends { date: string }>(items: T[], start: string): T[] {
  return items.filter((item) => item.date >= start);
}

export function mean(values: Array<number | null | undefined>): number | null {
  const valid = values.filter((v): v is number => v != null && Number.isFinite(v));
  if (valid.length === 0) return null;
  return valid.reduce((total, v) => total + v, 0) / valid.length;
}

export function median(values: number[]): number | null {
  const sorted = values.filter(Number.isFinite).sort((left, right) => left - right);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function sum(values: Array<number | null | undefined>): number {
  return values.reduce<number>((total, v) => total + (v ?? 0), 0);
}

export function movingAverage(values: Array<number | null>, window: number): Array<number | null> {
  return values.map((_, index) => {
    const slice = values.slice(Math.max(0, index - window + 1), index + 1);
    const valid = slice.filter((v): v is number => v != null);
    if (valid.length === 0) return null;
    return valid.reduce((a, b) => a + b, 0) / valid.length;
  });
}

export function coverage<T extends object>(items: T[], field: keyof T, totalOverride?: number): { valid: number; total: number } {
  const total = totalOverride ?? items.length;
  const valid = items.filter((item) => item[field] != null).length;
  return { valid, total };
}

/** 返回 0=周一, 1=周二, ..., 6=周日 */
export function weekdayIndex(date: string): number {
  const day = parseLocalDate(date).getDay();
  return (day + 6) % 7;
}

export function monthKey(date: string): string {
  return date.slice(0, 7);
}

export function monthsInWindow(start: string, end: string): string[] {
  const months: string[] = [];
  const cursor = parseLocalDate(start);
  const last = parseLocalDate(end);
  while (cursor <= last) {
    months.push(monthKey(formatLocalDate(cursor)));
    cursor.setMonth(cursor.getMonth() + 1, 1);
  }
  return months;
}

export function groupActivitiesBySport(
  activities: Activity[],
): Array<{ sport: string; label: string; count: number; distance: number; duration: number; color: string }> {
  const map = new Map<string, { sport: string; label: string; count: number; distance: number; duration: number; color: string }>();
  for (const activity of activities) {
    const key = activity.sport;
    const entry = map.get(key) ?? {
      sport: key,
      label: sportName(key, activity.sport_label),
      count: 0,
      distance: 0,
      duration: 0,
      color: sportColor(key),
    };
    entry.count += 1;
    entry.distance += activity.distance_meters ?? 0;
    entry.duration += activity.duration_seconds ?? 0;
    map.set(key, entry);
  }
  return [...map.values()].sort((a, b) => b.duration - a.duration);
}

/** Include inactive periods in the volume trend. */
export function runningVolume(
  runs: Activity[],
  start: string,
  end: string,
  granularity: "day" | "week" | "month",
) {
  const periodOf = (date: string) => {
    if (granularity === "month") return monthKey(date);
    if (granularity === "week") return shiftDays(date, -weekdayIndex(date));
    return date;
  };
  const periods = new Map<string, { period: string; distanceKm: number; sessions: number }>();
  const cursor = parseLocalDate(granularity === "week" ? periodOf(start) : start);
  const last = parseLocalDate(end);
  while (cursor <= last) {
    const period = periodOf(formatLocalDate(cursor));
    periods.set(period, { period, distanceKm: 0, sessions: 0 });
    if (granularity === "month") cursor.setMonth(cursor.getMonth() + 1, 1);
    else cursor.setDate(cursor.getDate() + (granularity === "week" ? 7 : 1));
  }
  for (const run of runs) {
    if (run.date < start || run.date > end) continue;
    const entry = periods.get(periodOf(run.date));
    if (!entry) continue;
    entry.distanceKm += (run.distance_meters ?? 0) / 1000;
    entry.sessions += 1;
  }
  return [...periods.values()];
}

export function pctDelta(current: number | null, previous: number | null): number | null {
  if (current == null || previous == null || previous === 0) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

export function absDelta(current: number | null, previous: number | null): number | null {
  if (current == null || previous == null) return null;
  return current - previous;
}

export function latestDateOf(days: DailyRecord[], activities: Activity[]): string {
  const a = days.at(-1)?.date ?? "";
  const b = activities[0]?.date ?? "";
  return a >= b ? a || formatLocalDate(new Date()) : b;
}

export function earliestDateOf(days: DailyRecord[], activities: Activity[]): string {
  const dates = [days[0]?.date, activities.at(-1)?.date].filter((d): d is string => Boolean(d));
  return dates.sort()[0] ?? formatLocalDate(new Date());
}
