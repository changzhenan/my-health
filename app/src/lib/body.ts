import type { BodyCompositionRecord, EveningMorningDelta, MeasurementPeriod } from "../types";

/** 晨间口径：04:00–11:59（北京时间）。只比较晨间与晨间。 */
export const MORNING_START_MINUTES = 4 * 60;
export const MORNING_END_MINUTES = 12 * 60;
/** 晚间口径：18:00–23:59 与 00:00–03:59，只用于和次日晨间做差值。 */
export const EVENING_START_MINUTES = 18 * 60;
const PAIR_WINDOW_HOURS = 16;
const CST_OFFSET_MINUTES = 8 * 60;

interface TimedRecord {
  row: BodyCompositionRecord;
  epoch: number;
  minutes: number;
}

function parseEpoch(measuredAt?: number | string | null): number | null {
  if (measuredAt == null) return null;
  if (typeof measuredAt === "number") {
    if (!Number.isFinite(measuredAt) || measuredAt <= 0) return null;
    return measuredAt > 1e11 ? measuredAt : measuredAt * 1000;
  }
  const text = measuredAt.trim();
  if (!text) return null;
  if (/^\d+$/.test(text)) return parseEpoch(Number(text));
  let iso = text.replace(" ", "T");
  if (!/T/.test(iso)) iso = `${iso}T00:00:00+08:00`;
  else if (!/([zZ]|[+-]\d{2}:\d{2})$/.test(iso)) iso = `${iso}+08:00`;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : null;
}

function timeParts(measuredAt?: number | string | null): { epoch: number; minutes: number } | null {
  const epoch = parseEpoch(measuredAt);
  if (epoch == null) return null;
  // 固定按北京时间展示，避免浏览器本地时区不同导致「晨间」口径漂移。
  const shifted = new Date(epoch + CST_OFFSET_MINUTES * 60_000);
  const minutes = shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
  return { epoch, minutes };
}

export function periodOfMinutes(minutes: number): MeasurementPeriod {
  if (minutes >= MORNING_START_MINUTES && minutes < MORNING_END_MINUTES) return "morning";
  if (minutes >= EVENING_START_MINUTES || minutes < MORNING_START_MINUTES) return "evening";
  return "other";
}

/** 记录对应的真实时刻（毫秒），缺失 measured_at 时退回当天 08:00（北京时间）。 */
export function epochOfRecord(row: BodyCompositionRecord): number {
  const parts = timeParts(row.measured_at);
  if (parts) return parts.epoch;
  return Date.parse(`${row.date}T08:00:00+08:00`);
}

/** 把时间戳按北京时间格式化为 YYYY-MM-DD。 */
export function localDateOfEpoch(epoch: number): string {
  const shifted = new Date(epoch + CST_OFFSET_MINUTES * 60_000);
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}-${String(shifted.getUTCDate()).padStart(2, "0")}`;
}

export function periodOfRecord(row: BodyCompositionRecord): MeasurementPeriod {
  if (row.period === "morning" || row.period === "evening" || row.period === "other") return row.period;
  const parts = timeParts(row.measured_at);
  return parts ? periodOfMinutes(parts.minutes) : "other";
}

export function timeLabelOfRecord(row: BodyCompositionRecord): string | null {
  if (row.local_time) return row.local_time;
  const parts = timeParts(row.measured_at);
  if (!parts) return null;
  return minutesLabel(parts.minutes);
}

function minutesLabel(minutes: number): string {
  const hour = Math.floor(minutes / 60);
  const minute = Math.floor(minutes % 60);
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function timed(row: BodyCompositionRecord): TimedRecord | null {
  const parts = timeParts(row.measured_at);
  return parts ? { row, epoch: parts.epoch, minutes: parts.minutes } : null;
}

/** 每天只保留一条晨间记录：同一天有多次晨间称重时取最早的一次。 */
export function morningDaily(records: BodyCompositionRecord[]): BodyCompositionRecord[] {
  const byDate = new Map<string, TimedRecord>();
  for (const row of records) {
    if (periodOfRecord(row) !== "morning") continue;
    const item = timed(row);
    if (!item) continue;
    const existing = byDate.get(row.date);
    if (!existing || item.epoch < existing.epoch) byDate.set(row.date, item);
  }
  return [...byDate.values()]
    .sort((a, b) => a.row.date.localeCompare(b.row.date) || a.epoch - b.epoch)
    .map((item) => ({
      ...item.row,
      period: "morning" as const,
      local_time: item.row.local_time ?? minutesLabel(item.minutes),
    }));
}

export function buildMorningWeightLookup(items: BodyCompositionRecord[]) {
  const rows = morningDaily(items)
    .filter(row => row.metrics.weight_kg != null)
    .map(row => ({ date: row.date, ms: Date.parse(row.date), weightKg: row.metrics.weight_kg! }));
  const exact = new Map(rows.map(row => [row.date, row.weightKg]));

  return (date: string): number | null => {
    const direct = exact.get(date);
    if (direct != null) return direct;
    const target = Date.parse(date);
    let bestWeight: number | null = null;
    let bestDiff = 7 * 86_400_000 + 1;
    for (const row of rows) {
      const diff = Math.abs(row.ms - target);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestWeight = row.weightKg;
      }
    }
    return bestWeight;
  };
}

/** 晚间称重 → 次日晨间称重：同一晚最后一次称重与随后最近一次晨间称重配对，最多间隔 16 小时。 */
export function eveningMorningDeltas(records: BodyCompositionRecord[]): EveningMorningDelta[] {
  const evenings = records
    .filter((row) => periodOfRecord(row) === "evening")
    .map((row) => timed(row))
    .filter((item): item is TimedRecord => item != null)
    .sort((a, b) => a.epoch - b.epoch);
  if (evenings.length === 0) return [];

  const result: EveningMorningDelta[] = [];
  for (const morning of morningDaily(records)) {
    const morningTime = timed(morning);
    const morningWeight = morning.metrics.weight_kg;
    if (!morningTime || morningWeight == null) continue;
    let match: TimedRecord | null = null;
    for (const evening of evenings) {
      if (evening.epoch >= morningTime.epoch) break;
      const gapHours = (morningTime.epoch - evening.epoch) / 3_600_000;
      if (gapHours > PAIR_WINDOW_HOURS) continue;
      const eveningWeight = evening.row.metrics.weight_kg;
      if (eveningWeight == null) continue;
      if (!match || evening.epoch > match.epoch) match = evening;
    }
    if (!match) continue;
    const eveningWeight = match.row.metrics.weight_kg as number;
    result.push({
      evening_date: match.row.date,
      evening_time: timeLabelOfRecord(match.row),
      evening_weight_kg: eveningWeight,
      morning_date: morning.date,
      morning_time: timeLabelOfRecord(morning),
      morning_weight_kg: morningWeight,
      delta_kg: Math.round((morningWeight - eveningWeight) * 100) / 100,
    });
  }
  return result.sort((a, b) => a.morning_date.localeCompare(b.morning_date));
}
