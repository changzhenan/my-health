import type { Activity, DailyRecord } from "../types";
import type { ActivityDetail, HeartRateZone, SamplePoint, Split, TrackPoint } from "./fit";
import { daysBetween, formatLocalDate, isRun, mean, parseLocalDate, shiftDays, sportName } from "./stats";

/* ------------------------------------------------------------------ */
/*  通用                                                               */
/* ------------------------------------------------------------------ */

const SPORT_EN: Record<string, string> = {
  run: "RUN",
  trail_run: "TRAIL RUN",
  treadmill_run: "TREADMILL",
  track_running: "TRACK",
  strength: "STRENGTH",
  pilates: "PILATES",
  badminton: "BADMINTON",
  cycling: "RIDE",
  hike: "HIKE",
  hiit: "HIIT",
  indoor_cardio: "CARDIO",
  lap_swimming: "SWIM",
  pool_swim: "SWIM",
  breathwork: "BREATH",
  table_tennis: "TABLE TENNIS",
  yoga: "YOGA",
  walk: "WALK",
  fitness: "WORKOUT",
  stair_climbing: "STAIRS",
  jump_rope: "JUMP ROPE",
  multi_sport: "MULTISPORT",
};

export function sportEnglish(sport: string): string {
  return SPORT_EN[sport] ?? "WORKOUT";
}

const WEEKDAY_EN = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const WEEKDAY_CN = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

export function dotDate(date: string): string {
  return date.slice(0, 10).replaceAll("-", ".");
}

export function weekdayEn(date: string): string {
  return WEEKDAY_EN[parseLocalDate(date).getDay()];
}

export function weekdayCn(date: string): string {
  return WEEKDAY_CN[parseLocalDate(date).getDay()];
}

