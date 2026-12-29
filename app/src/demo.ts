import type { DashboardFiles, ReadRoutes, WriteRoutes } from "./contract";
import type { Activity, DailyRecord, PeriodSummary } from "./types";
import type { WellnessData } from "../shared/wellness.mjs";

const list = <T>(items: T[]) => ({ schema_version: "1.0", count: items.length, items });

function localDay(now: Date, offset: number) {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 12);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(value => String(value).padStart(2, "0")).join("-");
}

function isoWeek(date: string) {
  const thursday = new Date(date);
  thursday.setUTCDate(thursday.getUTCDate() + 4 - (thursday.getUTCDay() || 7));
  const year = thursday.getUTCFullYear();
  const week = 1 + Math.floor((thursday.getTime() - Date.UTC(year, 0, 1)) / 604800000);
  return `${year}-W${String(week).padStart(2, "0")}`;
}

function periods(rows: Activity[], key: (date: string) => string) {
  const result = new Map<string, PeriodSummary>();
  for (const row of [...rows].reverse()) {
    const period = key(row.date);
    const summary = result.get(period) ?? {
      period, activity_count: 0, total_duration_seconds: 0, strength_sessions: 0,
      running_sessions: 0, running_distance_meters: 0, running_duration_seconds: 0,
    };
    summary.activity_count++;
    summary.total_duration_seconds += row.duration_seconds ?? 0;
    if (row.sport === "run") {
      summary.running_sessions++;
      summary.running_distance_meters += row.distance_meters ?? 0;
      summary.running_duration_seconds += row.duration_seconds ?? 0;
    } else if (row.sport === "strength") summary.strength_sessions++;
    result.set(period, summary);
  }
  return list([...result.values()]);
}

/** Generated from the calendar and simple cycles. No files, network or device APIs. */
export function demoFiles(now: Date): DashboardFiles {
  const days: DailyRecord[] = Array.from({ length: 42 }, (_, i) => {
    const sleep = 420 + (i % 6) * 12;
    const deep = 65 + (i % 4) * 8;
    const rem = 85 + (i % 5) * 7;
    return {
      date: localDay(now, i - 41), steps: 6000 + i % 7 * 850,
      sleep_duration_seconds: sleep * 60, sleep_score: 78 + i % 9,
      sleep_deep_seconds: deep * 60, sleep_rem_seconds: rem * 60,
      sleep_light_seconds: (sleep - deep - rem) * 60, sleep_awake_seconds: (12 + i % 8) * 60,
      sleep_need_minutes: 450, sleep_average_stress_level: 15 + i % 6,
      resting_heart_rate_bpm: 55 + i % 4, hrv_last_night_average_ms: 50 + i % 7,
      hrv_baseline_low_ms: 46, hrv_baseline_high_ms: 60,
      hrv_weekly_average_ms: i < 6 ? null : 53, hrv_status: i < 6 ? null : "BALANCED",
      body_battery_latest: 60 + i % 7 * 4, average_stress_level: 22 + i % 8,
      calories_active_kcal: 460 + i % 6 * 30, resting_kcal_per_day: 1500,
    };
  });
  const activities: Activity[] = days.flatMap(({ date }, i) => {
    if (i % 2 === 0) return [];
    const run = i % 6 !== 3;
    const km = 4 + i % 3;
    const pace = 360 + i % 5 * 5;
    return [{
      id: `demo-${date}`, date, started_at: date + "T07:00:00+08:00",
      name: run ? "示例轻松跑" : "示例力量课", sport: run ? "run" : "strength",
      distance_meters: run ? km * 1000 : null, duration_seconds: run ? km * pace : 1800,
      average_heart_rate_bpm: 125 + i % 12, average_pace_seconds_per_km: run ? pace : null,
      calories_kcal: run ? 320 : 160,
      activity_training_load: run ? km * 9 + i % 5 : 25 + i % 7,
    }];
  }).reverse();
  const measurements = days.map(({ date }, i) => ({
    measurement_id: `sample-${date}`, date, measured_at: date + "T07:00:00+08:00",
    metrics: { weight_kg: 65 + i % 5 / 10, body_fat_percent: 20 + i % 3 / 10 },
  }));
  const meta = { schema_version: "1.0", generated_from: "synthetic" };
  return {
    "overview.json": {
      ...meta, activity_count: activities.length, latest_activity: activities[0],
      latest_daily_record: days.at(-1) ?? null,
      running_distance_meters_total: activities.reduce((sum, a) => sum + (a.distance_meters ?? 0), 0),
    },
    "activities.json": list(activities),
    "daily-trends.json": list(days),
    "weekly-summary.json": periods(activities, isoWeek),
    "monthly-summary.json": periods(activities, date => date.slice(0, 7)),
    "body-composition.json": {
      ...meta, measurement_count: measurements.length, day_count: measurements.length,
      items: measurements, daily: measurements,
    },
    "journal.json": list(activities.map(({ id, date, name }) => ({
      id: "plan-" + id, activity_id: id, date, plan: name, result: "done" as const,
    }))),
    "map-diary.json": { cities: [] },
  };
}

const wellness: WellnessData = { checkins: [], conditions: [] };

export function demoResponse(path: string, init?: RequestInit): Response {
  const route = path.split("?")[0];
  const method = init?.method ?? "GET";
  if (method === "GET" && route.startsWith("/data/dashboard/")) {
    const files = demoFiles(new Date());
    const name = route.slice("/data/dashboard/".length) as keyof DashboardFiles;
    if (Object.hasOwn(files, name)) return Response.json(files[name]);
  }
  if (route === "/api/wellness") {
    if (method === "POST") {
      const op: WriteRoutes["/api/wellness"]["body"] = JSON.parse(String(init?.body));
      if (op.type === "checkin") {
        wellness.checkins = [op.entry, ...wellness.checkins.filter(row => row.date !== op.entry.date)];
      } else {
        wellness.conditions = [op.entry, ...wellness.conditions.filter(row => row.id !== op.entry.id)];
      }
    }
    if (method === "POST" || method === "GET") return Response.json(wellness);
  }
  if (method === "GET" && route === "/api/checkups") {
    return Response.json({ schema_version: "1.0", reports: [] } satisfies ReadRoutes["/api/checkups"]);
  }
  if (method === "GET" && route === "/api/sync/status") {
    return Response.json({
      syncedAt: null, lastVitalsSyncAt: null, lastPollAt: null, newActivitiesCount: 0,
      status: "demo", inProgress: false, cooldownRemainingSeconds: 0,
    } satisfies ReadRoutes["/api/sync/status"]);
  }
  if (method === "POST" && route === "/api/sync/latest") {
    return Response.json({
      status: "error", syncedAt: null, newActivitiesCount: 0, error: "演示模式未连接设备",
    } satisfies WriteRoutes["/api/sync/latest"]["response"]);
  }
  return Response.json({ error: "演示模式没有这项数据" }, { status: 404 });
}
