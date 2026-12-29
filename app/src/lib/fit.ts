import { healthFetch } from "../transport";
import { isRun } from "./stats";
import type { Activity } from "../types";
import { haversine, perpendicularDistance, type LatLon } from "./geo";
import { loadCachedFitZip, saveCachedFitZip } from "./offline-db";

/** FIT 的 position 字段以 semicircle 为单位：度 = 值 × 180 / 2^31 */
const SEMICIRCLE_TO_DEGREE = 180 / 2 ** 31;

export interface TrackPoint extends LatLon {
  /** 相对开跑的时间偏移（秒） */
  offsetSeconds: number;
  /** 累计距离（米） */
  distance: number;
  /** 瞬时速度 m/s */
  speed: number | null;
  heartRate: number | null;
  altitude: number | null;
}

export interface Track {
  id: string;
  points: TrackPoint[];
  /** 原始定位点数量 */
  rawPointCount: number;
  distanceMeters: number;
  elevationGain: number;
  startTime: Date | null;
  durationSeconds: number;
  gapSeconds: number;
}

/** 图表用的采样点：带时间、距离、速度、心率、海拔、步频、功率、温度 */
export interface SamplePoint extends LatLon {
  offsetSeconds: number;
  distance: number;
  speed: number | null;
  heartRate: number | null;
  altitude: number | null;
  cadence: number | null;
  power: number | null;
  temperature: number | null;
}

export interface Split {
  stepLabel?: string;
  index: number;
  /** 该段距离（米），最后一公里可能不足 1 km */
  distance: number;
  duration: number;
  pace: number | null;
  avgHeartRate: number | null;
  maxHeartRate: number | null;
  ascent: number;
  descent: number;
  avgCadence: number | null;
}

export interface Lap {
  index: number;
  distance: number;
  duration: number;
  pace: number | null;
  avgHeartRate: number | null;
  maxHeartRate: number | null;
  ascent: number | null;
  avgCadence: number | null;
  calories: number | null;
}

export interface HeartRateZone {
  zone: number;
  label: string;
  min: number;
  max: number;
  seconds: number;
}

export interface SessionMetrics {
  distance: number;
  duration: number;
  movingTime: number | null;
  avgSpeed: number | null;
  maxSpeed: number | null;
  avgHeartRate: number | null;
  maxHeartRate: number | null;
  minAltitude: number | null;
  maxAltitude: number | null;
  ascent: number | null;
  descent: number | null;
  calories: number | null;
  avgCadence: number | null;
  maxCadence: number | null;
  avgPower: number | null;
  normalizedPower: number | null;
  avgTemperature: number | null;
  aerobicTrainingEffect: number | null;
  anaerobicTrainingEffect: number | null;
  trainingLoad: number | null;
  startTime: Date | null;
}

export interface ActivityDetail {
  id: string;
  hasGps: boolean;
  /** 抽稀后的轨迹（用于地图），无定位时为 null */
  trackPoints: TrackPoint[] | null;
  /** 抽稀到约 600 点的序列（用于折线图），无定位时按时间顺序取全部但有上限 */
  samples: SamplePoint[];
  metrics: SessionMetrics;
  workoutSplits?: Split[];
  garminZones?: HeartRateZone[];
  splits: Split[];
  laps: Lap[];
  lengths?: Lap[];
  zones: HeartRateZone[];
  gapSeconds: number;
}

interface RawRecord {
  timestamp?: Date | string;
  positionLat?: number;
  positionLong?: number;
  distance?: number;
  enhancedSpeed?: number;
  speed?: number;
  enhancedAltitude?: number;
  altitude?: number;
  heartRate?: number;
  cadence?: number;
  enhancedCadence?: number;
  power?: number;
  temperature?: number;
}

interface RawSession {
  totalElapsedTime?: number;
  totalTimerTime?: number;
  totalDistance?: number;
  avgSpeed?: number;
  enhancedAvgSpeed?: number;
  maxSpeed?: number;
  enhancedMaxSpeed?: number;
  avgHeartRate?: number;
  maxHeartRate?: number;
  totalAscent?: number;
  totalDescent?: number;
  minAltitude?: number;
  maxAltitude?: number;
  totalCalories?: number;
  avgCadence?: number;
  maxCadence?: number;
  avgPower?: number;
  normalizedPower?: number;
  avgTemperature?: number;
  totalTrainingEffect?: number;
  aerobicTrainingEffect?: number;
  anaerobicTrainingEffect?: number;
  trainingStressScore?: number;
  trainingLoadPeak?: number;
  totalAnaerobicTrainingEffect?: number;
  poolLength?: number;
}

