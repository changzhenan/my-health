import { Suspense, useMemo } from "react";
import { MetricIcon } from "../icons";
import type { EChartsOption } from "echarts";
import type { Activity, DailyRecord, DateWindow } from "../types";
import { Card, Chart, Empty, Pill } from "../components/ui";
import { baseTooltip, faintSplitLine, getChartPalette, type ChartPalette } from "../components/charts";
import { TimeRangeBar, type PeriodRangeControls } from "../components/TimeRangeBar";
import { dailyEnergy, energyStack, type EnergyDay, type EnergyStack } from "../lib/energy";
import { dateLabel, num, weekdayLabel } from "../lib/format";
import { daysBetween, mean, shiftDays, sum } from "../lib/stats";
import { useTheme, type ThemeMode } from "../lib/theme";
import { useCurrentTime } from "../lib/use-current-time";

const fontStack = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif';
const RESTING_COLOR = "#8e8e93";

interface EnergyPoint {
  label: string;
  fullLabel: string;
  stack: EnergyStack | null;
  mismatch: boolean;
  days: number;
}

function energyRows(
  allEnergy: EnergyDay[],
  dateWindow: DateWindow,
): EnergyDay[] {
  const byDate = new Map(allEnergy.map((row) => [row.date, row]));
  const count = daysBetween(dateWindow.start, dateWindow.end);
  return Array.from({ length: count }, (_, index) => {
    const date = shiftDays(dateWindow.start, index);
    return (
      byDate.get(date) ?? {
        date,
        resting: null,
        active: null,
        exercise: null,
        routine: null,
        mismatch: false,
        total: null,
      }
    );
  });
}

function buildPoints(rows: EnergyDay[]): { points: EnergyPoint[]; grouped: boolean } {
  if (rows.length <= 45) {
    const useWeekday = rows.length <= 7;
    return {
      grouped: false,
      points: rows.map((row) => ({
        label: useWeekday ? weekdayLabel(row.date) : dateLabel(row.date),
        fullLabel: `${dateLabel(row.date)} ${weekdayLabel(row.date)}`,
        stack: energyStack(row),
        mismatch: row.mismatch,
        days: 1,
      })),
    };
  }

  const groups = new Map<string, EnergyDay[]>();
  for (const row of rows) {
    const month = row.date.slice(0, 7);
    groups.set(month, [...(groups.get(month) ?? []), row]);
  }
  const years = new Set(rows.map((row) => row.date.slice(0, 4)));
  return {
    grouped: true,
    points: [...groups.entries()].map(([month, groupRows]) => {
      const stacks = groupRows.flatMap((row) => {
        const stack = energyStack(row);
        return stack ? [stack] : [];
      });
      const average = (pick: (stack: EnergyStack) => number) =>
        stacks.length ? mean(stacks.map(pick)) ?? 0 : 0;
      const [year, monthPart] = month.split("-");
      return {
        label: years.size > 1 ? `${year.slice(2)}/${Number(monthPart)}` : `${Number(monthPart)}月`,
        fullLabel: `${year}年${Number(monthPart)}月`,
        stack: stacks.length
          ? {
              resting: average((stack) => stack.resting),
              routine: average((stack) => stack.routine),
              exercise: average((stack) => stack.exercise),
              total: average((stack) => stack.total),
            }
          : null,
        mismatch: groupRows.some((row) => row.mismatch),
        days: stacks.length,
      };
    }),
  };
}

function legendStyle(p: ChartPalette) {
  return {
    top: 0,
    right: 0,
    itemWidth: 7,
    itemHeight: 7,
    itemGap: 14,
    icon: "circle",
    textStyle: { color: p.muted, fontSize: 11, fontFamily: fontStack },
  };
}

