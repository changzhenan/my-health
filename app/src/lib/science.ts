import type { Activity, DailyRecord } from "../types";
import { daysBetween, isRun, shiftDays } from "./stats";
import { readinessRestriction, type WellnessData } from "../../shared/wellness.mjs";

export interface BaselineStats {
  low: number;
  high: number;
  median: number;
  sampleCount: number;
}

export type VitalStatus = "normal" | "above" | "below" | "missing";

export interface VitalMetricAssessment {
  key: "hrv" | "rhr" | "sleep" | "battery";
  label: string;
  unit: string;
  latest: number | null;
  latestDate: string | null;
  baseline: BaselineStats | null;
  status: VitalStatus;
  /** Semantic tone: ok (within/beneficial), warn (slightly off), alert (outlier) */
  tone: "ok" | "warn" | "alert" | "neutral";
  statusText: string;
  /** Normalized 0..1 position for visual range bar */
  markerRatio: number | null;
  bandStartRatio: number;
  bandEndRatio: number;
  sparkline: Array<number | null>;
}

export interface ReadinessFactor {
  key: "sleep" | "hrv" | "rhr" | "battery" | "load" | "exercise" | "subjective";
  label: string;
  value: string;
  detail: string;
  score: number | null;
  weight: number;
  contribution: number | null;
  tone: "ok" | "warn" | "alert" | "neutral";
}

export interface ReadinessSummary {
  score: number | null;
  level: string;
  tone: "ok" | "warn" | "alert" | "neutral";
  advice: string;
  date: string | null;
  factors: ReadinessFactor[];
  todayLoad: number;
  todayMinutes: number;
  exercisePenalty: number;
  sleepNeedMinutes: number | null;
  sleepShortfallMinutes: number | null;
  nextSleepNeedMinutes: number | null;
  restriction: { cap: number | null; labels: string[] };
}

export interface PmcPoint {
  date: string;
  load: number;
  ctl: number; // 42d Fitness
  atl: number; // 7d Fatigue
  tsb: number; // Form = CTL - ATL
}