interface RawLap {
  wktStepIndex?: number;
  intensity?: string;
  totalDescent?: number;
  startTime?: Date | string;
  totalTimerTime?: number;
  totalDistance?: number;
  avgSpeed?: number;
  avgHeartRate?: number;
  maxHeartRate?: number;
  totalAscent?: number;
  avgCadence?: number;
  totalCalories?: number;
}

interface FitMessages {
  timeInZoneMesgs?: Array<{
    referenceMesg: string;
    referenceIndex: number;
    hrZoneHighBoundary?: number[];
    timeInHrZone?: number[];
  }>;
  recordMesgs?: unknown;
  sessionMesgs?: unknown;
  lapMesgs?: unknown;
  lengthMesgs?: Array<RawLap & { lengthType?: string }>;
}

/** dashboard 里的活动只存了日期，zip 按 data/raw/garmin/activities/YYYY/MM 归档 */
export function trackFileUrl(activity: Activity): string {
  const year = activity.date.slice(0, 4);
  const month = activity.date.slice(5, 7);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(activity.date) || !/^[a-zA-Z0-9_-]+$/.test(activity.id)) {
    throw new Error("无效的活动标识");
  }
  return `/data/raw/garmin/activities/${year}/${month}/activity_${activity.id}.zip`;
}