function energyChartOption(
  points: EnergyPoint[],
  grouped: boolean,
  topic: (series: string, value: number) => string,
  theme: ThemeMode,
): EChartsOption {
  const p = getChartPalette(theme);
  const routineColor = p.green;
  const exerciseColor = p.run;
  const seriesColor = (name: string) =>
    name === "静息消耗" ? RESTING_COLOR : name === "日常活动" ? routineColor : exerciseColor;

  return {
    textStyle: { fontFamily: fontStack, color: p.muted, fontSize: 11 },
    legend: legendStyle(p),
    grid: { left: 44, right: 18, top: 38, bottom: 28 },
    tooltip: {
      ...baseTooltip(p),
      formatter: (params: unknown) => {
        const list = (Array.isArray(params) ? params : [params]) as Array<{ dataIndex?: number }>;
        const point = points[list[0]?.dataIndex ?? 0];
        if (!point) return "";
        const title = `${point.fullLabel}${grouped && point.days ? ` · 日均（${point.days} 天）` : ""}`;
        if (!point.stack) {
          return `<div style="color:rgba(235,235,245,0.62)">${title}</div><div style="margin-top:4px;color:rgba(235,235,245,0.56)">暂无数据</div>`;
        }
        const rows: Array<[string, number]> = [
          ["静息消耗", point.stack.resting],
          ["日常活动", point.stack.routine],
          ["运动消耗", point.stack.exercise],
        ];
        const detail = rows
          .map(([name, value]) => {
            const dot = `<span style="display:inline-block;width:6px;height:6px;border-radius:50%;background:${seriesColor(name)};margin-right:7px"></span>`;
            return `<div style="display:flex;gap:18px;justify-content:space-between;align-items:baseline;margin-top:3px"><span style="color:rgba(235,235,245,0.78)">${dot}${name}</span><b style="color:#ffffff;font-weight:650;font-variant-numeric:tabular-nums;text-align:right">${topic(name, value)}</b></div>`;
          })
          .join("");
        return (
          `<div style="margin-bottom:5px;font-size:11px;color:rgba(235,235,245,0.56);font-weight:500">${title}</div>` +
          `<div style="display:flex;gap:18px;justify-content:space-between;align-items:baseline;padding-bottom:5px;border-bottom:1px solid rgba(255,255,255,0.10)"><span style="color:rgba(235,235,245,0.78)">总消耗</span><b style="color:#ffffff;font-weight:650;font-variant-numeric:tabular-nums">${topic("总消耗", point.stack.total)}</b></div>` +
          detail +
          (point.mismatch
            ? `<div style="margin-top:7px;max-width:220px;font-size:10.5px;line-height:1.45;color:rgba(255,159,10,0.9)">动态低于运动估算，该日暂按动态消耗计入运动，待同步核对。</div>`
            : "")
        );
      },
    },
    xAxis: {
      type: "category",
      data: points.map((point) => point.label),
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: { color: p.muted, fontSize: 10.5, margin: 10, hideOverlap: true },
    },
    yAxis: {
      type: "value",
      min: 0,
      splitNumber: 4,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: faintSplitLine(p),
      axisLabel: {
        color: p.muted,
        fontSize: 10.5,
        formatter: (value: number) => (value >= 1000 ? `${(value / 1000).toFixed(1)}k` : `${Math.round(value)}`),
      },
    },
    series: [
      {
        name: "静息消耗",
        type: "bar",
        stack: "energy",
        barMaxWidth: 34,
        data: points.map((point) => point.stack?.resting ?? null),
        itemStyle: { color: RESTING_COLOR },
      },
      {
        name: "日常活动",
        type: "bar",
        stack: "energy",
        barMaxWidth: 34,
        data: points.map((point) => point.stack?.routine ?? null),
        itemStyle: { color: routineColor },
      },
      {
        name: "运动消耗",
        type: "bar",
        stack: "energy",
        barMaxWidth: 34,
        data: points.map((point) => point.stack?.exercise ?? null),
        itemStyle: { color: exerciseColor, borderRadius: [4, 4, 0, 0] },
      },
    ],
  };
}

function dotClass(kind: "resting" | "routine" | "exercise") {
  if (kind === "resting") return "energy-resting";
  if (kind === "routine") return "energy-routine";
  return "energy-exercise";
}

interface Props {
  allDays: DailyRecord[];
  allActivities: Activity[];
  today: string;
  rangeControls: PeriodRangeControls;
}

