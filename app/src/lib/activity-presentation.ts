import type { Activity } from "../types";
import type { ActivityDetail, Lap, Split } from "./fit";
import { durationClock, km, num, pace } from "./format";
import { RUN_SPORTS } from "./stats";
import type { PillTone } from "../components/ui";

export interface TrainingLabelMeta {
  text: string;
  short: string;
  tone: PillTone;
}

const TRAINING_EFFECT_LABELS: Record<string, TrainingLabelMeta> = {
  TEMPO: { text: "节奏 TEMPO", short: "节奏", tone: "accent" },
  AEROBIC_BASE: { text: "有氧基础", short: "有氧基础", tone: "ok" },
  RECOVERY: { text: "恢复", short: "恢复", tone: "neutral" },
  THRESHOLD: { text: "乳酸阈值", short: "阈值", tone: "warn" },
  LACTATE_THRESHOLD: { text: "乳酸阈值", short: "阈值", tone: "warn" },
  VO2MAX: { text: "最大摄氧", short: "VO2Max", tone: "accent" },
  ANAEROBIC_CAPACITY: { text: "无氧能力", short: "无氧", tone: "accent" },
  SPEED: { text: "速度", short: "速度", tone: "accent" },
  SPRINT: { text: "冲刺", short: "冲刺", tone: "accent" },
};

export function trainingEffectLabelInfo(label?: string | null): TrainingLabelMeta | null {
  if (!label) return null;
  const key = label.trim().toUpperCase();
  if (!key) return null;
  return TRAINING_EFFECT_LABELS[key] ?? { text: key.replaceAll("_", " "), short: key.replaceAll("_", " "), tone: "neutral" };
}

export function detailProfile(sport: string) {
  const run = RUN_SPORTS.has(sport);
  const bike = sport === "cycling";
  const hike = sport === "hike" || sport === "walk";
  const swim = sport === "lap_swimming" || sport === "pool_swim";
  const court = sport === "badminton" || sport === "table_tennis";
  const breath = sport === "breathwork";
  const speed = bike || hike;
  const outdoor = speed || (run && sport !== "treadmill_run");
  return { run, bike, hike, swim, court, breath, speed, outdoor };
}

export type DetailProfile = ReturnType<typeof detailProfile>;

export function splitRate(row: Split | Lap, profile: DetailProfile) {
  if (!row.pace) return "—";
  if (profile.bike) return (3600 / row.pace).toFixed(1);
  return pace(Math.round(profile.swim ? row.pace / 10 : row.pace));
}

export function splitDistance(meters: number, profile: DetailProfile) {
  if (!meters) return profile.swim ? "休息" : "—";
  return profile.swim || meters < 1000 ? `${num(meters)} m` : `${km(meters, 2)} km`;
}

export function splitGroups(profile: DetailProfile, detail: ActivityDetail | null) {
  const groups: Record<string, (Split | Lap)[]> = {};
  if (!detail) return groups;
  if (profile.run && detail.workoutSplits?.length) groups["训练步骤"] = detail.workoutSplits;
  if (profile.swim && detail.lengths?.length) groups["按趟"] = detail.lengths;
  if ((profile.run || profile.bike || profile.swim) && detail.laps.length) {
    groups["计圈"] = detail.laps;
  }
  if (profile.run && detail.splits.length) groups["每公里"] = detail.splits;
  return groups;
}

interface Metric {
  label: string;
  value: string;
  unit?: string;
  sub?: string;
}

