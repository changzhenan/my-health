import type { EChartsOption } from "echarts";
import type { DailyRecord, HrvReading } from "../../types";
import type { ThemeMode } from "../../lib/theme";
import type { BaselineStats } from "../../lib/science";
import { garminHrvBaseline, garminHrvStatus } from "../../lib/science";
import { dateLabel } from "../../lib/format";
import { movingAverage } from "../../lib/stats";
import {
  baseLegend,
  baseTooltip,
  faintSplitLine,
  fontStack,
  getChartPalette,
  grad,
  rowFormatter,
} from "./theme";

export function hrvBaselineChart(days: DailyRecord[], theme: ThemeMode): EChartsOption {
  const p = getChartPalette(theme);
  const labels = days.map((d) => dateLabel(d.date));
  const raw = days.map((d) => d.hrv_last_night_average_ms ?? null);
  const bands = days.map(garminHrvBaseline);
  const weekly = days.map((day) => day.hrv_weekly_average_ms ?? null);
  const bandColor = theme === "dark" ? "rgba(48, 209, 88, 0.08)" : "rgba(36, 184, 65, 0.07)";

  return {
    textStyle: { fontFamily: fontStack, color: p.muted, fontSize: 11 },
    legend: { ...baseLegend(p), data: ["夜间 HRV", "佳明7日均值", "佳明平衡带"] },
    grid: { left: 36, right: 14, top: 32, bottom: 24 },
    tooltip: {
      ...baseTooltip(p),
      formatter: (params: { dataIndex: number } | { dataIndex: number }[]) => {
        const index = (Array.isArray(params) ? params[0] : params)?.dataIndex;
        const day = days[index];
        if (!day) return "";
        const baseline = bands[index];
        return [
          day.date,
          `单晚均值　${day.hrv_last_night_average_ms ?? "—"} ms`,
          `佳明7日均值　${day.hrv_weekly_average_ms ?? "—"} ms`,
          baseline ? `佳明平衡带　${baseline.low}–${baseline.high} ms` : "佳明平衡带　暂无",
          `佳明状态　${garminHrvStatus(day).statusText}`,
        ].join("<br/>");
      },
    },
    xAxis: {
      type: "category",
      data: labels,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: { color: p.muted, fontSize: 10.5, margin: 10 },
    },
    yAxis: {
      type: "value",
      scale: true,
      splitNumber: 3,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: faintSplitLine(p),
      axisLabel: { color: p.muted, fontSize: 10.5 },
    },
    series: [
      {
        name: "平衡带下沿",
        type: "line",
        stack: "hrv-band",
        symbol: "none",
        silent: true,
        tooltip: { show: false },
        data: bands.map((baseline) => baseline?.low ?? null),
        lineStyle: { opacity: 0 },
        areaStyle: { opacity: 0 },
      },
      {
        name: "佳明平衡带",
        type: "line",
        stack: "hrv-band",
        symbol: "none",
        silent: true,
        tooltip: { show: false },
        data: bands.map((baseline) => baseline ? baseline.high - baseline.low : null),
        lineStyle: { opacity: 0 },
        itemStyle: { color: p.green },
        areaStyle: { color: bandColor },
      },
      {
        name: "夜间 HRV",
        type: "scatter",
        symbolSize: 5.5,
        data: raw.map((v, index) =>
          v == null
            ? null
            : {
                value: v,
                itemStyle: {
                  color: bands[index] && (v < bands[index]!.low || v > bands[index]!.high) ? p.run : p.green,
                  opacity: 0.85,
                },
              },
        ),
      },
      {
        name: "佳明7日均值",
        type: "line",
        smooth: 0.38,
        showSymbol: false,
        connectNulls: false,
        data: weekly,
        lineStyle: { color: p.green, width: 2.2 },
        itemStyle: { color: p.green },
        areaStyle: { color: grad(theme === "dark" ? "rgba(48,209,88,0.16)" : "rgba(36,184,65,0.11)") },
      },
    ],
  };
}