export default function Energy({ allDays, allActivities, today, rangeControls }: Props) {
  const { theme } = useTheme();
  const now = useCurrentTime();
  const { dateWindow } = rangeControls;

  const allEnergy = useMemo(
    () => dailyEnergy(allDays, allActivities, today, now),
    [allDays, allActivities, today, now],
  );
  const todayRow = allEnergy[0];
  const rows = useMemo(() => energyRows(allEnergy, dateWindow), [allEnergy, dateWindow]);
  const { points, grouped } = useMemo(() => buildPoints(rows), [rows]);
  const validRows = useMemo(
    () =>
      rows.flatMap((row) => {
        const stack = energyStack(row);
        return stack ? [{ row, stack }] : [];
      }),
    [rows],
  );
  const averages = useMemo(
    () => ({
      total: mean(validRows.map((item) => item.stack.total)),
      resting: mean(validRows.map((item) => item.stack.resting)),
      routine: mean(validRows.map((item) => item.stack.routine)),
      exercise: mean(validRows.map((item) => item.stack.exercise)),
    }),
    [validRows],
  );
  const total = sum(validRows.map((item) => item.stack.total));
  const mismatchDates = rows.filter((row) => row.mismatch).map((row) => dateLabel(row.date));
  const unitTopic = (_series: string, value: number) =>
    `${num(value)}<span style="font-size:10.5px;font-weight:500;color:rgba(235,235,245,0.55);margin-left:2px">${grouped ? "日均 kcal" : "kcal"}</span>`;

  const breakdown: Array<{
    kind: "resting" | "routine" | "exercise";
    label: string;
    value: number | null;
    meta: string;
  }> = [
    {
      kind: "resting",
      label: "静息消耗",
      value: averages.resting,
      meta: "公式估算",
    },
    {
      kind: "routine",
      label: "日常活动",
      value: averages.routine,
      meta: grouped ? "月日均" : "区间日均",
    },
    {
      kind: "exercise",
      label: "运动消耗",
      value: averages.exercise,
      meta: grouped ? "月日均" : "区间日均",
    },
  ];

  const todayTotal = todayRow?.total ?? 0;

  return (
    <div className="page-stack">
      {/* 上半区：今日热量实时快照 */}
      {todayRow && (
        <Card
          title="今日热量构成"
          subtitle={`${today} · 静息按已过时间累计`}
          info="静息消耗按数据源提供的全天静息热量和已过时间折算。运动消耗按活动热量扣除运动期间的静息部分估算。"
          actions={<Pill>按日折算</Pill>}
        >
          <div className="chart-kpi chart-kpi--hero">
            <div className="chart-kpi__val-wrap">
              <span className="chart-kpi__meta icon-label"><MetricIcon name="calories" size={16} />今日总消耗</span>
              <span className="hero-num">{num(todayRow.total)}</span>
              <span className="hero-unit">kcal</span>
            </div>
          </div>

          {todayTotal > 0 && (
            <div className="sleep-stage-bar" aria-label="今日热量构成比例">
              {todayRow.resting != null && todayRow.resting > 0 && (
                <span style={{ width: `${(todayRow.resting / todayTotal) * 100}%`, background: RESTING_COLOR }} />
              )}
              {todayRow.routine != null && todayRow.routine > 0 && (
                <span style={{ width: `${(todayRow.routine / todayTotal) * 100}%`, background: "var(--c-recover)" }} />
              )}
              {todayRow.exercise != null && todayRow.exercise > 0 && (
                <span style={{ width: `${(todayRow.exercise / todayTotal) * 100}%`, background: "var(--c-train)" }} />
              )}
            </div>
          )}

          <div className="energy-breakdown">
            <div className="energy-breakdown__item">
              <span className="energy-breakdown__label energy-resting">静息消耗</span>
              <strong className="energy-breakdown__value tnum">
                {num(todayRow.resting)}
                <small>kcal</small>
              </strong>
              <span className="energy-breakdown__meta">零点至今</span>
            </div>
            <div className="energy-breakdown__item">
              <span className="energy-breakdown__label energy-routine">日常活动</span>
              <strong className="energy-breakdown__value tnum">
                {num(todayRow.routine)}
                <small>kcal</small>
              </strong>
              <span className="energy-breakdown__meta">动态扣除运动</span>
            </div>
            <div className="energy-breakdown__item">
              <span className="energy-breakdown__label energy-exercise">运动消耗</span>
              <strong className="energy-breakdown__value tnum">
                {num(todayRow.exercise)}
                <small>kcal</small>
              </strong>
              <span className="energy-breakdown__meta">活动净消耗</span>
            </div>
          </div>
          {todayRow.mismatch && (
            <p className="energy-note energy-note--warn">动态消耗低于运动估算，今日暂按动态消耗计入运动，待同步核对。</p>
          )}
        </Card>
      )}

      {/* 下半区：消耗趋势（独立周/月/年/全部切换） */}
      <TimeRangeBar
        inline
        title="消耗趋势"
        subtitle={`${dateWindow.label} · 有效 ${validRows.length}/${rows.length} 天`}
        {...rangeControls}
      />

      <Card
        title="区间热量趋势"
        subtitle="静息在下 · 日常活动居中 · 运动在上"
        summary={
          <>
            <div className="chart-kpi">
              <div className="chart-kpi__val-wrap">
                <span className="chart-kpi__val">{num(averages.total)}</span>
                <span className="chart-kpi__unit">kcal 日均</span>
              </div>
              <span className="chart-kpi__meta">区间总消耗 {num(total)} kcal</span>
            </div>
            <div className="energy-breakdown">
              {breakdown.map((item) => (
                <div className="energy-breakdown__item" key={item.kind}>
                  <span className={`energy-breakdown__label ${dotClass(item.kind)}`}>
                    {item.label}
                  </span>
                  <strong className="energy-breakdown__value tnum">
                    {num(item.value)}
                    <small>kcal</small>
                  </strong>
                  <span className="energy-breakdown__meta">{item.meta}</span>
                </div>
              ))}
            </div>
          </>
        }
      >
        {validRows.length > 0 ? (
          <Suspense fallback={<Empty text="加载热量图…" />}>
            <Chart option={energyChartOption(points, grouped, unitTopic, theme)} height={300} />
          </Suspense>
        ) : (
          <Empty text="所选区间暂无热量消耗记录" />
        )}
        <p className="energy-note">
          缺少全天静息热量时，静息与总消耗不估算。
          {grouped && " 当前区间较长，柱状图展示各月日均热量构成。"}
        </p>
        {mismatchDates.length > 0 && (
          <p className="energy-note energy-note--warn">
            动态消耗低于运动估算（{mismatchDates.join("、")}），该日暂按动态消耗计入运动，待同步核对。
          </p>
        )}
      </Card>
    </div>
  );
}
