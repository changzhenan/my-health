import type { Activity, RunBands } from "../types";
import { isOutdoorRun, median, monthKey, monthsInWindow, shiftDays } from "./stats";

export const EF_BASELINE = 1.10;
export const MIN_BAND_COUNT = 5;
export const REFERENCE_HR = 140;
const PACE_BANDS = [
  { min: 330, max: 360, label: "5:30–6:00" },
  { min: 360, max: 390, label: "6:00–6:30" },
  { min: 390, max: 420, label: "6:30–7:00" },
];
const COLD_MULT = [1.1, 1, 0.9];
const HEAT_MULT = [1.4, 1, 0.7];

function estimateTempHumidityPenaltyBpm(tempC: number, humidityPct: number | null, bandIndex: number): number {
  if (tempC < 15) return Math.min(7, (15 - tempC) * 0.35) * (COLD_MULT[bandIndex] ?? 1);
  if (tempC > 22) {
    const humidityPenalty = Math.max(0, ((humidityPct ?? 50) - 45) / 30) * 2.5;
    return ((tempC - 22) * 0.45 + humidityPenalty) * (HEAT_MULT[bandIndex] ?? 1);
  }
  return 0;
}

export function equivalentPace(ef: number | null): number | null {
  return ef != null && ef > 0 ? 60000 / (REFERENCE_HR * ef) : null;
}

function monthlyEfficiency(month: string, runs: RunBands[]) {
  const contributors = new Set<RunBands>();
  const bands = PACE_BANDS.flatMap(({ min, max, label }, index) => {
    const samples = runs.filter(run => {
      const heartRate = run.heart_rate_at_pace[index];
      return heartRate != null && Number.isFinite(heartRate) && heartRate > 0;
    });
    if (samples.length < MIN_BAND_COUNT) return [];
    samples.forEach(run => contributors.add(run));
    const heartRate = Math.round(median(samples.map(run => run.heart_rate_at_pace[index]!))!);
    return [{ index, label, count: samples.length, speed: 60000 / ((min + max) / 2), heartRate }];
  });

  const weather = [...contributors].filter(run => Number.isFinite(run.temperature_c));
  const temperature = median(weather.map(run => run.temperature_c!));
  const humidity = median(weather.flatMap(run => run.humidity_percent ?? []));
  let count = 0;
  let rawSum = 0;
  let adjustedSum = 0;
  let canAdjust = temperature != null;
  for (const band of bands) {
    rawSum += band.count * band.speed / band.heartRate;
    count += band.count;
    if (temperature == null) continue;
    const adjustedHr = band.heartRate - estimateTempHumidityPenaltyBpm(temperature, humidity, band.index);
    if (adjustedHr > 0) adjustedSum += band.count * band.speed / adjustedHr;
    else canAdjust = false;
  }
  return {
    month, bands, temperature, humidity,
    runs: contributors.size, weatherCount: weather.length,
    rawEf: count ? rawSum / count : null,
    adjustedEf: count && canAdjust ? adjustedSum / count : null,
  };
}

export type EfficiencyMonth = ReturnType<typeof monthlyEfficiency>;

export function efficiencyTrend(runs: Activity[], records: RunBands[], start: string, today: string) {
  const byId = new Map(records.map(record => [String(record.id), record]));
  const months = new Map(monthsInWindow(start, today).map(month => [month, new Set<RunBands>()]));
  const recentStart = shiftDays(today, -29);
  const recent = { above: 0, total: 0 };
  const overall = { above: 0, total: 0 };
  for (const run of runs) {
    if (!isOutdoorRun(run) || run.date < start || run.date > today) continue;
    const meters = run.distance_meters ?? 0;
    const record = byId.get(String(run.id));
    if (record && meters >= 3000 && run.detail_file) months.get(monthKey(run.date))?.add(record);

    const heartRate = run.average_heart_rate_bpm ?? 0;
    const seconds = run.average_pace_seconds_per_km ?? 0;
    if (!(meters > 500 && heartRate > 0 && seconds > 0)) continue;
    const ef = 60000 / (seconds * heartRate);
    if (!Number.isFinite(ef) || ef <= 0) continue;
    overall.total++;
    if (ef >= EF_BASELINE) overall.above++;
    if (run.date >= recentStart) {
      recent.total++;
      if (ef >= EF_BASELINE) recent.above++;
    }
  }
  return {
    months: Array.from(months, ([month, group]) => monthlyEfficiency(month, [...group])),
    recent, overall,
  };
}