/** Resting Heart Rate with Personal Baseline Band */
export function rhrBaselineChart(days: DailyRecord[], baseline: BaselineStats | null, theme: ThemeMode): EChartsOption {
  const p = getChartPalette(theme);
  const labels = days.map((d) => dateLabel(d.date));
  const raw = days.map((d) => d.resting_heart_rate_bpm ?? null);
  const ma7 = movingAverage(raw, 7).map((v) => (v == null ? null : Number(v.toFixed(1))));

  return {
    textStyle: { fontFamily: fontStack, color: p.muted, fontSize: 11 },
    legend: baseLegend(p),
    grid: { left: 36, right: 14, top: 32, bottom: 24 },
    tooltip: {
      ...baseTooltip(p),
      formatter: rowFormatter((_, val) => `${val.toFixed(1)} bpm`),
    },
    xAxis: {
      type: "category",
      data: labels,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: { color: p.muted, fontSize: 10.5, margin: 10 },
    },
    yAxis: {
      type: "value",
      scale: true,
      splitNumber: 3,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: faintSplitLine(p),
      axisLabel: { color: p.muted, fontSize: 10.5 },
    },
    series: [
      {
        name: "每日静息心率",
        type: "line",
        smooth: 0.3,
        showSymbol: false,
        connectNulls: false,
        data: raw,
        lineStyle: { color: theme === "dark" ? "rgba(255,90,54,0.34)" : "rgba(255,90,54,0.32)", width: 1.2 },
        itemStyle: { color: p.run },
        ...(baseline
          ? {
              markArea: {
                silent: true,
                itemStyle: {
                  color: theme === "dark" ? "rgba(255, 90, 54, 0.08)" : "rgba(255, 90, 54, 0.06)",
                },
                data: [[{ yAxis: baseline.low }, { yAxis: baseline.high }]],
              },
            }
          : {}),
      },
      {
        name: "7日均线",
        type: "line",
        smooth: 0.38,
        showSymbol: false,
        connectNulls: true,
        data: ma7,
        lineStyle: { color: p.run, width: 2.2 },
        itemStyle: { color: p.run },
        areaStyle: { color: grad(theme === "dark" ? "rgba(255,90,54,0.16)" : "rgba(255,90,54,0.10)") },
      },
    ],
  };
}

/** Sleep Duration Bars + Score Curve */
export function sleepChart(days: DailyRecord[], theme: ThemeMode): EChartsOption {
  const p = getChartPalette(theme);
  const labels = days.map((d) => dateLabel(d.date));
  const hours = days.map((d) => (d.sleep_duration_seconds != null ? d.sleep_duration_seconds / 3600 : null));
  const scores = days.map((d) => d.sleep_score ?? null);

  return {
    textStyle: { fontFamily: fontStack, color: p.muted, fontSize: 11 },
    legend: baseLegend(p),
    grid: { left: 36, right: 34, top: 32, bottom: 24 },
    tooltip: {
      ...baseTooltip(p),
      formatter: rowFormatter((series, val) => (series === "睡眠时长" ? `${val.toFixed(1)} h` : `${Math.round(val)} 分`)),
    },
    xAxis: {
      type: "category",
      data: labels,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: { color: p.muted, fontSize: 10.5, margin: 10 },
    },
    yAxis: [
      {
        type: "value",
        min: 0,
        max: 11,
        splitNumber: 3,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: faintSplitLine(p),
        axisLabel: { color: p.muted, fontSize: 10.5, formatter: "{value}h" },
      },
      {
        type: "value",
        min: 30,
        max: 100,
        splitNumber: 3,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: { color: p.muted, fontSize: 10.5 },
      },
    ],
    series: [
      {
        name: "睡眠时长",
        type: "bar",
        barMaxWidth: 14,
        itemStyle: { color: p.green },
        data: hours.map((h) => ({
          value: h,
          itemStyle: {
            color: h != null && h >= 7.5 ? p.green : p.barMuted,
            borderRadius: [99, 99, 3, 3],
          },
        })),
        markLine: {
          silent: true,
          symbol: "none",
          lineStyle: { color: p.green, type: "dashed", width: 1, opacity: 0.4 },
          label: { show: true, position: "insideEndTop", formatter: "7.5h", color: p.ink, backgroundColor: p.surface, padding: [2, 4], fontSize: 11 },
          data: [{ yAxis: 7.5 }],
        },
      },
      {
        name: "睡眠评分",
        type: "line",
        yAxisIndex: 1,
        smooth: 0.38,
        showSymbol: false,
        connectNulls: false,
        data: scores,
        lineStyle: { color: p.ink, width: 1.9, opacity: 0.78 },
        itemStyle: { color: p.ink },
      },
    ],
  };
}

