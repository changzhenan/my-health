import type { EChartsOption } from "echarts";
import type { ActivityDetail, SamplePoint } from "./fit";
import type { ThemeMode } from "./theme";
import type { DetailProfile } from "./activity-presentation";
import { getChartPalette } from "../components/charts";

export type AxisMode = "distance" | "time";

export const HR_ZONE_COLORS = ["#8e8e93", "#0a84ff", "#30d158", "#ff9f0a", "#ff375f"];

const grad = (topColor: string) => ({
  type: "linear" as const,
  x: 0,
  y: 0,
  x2: 0,
  y2: 1,
  colorStops: [
    { offset: 0, color: topColor },
    { offset: 1, color: "rgba(0,0,0,0)" },
  ],
});

function formatPaceValue(secondsPerKm: number): string {
  const rounded = Math.round(secondsPerKm);
  const m = Math.floor(rounded / 60);
  const s = rounded % 60;
  return `${m}′${String(s).padStart(2, "0")}″`;
}

function formatClock(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.max(0, Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p)));
  return sorted[idx];
}

interface YRangeOptions {
  minPad: number;
  padRatio: number;
  minSpan: number;
  step: number;
  floor?: number;
  ceil?: number;
}

function computeYAxisRange(low: number, high: number, opts: YRangeOptions): { min: number; max: number } {
  const span = Math.max(0, high - low);
  const pad = Math.max(opts.minPad, span * opts.padRatio);
  let yMin = Math.floor((low - pad) / opts.step) * opts.step;
  let yMax = Math.ceil((high + pad) / opts.step) * opts.step;

  if (yMax - yMin < opts.minSpan) {
    const mid = (low + high) / 2;
    const half = opts.minSpan / 2;
    yMin = Math.floor((mid - half) / opts.step) * opts.step;
    yMax = Math.ceil((mid + half) / opts.step) * opts.step;
  }

  if (opts.floor != null && yMin < opts.floor) {
    yMin = opts.floor;
    if (yMax - yMin < opts.minSpan) {
      yMax = Math.ceil((yMin + opts.minSpan) / opts.step) * opts.step;
    }
  }

  if (opts.ceil != null && yMax > opts.ceil) {
    yMax = opts.ceil;
    if (yMax - yMin < opts.minSpan) {
      yMin = Math.floor((yMax - opts.minSpan) / opts.step) * opts.step;
      if (opts.floor != null) yMin = Math.max(opts.floor, yMin);
    }
  }

  return { min: yMin, max: yMax };
}

function chooseKmInterval(totalKm: number): number {
  if (totalKm <= 1.2) return 0.5;
  if (totalKm <= 7.5) return 1;
  if (totalKm <= 16) return 2;
  if (totalKm <= 36) return 5;
  return 10;
}

function chooseTimeInterval(totalSec: number): number {
  if (totalSec <= 600) return 120; // 2 min
  if (totalSec <= 1800) return 300; // 5 min
  if (totalSec <= 3600) return 600; // 10 min
  if (totalSec <= 7200) return 900; // 15 min
  return 1800; // 30 min
}

export function findNearestSampleIndex(samples: SamplePoint[], mode: AxisMode, axisValue: number): number | null {
  if (samples.length === 0 || !Number.isFinite(axisValue)) return null;
  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const midVal = mode === "distance" ? samples[mid].distance / 1000 : samples[mid].offsetSeconds;
    if (midVal < axisValue) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0) {
    const prevVal = mode === "distance" ? samples[lo - 1].distance / 1000 : samples[lo - 1].offsetSeconds;
    const curVal = mode === "distance" ? samples[lo].distance / 1000 : samples[lo].offsetSeconds;
    if (Math.abs(prevVal - axisValue) < Math.abs(curVal - axisValue)) return lo - 1;
  }
  return lo;
}

export interface ActivityChartSet {
  elevation: EChartsOption | null;
  pace: EChartsOption | null;
  speed: EChartsOption | null;
  heartRate: EChartsOption | null;
  cadence: EChartsOption | null;
  power: EChartsOption | null;
}