function toMillis(value: Date | string | undefined): number | null {
  if (!value) return null;
  const time = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

function isRawRecord(value: unknown): value is RawRecord {
  return typeof value === "object" && value !== null;
}

function project(point: LatLon, origin: LatLon): [number, number] {
  const metersPerDegreeLat = 111_320;
  const metersPerDegreeLon = 111_320 * Math.cos((origin.lat * Math.PI) / 180);
  return [(point.lon - origin.lon) * metersPerDegreeLon, (point.lat - origin.lat) * metersPerDegreeLat];
}

/** Douglas–Peucker，按米为单位的容差抽稀，二分容差以尽量逼近目标点数 */
function simplify(points: TrackPoint[], maxPoints: number): TrackPoint[] {
  if (points.length <= maxPoints) return points;
  const origin: LatLon = points[0];
  const flat = points.map((point) => project(point, origin));

  const reduce = (tolerance: number): TrackPoint[] => {
    const keepMask = new Uint8Array(points.length);
    keepMask[0] = 1;
    keepMask[points.length - 1] = 1;

    const stack: Array<[number, number]> = [[0, points.length - 1]];
    while (stack.length > 0) {
      const [first, last] = stack.pop() as [number, number];
      let maxDistance = 0;
      let index = -1;
      for (let i = first + 1; i < last; i += 1) {
        const distance = perpendicularDistance(flat[i], flat[first], flat[last]);
        if (distance > maxDistance) {
          maxDistance = distance;
          index = i;
        }
      }
      if (index !== -1 && maxDistance > tolerance) {
        keepMask[index] = 1;
        stack.push([first, index], [index, last]);
      }
    }

    return points.filter((_, index) => keepMask[index] === 1);
  };

  let low = 0;
  let high = 2;
  while (reduce(high).length > maxPoints && high < 4096) high *= 2;

  let kept = reduce(high);
  for (let step = 0; step < 8; step += 1) {
    const middle = (low + high) / 2;
    const candidate = reduce(middle);
    if (candidate.length > maxPoints) {
      low = middle;
    } else {
      kept = candidate;
      high = middle;
    }
  }

  return kept;
}

/** 折线图不需要每个记录点，按等间隔取样，保留首尾 */
export function downsample<T>(items: T[], target = 600): T[] {
  if (items.length <= target) return items;
  const step = (items.length - 1) / (target - 1);
  const result: T[] = [];
  for (let i = 0; i < target; i += 1) result.push(items[Math.round(i * step)]);
  return result;
}

/** FIT 解码器体积较大（约 500 KB），只在真正要看轨迹时才按需加载 */
type FitModule = typeof import("@garmin/fitsdk");

function readGarminZones(messages: FitMessages): HeartRateZone[] | undefined {
  const session = messages.timeInZoneMesgs?.find(
    (m) => m.referenceMesg === "session" && m.referenceIndex === 0,
  );
  const bounds = session?.hrZoneHighBoundary;
  const times = session?.timeInHrZone;
  if (!bounds || bounds.length !== 6 || !times || times.length < 6) return;
  if (!bounds.every((v, i) => Number.isFinite(v) && v > (bounds[i - 1] ?? 0))) return;
  if (!times.every((v) => Number.isFinite(v) && v >= 0) || !times.some((v) => v > 0)) return;

  // FIT 的首尾桶分别记录低于 Z1 和超过 Z5 的时间。
  return times.slice(0, 7).flatMap((seconds, zone) => {
    if ((zone === 0 || zone === 6) && !seconds) return [];
    return [{
      zone, seconds,
      label: zone === 0 ? "低于 Z1" : zone === 6 ? "高于 Z5" : `Z${zone}`,
      // Garmin 的边界为下一档的起点，心率等于边界时计入下一档。
      min: zone ? bounds[zone - 1] : 0,
      max: zone === 6 ? Infinity : bounds[zone] - 1,
    }];
  });
}

interface DecodedFit {
  garminZones?: HeartRateZone[];
  records: RawRecord[];
  session: RawSession | null;
  laps: RawLap[];
  lengths?: Lap[];
}

function decodeFit(module: FitModule, bytes: Uint8Array): DecodedFit {
  const decoder = new module.Decoder(module.Stream.fromByteArray(bytes));
  if (!decoder.isFIT()) return { records: [], session: null, laps: [] };

  const messages = decoder.read().messages as unknown as FitMessages;
  const records = Array.isArray(messages.recordMesgs) ? messages.recordMesgs : [];
  const sessions = Array.isArray(messages.sessionMesgs) ? messages.sessionMesgs : [];
  const laps = Array.isArray(messages.lapMesgs) ? messages.lapMesgs : [];
  const session = sessions.find((item) => typeof item === "object" && item !== null) as RawSession | undefined;
  const poolLength = numeric(session?.poolLength);
  const lengths = poolLength && messages.lengthMesgs
    ? buildLaps(messages.lengthMesgs
        .filter((length) => length.lengthType === "active")
        .map((length) => ({ ...length, totalDistance: poolLength })), 1)
    : undefined;

  return {
    lengths,
    records: records.filter(isRawRecord),
    garminZones: sessions.length > 1 ? undefined : readGarminZones(messages),
    session: sessions.length > 1 ? null : session ?? null,
    laps: laps.filter((item): item is RawLap => typeof item === "object" && item !== null),
  };
}

function numeric(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function mean(values: Array<number | null>): number | null {
  const valid = values.filter((value): value is number => value !== null && Number.isFinite(value));
  if (valid.length === 0) return null;
  return valid.reduce((sum, value) => sum + value, 0) / valid.length;
}

function maxOf(values: Array<number | null>): number | null {
  const valid = values.filter((value): value is number => value !== null && Number.isFinite(value));
  if (valid.length === 0) return null;
  return Math.max(...valid);
}

function minOf(values: Array<number | null>): number | null {
  const valid = values.filter((value): value is number => value !== null && Number.isFinite(value));
  if (valid.length === 0) return null;
  return Math.min(...valid);
}

interface WalkedRecord extends SamplePoint {
  time: number | null;
}

/** 把 recordMesgs 走一遍：累计距离、时间偏移、心率/海拔/步频/功率 */
function walkRecords(records: RawRecord[], cadenceMultiplier: number): WalkedRecord[] {
  const walked: WalkedRecord[] = [];
  let previous: LatLon | null = null;
  let cumulative = 0;
  let startTime: number | null = null;

  for (const record of records) {
    const lat = record.positionLat;
    const lon = record.positionLong;
    const hasPosition = typeof lat === "number" && typeof lon === "number" && !(lat === 0 && lon === 0);

    const time = toMillis(record.timestamp);
    if (time !== null && startTime === null) startTime = time;

    let point: LatLon | null = null;
    if (hasPosition) {
      point = { lat: (lat as number) * SEMICIRCLE_TO_DEGREE, lon: (lon as number) * SEMICIRCLE_TO_DEGREE };
      if (previous) cumulative += haversine(previous, point);
      previous = point;
    }

    const recordDistance = numeric(record.distance);
    const distance = recordDistance && recordDistance > 0 ? recordDistance : cumulative;

    walked.push({
      lat: point?.lat ?? (previous?.lat as number) ?? 0,
      lon: point?.lon ?? (previous?.lon as number) ?? 0,
      time,
      offsetSeconds: startTime !== null && time !== null ? Math.max(0, Math.round((time - startTime) / 1000)) : 0,
      distance,
      speed: numeric(record.enhancedSpeed) ?? numeric(record.speed),
      heartRate: numeric(record.heartRate),
      altitude: numeric(record.enhancedAltitude) ?? numeric(record.altitude),
      cadence: (numeric(record.enhancedCadence) ?? numeric(record.cadence)) === null ? null : ((numeric(record.enhancedCadence) ?? numeric(record.cadence)) as number) * cadenceMultiplier,
      power: numeric(record.power),
      temperature: numeric(record.temperature),
    });
  }

  return walked;
}

/** 逐秒海拔抖动很大，先做滑动中位数再累加，否则单点变化都小于阈值会算成 0 */
function smoothAltitude(values: Array<number | null>, window = 7): Array<number | null> {
  const result: Array<number | null> = [];
  for (let i = 0; i < values.length; i += 1) {
    const slice = values
      .slice(Math.max(0, i - window), i + window + 1)
      .filter((value): value is number => value !== null && Number.isFinite(value));
    result.push(slice.length > 0 ? slice.reduce((sum, value) => sum + value, 0) / slice.length : null);
  }
  return result;
}

/** 每公里分段：距离以 record.distance 为准，时间按时间戳插值 */
function buildSplits(walked: WalkedRecord[], smoothed: Array<number | null>): Split[] {
  if (walked.length < 2) return [];
  const total = walked[walked.length - 1].distance;
  if (total < 1000) return [];

  const splits: Split[] = [];
  const fullKm = Math.floor(total / 1000);
  const bounds = [...Array.from({ length: fullKm }, (_, index) => (index + 1) * 1000)];
  if (total % 1000 > 30) bounds.push(total);

  let cursor = 0;
  let previousBoundary: WalkedRecord = walked[0];
  let startIndex = 0;

  for (const boundary of bounds) {
    let endIndex = startIndex;
    while (endIndex < walked.length - 1 && walked[endIndex].distance < boundary) endIndex += 1;

    const segment = walked.slice(startIndex, endIndex + 1);
    const startSample = previousBoundary;
    const endSample = walked[endIndex];
    const distance = boundary - startSample.distance;
    const duration = Math.max(0, endSample.offsetSeconds - startSample.offsetSeconds);
    const paceValue = distance > 0 && duration > 0 ? (duration / distance) * 1000 : null;

    // 连续爬升是渐变的，逐点差值都小于阈值；用“滞后阈值”累积，超过 0.5 m 才更新参考点
    let ascent = 0;
    let descent = 0;
    let reference: number | null = smoothed[startIndex] ?? null;
    for (let i = startIndex + 1; i <= endIndex; i += 1) {
      const altitude = smoothed[i];
      if (altitude === null) continue;
      if (reference === null) {
        reference = altitude;
        continue;
      }
      if (altitude - reference > 0.5) {
        ascent += altitude - reference;
        reference = altitude;
      } else if (reference - altitude > 0.5) {
        descent += reference - altitude;
        reference = altitude;
      }
    }

    splits.push({
      index: splits.length + 1,
      distance,
      duration,
      pace: paceValue,
      avgHeartRate: mean(segment.map((sample) => sample.heartRate)),
      maxHeartRate: maxOf(segment.map((sample) => sample.heartRate)),
      ascent: Math.round(ascent),
      descent: Math.round(descent),
      avgCadence: mean(segment.map((sample) => sample.cadence)),
    });

    cursor += 1;
    previousBoundary = endSample;
    startIndex = endIndex;
    if (cursor > 200) break;
  }

  return splits;
}

const stepLabels: Record<string, string> = {
  warmup: "热身", active: "训练", recovery: "恢复", rest: "休息",
  cooldown: "放松", interval: "间歇", other: "其他",
};

function buildWorkoutSplits(laps: RawLap[], multiplier: number): Split[] | undefined {
  if (!laps.some((lap) => Number.isInteger(lap.wktStepIndex))) return;
  const groups: RawLap[][] = [];
  for (const lap of laps) {
    const group = groups[groups.length - 1];
    // 同一步骤可能因自动计圈被拆开。重复组之间的恢复段必须保留。
    if (group && lap.wktStepIndex != null && group[0].wktStepIndex === lap.wktStepIndex
      && group[0].intensity === lap.intensity) {
      group.push(lap);
    } else {
      groups.push([lap]);
    }
  }
  return groups.map((group, i) => {
    const sum = (key: keyof RawLap) => group.reduce((n, lap) => n + (numeric(lap[key]) ?? 0), 0);
    const weighted = (key: "avgHeartRate" | "avgCadence", scale = 1) => {
      let total = 0;
      let seconds = 0;
      for (const lap of group) {
        const value = numeric(lap[key]);
        if (value == null || !lap.totalTimerTime) continue;
        total += value * lap.totalTimerTime;
        seconds += lap.totalTimerTime;
      }
      return seconds ? scale * total / seconds : null;
    };
    const distance = sum("totalDistance");
    const duration = sum("totalTimerTime");
    return {
      index: i + 1,
      stepLabel: stepLabels[group[0].intensity ?? ""] ?? "分段",
      distance, duration,
      pace: distance && duration ? duration * 1000 / distance : null,
      avgHeartRate: weighted("avgHeartRate"),
      maxHeartRate: maxOf(group.map((lap) => numeric(lap.maxHeartRate))),
      avgCadence: weighted("avgCadence", multiplier),
      ascent: sum("totalAscent"), descent: sum("totalDescent"),
    };
  });
}

function buildLaps(laps: RawLap[], cadenceMultiplier: number): Lap[] {
  return laps.map((lap, index) => {
    const distance = numeric(lap.totalDistance) ?? 0;
    const duration = numeric(lap.totalTimerTime) ?? 0;
    return {
      index: index + 1,
      distance,
      duration,
      pace: distance > 0 && duration > 0 ? (duration / distance) * 1000 : null,
      avgHeartRate: numeric(lap.avgHeartRate),
      maxHeartRate: numeric(lap.maxHeartRate),
      ascent: numeric(lap.totalAscent),
      avgCadence: numeric(lap.avgCadence) === null ? null : (numeric(lap.avgCadence) as number) * cadenceMultiplier,
      calories: numeric(lap.totalCalories),
    };
  });
}

/** 基于个人最大心率五区切分（完整返回 Z1–Z5） */
export function computeHrZones(
  samples: Array<{ offsetSeconds: number; heartRate: number | null }>,
  maxHeartRate: number | null,
): HeartRateZone[] {
  if (!maxHeartRate || maxHeartRate < 100) return [];
  const hasAnyHr = samples.some((s) => s.heartRate != null && s.heartRate > 40);
  if (!hasAnyHr) return [];

  const bands: Array<[number, number, string]> = [
    [0.5, 0.6, "Z1 热身"],
    [0.6, 0.7, "Z2 有氧"],
    [0.7, 0.8, "Z3 耐力"],
    [0.8, 0.9, "Z4 阈值"],
    [0.9, 1.0, "Z5 无氧"],
  ];

  const seconds = bands.map(() => 0);
  for (let i = 1; i < samples.length; i += 1) {
    const heartRate = samples[i].heartRate;
    if (heartRate === null || heartRate <= 40) continue;
    const delta = Math.max(0, samples[i].offsetSeconds - samples[i - 1].offsetSeconds);
    if (delta === 0 || delta > 60) continue;
    const ratio = heartRate / maxHeartRate;
    let index = 0;
    if (ratio >= 0.9) index = 4;
    else if (ratio >= 0.8) index = 3;
    else if (ratio >= 0.7) index = 2;
    else if (ratio >= 0.6) index = 1;
    else index = 0;
    seconds[index] += delta;
  }

  return bands.map(([min, max, label], index) => ({
    zone: index + 1,
    label,
    min: index === 0 ? Math.round(maxHeartRate * 0.5) : Math.round(maxHeartRate * min),
    max: index === bands.length - 1 ? Math.round(maxHeartRate) : Math.round(maxHeartRate * max),
    seconds: seconds[index],
  }));
}

/** 默认心率区间（兼容外部调用，按至少 190 bpm 基准） */
function buildZones(walked: WalkedRecord[], maxHeartRate: number | null): HeartRateZone[] {
  const refMax = Math.max(190, Math.round(maxHeartRate ?? 0));
  return computeHrZones(walked, refMax);
}

export function buildDetail(id: string, records: RawRecord[], session: RawSession | null, laps: RawLap[], activity?: Activity): ActivityDetail | null {
  if (records.length === 0) return null;

  const cadenceMultiplier = activity && isRun(activity) ? 2 : 1;
  const walked = walkRecords(records, cadenceMultiplier);
  const located = walked.filter((sample) => sample.lat !== 0 || sample.lon !== 0);
  const trackPoints = located.length >= 2 ? simplify(located.map(toTrackPoint), 700) : null;
  const samples = downsample(walked, 600);

  const totalDistance = numeric(session?.totalDistance) ?? walked[walked.length - 1]?.distance ?? 0;
  const timerTime = numeric(session?.totalTimerTime);
  const duration = Math.round(timerTime ?? (walked[walked.length - 1]?.offsetSeconds ?? 0));
  const avgSpeed = numeric(session?.enhancedAvgSpeed) ?? numeric(session?.avgSpeed);
  const maxSpeed = numeric(session?.enhancedMaxSpeed) ?? numeric(session?.maxSpeed);
  const maxHeartRate = numeric(session?.maxHeartRate) ?? maxOf(walked.map((sample) => sample.heartRate));

  const altValues = walked.map((sample) => sample.altitude);

  const smoothedAltitude = smoothAltitude(walked.map((sample) => sample.altitude));
  const splits = buildSplits(walked, smoothedAltitude);
  const lapList = buildLaps(laps, cadenceMultiplier);
  const zones = buildZones(walked, maxHeartRate);

  const gapSeconds = buildSessionGap(records);

  const metrics: SessionMetrics = {
    distance: totalDistance || numeric(activity?.distance_meters) || 0,
    duration: duration || Math.round(numeric(activity?.duration_seconds) ?? 0),
    movingTime: timerTime !== null ? Math.round(timerTime) : null,
    avgSpeed: avgSpeed ?? (totalDistance > 0 && duration > 0 ? totalDistance / duration : null),
    maxSpeed,
    avgHeartRate: numeric(session?.avgHeartRate) ?? mean(walked.map((sample) => sample.heartRate)) ?? numeric(activity?.average_heart_rate_bpm),
    maxHeartRate,
    minAltitude: numeric(session?.minAltitude) ?? minOf(altValues),
    maxAltitude: numeric(session?.maxAltitude) ?? maxOf(altValues),
    ascent: numeric(session?.totalAscent),
    descent: numeric(session?.totalDescent),
    calories: numeric(session?.totalCalories) ?? numeric(activity?.calories_kcal),
    avgCadence: numeric(session?.avgCadence) !== null ? (numeric(session?.avgCadence) as number) * cadenceMultiplier : mean(walked.map((sample) => sample.cadence)),
    maxCadence: numeric(session?.maxCadence) !== null ? (numeric(session?.maxCadence) as number) * cadenceMultiplier : maxOf(walked.map((sample) => sample.cadence)),
    avgPower: numeric(session?.avgPower) ?? mean(walked.map((sample) => sample.power)),
    normalizedPower: numeric(session?.normalizedPower),
    avgTemperature: numeric(session?.avgTemperature) ?? mean(walked.map((sample) => sample.temperature)),
    aerobicTrainingEffect: numeric(session?.aerobicTrainingEffect) ?? (numeric(session?.totalTrainingEffect) ?? null),
    anaerobicTrainingEffect: numeric(session?.anaerobicTrainingEffect) ?? numeric(session?.totalAnaerobicTrainingEffect),
    trainingLoad: numeric(session?.trainingLoadPeak) ?? numeric(session?.trainingStressScore),
    startTime: walked[0]?.time !== null && walked[0]?.time !== undefined ? new Date(walked[0].time as number) : null,
  };

  return {
    id,
    hasGps: trackPoints !== null,
    trackPoints,
    samples,
    metrics,
    splits,
    workoutSplits: buildWorkoutSplits(laps, cadenceMultiplier),
    laps: lapList,
    zones,
    gapSeconds,
  };
}

function toTrackPoint(sample: WalkedRecord): TrackPoint {
  return {
    lat: sample.lat,
    lon: sample.lon,
    offsetSeconds: sample.offsetSeconds,
    distance: sample.distance,
    speed: sample.speed,
    heartRate: sample.heartRate,
    altitude: sample.altitude,
  };
}

/** 采样间隔中位数，用于在详情里说明轨迹密度 */
function buildSessionGap(records: RawRecord[]): number {
  const stamps: number[] = [];
  for (const record of records) {
    const time = toMillis(record.timestamp);
    if (time !== null) stamps.push(time);
  }
  if (stamps.length < 3) return 0;
  const gaps: number[] = [];
  for (let i = 1; i < stamps.length; i += 1) {
    const gap = stamps[i] - stamps[i - 1];
    if (gap > 0) gaps.push(gap);
  }
  if (gaps.length === 0) return 0;
  gaps.sort((a, b) => a - b);
  return Math.round(gaps[Math.floor(gaps.length / 2)] / 1000);
}

const cache = new Map<string, Promise<ActivityDetail | null>>();

async function fetchDetail(activity: Activity): Promise<ActivityDetail | null> {
  if (!activity.detail_file) return null;
  let rawBytes = await loadCachedFitZip(activity.id);
  if (!rawBytes) {
    const response = await healthFetch(trackFileUrl(activity));
    if (!response.ok) throw new Error(`轨迹文件缺失（${response.status}）`);
    rawBytes = await response.arrayBuffer();
    void saveCachedFitZip(activity.id, rawBytes.slice(0));
  }

  const buffer = new Uint8Array(rawBytes);
  const [{ unzipSync }, fit] = await Promise.all([import("fflate"), import("@garmin/fitsdk")]);
  const entries = unzipSync(buffer);
  const fitName = Object.keys(entries).find((name) => name.toLowerCase().endsWith(".fit"));
  if (!fitName) throw new Error("压缩包内没有 FIT 文件");

  const decoded = decodeFit(fit, entries[fitName]);
  if (decoded.records.length === 0) return null;

  const detail = buildDetail(activity.id, decoded.records, decoded.session, decoded.laps, activity);
  if (detail) {
    detail.garminZones = decoded.garminZones;
    detail.lengths = decoded.lengths;
  }
  return detail;
}

export function loadDetail(activity: Activity): Promise<ActivityDetail | null> {
  const cached = cache.get(activity.id);
  if (cached) return cached;
  const task = fetchDetail(activity).catch(error => {
    cache.delete(activity.id);
    throw error;
  });
  cache.set(activity.id, task);
  return task;
}

/** Only adjust display coordinates. Keep pace samples, endpoints and sharp turns. */
function smoothTrack(points: TrackPoint[]): TrackPoint[] {
  return points.map((point, i) => {
    const prev = points[i - 1];
    const next = points[i + 1];
    if (!prev || !next) return point;
    const [ax, ay] = project(prev, point);
    const [bx, by] = project(next, point);
    const a = Math.hypot(ax, ay);
    const b = Math.hypot(bx, by);
    // Skip GPS gaps and changes of direction greater than 60 degrees.
    if (!a || !b || a > 50 || b > 50 || ax * bx + ay * by > -0.5 * a * b) return point;
    const t = a / (a + b);
    const shift = Math.hypot(ax + (bx - ax) * t, ay + (by - ay) * t);
    if (shift > 6) return point;
    return {
      ...point,
      lat: (point.lat + prev.lat + (next.lat - prev.lat) * t) / 2,
      lon: (point.lon + prev.lon + (next.lon - prev.lon) * t) / 2,
    };
  });
}

/** 兼容旧调用：只要轨迹时从详情里摘出来 */
export function toTrack(detail: ActivityDetail): Track | null {
  if (!detail.trackPoints) return null;
  return {
    id: detail.id,
    points: smoothTrack(detail.trackPoints),
    rawPointCount: detail.samples.length,
    distanceMeters: detail.metrics.distance,
    elevationGain: Math.round((detail.metrics.ascent ?? 0) || 0),
    startTime: detail.metrics.startTime,
    durationSeconds: detail.metrics.duration,
    gapSeconds: detail.gapSeconds,
  };
}