export function sleepScoreBars(days: DailyRecord[], theme: ThemeMode): EChartsOption {
  const p = getChartPalette(theme);
  const buckets = [
    { label: "优秀 ≥85", count: 0, color: p.green },
    { label: "良好 75–84", count: 0, color: theme === "dark" ? "rgba(48,209,88,0.52)" : "rgba(36,184,65,0.52)" },
    { label: "一般 60–74", count: 0, color: p.barMuted },
    { label: "偏低 <60", count: 0, color: p.run },
  ];
  for (const d of days) {
    if (d.sleep_score == null) continue;
    if (d.sleep_score >= 85) buckets[0].count += 1;
    else if (d.sleep_score >= 75) buckets[1].count += 1;
    else if (d.sleep_score >= 60) buckets[2].count += 1;
    else buckets[3].count += 1;
  }

  return {
    textStyle: { fontFamily: fontStack, color: p.muted, fontSize: 11 },
    grid: { left: 78, right: 34, top: 10, bottom: 14 },
    tooltip: {
      ...baseTooltip(p),
      trigger: "item",
      formatter: "{b}：<b>{c} 晚</b>",
    },
    xAxis: {
      type: "value",
      minInterval: 1,
      splitNumber: 3,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: { show: false },
    },
    yAxis: {
      type: "category",
      inverse: true,
      data: buckets.map((b) => b.label),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: p.muted, fontSize: 11.5, fontWeight: 500 },
    },
    series: [
      {
        type: "bar",
        barWidth: 12,
        data: buckets.map((b) => ({
          value: b.count,
          itemStyle: { color: b.color, borderRadius: [99, 99, 99, 99] },
        })),
        label: { show: true, position: "right", color: p.ink, fontSize: 11.5, fontWeight: 600, formatter: "{c}" },
      },
    ],
  };
}

export function stressBatteryChart(days: DailyRecord[], theme: ThemeMode): EChartsOption {
  const p = getChartPalette(theme);
  const labels = days.map((d) => dateLabel(d.date));

  return {
    textStyle: { fontFamily: fontStack, color: p.muted, fontSize: 11 },
    legend: baseLegend(p),
    grid: { left: 36, right: 14, top: 32, bottom: 24 },
    tooltip: {
      ...baseTooltip(p),
      formatter: rowFormatter((_, val) => `${Math.round(val)}`),
    },
    xAxis: {
      type: "category",
      data: labels,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: { color: p.muted, fontSize: 10.5, margin: 10 },
    },
    yAxis: {
      type: "value",
      min: 0,
      max: 100,
      splitNumber: 3,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: faintSplitLine(p),
      axisLabel: { color: p.muted, fontSize: 10.5 },
    },
    series: [
      {
        name: "身体电量",
        type: "line",
        smooth: 0.38,
        showSymbol: false,
        data: days.map((d) => d.body_battery_latest ?? null),
        lineStyle: { color: p.green, width: 2.2 },
        itemStyle: { color: p.green },
        areaStyle: { color: grad(theme === "dark" ? "rgba(48,209,88,0.18)" : "rgba(36,184,65,0.12)") },
      },
      {
        name: "全天压力",
        type: "line",
        smooth: 0.38,
        showSymbol: false,
        data: days.map((d) => d.average_stress_level ?? null),
        lineStyle: { color: p.muted, width: 1.6, type: "dashed" },
        itemStyle: { color: p.muted },
      },
    ],
  };
}


