import type { SyncLatestResponse, SyncStatusResponse } from "./contract";
import { healthFetch } from "./transport";
import type { Activity, BodyCompositionData, DailyDetail, DailyRecord, DashboardData, EfficiencySnapshot, JournalData, ListData, Overview, PeriodSummary, RunningRecordsData } from "./types";
import { loadCachedDashboard, saveCachedDashboard } from "./lib/offline-db";

async function readJson<T>(file: string): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 6000);
  try {
    const response = await healthFetch(`/data/dashboard/${file}?v=${Date.now()}`, {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`读取数据失败：${file}（HTTP ${response.status}）`);
    return (await response.json()) as Promise<T>;
  } finally {
    window.clearTimeout(timer);
  }
}

const EMPTY_JOURNAL: JournalData = { schema_version: "1.0", count: 0, items: [] };

async function readOptionalJson<T>(file: string, fallback: T): Promise<T> {
  return (await readJson<T>(file).catch(() => fallback)) ?? fallback;
}

export async function loadDashboard(): Promise<DashboardData> {
  const [overview, activities, daily, weekly, monthly, bodyComposition, journal, runningRecords] = await Promise.all([
    readJson<Overview>("overview.json"),
    readJson<ListData<Activity>>("activities.json"),
    readJson<ListData<DailyRecord>>("daily-trends.json"),
    readJson<ListData<PeriodSummary>>("weekly-summary.json"),
    readJson<ListData<PeriodSummary>>("monthly-summary.json"),
    readJson<BodyCompositionData>("body-composition.json"),
    readOptionalJson("journal.json", EMPTY_JOURNAL),
    readOptionalJson<RunningRecordsData | null>("running-records.json", null),
  ]);
  return { overview, activities, daily, weekly, monthly, bodyComposition, journal, runningRecords };
}

export function loadEfficiencySnapshot(): Promise<EfficiencySnapshot | null> {
  return readOptionalJson<EfficiencySnapshot | null>("efficiency.json", null);
}

const dailyDetailCache = new Map<string, Promise<DailyDetail | null>>();

export function loadDailyDetail(date: string): Promise<DailyDetail | null> {
  const cached = dailyDetailCache.get(date);
  if (cached) return cached;
  const task = (async () => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 6000);
    try {
      const response = await healthFetch(`/api/health/daily/${date}?v=${Date.now()}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) return null;
      return (await response.json()) as DailyDetail;
    } catch {
      return null;
    } finally {
      window.clearTimeout(timer);
    }
  })().then((result) => {
    if (!result) dailyDetailCache.delete(date);
    return result;
  });
  dailyDetailCache.set(date, task);
  return task;
}

export interface DashboardLoadResult {
  data: DashboardData;
  source: "network" | "cache";
  syncedAt: number;
}

export async function fetchSyncStatus(): Promise<SyncStatusResponse | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4000);
  try {
    const response = await healthFetch(`/api/sync/status?v=${Date.now()}`, {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) return null;
    return (await response.json()) as SyncStatusResponse;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function triggerLatestSync(): Promise<SyncLatestResponse> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 175_000);
  try {
    const response = await healthFetch("/api/sync/latest", {
      method: "POST",
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    let payload: Partial<SyncLatestResponse> | null = null;
    try {
      payload = (await response.json()) as Partial<SyncLatestResponse>;
    } catch {
      payload = null;
    }
    const status = payload?.status;
    const success = response.ok && (status === "ok" || status === "weight_only");
    if (payload && (success || status === "cooldown" || status === "in_progress" || status === "error")) {
      return {
        syncedAt: typeof payload.syncedAt === "string" ? payload.syncedAt : null,
        newActivitiesCount: Number(payload.newActivitiesCount) || 0,
        weight: payload.weight,
        status,
        retryAfterSeconds: payload.retryAfterSeconds,
        error: payload.error,
      };
    }
    if (!response.ok) {
      throw new Error(`同步接口返回 HTTP ${response.status}`);
    }
    throw new Error("同步接口返回格式不正确");
  } finally {
    window.clearTimeout(timer);
  }
}

export async function loadInstantCache(): Promise<DashboardLoadResult | null> {
  const cached = await loadCachedDashboard();
  if (!cached) return null;
  return { data: cached.data, source: "cache", syncedAt: cached.savedAt };
}

export async function loadDashboardWithCache(): Promise<DashboardLoadResult> {
  try {
    const fresh = await loadDashboard();
    const syncedAt = await saveCachedDashboard(fresh);
    return { data: fresh, source: "network", syncedAt };
  } catch (networkError) {
    const cached = await loadCachedDashboard();
    if (cached) {
      return { data: cached.data, source: "cache", syncedAt: cached.savedAt };
    }
    throw networkError;
  }
}

export interface DashboardFileMeta {
  key: keyof DashboardData;
  file: string;
  title: string;
  description: string;
  records: "single" | "list";
}

export const DASHBOARD_FILES: DashboardFileMeta[] = [
  { key: "overview", file: "overview.json", title: "总览快照", description: "累计跑量、最新活动与最新日记录", records: "single" },
  { key: "activities", file: "activities.json", title: "活动列表", description: "全部运动记录与摘要字段", records: "list" },
  { key: "daily", file: "daily-trends.json", title: "每日趋势", description: "睡眠、HRV、步数、静息心率、压力与 Body Battery", records: "list" },
  { key: "weekly", file: "weekly-summary.json", title: "周汇总", description: "按 ISO 周聚合的跑量与训练次数", records: "list" },
  { key: "monthly", file: "monthly-summary.json", title: "月汇总", description: "按自然月聚合的跑量与训练次数", records: "list" },
  { key: "bodyComposition", file: "body-composition.json", title: "体重与体成分", description: "只比较晨间称重（04:00–11:59）的体重、体脂率与肌肉量趋势，另附晚间→次日晨间差值", records: "list" },
  { key: "journal", file: "journal.json", title: "训练计划与日志", description: "每日训练计划、完成状态、体感 RPE 与周度小结", records: "list" },
  { key: "runningRecords", file: "running-records.json", title: "个人跑步纪录", description: "1 km、5 km、10 km、半马、全马与最长距离最佳纪录", records: "list" },
];

export function filePayload(data: DashboardData, key: keyof DashboardData): unknown {
  return data[key];
}

export function fileRows(data: DashboardData, key: keyof DashboardData): Array<Record<string, unknown>> {
  const payload = data[key] as unknown as Record<string, unknown> | null;
  if (payload && Array.isArray(payload.items)) {
    return payload.items as Array<Record<string, unknown>>;
  }
  return payload ? [payload] : [];
}

export function downloadFile(filename: string, content: string, type: string): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function downloadAsJson(filename: string, payload: unknown): void {
  downloadFile(filename, JSON.stringify(payload, null, 2), "application/json");
}

export function downloadAsCsv(filename: string, rows: Array<Record<string, unknown>>): void {
  if (rows.length === 0) return;
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const escape = (value: unknown) => {
    if (value == null) return "";
    const text = typeof value === "object" ? JSON.stringify(value) : String(value);
    const safe = typeof value === "string" && /^\s*[=+@-]/.test(text) ? "'" + text : text;
    return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  const lines = [columns.map(escape).join(","), ...rows.map((row) => columns.map((column) => escape(row[column])).join(","))];
  downloadFile(filename, `\uFEFF${lines.join("\n")}`, "text/csv;charset=utf-8");
}
