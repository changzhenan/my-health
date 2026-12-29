import type { EChartsOption } from "echarts";
import type { ThemeMode } from "../../lib/theme";
import type { PmcPoint } from "../../lib/science";
import { pace } from "../../lib/format";
import { equivalentPace, REFERENCE_HR, type EfficiencyMonth } from "../../lib/efficiency";
import {
  baseTooltip,
  faintSplitLine,
  fontStack,
  getChartPalette,
} from "./theme";

export function pmcChart(points: PmcPoint[], theme: ThemeMode, events: { date: string; text: string }[]) {
  const p = getChartPalette(theme);
  const colors = { ctl: p.ink, atl: theme === "dark" ? "#f279ae" : "#c54784", fresh: "#92bb9b", normal: "#b8bfd6", tired: "#e98c84" };
  const limit = Math.max(25, Math.ceil(Math.max(...points.map(point => Math.abs(point.tsb))) / 5) * 5);
  const grid = { left: 34, right: 8 };
  const monthStart = (index: number, value: string) => index === 0 || value.slice(8) === "01";
  const verticalLines = events.map(({ date, text }, index) => ({
    xAxis: date,
    label: {
      show: true, formatter: text, rotate: 0, color: p.muted, fontSize: 11,
      position: "insideEndTop" as const, verticalAlign: "top" as const, opacity: 1,
      align: points.findIndex(point => point.date === date) > points.length / 2 ? "right" as const : "left" as const,
      distance: 0, offset: [0, 2 + index * 16],
    },
  }));
  const guides = {
    silent: true, symbol: "none",
    lineStyle: { color: p.muted, opacity: 0.55, type: "dashed" as const },
  };
  const shared = {
    tooltip: {
      ...baseTooltip(p),
      formatter: (params: { dataIndex: number } | { dataIndex: number }[]) => {
        const point = points[(Array.isArray(params) ? params[0] : params)?.dataIndex];
        if (!point) return "";
        return `${point.date}<br/>当日佳明运动负荷　${point.load.toFixed(1)}<br/>长期体能 CTL　${point.ctl.toFixed(1)}<br/>短期疲劳 ATL　${point.atl.toFixed(1)}<br/>状态 TSB　${point.tsb > 0 ? "+" : ""}${point.tsb.toFixed(1)}`;
      },
    },
    xAxis: {
      type: "category" as const,
      data: points.map(point => point.date),
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { show: true, interval: monthStart, lineStyle: { color: p.muted, opacity: 0.18, type: "dashed" as const } },
    },
  };
  const load: EChartsOption = {
    ...shared,
    grid: { ...grid, top: 12, bottom: 10 },
    xAxis: { ...shared.xAxis, axisLabel: { show: false } },
    yAxis: {
      type: "value", scale: true, splitNumber: 4,
      max: ({ max }) => Math.ceil(max * 1.25 / 5) * 5 || 5,
      axisLabel: { color: p.muted, fontSize: 11 }, splitLine: faintSplitLine(p),
    },
    series: [
      {
        type: "custom", silent: true, z: 1, tooltip: { show: false },
        data: points.slice(1).map((point, index) => [index, point.ctl]),
        renderItem: ({ dataIndex }, api) => {
          const left = points[dataIndex];
          const right = points[dataIndex + 1];
          const first = api.coord([dataIndex, left.ctl]);
          const second = api.coord([dataIndex, left.atl]);
          const third = api.coord([dataIndex + 1, right.ctl]);
          const fourth = api.coord([dataIndex + 1, right.atl]);
          const startGap = left.ctl - left.atl;
          const endGap = right.ctl - right.atl;
          const area = (vertices: number[][], gap: number) => ({
            type: "polygon" as const, shape: { points: vertices },
            style: { fill: gap > 0 ? colors.fresh : colors.tired, opacity: 0.28 },
          });
          if (startGap * endGap >= 0) return area([first, second, fourth, third], startGap || endGap);
          const ratio = startGap / (startGap - endGap);
          const crossing = first.map((value, axis) => value + (third[axis] - value) * ratio);
          return { type: "group", children: [area([first, second, crossing], startGap), area([third, fourth, crossing], endGap)] };
        },
      },
      ...(["ctl", "atl"] as const).map(key => ({
        name: key.toUpperCase(), type: "line" as const, showSymbol: points.length === 1,
        data: points.map(point => point[key]),
        lineStyle: { color: colors[key], width: key === "ctl" ? 2.4 : 2 },
        itemStyle: { color: colors[key] },
        markLine: key === "ctl" ? { ...guides, data: verticalLines } : undefined,
      })),
    ],
  };
  const recovery: EChartsOption = {
    ...shared,
    grid: { ...grid, top: 12, bottom: 26 },
    xAxis: { ...shared.xAxis, axisLabel: { color: p.muted, fontSize: 11, interval: monthStart, align: "left" as const, formatter: (value: string) => `${Number(value.slice(5, 7))}月` } },
    yAxis: {
      type: "value", min: -limit, max: limit, interval: limit,
      axisLabel: { color: p.muted, fontSize: 11, formatter: value => value > 0 ? `+${value}` : `${value}` },
      splitLine: faintSplitLine(p),
    },
    series: [{
      name: "状态 TSB", type: "bar", barMaxWidth: 8,
      data: points.map(({ tsb }) => ({
        value: tsb, itemStyle: { color: tsb >= 5 ? colors.fresh : tsb <= -15 ? colors.tired : colors.normal, borderRadius: 2 },
      })),
      markLine: {
        ...guides, label: { show: false },
        data: [
          ...events.map(({ date }) => ({ xAxis: date })),
          { yAxis: 0, lineStyle: { type: "solid" } },
          ...[5, -15].map(value => ({
            yAxis: value, lineStyle: { color: value > 0 ? colors.fresh : colors.tired, opacity: 1 },
            label: { show: true, position: "insideStartTop" as const, color: p.muted, fontSize: 10, formatter: value > 0 ? "+5 饱满" : "−15 偏累" },
          })),
        ],
      },
    }],
  };
  return { load, recovery, colors };
}