function isoWeek(dateStr: string): { year: number; week: number } {
  const d = parseLocalDate(dateStr);
  const target = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = (target.getUTCDay() + 6) % 7;
  target.setUTCDate(target.getUTCDate() - dayNum + 3);
  const firstThursday = new Date(Date.UTC(target.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((target.getTime() - firstThursday.getTime()) / 86400000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
  return { year: target.getUTCFullYear(), week };
}

function mondayOf(date: string): string {
  const d = parseLocalDate(date);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return formatLocalDate(d);
}

function monthStart(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

function monthEnd(date: string): string {
  const d = parseLocalDate(monthStart(date));
  d.setMonth(d.getMonth() + 1);
  d.setDate(0);
  return formatLocalDate(d);
}

function inRange<T extends { date: string }>(items: T[], start: string, end: string): T[] {
  return items.filter((item) => item.date >= start && item.date <= end);
}

/* ------------------------------------------------------------------ */
/*  时间段                                                             */
/* ------------------------------------------------------------------ */

export type PeriodKind = "week" | "last-week" | "month" | "last-month" | "year" | "window" | "custom";

export const PERIOD_OPTIONS: Array<{ value: PeriodKind; label: string }> = [
  { value: "week", label: "本周" },
  { value: "last-week", label: "上周" },
  { value: "month", label: "本月" },
  { value: "last-month", label: "上月" },
  { value: "year", label: "今年" },
  { value: "window", label: "近 90 天" },
  { value: "custom", label: "自定义" },
];

export interface PeriodRange {
  kind: PeriodKind;
  start: string;
  end: string;
  prevStart: string;
  prevEnd: string;
  /** 海报主标题，例如「第 51 周」「12 月」 */
  title: string;
  /** 英文小标题 */
  kicker: string;
  /** 日期副标题 */
  subtitle: string;
  /** 环比文案，例如「较上周」 */
  compareLabel: string;
  /** 文件名片段 */
  slug: string;
}

export interface PeriodInput {
  today: string;
  windowStart: string;
  windowEnd: string;
  customStart: string;
  customEnd: string;
}

function shortRange(start: string, end: string): string {
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  return sameYear ? `${dotDate(start).slice(5)} – ${dotDate(end).slice(5)}` : `${dotDate(start)} – ${dotDate(end)}`;
}

export function resolvePeriod(kind: PeriodKind, input: PeriodInput): PeriodRange {
  const { today } = input;

  if (kind === "week" || kind === "last-week") {
    const start = shiftDays(mondayOf(today), kind === "week" ? 0 : -7);
    const end = shiftDays(start, 6);
    const { year, week } = isoWeek(start);
    return {
      kind,
      start,
      end,
      prevStart: shiftDays(start, -7),
      prevEnd: shiftDays(start, -1),
      title: `第 ${week} 周`,
      kicker: "WEEKLY REPORT",
      subtitle: `${year} · ${shortRange(start, end)}`,
      compareLabel: "较上周",
      slug: `${year}-W${String(week).padStart(2, "0")}`,
    };
  }

  if (kind === "month" || kind === "last-month") {
    const anchor = parseLocalDate(monthStart(today));
    if (kind === "last-month") anchor.setMonth(anchor.getMonth() - 1);
    const start = formatLocalDate(anchor);
    const end = monthEnd(start);
    const prev = parseLocalDate(start);
    prev.setMonth(prev.getMonth() - 1);
    const prevStart = formatLocalDate(prev);
    return {
      kind,
      start,
      end,
      prevStart,
      prevEnd: monthEnd(prevStart),
      title: `${anchor.getMonth() + 1} 月`,
      kicker: "MONTHLY REPORT",
      subtitle: `${anchor.getFullYear()} · ${shortRange(start, end)}`,
      compareLabel: "较上月",
      slug: start.slice(0, 7),
    };
  }

  if (kind === "year") {
    const year = today.slice(0, 4);
    const prevYear = String(Number(year) - 1);
    return {
      kind,
      start: `${year}-01-01`,
      end: `${year}-12-31`,
      prevStart: `${prevYear}-01-01`,
      prevEnd: `${prevYear}-12-31`,
      title: `${year}`,
      kicker: "YEAR IN SPORT",
      subtitle: `${year}.01.01 – 至今`,
      compareLabel: "较去年",
      slug: year,
    };
  }

  const rawStart = kind === "window" ? input.windowStart : input.customStart || shiftDays(today, -29);
  const rawEnd = kind === "window" ? input.windowEnd : input.customEnd || today;
  const start = rawStart <= rawEnd ? rawStart : rawEnd;
  const end = rawStart <= rawEnd ? rawEnd : rawStart;
  const span = daysBetween(start, end);
  const subtitle =
    start.slice(0, 4) === end.slice(0, 4) ? `${start.slice(0, 4)} · ${shortRange(start, end)}` : shortRange(start, end);
  return {
    kind,
    start,
    end,
    prevStart: shiftDays(start, -span),
    prevEnd: shiftDays(start, -1),
    title: `${span} 天运动报告`,
    kicker: "PERIOD REPORT",
    subtitle,
    compareLabel: `较前 ${span} 天`,
    slug: `${start}_${end}`,
  };
}

/* ------------------------------------------------------------------ */
/*  时间段海报数据                                                     */
/* ------------------------------------------------------------------ */

export interface PeriodBucket {
  key: string;
  label: string;
  runMinutes: number;
  otherMinutes: number;
  runKm: number;
  future: boolean;
}

export interface SportSlice {
  sport: string;
  label: string;
  count: number;
  seconds: number;
}

export interface PeriodShareModel {
  kind: "period";
  range: PeriodRange;
  activityCount: number;
  activeDays: number;
  durationSeconds: number;
  calories: number;
  runCount: number;
  runDistanceMeters: number;
  runDurationSeconds: number;
  avgRunPace: number | null;
  avgHeartRate: number | null;
  prevRunDistanceMeters: number;
  prevDurationSeconds: number;
  longestRun: Activity | null;
  fastestRun: Activity | null;
  sports: SportSlice[];
  buckets: PeriodBucket[];
  bucketUnit: "day" | "week" | "month";
  recovery: { sleepSeconds: number | null; sleepScore: number | null; restingHr: number | null; hrv: number | null } | null;
  tagline: string;
}

function buildBuckets(range: PeriodRange, activities: Activity[], today: string): { buckets: PeriodBucket[]; unit: "day" | "week" | "month" } {
  const span = daysBetween(range.start, range.end);
  const unit: "day" | "week" | "month" = span <= 31 ? "day" : span <= 140 ? "week" : "month";
  const map = new Map<string, PeriodBucket>();
  const order: string[] = [];

  const keyOf = (date: string) => (unit === "day" ? date : unit === "week" ? mondayOf(date) : date.slice(0, 7));

  if (unit === "day") {
    for (let i = 0; i < span; i += 1) {
      const date = shiftDays(range.start, i);
      const d = parseLocalDate(date);
      const label = span <= 7 ? WEEKDAY_CN[d.getDay()].slice(1) : String(d.getDate());
      order.push(date);
      map.set(date, { key: date, label, runMinutes: 0, otherMinutes: 0, runKm: 0, future: date > today });
    }
  } else if (unit === "week") {
    for (let cursor = mondayOf(range.start); cursor <= range.end; cursor = shiftDays(cursor, 7)) {
      const d = parseLocalDate(cursor);
      order.push(cursor);
      map.set(cursor, { key: cursor, label: `${d.getMonth() + 1}/${d.getDate()}`, runMinutes: 0, otherMinutes: 0, runKm: 0, future: cursor > today });
    }
  } else {
    const cursor = parseLocalDate(monthStart(range.start));
    while (formatLocalDate(cursor) <= range.end) {
      const key = formatLocalDate(cursor).slice(0, 7);
      order.push(key);
      map.set(key, { key, label: `${cursor.getMonth() + 1}`, runMinutes: 0, otherMinutes: 0, runKm: 0, future: `${key}-01` > today });
      cursor.setMonth(cursor.getMonth() + 1);
    }
  }

  for (const activity of activities) {
    const bucket = map.get(keyOf(activity.date));
    if (!bucket) continue;
    const minutes = (activity.duration_seconds ?? 0) / 60;
    if (isRun(activity)) {
      bucket.runMinutes += minutes;
      bucket.runKm += (activity.distance_meters ?? 0) / 1000;
    } else {
      bucket.otherMinutes += minutes;
    }
  }

  return { buckets: order.map((key) => map.get(key) as PeriodBucket), unit };
}

export function buildPeriodModel(
  range: PeriodRange,
  allActivities: Activity[],
  allDays: DailyRecord[],
  today: string,
): PeriodShareModel {
  const activities = inRange(allActivities, range.start, range.end);
  const prev = inRange(allActivities, range.prevStart, range.prevEnd);
  const runs = activities.filter(isRun);

  const runDistanceMeters = runs.reduce((total, a) => total + (a.distance_meters ?? 0), 0);
  const runDurationSeconds = runs.reduce((total, a) => total + (a.duration_seconds ?? 0), 0);
  const durationSeconds = activities.reduce((total, a) => total + (a.duration_seconds ?? 0), 0);
  const calories = activities.reduce((total, a) => total + (a.calories_kcal ?? 0), 0);

  const longestRun = runs.reduce<Activity | null>((best, a) => ((a.distance_meters ?? 0) > (best?.distance_meters ?? 0) ? a : best), null);
  const fastestRun = runs
    .filter((a) => (a.distance_meters ?? 0) >= 3000 && a.average_pace_seconds_per_km)
    .reduce<Activity | null>((best, a) => (!best || (a.average_pace_seconds_per_km ?? 1e9) < (best.average_pace_seconds_per_km ?? 1e9) ? a : best), null);

  const sportMap = new Map<string, SportSlice>();
  for (const activity of activities) {
    const key = isRun(activity) ? "run" : activity.sport;
    const slice = sportMap.get(key) ?? { sport: key, label: sportName(key, activity.sport_label), count: 0, seconds: 0 };
    slice.count += 1;
    slice.seconds += activity.duration_seconds ?? 0;
    sportMap.set(key, slice);
  }
  const sports = [...sportMap.values()].sort((a, b) => b.seconds - a.seconds);

  const { buckets, unit } = buildBuckets(range, activities, today);

  const days = inRange(allDays, range.start, range.end);
  const recovery = days.length
    ? {
        sleepSeconds: mean(days.map((d) => d.sleep_duration_seconds)),
        sleepScore: mean(days.map((d) => d.sleep_score)),
        restingHr: mean(days.map((d) => d.resting_heart_rate_bpm)),
        hrv: mean(days.map((d) => d.hrv_last_night_average_ms)),
      }
    : null;

  const activeDays = new Set(activities.map((a) => a.date)).size;
  const runKm = runDistanceMeters / 1000;
  let tagline = "这段时间在休整，下一程见。";
  if (activities.length > 0) {
    tagline = `${activeDays} 天在运动，完成 ${activities.length} 次训练`;
    if (runs.length > 0) tagline += `，跑了 ${runKm.toFixed(1)} 公里`;
    tagline += "。";
  }

  return {
    kind: "period",
    range,
    activityCount: activities.length,
    activeDays,
    durationSeconds,
    calories,
    runCount: runs.length,
    runDistanceMeters,
    runDurationSeconds,
    avgRunPace: runDistanceMeters > 0 ? runDurationSeconds / (runDistanceMeters / 1000) : null,
    avgHeartRate: mean(activities.map((a) => a.average_heart_rate_bpm)),
    prevRunDistanceMeters: prev.filter(isRun).reduce((total, a) => total + (a.distance_meters ?? 0), 0),
    prevDurationSeconds: prev.reduce((total, a) => total + (a.duration_seconds ?? 0), 0),
    longestRun,
    fastestRun,
    sports,
    buckets,
    bucketUnit: unit,
    recovery,
    tagline,
  };
}

/* ------------------------------------------------------------------ */
/*  单次活动海报数据                                                   */
/* ------------------------------------------------------------------ */

export interface ActivityShareModel {
  kind: "activity";
  activity: Activity;
  sportLabel: string;
  sportEn: string;
  run: boolean;
  distanceMeters: number | null;
  durationSeconds: number | null;
  paceSecondsPerKm: number | null;
  speedKmh: number | null;
  avgHeartRate: number | null;
  maxHeartRate: number | null;
  calories: number | null;
  ascent: number | null;
  cadence: number | null;
  power: number | null;
  aerobicTe: number | null;
  track: TrackPoint[] | null;
  samples: SamplePoint[];
  splits: Split[];
  zones: HeartRateZone[];
  /** 例如「某年第 N 次跑步」 */
  ordinal: string;
  /** 本月同类累计 */
  monthNote: string | null;
}

function positive(value: number | null | undefined): number | null {
  return value != null && Number.isFinite(value) && value > 0 ? value : null;
}

export function buildActivityModel(activity: Activity, detail: ActivityDetail | null, allActivities: Activity[]): ActivityShareModel {
  const m = detail?.metrics;
  const run = isRun(activity);
  const distanceMeters = positive(m?.distance) ?? positive(activity.distance_meters);
  const durationSeconds = positive(m?.duration) ?? positive(activity.duration_seconds);
  const speed = positive(m?.avgSpeed);
  const pace = speed ? 1000 / speed : positive(activity.average_pace_seconds_per_km);

  const sameKind = (a: Activity) => (run ? isRun(a) : a.sport === activity.sport);
  const stamp = (a: Activity) => a.started_at ?? a.date;
  const year = activity.date.slice(0, 4);
  const ordinalIndex = allActivities.filter((a) => sameKind(a) && a.date.startsWith(year) && stamp(a) <= stamp(activity)).length;
  const label = run ? "跑步" : sportName(activity.sport, activity.sport_label);
  const ordinal = `${year} 年第 ${ordinalIndex} 次${label}`;

  let monthNote: string | null = null;
  if (run) {
    const month = activity.date.slice(0, 7);
    const km = allActivities
      .filter((a) => isRun(a) && a.date.startsWith(month) && stamp(a) <= stamp(activity))
      .reduce((total, a) => total + (a.distance_meters ?? 0), 0) / 1000;
    monthNote = `${Number(month.slice(5))} 月累计 ${km.toFixed(1)} km`;
  }

  return {
    kind: "activity",
    activity,
    sportLabel: sportName(activity.sport, activity.sport_label),
    sportEn: sportEnglish(activity.sport),
    run,
    distanceMeters: distanceMeters && distanceMeters >= 200 ? distanceMeters : null,
    durationSeconds,
    paceSecondsPerKm: pace && pace < 1800 ? pace : null,
    speedKmh: speed ? speed * 3.6 : distanceMeters && durationSeconds ? distanceMeters / durationSeconds * 3.6 : null,
    avgHeartRate: positive(m?.avgHeartRate) ?? positive(activity.average_heart_rate_bpm),
    maxHeartRate: positive(m?.maxHeartRate),
    calories: positive(m?.calories) ?? positive(activity.calories_kcal),
    ascent: positive(m?.ascent),
    cadence: positive(m?.avgCadence),
    power: positive(m?.avgPower),
    aerobicTe: positive(m?.aerobicTrainingEffect),
    track: detail?.trackPoints ?? null,
    samples: detail?.samples ?? [],
    splits: (detail?.splits ?? []).filter((s) => s.distance >= 500 && s.pace),
    zones: detail?.zones ?? [],
    ordinal,
    monthNote,
  };
}

export type ShareModel = ActivityShareModel | PeriodShareModel;