export function detailMetrics(
  activity: Activity,
  detail: ActivityDetail | null,
  profile: DetailProfile,
  weightKg?: number | null,
) {
  const { run, bike, hike, swim, court, breath, speed, outdoor } = profile;
  const metrics = detail?.metrics;
  const meters = metrics?.distance || activity.distance_meters || 0;
  const seconds = (activity.sport === "multi_sport" ? activity.duration_seconds : metrics?.duration) ?? activity.duration_seconds ?? 0;
  const avgHr = metrics?.avgHeartRate ?? activity.average_heart_rate_bpm;
  const maxHr = metrics?.maxHeartRate;
  const calories = metrics?.calories ?? activity.calories_kcal;
  const velocity = meters > 0 && seconds > 0 ? meters / seconds : metrics?.avgSpeed;
  const distanceFirst = (run || speed || swim) && meters > 0;
  const tiles: Metric[] = [];
  const dynamics: Metric[] = [];
  const extra: Metric[] = [];
  if (distanceFirst) tiles.push({ label: "总距离", value: swim ? num(meters) : km(meters, 2), unit: swim ? "m" : "km" });
  tiles.push({ label: "运动时长", value: durationClock(Math.round(seconds)) });
  if (hike && metrics?.ascent != null) {
    tiles.push({ label: "累计爬升", value: `+${num(metrics.ascent)}`, unit: "m",
      sub: metrics.descent != null ? `下降 ${num(metrics.descent)} m` : undefined });
  }
  if (velocity && velocity > 0 && distanceFirst) {
    if (speed) tiles.push({ label: "平均速度", value: (velocity * 3.6).toFixed(1), unit: "km/h" });
    else if (swim) tiles.push({ label: "百米配速", value: pace(Math.round(100 / velocity)), unit: "/100m" });
    else tiles.push({ label: "平均配速", value: pace(Math.round(1000 / velocity)), unit: "/km", sub: `${(velocity * 3.6).toFixed(1)} km/h` });
  }
  const energy = { label: "消耗热量", value: num(calories), unit: "kcal" };
  if (!distanceFirst && !breath && calories != null) tiles.push(energy);
  if (avgHr) tiles.push({ label: "平均心率", value: num(avgHr), unit: "bpm",
    sub: distanceFirst && maxHr ? `最高 ${num(maxHr)} bpm` : undefined });
  const peak = { label: "最高心率", value: num(maxHr), unit: "bpm" };
  const inlinePeak = Boolean(distanceFirst && avgHr && maxHr);
  if (!inlinePeak && !breath && maxHr) tiles.push(peak);
  if (distanceFirst && calories != null) tiles.push(energy);
  if (run && velocity && avgHr && distanceFirst) {
    tiles.push({ label: "效率因子 EF", value: (velocity * 60 / avgHr).toFixed(3), sub: "m/min ÷ bpm" });
  }
  if (court && activity.steps != null && activity.steps > 0) {
    tiles.push({ label: "运动步数", value: num(activity.steps), unit: "步" });
  }
  if (court && meters > 0) extra.push({ label: "估算距离", value: `${num(meters)} m` });

  const pair = (target: Metric[], first: string, second: string, left?: string, right?: string, unit?: string) => {
    if (!left && !right) return;
    target.push({ label: [left && first, right && second].filter(Boolean).join(" / "),
      value: [left, right].filter(Boolean).join(" / "), unit });
  };

  if (run) {
    const avgPower = metrics?.avgPower ?? activity.average_power_watts ?? null;
    const normPower = metrics?.normalizedPower ?? activity.normalized_power_watts ?? null;
    if (activity.ground_contact_time_ms != null) {
      dynamics.push({ label: "触地时间", value: activity.ground_contact_time_ms.toFixed(1), unit: "ms" });
    }
    if (activity.stride_length_cm != null) {
      dynamics.push({ label: "平均步幅", value: activity.stride_length_cm.toFixed(1), unit: "cm" });
    }
    if (activity.vertical_oscillation_cm != null) {
      dynamics.push({ label: "垂直振幅", value: activity.vertical_oscillation_cm.toFixed(2), unit: "cm" });
    }
    if (activity.vertical_ratio_percent != null) {
      dynamics.push({ label: "垂直振幅比", value: activity.vertical_ratio_percent.toFixed(2), unit: "%" });
    }
    if (avgPower != null && velocity && velocity > 0) {
      const ecJm = avgPower / velocity;
      if (weightKg && weightKg > 0) {
        dynamics.push({
          label: "单位能耗",
          value: (ecJm / weightKg).toFixed(2),
          unit: "J/(kg·m)",
          sub: `${ecJm.toFixed(1)} J/m`,
        });
      } else {
        dynamics.push({ label: "每米做功", value: ecJm.toFixed(1), unit: "J/m" });
      }
    }
    if (activity.average_gap_seconds_per_km != null && activity.average_gap_seconds_per_km > 0) {
      dynamics.push({ label: "等坡配速 GAP", value: pace(Math.round(activity.average_gap_seconds_per_km)), unit: "/km" });
    }
    if (normPower != null) {
      dynamics.push({ label: "标准化功率", value: num(normPower), unit: "W" });
    }
    if (activity.total_work_kj != null) {
      dynamics.push({ label: "总做功", value: activity.total_work_kj.toFixed(1), unit: "kJ" });
    }
  }

  if (metrics && !breath) {
    if (outdoor) {
      pair(extra, "累计爬升", "下降", metrics.ascent != null ? `+${num(metrics.ascent)}` : undefined,
        metrics.descent != null ? `−${num(metrics.descent)}` : undefined, "m");
      pair(extra, "最低海拔", "最高海拔", metrics.minAltitude?.toFixed(), metrics.maxAltitude?.toFixed(), "m");
    }
    if (run || speed) {
      pair(extra, "平均速度", "最大速度", velocity ? (velocity * 3.6).toFixed(1) : undefined,
        metrics.maxSpeed ? (metrics.maxSpeed * 3.6).toFixed(1) : undefined, "km/h");
      const cadence = bike ? "踏频" : "步频";
      pair(extra, `平均${cadence}`, `最大${cadence}`, metrics.avgCadence?.toFixed(), metrics.maxCadence?.toFixed(), bike ? "rpm" : "spm");
      pair(extra, "平均功率", "标准化功率", metrics.avgPower?.toFixed(), (metrics.normalizedPower ?? activity.normalized_power_watts)?.toFixed(), "W");
    }
    if (metrics.avgTemperature != null) extra.push({ label: "环境温度", value: metrics.avgTemperature.toFixed(1), unit: "℃" });
  }

  if (!breath) {
    const indoor = !run && !speed && !swim;
    const aerobic = metrics?.aerobicTrainingEffect ?? activity.aerobic_training_effect;
    const anaerobic = metrics?.anaerobicTrainingEffect ?? activity.anaerobic_training_effect;
    pair(indoor ? tiles : extra, "有氧效果", "无氧效果", aerobic != null ? aerobic.toFixed(1) : undefined, anaerobic != null ? anaerobic.toFixed(1) : undefined);

    const nativeLoad = activity.activity_training_load ?? metrics?.trainingLoad;
    if (nativeLoad != null) {
      const target = indoor && !court ? tiles : extra;
      target.push({ label: activity.activity_training_load != null ? "佳明负荷" : "训练负荷", value: num(nativeLoad, activity.activity_training_load != null ? 1 : 0) });
    }
    if (activity.workout_compliance_score != null) {
      extra.push({ label: "课表执行度", value: String(Math.round(activity.workout_compliance_score)), unit: "分" });
    }
    if (activity.body_battery_diff != null) {
      extra.push({ label: "电量变化", value: `${activity.body_battery_diff > 0 ? "+" : ""}${Math.round(activity.body_battery_diff)}` });
    }
    if (activity.water_estimated_ml != null) {
      extra.push({ label: "估算补水", value: num(activity.water_estimated_ml), unit: "ml" });
    }
    if (activity.vigorous_intensity_minutes != null && activity.vigorous_intensity_minutes > 0) {
      extra.push({ label: "高强度分钟", value: num(activity.vigorous_intensity_minutes), unit: "min" });
    }
    if (!court && activity.steps != null && activity.steps > 0) {
      extra.push({ label: "运动步数", value: num(activity.steps), unit: "步" });
    }
  }
  return { tiles, stats: inlinePeak ? [...tiles, peak] : tiles, dynamics, extra, maxHr };
}