export function efficiencyChart(months: EfficiencyMonth[], theme: ThemeMode): EChartsOption {
  const palette = getChartPalette(theme);
  const paces = months.map(point => equivalentPace(point.adjustedEf ?? point.rawEf));
  const valid = paces.filter((value): value is number => value != null);
  const minimum = valid.length ? Math.min(...valid) : 360;
  const maximum = valid.length ? Math.max(...valid) : 420;
  const padding = Math.max(6, (maximum - minimum) * 0.15);
  return {
    textStyle: { fontFamily: fontStack },
    grid: { left: 2, right: 2, top: 26, bottom: 30 },
    tooltip: {
      ...baseTooltip(palette),
      formatter: (params) => {
        const row = Array.isArray(params) ? params[0] : params;
        const point = months[row.dataIndex];
        const value = paces[row.dataIndex];
        if (value == null) return `${point.month} · 样本不足`;
        return [
          `<b>${point.month}</b> · ${point.runs} 次跑步`,
          `${REFERENCE_HR} bpm 配速 <b>${pace(value)}</b>/km`,
          point.temperature == null ? "" : `平均 ${point.temperature.toFixed(0)} °C`,
        ].filter(Boolean).join("<br/>");
      },
    },
    xAxis: {
      type: "category",
      data: months.map(point => point.month),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: {
        interval: 0, color: palette.muted, fontSize: 11, margin: 12,
        formatter: (month: string) => `${Number(month.slice(5))}月`,
      },
    },
    yAxis: { type: "value", show: false, inverse: true, min: minimum - padding, max: maximum + padding },
    series: [{
      type: "line", color: palette.run,
      symbol: "circle", symbolSize: 8, showAllSymbol: true, connectNulls: false,
      lineStyle: { width: 2.5 },
      label: {
        show: true, position: "top", fontSize: 11, fontWeight: 600, color: palette.ink,
        formatter: ({ dataIndex }: { dataIndex: number }) => pace(paces[dataIndex]).replace("—", ""),
      },
      data: paces,
    }],
  };
}