export function buildActivityCharts(detail: ActivityDetail, mode: AxisMode, theme: ThemeMode, profile: DetailProfile): ActivityChartSet {
  const p = getChartPalette(theme);
  const samples = detail.samples;
  if (samples.length === 0) {
    return { elevation: null, pace: null, speed: null, heartRate: null, cadence: null, power: null };
  }

  const maxDistKm = Math.max(0, (samples[samples.length - 1]?.distance ?? 0) / 1000);
  const maxSec = Math.max(1, samples[samples.length - 1]?.offsetSeconds ?? 1);
  const effectiveMode: AxisMode = profile.outdoor && mode === "distance" && maxDistKm >= 0.1 ? "distance" : "time";

  const xValues = samples.map((s) => (effectiveMode === "distance" ? Number((s.distance / 1000).toFixed(3)) : s.offsetSeconds));
  const kmInterval = chooseKmInterval(maxDistKm);
  const timeInterval = chooseTimeInterval(maxSec);

  const makeBase = (
    seriesName: string,
    color: string,
    values: Array<number | null>,
    yFormatter: (value: number) => string,
    areaTop?: string,
    yExtra: Record<string, unknown> = {},
  ): EChartsOption => {
    const dataPairs: Array<[number, number | null]> = xValues.map((x, idx) => [x, values[idx]]);

    return {
      animation: true,
      animationDuration: 300,
      grid: { left: 50, right: 16, top: 18, bottom: 26 },
      tooltip: {
        trigger: "axis",
        confine: true,
        backgroundColor: p.tooltipBg,
        borderColor: p.tooltipBorder,
        borderWidth: 1,
        padding: [8, 12],
        extraCssText: "border-radius:11px;box-shadow:0 10px 28px rgba(0,0,0,0.34);",
        textStyle: { color: p.tooltipText, fontSize: 12 },
        axisPointer: {
          type: "line",
          lineStyle: { color, width: 1.5, type: "solid" },
        },
        formatter: (params: unknown) => {
          const first = (Array.isArray(params) ? params : [params])[0] as { data?: [number, number | null] };
          const pair = first?.data;
          if (!pair || pair[1] == null) return "";
          const xText = effectiveMode === "distance" ? `${pair[0].toFixed(2)} km` : formatClock(pair[0]);
          return `<div style="opacity:.75;font-size:11px;margin-bottom:2px">${xText}</div><b style="font-size:13px">${seriesName} · ${yFormatter(Number(pair[1]))}</b>`;
        },
      },
      xAxis: {
        type: "value",
        min: 0,
        max: effectiveMode === "distance" ? Number(maxDistKm.toFixed(2)) : maxSec,
        interval: effectiveMode === "distance" ? kmInterval : timeInterval,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: {
          color: p.muted,
          fontSize: 10.5,
          hideOverlap: true,
          formatter: (val: number) => {
            if (effectiveMode === "distance") {
              if (Math.abs(val) < 1e-6) return "0";
              const isInt = Math.abs(val - Math.round(val)) < 1e-4;
              const numText = isInt ? String(Math.round(val)) : val.toFixed(1);
              return `${numText} km`;
            }
            return formatClock(val);
          },
        },
      },
      yAxis: {
        type: "value",
        scale: true,
        splitNumber: 3,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: p.grid, type: "dashed", width: 1 } },
        axisLabel: { color: p.muted, fontSize: 10.5, formatter: (v: number) => yFormatter(v) },
        ...yExtra,
      },
      series: [
        {
          name: seriesName,
          type: "line",
          data: dataPairs,
          clip: true,
          showSymbol: false,
          smooth: 0.34,
          connectNulls: false,
          lineStyle: { color, width: 2.2 },
          itemStyle: { color },
          ...(areaTop ? { areaStyle: { color: grad(areaTop) } } : {}),
        },
      ],
    };
  };

  const speeds = profile.speed ? samples.map(({ speed }) => speed != null && speed >= 0 ? speed * 3.6 : null) : [];
  const validSpeedSorted = speeds.filter((v): v is number => v !== null && v > 0).sort((a, b) => a - b);
  const speed = validSpeedSorted.length > 0
    ? makeBase(
        "速度 (km/h)",
        p.run,
        speeds,
        (value) => value.toFixed(1),
        "rgba(255,107,44,0.22)",
        computeYAxisRange(percentile(validSpeedSorted, 0.02), percentile(validSpeedSorted, 0.98), {
          minPad: 4,
          padRatio: 0.35,
          minSpan: 12,
          step: 2,
          floor: 0,
        }),
      )
    : null;

  // 配速：过滤停表/低速噪声，Y 轴按 P5–P95 裁剪并放大上下余量与最小跨度，避免小幅波动显得剧烈
  const rawPaceValues = profile.run ? samples.map((sample) => {
    if (!sample.speed || sample.speed <= 0.8) return null;
    const sec = 1000 / sample.speed;
    return sec >= 150 && sec <= 840 ? Number(sec.toFixed(1)) : null;
  }) : [];
  const validPaceSorted = rawPaceValues.filter((v): v is number => v !== null).sort((a, b) => a - b);
  let pace: EChartsOption | null = null;
  if (validPaceSorted.length > 3) {
    const p05 = percentile(validPaceSorted, 0.05);
    const p95 = percentile(validPaceSorted, 0.95);
    const { min: yMin, max: yMax } = computeYAxisRange(p05, p95, {
      minPad: 45,
      padRatio: 0.45,
      minSpan: 150,
      step: 15,
      floor: 120,
      ceil: 900,
    });
    const cleanedPace = rawPaceValues.map((v) => (v != null && v <= yMax + 40 ? v : null));
    pace = makeBase(
      "配速",
      p.run,
      cleanedPace,
      formatPaceValue,
      theme === "dark" ? "rgba(255,107,44,0.24)" : "rgba(255,94,26,0.16)",
      {
        inverse: true,
        min: yMin,
        max: yMax,
      },
    );
  }

  // 心率：过滤 0 或异常低值
  const heartRates = samples.map((s) => (s.heartRate != null && s.heartRate > 40 ? s.heartRate : null));
  const validHrSorted = heartRates.filter((v): v is number => v !== null).sort((a, b) => a - b);
  const heartRate =
    validHrSorted.length > 2
      ? makeBase(
          "心率",
          p.heart,
          heartRates,
          (v) => `${Math.round(v)} bpm`,
          theme === "dark" ? "rgba(255,69,58,0.24)" : "rgba(255,59,48,0.16)",
          computeYAxisRange(percentile(validHrSorted, 0.02), percentile(validHrSorted, 0.99), {
            minPad: 22,
            padRatio: 0.35,
            minSpan: 80,
            step: 10,
            floor: 40,
          }),
        )
      : null;

  // 海拔
  const altitudes = profile.outdoor ? samples.map((s) => (s.altitude != null ? Number(s.altitude.toFixed(1)) : null)) : [];
  const validAltSorted = altitudes.filter((v): v is number => v !== null).sort((a, b) => a - b);
  const elevation = validAltSorted.length > 0
    ? makeBase(
        "海拔",
        p.green,
        altitudes,
        (v) => `${Math.round(v)} m`,
        theme === "dark" ? "rgba(48,209,88,0.22)" : "rgba(36,184,65,0.15)",
        computeYAxisRange(validAltSorted[0], validAltSorted[validAltSorted.length - 1], {
          minPad: 20,
          padRatio: 0.3,
          minSpan: 60,
          step: 10,
          floor: validAltSorted[0] >= 0 ? 0 : undefined,
        }),
      )
    : null;

  // 步频：过滤 0 / 停步尖峰，按 P5–P95 裁剪 Y 轴
  const rawCadences = profile.run ? samples.map((s) => (s.cadence != null && s.cadence >= 80 ? s.cadence : null)) : [];
  const validCadSorted = rawCadences.filter((v): v is number => v !== null).sort((a, b) => a - b);
  const cadence: EChartsOption | null = validCadSorted.length > 3
    ? makeBase(
        "步频",
        theme === "dark" ? "#42cced" : "#087ca5",
        rawCadences,
        (v) => `${Math.round(v)} spm`,
        "rgba(23,174,214,0.26)",
        computeYAxisRange(percentile(validCadSorted, 0.05), percentile(validCadSorted, 0.95), {
          minPad: 30,
          padRatio: 0.4,
          minSpan: 80,
          step: 10,
          floor: 80,
        }),
      )
    : null;

  // 功率：过滤 0 值
  const powers = profile.run || profile.bike ? samples.map((s) => (s.power != null && s.power > 10 ? s.power : null)) : [];
  const validPowerSorted = powers.filter((v): v is number => v !== null).sort((a, b) => a - b);
  const power =
    validPowerSorted.length > 3
      ? makeBase(
          "功率",
          theme === "dark" ? "#bc94ff" : "#7745d5",
          powers,
          (v) => `${Math.round(v)} W`,
          "rgba(153,96,242,0.26)",
          computeYAxisRange(percentile(validPowerSorted, 0.05), percentile(validPowerSorted, 0.97), {
            minPad: 80,
            padRatio: 0.4,
            minSpan: 200,
            step: 20,
            floor: 0,
          }),
        )
      : null;

  return { elevation, pace, speed, heartRate, cadence, power };
}
