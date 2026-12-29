import type { ThemeMode } from "../../lib/theme";

export interface ChartPalette {
  ink: string;
  muted: string;
  grid: string;
  surface: string;
  tooltipBg: string;
  tooltipBorder: string;
  tooltipText: string;
  move: string;
  run: string;
  green: string;
  heart: string;
  sleep: string;
  hrv: string;
  energy: string;
  amber: string;
  purple: string;
  body: string;
  barMuted: string;
}

/**
 * Restrained Editorial Chart Palette:
 * 90% monochrome neutrals + 2 primary accents (#FF5A36 Training, #30D158 Recovery)
 */
export function getChartPalette(theme: ThemeMode): ChartPalette {
  if (theme === "light") {
    return {
      ink: "#111114",
      muted: "#71717a",
      grid: "rgba(0, 0, 0, 0.045)",
      surface: "#ffffff",
      tooltipBg: "rgba(20, 20, 24, 0.88)",
      tooltipBorder: "rgba(255, 255, 255, 0.12)",
      tooltipText: "#ffffff",
      move: "#ff5a36",
      run: "#ff5a36",
      green: "#24b841",
      heart: "#ff5a36",
      sleep: "#24b841",
      hrv: "#24b841",
      energy: "#111114",
      amber: "#d97706",
      purple: "#71717a",
      body: "#24b841",
      barMuted: "rgba(15, 23, 42, 0.13)",
    };
  }
  return {
    ink: "#f5f5f7",
    muted: "#93939a",
    grid: "rgba(255, 255, 255, 0.05)",
    surface: "#18181e",
    tooltipBg: "rgba(22, 22, 28, 0.88)",
    tooltipBorder: "rgba(255, 255, 255, 0.13)",
    tooltipText: "#ffffff",
    move: "#ff5a36",
    run: "#ff5a36",
    green: "#30d158",
    heart: "#ff5a36",
    sleep: "#30d158",
    hrv: "#30d158",
    energy: "#f5f5f7",
    amber: "#ff9f0a",
    purple: "#8e8e93",
    body: "#30d158",
    barMuted: "rgba(255, 255, 255, 0.14)",
  };
}

export const grad = (topColor: string, bottomColor = "rgba(0,0,0,0)") => ({
  type: "linear" as const,
  x: 0,
  y: 0,
  x2: 0,
  y2: 1,
  colorStops: [
    { offset: 0, color: topColor },
    { offset: 1, color: bottomColor },
  ],
});

export const fontStack = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif';

export const faintSplitLine = (p: ChartPalette) => ({
  show: true,
  lineStyle: { color: p.grid, type: "solid" as const, width: 1 },
});

export function baseTooltip(p: ChartPalette) {
  return {
    trigger: "axis" as const,
    confine: true,
    backgroundColor: p.tooltipBg,
    borderColor: p.tooltipBorder,
    borderWidth: 1,
    padding: [9, 13],
    extraCssText:
      "border-radius:12px;box-shadow:0 16px 40px rgba(0,0,0,0.48),inset 0 1px 0 rgba(255,255,255,0.16);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);",
    textStyle: { color: p.tooltipText, fontSize: 12, fontFamily: fontStack },
    axisPointer: {
      type: "line" as const,
      lineStyle: { color: "rgba(147,147,154,0.34)", width: 1, type: "dashed" as const },
    },
  };
}

function formatUnitValue(formatted: string): string {
  const m = formatted.match(/^([+-]?[\d.:′″]+)\s*(.*)$/);
  if (!m || !m[2]) return formatted;
  return `${m[1]}<span style="font-size:10.5px;font-weight:500;color:rgba(235,235,245,0.55);margin-left:2px">${m[2]}</span>`;
}

export function rowFormatter(unitFor: (series: string, value: number) => string) {
  return (params: unknown) => {
    const rows = (Array.isArray(params) ? params : [params]) as Array<{
      axisValue?: string;
      name?: string;
      seriesName?: string;
      value: number | null;
      color?: string;
    }>;
    const head = rows[0]?.axisValue ?? rows[0]?.name ?? "";
    return (
      `<div style="margin-bottom:5px;font-size:11px;color:rgba(235,235,245,0.56);font-weight:500;letter-spacing:0.01em">${head}</div>` +
      rows
        .map((row) => {
          const dot = `<span style="display:inline-block;width:6px;height:6px;border-radius:50%;background:${row.color ?? "#fff"};margin-right:7px"></span>`;
          const val =
            row.value == null || Number.isNaN(Number(row.value))
              ? "—"
              : formatUnitValue(unitFor(row.seriesName ?? "", Number(row.value)));
          return `<div style="display:flex;gap:18px;justify-content:space-between;align-items:baseline;margin-top:3px"><span style="color:rgba(235,235,245,0.78)">${dot}${row.seriesName}</span><b style="color:#ffffff;font-weight:650;font-variant-numeric:tabular-nums;text-align:right">${val}</b></div>`;
        })
        .join("")
    );
  };
}

export function baseLegend(p: ChartPalette) {
  return {
    top: 0,
    right: 0,
    itemWidth: 6,
    itemHeight: 6,
    itemGap: 14,
    icon: "circle",
    textStyle: { color: p.muted, fontSize: 11, fontFamily: fontStack },
  };
}

/** Performance Management Chart (CTL / ATL / TSB) */