export interface LoadStatusSummary {
  load7d: number;
  load28dWeeklyAvg: number;
  ratio: number | null;
  ctl: number;
  atl: number;
  tsb: number;
  statusLabel: string;
  statusDesc: string;
  tone: "ok" | "warn" | "alert" | "neutral";
  km7d: number;
  km28dWeeklyAvg: number;
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

export function computeBaseline(values: Array<number | null | undefined>): BaselineStats | null {
  const valid = values
    .filter((v): v is number => v != null && Number.isFinite(v))
    .sort((a, b) => a - b);
  if (valid.length < 5) return null;
  const low = quantile(valid, 0.2);
  const high = quantile(valid, 0.8);
  const median = quantile(valid, 0.5);
  return { low, high, median, sampleCount: valid.length };
}

export function garminHrvBaseline(day: DailyRecord | null | undefined): BaselineStats | null {
  const low = day?.hrv_baseline_low_ms;
  const high = day?.hrv_baseline_high_ms;
  if (low == null || high == null || !Number.isFinite(low) || !Number.isFinite(high) || low <= 0 || high <= low) return null;
  return { low, high, median: (low + high) / 2, sampleCount: 0 };
}

export function garminHrvStatus(day: DailyRecord | null | undefined): Pick<VitalMetricAssessment, "status" | "tone" | "statusText"> {
  switch (day?.hrv_status?.toUpperCase()) {
    case "BALANCED":
      return { status: "normal", tone: "ok", statusText: "周均平衡" };
    case "UNBALANCED": {
      const baseline = garminHrvBaseline(day);
      const above = baseline != null && day?.hrv_weekly_average_ms != null && day.hrv_weekly_average_ms > baseline.high;
      return { status: above ? "above" : "below", tone: "warn", statusText: "周均失衡" };
    }
    case "LOW":
      return { status: "below", tone: "alert", statusText: "周均偏低" };
    case "POOR":
      return { status: "below", tone: "alert", statusText: "佳明状态差" };
    default:
      return { status: "missing", tone: "neutral", statusText: "暂无佳明状态" };
  }
}

export function activityLoad(activity: Activity): number | null {
  const load = activity.activity_training_load;
  return load != null && Number.isFinite(load) && load >= 0 ? load : null;
}

/**
 * Compute daily PMC series (CTL 42-day Fitness, ATL 7-day Fatigue, TSB Form)
 * modeled after Suunto Training Zone & COROS EvoLab.
 */
export function computePmcSeries(activities: Activity[], endDate: string, lookbackDays = 220): PmcPoint[] {
  if (activities.length === 0) return [];
  const earliestAct = activities.reduce((min, a) => (a.date < min ? a.date : min), endDate);
  const startCandidate = shiftDays(endDate, -(lookbackDays + 60));
  const startDate = earliestAct > startCandidate ? earliestAct : startCandidate;

  const loadByDay = new Map<string, number>();
  for (const act of activities) {
    if (act.date < startDate || act.date > endDate) continue;
    loadByDay.set(act.date, (loadByDay.get(act.date) ?? 0) + (activityLoad(act) ?? 0));
  }

  const totalDays = Math.min(daysBetween(startDate, endDate), 1200);
  const alphaCtl = 1 / 42;
  const alphaAtl = 1 / 7;

  let ctl = 0;
  let atl = 0;
  const points: PmcPoint[] = [];

  for (let i = 0; i < totalDays; i += 1) {
    const date = shiftDays(startDate, i);
    const load = loadByDay.get(date) ?? 0;
    if (i === 0) {
      ctl = load * 0.25;
      atl = load * 0.4;
    } else {
      ctl = ctl + (load - ctl) * alphaCtl;
      atl = atl + (load - atl) * alphaAtl;
    }
    const tsb = ctl - atl;
    points.push({
      date,
      load,
      ctl: Number(ctl.toFixed(1)),
      atl: Number(atl.toFixed(1)),
      tsb: Number(tsb.toFixed(1)),
    });
  }

  return points;
}

export function computeLoadStatus(activities: Activity[], anchorDate: string): LoadStatusSummary {
  const pmc = computePmcSeries(activities, anchorDate, 180);
  const latestPmc = pmc.at(-1) ?? { ctl: 0, atl: 0, tsb: 0 };

  const start7 = shiftDays(anchorDate, -6);
  const start28 = shiftDays(anchorDate, -27);

  let load7d = 0;
  let load28d = 0;
  let km7d = 0;
  let km28d = 0;

  for (const act of activities) {
    if (act.date > anchorDate || act.date < start28) continue;
    const load = activityLoad(act) ?? 0;
    load28d += load;
    if (isRun(act)) km28d += (act.distance_meters ?? 0) / 1000;
    if (act.date >= start7) {
      load7d += load;
      if (isRun(act)) km7d += (act.distance_meters ?? 0) / 1000;
    }
  }

  const load28dWeeklyAvg = load28d / 4;
  const km28dWeeklyAvg = km28d / 4;
  const ratio = load28dWeeklyAvg >= 20 ? load7d / load28dWeeklyAvg : null;

  let statusLabel = "样本累积中";
  let statusDesc = "近 4 周训练记录较少，持续记录后将生成负荷评估。";
  let tone: "ok" | "warn" | "alert" | "neutral" = "neutral";

  if (ratio != null) {
    if (ratio > 1.45) {
      statusLabel = "负荷偏高";
      statusDesc = "近 7 天训练刺激明显高于 4 周均值，建议安排 1–2 天低强度恢复以防过劳。";
      tone = "alert";
    } else if (ratio > 1.2) {
      statusLabel = "积极增量";
      statusDesc = "处于良性超量刺激区间，注意保证睡眠与营养补给以吸收训练效果。";
      tone = "warn";
    } else if (ratio >= 0.8) {
      statusLabel = "高效平稳";
      statusDesc = "急性负荷与慢性体能匹配度理想，适合按计划稳步推进有氧或阈值训练。";
      tone = "ok";
    } else {
      statusLabel = "减量恢复";
      statusDesc = "近期负荷低于常规基线，身体正处于疲劳消退与恢复蓄力阶段。";
      tone = "neutral";
    }
  }

  return {
    load7d: Math.round(load7d),
    load28dWeeklyAvg: Math.round(load28dWeeklyAvg),
    ratio,
    ctl: latestPmc.ctl,
    atl: latestPmc.atl,
    tsb: latestPmc.tsb,
    statusLabel,
    statusDesc,
    tone,
    km7d,
    km28dWeeklyAvg,
  };
}

/**
 * Apple Vitals-style overnight baseline assessment for HRV, RHR, Sleep, Body Battery.
 */
export function assessVitals(allDays: DailyRecord[]): VitalMetricAssessment[] {
  const recent60 = allDays.slice(-60);
  const recent14 = allDays.slice(-14);

  const findLatest = (getter: (d: DailyRecord) => number | null | undefined) => {
    for (let i = allDays.length - 1; i >= Math.max(0, allDays.length - 7); i -= 1) {
      const val = getter(allDays[i]);
      if (val != null && Number.isFinite(val)) return { value: val, date: allDays[i].date };
    }
    return { value: null, date: null };
  };

  const buildMetric = (
    key: VitalMetricAssessment["key"],
    label: string,
    unit: string,
    getter: (d: DailyRecord) => number | null | undefined,
    direction: "higher-good" | "lower-good",
    fallbackBand: [number, number],
  ): VitalMetricAssessment => {
    const latestObj = findLatest(getter);
    const latestDay = allDays.find((day) => day.date === latestObj.date);
    const baseline = key === "hrv" ? garminHrvBaseline(latestDay) : computeBaseline(recent60.map(getter));
    const latest = latestObj.value;
    const sparkline = recent14.map((d) => getter(d) ?? null);

    const low = baseline?.low ?? fallbackBand[0];
    const high = baseline?.high ?? fallbackBand[1];
    const span = Math.max(high - low, 1);
    const viewMin = low - span * 0.7;
    const viewMax = high + span * 0.7;
    const viewSpan = Math.max(viewMax - viewMin, 1);

    const bandStartRatio = Math.max(0.08, Math.min(0.92, (low - viewMin) / viewSpan));
    const bandEndRatio = Math.max(bandStartRatio + 0.08, Math.min(0.95, (high - viewMin) / viewSpan));
    const markerRatio =
      latest == null ? null : Math.max(0.04, Math.min(0.96, (latest - viewMin) / viewSpan));

    if (latest == null) {
      return {
        key,
        label,
        unit,
        latest: null,
        latestDate: null,
        baseline,
        status: "missing",
        tone: "neutral",
        statusText: "暂无近期记录",
        markerRatio: null,
        bandStartRatio,
        bandEndRatio,
        sparkline,
      };
    }

    let status: VitalStatus = "normal";
    let tone: "ok" | "warn" | "alert" | "neutral" = "ok";
    let statusText = "典型区间内";

    if (key === "hrv") {
      ({ status, tone, statusText } = garminHrvStatus(latestDay));
    } else if (latest < low) {
      status = "below";
      if (direction === "higher-good") {
        tone = latest < low - span * 0.35 ? "alert" : "warn";
        statusText = "低于典型基线";
      } else {
        tone = "ok";
        statusText = "优于典型基线";
      }
    } else if (latest > high) {
      status = "above";
      if (direction === "lower-good") {
        tone = latest > high + span * 0.35 ? "alert" : "warn";
        statusText = "高于典型基线";
      } else {
        tone = "ok";
        statusText = "高于典型基线";
      }
    }

    return {
      key,
      label,
      unit,
      latest,
      latestDate: latestObj.date,
      baseline,
      status,
      tone,
      statusText,
      markerRatio,
      bandStartRatio,
      bandEndRatio,
      sparkline,
    };
  };

  return [
    buildMetric("hrv", "夜间 HRV", "ms", (d) => d.hrv_last_night_average_ms, "higher-good", [45, 70]),
    buildMetric("rhr", "静息心率", "bpm", (d) => d.resting_heart_rate_bpm, "lower-good", [48, 58]),
    buildMetric(
      "sleep",
      "夜间睡眠",
      "h",
      (d) => (d.sleep_duration_seconds != null ? Number((d.sleep_duration_seconds / 3600).toFixed(2)) : null),
      "higher-good",
      [6.8, 8.2],
    ),
    buildMetric("battery", "身体电量", "/100", (d) => d.body_battery_latest, "higher-good", [45, 85]),
  ];
}

/**
 * Training Readiness (0-100): a single, intraday-responsive score.
 * Combines overnight recovery, current Body Battery, recent load balance,
 * and directly subtracts today's completed training load so the score drops
 * after exercise instead of staying artificially high in the evening.
 */
export function computeTrainingReadiness(
  allDays: DailyRecord[],
  allActivities: Activity[],
  anchorDate: string,
  wellness?: WellnessData,
): ReadinessSummary {
  const recoveryDays = allDays.filter((day) => day.date <= anchorDate);
  const vitals = assessVitals(recoveryDays);
  const hrv = vitals.find((v) => v.key === "hrv")!;
  const rhr = vitals.find((v) => v.key === "rhr")!;
  const battery = vitals.find((v) => v.key === "battery")!;
  const loadStatus = computeLoadStatus(allActivities, anchorDate);

  const latestDay = recoveryDays.at(-1) ?? null;
  const sleepDay = recoveryDays.slice(-7).reverse().find((day) => day.sleep_duration_seconds != null || day.sleep_score != null);
  const hrvDay = recoveryDays.find((day) => day.date === hrv.latestDate);
  const sleepHours = sleepDay?.sleep_duration_seconds != null && Number.isFinite(sleepDay.sleep_duration_seconds)
    && sleepDay.sleep_duration_seconds >= 0 ? sleepDay.sleep_duration_seconds / 3600 : null;
  const latestSleepScore = sleepDay?.sleep_score != null && Number.isFinite(sleepDay.sleep_score)
    && sleepDay.sleep_score >= 0 && sleepDay.sleep_score <= 100 ? sleepDay.sleep_score : null;
  const sleepNeedMinutes = sleepDay?.sleep_need_minutes != null && Number.isFinite(sleepDay.sleep_need_minutes)
    && sleepDay.sleep_need_minutes > 0 ? sleepDay.sleep_need_minutes : null;
  const sleepShortfallMinutes = sleepNeedMinutes != null && sleepHours != null
    ? Math.max(0, Math.round(sleepNeedMinutes - sleepHours * 60)) : null;
  const nextSleepNeedMinutes = latestDay?.date === anchorDate && latestDay.next_sleep_need_minutes != null
    && Number.isFinite(latestDay.next_sleep_need_minutes) && latestDay.next_sleep_need_minutes > 0
    ? latestDay.next_sleep_need_minutes : null;

  const clampScore = (n: number) => Math.max(15, Math.min(100, Math.round(n)));

  const sleepSub =
    latestSleepScore != null
      ? clampScore(latestSleepScore)
      : sleepHours != null && sleepNeedMinutes != null
        ? clampScore((sleepHours * 60 / sleepNeedMinutes) * 95)
        : null;

  const hrvSub =
    hrv.latest != null && hrv.baseline != null
      ? clampScore(78 + ((hrv.latest - hrv.baseline.median) / Math.max(hrv.baseline.high - hrv.baseline.low, 6)) * 28)
      : null;

  const rhrSub =
    rhr.latest != null
      ? rhr.baseline
        ? clampScore(82 - ((rhr.latest - rhr.baseline.median) / Math.max(rhr.baseline.high - rhr.baseline.low, 3)) * 24)
        : clampScore(95 - Math.max(0, rhr.latest - 50) * 1.5)
      : null;

  const batterySub =
    battery.latest != null
      ? clampScore(battery.latest)
      : latestDay?.average_stress_level != null
        ? clampScore(100 - latestDay.average_stress_level)
        : null;

  // Continuous load-balance score: replaces the old binary 1.45 cliff with
  // gradual penalties for high acute/chronic ratio and deeply negative TSB.
  const strainRatio = loadStatus.ratio != null ? Math.max(0, loadStatus.ratio - 1.2) * 35 : 0;
  const strainTsb = loadStatus.tsb < -8 ? (-loadStatus.tsb - 8) * 1.2 : 0;
  const hasCoreRecovery = [sleepSub, hrvSub, rhrSub, batterySub].some((value) => value != null);
  const loadBalanceSub = hasCoreRecovery ? clampScore(95 - strainRatio - strainTsb) : null;

  const rawFactors: Array<{ key: ReadinessFactor["key"]; label: string; weight: number; score: number | null; value: string; detail: string }> = [
    {
      key: "sleep",
      label: "睡眠恢复",
      weight: 0.25,
      score: sleepSub,
      value: [
        sleepHours != null ? `${sleepHours.toFixed(1)}h` : null,
        latestSleepScore != null ? `${Math.round(latestSleepScore)}分` : null,
        sleepNeedMinutes != null ? `需 ${(sleepNeedMinutes / 60).toFixed(1)}h` : null,
      ].filter(Boolean).join(" · ") || "—",
      detail: "优先取同晚佳明睡眠评分；缺失时按实际时长 / 同晚佳明睡眠需求估分，两者都缺失时不估分。",
    },
    {
      key: "hrv",
      label: "夜间 HRV",
      weight: 0.15,
      score: hrvSub,
      value: hrv.latest != null ? `${Math.round(hrv.latest)} ms · ${garminHrvStatus(hrvDay).statusText}` : "—",
      detail: "与同日佳明个人平衡带的中点比较，未提供平衡带时不估分；佳明 HRV 状态按原生 7 日均值展示。",
    },
    {
      key: "rhr",
      label: "静息心率",
      weight: 0.1,
      score: rhrSub,
      value: rhr.latest != null ? `${Math.round(rhr.latest)} bpm` : "—",
      detail: "与个人基线比较，静息心率偏高通常代表恢复不足或疲劳累积。",
    },
    {
      key: "battery",
      label: "身体电量",
      weight: 0.3,
      score: batterySub,
      value: battery.latest != null ? `${Math.round(battery.latest)}/100` : latestDay?.average_stress_level != null ? `压力 ${Math.round(latestDay.average_stress_level)}` : "—",
      detail: "直接取当前最新身体电量，白天会随休息、压力和运动变化，所以早晚分数会不同。",
    },
    {
      key: "load",
      label: "负荷平衡",
      weight: 0.2,
      score: loadBalanceSub,
      value: `${loadStatus.ratio != null ? Math.round(loadStatus.ratio * 100) + "%" : "—"} · TSB ${loadStatus.tsb > 0 ? "+" : ""}${loadStatus.tsb.toFixed(1)}`,
      detail: "近 7 天负荷相对 4 周周均过高、或 TSB 低于 -8 时逐步扣分，避免疲劳叠加。",
    },
  ];

  const checkin = wellness?.checkins.find((entry) => entry.date === anchorDate);
  const subjective = checkin?.score != null && Number.isInteger(checkin.score) && checkin.score >= 1 && checkin.score <= 10
    ? checkin.score : null;
  if (subjective != null) {
    for (const factor of rawFactors) {
      if (factor.key === "battery" || factor.key === "sleep" || factor.key === "load") factor.weight -= 0.05;
    }
    rawFactors.push({
      key: "subjective", label: "主观状态", weight: 0.15, score: hasCoreRecovery ? clampScore(subjective * 10) : null,
      value: `${subjective}/10`, detail: "主动填写的今日状态，越高越好；只对当天生效，完整数据时占 15%。",
    });
  }
  if (subjective != null && hasCoreRecovery) {
    const objectiveWeight = rawFactors.filter((factor) => factor.key !== "subjective" && factor.score != null)
      .reduce((total, factor) => total + factor.weight, 0);
    for (const factor of rawFactors) {
      if (factor.key !== "subjective" && factor.score != null) factor.weight = factor.weight / objectiveWeight * 0.85;
    }
  }
  const restriction = readinessRestriction(checkin, wellness?.conditions ?? [], anchorDate);
  const present = rawFactors.filter((factor) => factor.score != null);
  const wSum = present.reduce((acc, factor) => acc + factor.weight, 0);
  const rawScore = wSum > 0 ? present.reduce((acc, factor) => acc + factor.score! * factor.weight, 0) / wSum : null;

  const todayActivities = allActivities.filter((item) => item.date === anchorDate);
  const todayLoad = Math.round(todayActivities.reduce((acc, item) => acc + (activityLoad(item) ?? 0), 0));
  const todayMinutes = Math.round(todayActivities.reduce((acc, item) => acc + (item.duration_seconds ?? 0), 0) / 60);
  const exercisePenalty = Math.min(30, Math.round(todayLoad * 0.34));
  const baseScore = rawScore != null ? clampScore(rawScore - exercisePenalty) : null;
  const score = baseScore != null && restriction.cap != null ? Math.min(baseScore, restriction.cap) : baseScore;

  const toneOf = (s: number | null): "ok" | "warn" | "alert" | "neutral" => {
    if (s == null) return "neutral";
    if (s >= 75) return "ok";
    if (s >= 55) return "warn";
    return "alert";
  };

  const factors: ReadinessFactor[] = rawFactors.map((factor) => ({
    ...factor,
    weight: factor.score != null && wSum > 0 ? factor.weight / wSum : 0,
    contribution: factor.score != null && wSum > 0 ? Math.round(((factor.score * factor.weight) / wSum) * 10) / 10 : null,
    tone: toneOf(factor.score),
  }));
  factors.push({
    key: "exercise",
    label: "今日运动消耗",
    value: todayLoad > 0 ? `${todayMinutes} 分钟 · 负荷 ${todayLoad}` : "今天暂无运动",
    detail:
      todayLoad > 0
        ? "当天已完成运动按训练负荷直接扣分（负荷 × 0.34，最高扣 30 分），运动结束后分数会立即下降。"
        : "当天记录运动后会按负荷立即扣分，所以傍晚练完通常低于早晨。",
    score: null,
    weight: 0,
    contribution: -exercisePenalty,
    tone: exercisePenalty >= 20 ? "alert" : exercisePenalty >= 8 ? "warn" : "ok",
  });

  let level = "等待数据";
  let advice = "同步最近的睡眠、心率与身体电量后，将自动评估训练准备度。";
  if (score != null) {
    const batteryText = battery.latest != null && battery.latest < 30 ? ` 当前身体电量仅 ${Math.round(battery.latest)}，注意补能与休息。` : "";
    if (todayLoad > 0) {
      if (score >= 82) {
        level = "准备充分";
        advice = `今天已完成运动（负荷 ${todayLoad}），恢复底子不错，晚间仍建议轻松拉伸与放松，不再叠加高强度。${batteryText}`;
      } else if (score >= 68) {
        level = "恢复良好";
        advice = `今天已完成运动（负荷 ${todayLoad}），准备度有所回落，晚间以补水、拉伸和早睡恢复为主，不建议追加高强度。${batteryText}`;
      } else if (score >= 52) {
        level = "轻度疲劳";
        advice = `今天已完成运动（负荷 ${todayLoad}），当前疲劳较明显，建议停止高强度训练，安排休息与低强度恢复。${batteryText}`;
      } else {
        level = "建议休整";
        advice = `今天已完成运动（负荷 ${todayLoad}），准备度偏低，建议完全休息并优先保证睡眠。${batteryText}`;
      }
    } else if (score >= 82) {
      level = "准备充分";
      advice =
        loadStatus.ratio != null && loadStatus.ratio > 1.35
          ? `生理恢复优秀，但本周负荷偏高，建议以稳态有氧为主、避免叠加高强度。${batteryText}`
          : `各项指标处于理想区间，今天适合安排间歇跑、阈值课或力量突破。${batteryText}`;
    } else if (score >= 68) {
      level = "恢复良好";
      advice = `身体准备充分，适合完成常规有氧跑或中等强度力量训练。${batteryText}`;
    } else if (score >= 52) {
      level = "轻度疲劳";
      advice = `睡眠、自主神经恢复或身体电量略偏低，建议降低配速目标，以 Z2 轻松跑或交叉训练为主。${batteryText}`;
    } else {
      level = "建议休整";
      advice = `多项恢复指标或身体电量偏低，今天优先安排休息、拉伸与早睡补觉。${batteryText}`;
    }
  }

  if (restriction.cap != null) {
    level = restriction.cap === 49 ? "伤病休整" : "不适预警";
    advice = `${restriction.labels.join("、")}：${restriction.cap === 49
      ? "建议暂停训练，按实际恢复情况处理伤病；持续记录需手动标记已恢复。"
      : "建议降低训练强度，根据不适情况调整活动。"}${score == null ? " 客观数据不足，暂不生成准备度总分。" : ` 准备度上限 ${restriction.cap} 分。`}`;
  }

  if (sleepDay?.date === anchorDate && sleepShortfallMinutes != null && sleepShortfallMinutes >= 20) {
    advice += ` 昨夜比佳明建议少睡 ${sleepShortfallMinutes} 分钟，优先补足睡眠。`;
  }
  if (nextSleepNeedMinutes != null) {
    advice += ` 今晚佳明建议睡眠 ${(nextSleepNeedMinutes / 60).toFixed(1)} 小时。`;
  }

  return {
    score,
    level,
    tone: restriction.cap === 49 ? "alert" : restriction.cap != null ? "warn" : toneOf(score),
    advice,
    date: latestDay?.date ?? hrv.latestDate ?? sleepDay?.date ?? null,
    factors,
    todayLoad,
    todayMinutes,
    exercisePenalty,
    sleepNeedMinutes,
    sleepShortfallMinutes,
    nextSleepNeedMinutes,
    restriction,
  };
}

export interface WeekDaySlot {
  date: string;
  weekday: string;
  dayNum: string;
  isLatest: boolean;
  totalMinutes: number;
  runningKm: number;
  activityCount: number;
  sports: string[];
  primarySport: string | null;
}

const WEEKDAY_SHORT = ["一", "二", "三", "四", "五", "六", "日"];

/** Build the 7-day Monday-to-Sunday streak strip containing `anchorDate`. */
export function buildCurrentWeekStrip(activities: Activity[], anchorDate: string): WeekDaySlot[] {
  const [y, m, d] = anchorDate.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const offsetToMon = (dt.getDay() + 6) % 7;
  const monday = shiftDays(anchorDate, -offsetToMon);

  return Array.from({ length: 7 }, (_, i) => {
    const date = shiftDays(monday, i);
    const dayActs = activities.filter((a) => a.date === date);
    const totalMinutes = Math.round(dayActs.reduce((acc, a) => acc + (a.duration_seconds ?? 0), 0) / 60);
    const runningKm = dayActs.filter(isRun).reduce((acc, a) => acc + (a.distance_meters ?? 0), 0) / 1000;
    const sports = [...new Set(dayActs.map((a) => a.sport))];
    return {
      date,
      weekday: WEEKDAY_SHORT[i],
      dayNum: date.slice(8),
      isLatest: date === anchorDate,
      totalMinutes,
      runningKm,
      activityCount: dayActs.length,
      sports,
      primarySport: dayActs[0]?.sport ?? null,
    };
  });
}