export function sleepStagesChart(days: DailyRecord[], theme: ThemeMode): EChartsOption {
  const p = getChartPalette(theme);
  const labels = days.map((d) => dateLabel(d.date));
  const toHours = (sec?: number | null) => (sec != null && sec > 0 ? Number((sec / 3600).toFixed(2)) : 0);
  const hasStage = (d: DailyRecord) =>
    (d.sleep_deep_seconds ?? 0) > 0 || (d.sleep_light_seconds ?? 0) > 0 || (d.sleep_rem_seconds ?? 0) > 0;

  return {
    textStyle: { fontFamily: fontStack, color: p.muted, fontSize: 11 },
    legend: baseLegend(p),
    grid: { left: 36, right: 14, top: 34, bottom: 24 },
    tooltip: {
      ...baseTooltip(p),
      formatter: (params: unknown) => {
        const rows = (Array.isArray(params) ? params : [params]) as Array<{ dataIndex?: number }>;
        const idx = rows[0]?.dataIndex ?? 0;
        const d = days[idx];
        if (!d) return "";
        const fmtMin = (sec?: number | null) => (sec != null ? `${Math.round(sec / 60)} min` : "—");
        const lines = [
          `<div style="margin-bottom:5px;font-size:11px;color:rgba(235,235,245,0.62);font-weight:500">${d.date}</div>`,
          `深睡　<b>${fmtMin(d.sleep_deep_seconds)}</b>　·　浅睡　<b>${fmtMin(d.sleep_light_seconds)}</b>`,
          `REM　<b>${fmtMin(d.sleep_rem_seconds)}</b>　·　清醒　<b>${fmtMin(d.sleep_awake_seconds)}</b>`,
        ];
        if (d.sleep_need_minutes != null) {
          const actualMin = d.sleep_duration_seconds != null ? Math.round(d.sleep_duration_seconds / 60) : null;
          const diff = actualMin != null ? actualMin - d.sleep_need_minutes : null;
          const diffStr = diff != null ? `（${diff >= 0 ? "+" : ""}${diff} min）` : "";
          lines.push(`建议睡眠　<b>${(d.sleep_need_minutes / 60).toFixed(1)} h</b>${diffStr}`);
        }
        const extras: string[] = [];
        if (d.sleep_average_stress_level != null) extras.push(`夜间压力 ${Math.round(d.sleep_average_stress_level)}`);
        if (d.sleep_lowest_spo2_percent != null) extras.push(`最低血氧 ${Math.round(d.sleep_lowest_spo2_percent)}%`);
        if (d.sleep_average_respiration_bpm != null) extras.push(`呼吸 ${d.sleep_average_respiration_bpm.toFixed(1)}`);
        if (extras.length) {
          lines.push(`<span style="color:rgba(235,235,245,0.7)">${extras.join(" · ")}</span>`);
        }
        return lines.join("<br/>");
      },
    },
    xAxis: {
      type: "category",
      data: labels,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: p.muted, fontSize: 10.5, margin: 10 },
    },
    yAxis: {
      type: "value",
      splitNumber: 4,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: faintSplitLine(p),
      axisLabel: { color: p.muted, fontSize: 10.5, formatter: (v: number) => `${v}h` },
    },
    series: [
      {
        name: "深睡",
        type: "bar",
        stack: "sleep",
        barMaxWidth: 18,
        itemStyle: { color: "#0a84ff" },
        data: days.map((d) => (hasStage(d) ? toHours(d.sleep_deep_seconds) : null)),
      },
      {
        name: "浅睡",
        type: "bar",
        stack: "sleep",
        barMaxWidth: 18,
        itemStyle: { color: "#5ac8fa" },
        data: days.map((d) => (hasStage(d) ? toHours(d.sleep_light_seconds) : null)),
      },
      {
        name: "REM",
        type: "bar",
        stack: "sleep",
        barMaxWidth: 18,
        itemStyle: { color: "#af52de" },
        data: days.map((d) => (hasStage(d) ? toHours(d.sleep_rem_seconds) : null)),
      },
      {
        name: "清醒",
        type: "bar",
        stack: "sleep",
        barMaxWidth: 18,
        itemStyle: { color: "#ff9f0a", borderRadius: [3, 3, 0, 0] },
        data: days.map((d) => (hasStage(d) ? toHours(d.sleep_awake_seconds) : null)),
      },
      {
        name: "建议睡眠",
        type: "line",
        smooth: 0.25,
        showSymbol: false,
        connectNulls: true,
        lineStyle: { color: p.ink, width: 1.6, type: "dashed", opacity: 0.72 },
        itemStyle: { color: p.ink },
        data: days.map((d) => (d.sleep_need_minutes != null ? Number((d.sleep_need_minutes / 60).toFixed(2)) : null)),
      },
    ],
  };
}

/** Single-night 5-minute HRV readings curve */
export function overnightHrvChart(
  readings: HrvReading[],
  avgMs: number | null | undefined,
  theme: ThemeMode,
): EChartsOption {
  const p = getChartPalette(theme);
  const valid = readings.filter((r) => r.value_ms != null);
  const labels = valid.map((r) => {
    const raw = r.time_local ?? "";
    const match = /(\d{2}:\d{2})/.exec(raw);
    return match ? match[1] : raw;
  });
  const values = valid.map((r) => r.value_ms ?? null);

  return {
    textStyle: { fontFamily: fontStack, color: p.muted, fontSize: 11 },
    grid: { left: 36, right: 14, top: 18, bottom: 24 },
    tooltip: {
      ...baseTooltip(p),
      formatter: rowFormatter((_, val) => `${Math.round(val)} ms`),
    },
    xAxis: {
      type: "category",
      data: labels,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: p.muted, fontSize: 10.5, margin: 10, hideOverlap: true },
    },
    yAxis: {
      type: "value",
      scale: true,
      splitNumber: 3,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: faintSplitLine(p),
      axisLabel: { color: p.muted, fontSize: 10.5 },
    },
    series: [
      {
        name: "整夜 HRV",
        type: "line",
        smooth: 0.28,
        showSymbol: false,
        data: values,
        lineStyle: { color: p.green, width: 2 },
        itemStyle: { color: p.green },
        areaStyle: { color: grad(theme === "dark" ? "rgba(48,209,88,0.22)" : "rgba(36,184,65,0.16)") },
        ...(avgMs != null
          ? {
              markLine: {
                silent: true,
                symbol: "none",
                lineStyle: { color: p.green, width: 1.2, type: "dashed", opacity: 0.75 },
                label: {
                  show: true,
                  position: "insideEndTop",
                  formatter: `均值 ${Math.round(avgMs)} ms`,
                  color: p.muted,
                  fontSize: 10.5,
                },
                data: [{ yAxis: avgMs }],
              },
            }
          : {}),
      },
    ],
  };
}
