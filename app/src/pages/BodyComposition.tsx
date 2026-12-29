import { Suspense, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, MetricIcon } from "../icons";
import type { EChartsOption } from "echarts";
import { Card, Chart, Empty, Pill, Sparkline } from "../components/ui";
import { baseTooltip, faintSplitLine, getChartPalette } from "../components/charts";
import { TimeRangeBar, type PeriodRangeControls } from "../components/TimeRangeBar";
import { dateLabel, num, signed } from "../lib/format";
import { useTheme, type ThemeMode } from "../lib/theme";
import { indexActions } from "../lib/swipe";
import {
  epochOfRecord,
  eveningMorningDeltas,
  localDateOfEpoch,
  morningDaily,
  timeLabelOfRecord,
} from "../lib/body";
import type { BodyCompositionData, BodyCompositionRecord, EveningMorningDelta } from "../types";

const CST_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function timeAxisFormatter(spanMs: number) {
  return (epoch: number, index: number): string => {
    const shifted = new Date(epoch + CST_OFFSET_MS);
    const year = shifted.getUTCFullYear();
    const month = String(shifted.getUTCMonth() + 1).padStart(2, "0");
    if (spanMs <= 150 * DAY_MS) return `${month}-${String(shifted.getUTCDate()).padStart(2, "0")}`;
    return index === 0 || month === "01" ? `${year}-${month}` : `${month}月`;
  };
}

function spanOf(values: Array<[number, number | null]>): number {
  if (values.length === 0) return 0;
  return values[values.length - 1][0] - values[0][0];
}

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

function weekendAreas(start: number, end: number) {
  const midnight = Date.parse(`${localDateOfEpoch(start)}T00:00:00+08:00`);
  const weekday = new Date(start + CST_OFFSET_MS).getUTCDay();
  const firstSaturday = midnight + (weekday === 0 ? -1 : 6 - weekday) * DAY_MS;
  const areas: [{ xAxis: number }, { xAxis: number }][] = [];
  for (let saturday = firstSaturday; saturday < end; saturday += 7 * DAY_MS) {
    areas.push([{ xAxis: Math.max(start, saturday) }, { xAxis: Math.min(end, saturday + 2 * DAY_MS) }]);
  }
  return areas;
}

function trendOption(
  rows: BodyCompositionRecord[],
  metric: "weight_kg" | "body_fat_percent" | "muscle_mass_kg",
  label: string,
  unit: string,
  color: string,
  areaTop: string,
  theme: ThemeMode,
): EChartsOption {
  const p = getChartPalette(theme);
  const points = rows.map((row) => [epochOfRecord(row), row.metrics[metric] ?? null] as [number, number | null]);
  const span = spanOf(points);

  return {
    textStyle: { fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif', color: p.muted, fontSize: 11 },
    grid: { left: 46, right: 18, top: 28, bottom: 26 },
    tooltip: {
      ...baseTooltip(p),
      formatter: (params: unknown) => {
        const list = params as Array<{ data?: [number, number | null] }>;
        const point = list[0]?.data;
        if (!point) return "";
        const value = point[1];
        if (value == null) return `${localDateOfEpoch(point[0])} · 未称`;
        return `<div style="color:rgba(235,235,245,0.56);font-size:11px;margin-bottom:3px">${localDateOfEpoch(point[0])}</div><div style="font-variant-numeric:tabular-nums"><b style="color:#fff;font-size:13px">${Number(value).toFixed(1)}</b><span style="color:rgba(235,235,245,0.55);font-size:10.5px;margin-left:3px">${unit}</span></div>`;
      },
    },
    xAxis: {
      type: "time",
      min: "dataMin",
      max: "dataMax",
      splitNumber: span <= 150 * DAY_MS ? 5 : 8,
      minInterval: span <= 150 * DAY_MS ? DAY_MS : 28 * DAY_MS,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: { color: p.muted, fontSize: 10.5, hideOverlap: true, formatter: timeAxisFormatter(span) },
    },
    yAxis: {
      type: "value",
      scale: true,
      splitNumber: 3,
      name: unit,
      nameGap: 10,
      nameTextStyle: { color: p.muted, fontSize: 10.5 },
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: p.muted, fontSize: 10.5 },
      splitLine: faintSplitLine(p),
    },
    series: [
      {
        name: label,
        type: "line",
        data: points,
        showSymbol: false,
        connectNulls: false,
        smooth: 0.36,
        lineStyle: { color, width: 2.2 },
        itemStyle: { color },
        areaStyle: { color: grad(areaTop) },
        markArea: metric === "weight_kg" && points.length > 1
          ? {
              silent: true,
              itemStyle: { color: theme === "dark" ? "rgba(0,0,0,0.28)" : "rgba(30,41,59,0.075)" },
              data: weekendAreas(points[0][0], points[points.length - 1][0]),
            }
          : undefined,
      },
    ],
  };
}

function deltaOption(rows: EveningMorningDelta[], theme: ThemeMode): EChartsOption {
  const p = getChartPalette(theme);
  const points = rows.map(
    (row) => [Date.parse(`${row.morning_date}T${row.morning_time ?? "08:00"}:00+08:00`), row.delta_kg] as [number, number],
  );
  const span = spanOf(points);

  return {
    textStyle: { fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif', color: p.muted, fontSize: 11 },
    grid: { left: 46, right: 18, top: 28, bottom: 26 },
    tooltip: {
      ...baseTooltip(p),
      formatter: (params: unknown) => {
        const pointsHit = params as Array<{ dataIndex?: number }>;
        const row = rows[pointsHit[0]?.dataIndex ?? 0];
        if (!row) return "";
        return [
          `<div style="font-size:11px;color:rgba(235,235,245,0.56);margin-bottom:3px">${dateLabel(row.morning_date)} 晨间 ${row.morning_time ?? ""}</div>`,
          `<div style="font-variant-numeric:tabular-nums"><b style="color:#fff">${row.morning_weight_kg.toFixed(1)} kg</b>（${signed(row.delta_kg, " kg")}）</div>`,
          `<div style="color:rgba(235,235,245,0.56);font-size:11px;margin-top:3px">前晚 ${dateLabel(row.evening_date)} ${row.evening_time ?? ""} · ${row.evening_weight_kg.toFixed(1)} kg</div>`,
        ].join("");
      },
    },
    xAxis: {
      type: "time",
      min: "dataMin",
      max: "dataMax",
      splitNumber: span <= 150 * DAY_MS ? 5 : 8,
      minInterval: span <= 150 * DAY_MS ? DAY_MS : 28 * DAY_MS,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: { color: p.muted, fontSize: 10.5, hideOverlap: true, formatter: timeAxisFormatter(span) },
    },
    yAxis: {
      type: "value",
      scale: true,
      splitNumber: 3,
      name: "kg",
      nameGap: 10,
      nameTextStyle: { color: p.muted, fontSize: 10.5 },
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: p.muted, fontSize: 10.5, formatter: (value: number) => value.toFixed(1) },
      splitLine: faintSplitLine(p),
    },
    series: [
      {
        name: "晨间 - 前晚",
        type: "bar",
        barMaxWidth: 12,
        data: points.map(([epoch, delta]) => ({
          value: [epoch, delta],
          itemStyle: {
            color: delta <= 0 ? p.green : p.run,
            borderRadius: [99, 99, 99, 99],
          },
        })),
        markLine: {
          silent: true,
          symbol: "none",
          label: { show: false },
          lineStyle: { color: p.muted, type: "dashed" as const, width: 1, opacity: 0.4 },
          data: [{ yAxis: 0 }],
        },
      },
    ],
  };
}

export default function BodyComposition({
  data,
  rangeControls,
}: {
  data: BodyCompositionData;
  rangeControls: PeriodRangeControls;
}) {
  const { theme } = useTheme();
  const p = getChartPalette(theme);
  const { dateWindow } = rangeControls;

  const morning = useMemo(() => morningDaily(data.items ?? []), [data]);
  const deltas = useMemo(() => eveningMorningDeltas(data.items ?? []), [data]);
  const deltaByMorningDate = useMemo(() => new Map(deltas.map((row) => [row.morning_date, row])), [deltas]);

  // 上半区：独立按次/按日浏览晨间测量，默认永远锁定最新一次，不受下方趋势区间影响
  const [selectedIdx, setSelectedIdx] = useState<number>(-1);
  const effectiveIdx = selectedIdx >= 0 && selectedIdx < morning.length ? selectedIdx : morning.length - 1;
  const selected = effectiveIdx >= 0 ? morning[effectiveIdx] : null;
  const previousMorning = effectiveIdx > 0 ? morning[effectiveIdx - 1] : null;
  const isLatest = effectiveIdx === morning.length - 1;
  const measurements = indexActions(effectiveIdx, morning.length, setSelectedIdx);
  const selectedDelta = selected ? (deltaByMorningDate.get(selected.date) ?? null) : null;
  const recentWindow = morning.slice(Math.max(0, effectiveIdx - 13), effectiveIdx + 1);

  const weight = selected?.metrics.weight_kg;
  const bodyFat = selected?.metrics.body_fat_percent;
  const muscle = selected?.metrics.muscle_mass_kg;

  const weightDiff =
    previousMorning?.metrics.weight_kg != null && weight != null ? weight - previousMorning.metrics.weight_kg : null;
  const fatDiff =
    previousMorning?.metrics.body_fat_percent != null && bodyFat != null
      ? bodyFat - previousMorning.metrics.body_fat_percent
      : null;
  const muscleDiff =
    previousMorning?.metrics.muscle_mass_kg != null && muscle != null
      ? muscle - previousMorning.metrics.muscle_mass_kg
      : null;

  // 下半区：趋势曲线由内嵌时间条独立控制
  const filtered = useMemo(() => {
    if (dateWindow.range === "all") return morning;
    return morning.filter((row) => row.date >= dateWindow.start && row.date <= dateWindow.end);
  }, [morning, dateWindow]);

  const filteredDeltas = useMemo(() => {
    if (dateWindow.range === "all") return deltas;
    return deltas.filter((row) => row.morning_date >= dateWindow.start && row.morning_date <= dateWindow.end);
  }, [deltas, dateWindow]);

  if (!selected) {
    return (
      <Card>
        <Empty text="暂无晨间体重与体成分数据" />
      </Card>
    );
  }

  return (
    <>
      <Card
        className="body-summary"
        swipe={measurements}
        title={isLatest ? "最近一次晨间测量" : "晨间测量记录"}
        subtitle={`${selected.date} ${timeLabelOfRecord(selected) ?? ""}`}
        info="晨间称重按 04:00–11:59 判定，同日多次取最早一次。体重、体脂率与肌肉量变化均对比上一次晨间测量；体脂率变化以百分点计。"
        actions={
          <div className="snapshot-nav" role="group" aria-label="切换晨间测量记录">
            {!isLatest && (
              <button
                type="button"
                className="snapshot-nav__reset"
                onClick={() => setSelectedIdx(-1)}
              >
                最新
              </button>
            )}
            <button
              type="button"
              className="icon-btn"
              aria-label="上一次测量"
              disabled={!measurements.previous}
              onClick={measurements.previous}
            >
              <ChevronLeft size={15} />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="下一次测量"
              disabled={!measurements.next}
              onClick={measurements.next}
            >
              <ChevronRight size={15} />
            </button>
          </div>
        }
      >
        <div className="chart-kpi chart-kpi--hero">
          <div className="chart-kpi__val-wrap">
            <span className="chart-kpi__meta icon-label"><MetricIcon name="weight" size={16} />体重</span>
            <span className="hero-num">{weight == null ? "—" : num(weight, 1)}</span>
            {weight != null && <span className="hero-unit">kg</span>}
          </div>
          {weightDiff != null && (
            <Pill tone={weightDiff <= 0 ? "ok" : "neutral"}>较上次 {signed(weightDiff, "kg")}</Pill>
          )}
        </div>

        <dl className="body-highlights">
          <div>
            <dt className="icon-label"><MetricIcon name="body_fat" size={14} />晨间体脂率</dt>
            <dd>
              {num(bodyFat, 1)}
              {bodyFat != null && <small>%</small>}
              <Sparkline values={recentWindow.map((r) => r.metrics.body_fat_percent ?? null)} color="var(--c-run)" />
            </dd>
            <dd>
              {fatDiff != null ? (
                <Pill tone={fatDiff <= 0 ? "ok" : "warn"}>{signed(fatDiff, " 个百分点")}</Pill>
              ) : "暂无对比"}
            </dd>
          </div>
          <div>
            <dt className="icon-label"><MetricIcon name="muscle_mass" size={14} />肌肉量</dt>
            <dd>
              {num(muscle, 1)}
              {muscle != null && <small>kg</small>}
              <Sparkline values={recentWindow.map((r) => r.metrics.muscle_mass_kg ?? null)} color="var(--c-recover)" />
            </dd>
            <dd>
              {muscleDiff != null ? (
                <Pill tone={muscleDiff >= 0 ? "ok" : "warn"}>{signed(muscleDiff, " kg")}</Pill>
              ) : "暂无对比"}
            </dd>
          </div>
          <div>
            <dt>晚 → 晨变化</dt>
            <dd>
              {selectedDelta ? signed(selectedDelta.delta_kg) : "—"}
              {selectedDelta && <small>kg</small>}
            </dd>
            <dd>
              {selectedDelta ? `${dateLabel(selectedDelta.evening_date)} → ${dateLabel(selectedDelta.morning_date)}` : "当日无配对"}
            </dd>
          </div>
        </dl>
        <dl className="kv-grid">
          <div className="kv-item">
            <dt>BMI</dt>
            <dd>{selected.metrics.bmi == null ? "—" : num(selected.metrics.bmi, 1)}</dd>
          </div>
          <div className="kv-item">
            <dt>体水分</dt>
            <dd>{selected.metrics.body_water_percent == null ? "—" : `${num(selected.metrics.body_water_percent, 1)}%`}</dd>
          </div>
          <div className="kv-item">
            <dt>骨量</dt>
            <dd>{selected.metrics.bone_mass_kg == null ? "—" : `${num(selected.metrics.bone_mass_kg, 1)} kg`}</dd>
          </div>
          <div className="kv-item">
            <dt>内脏脂肪</dt>
            <dd>{selected.metrics.visceral_fat == null ? "—" : `${selected.metrics.visceral_fat} 级`}</dd>
          </div>
        </dl>
      </Card>

      <TimeRangeBar
        inline
        title="体成分趋势"
        subtitle={`${dateWindow.label} · ${filtered.length} 次晨间称重`}
        {...rangeControls}
      />

      <Suspense fallback={<Empty text="加载趋势图…" />}>
        <div className="bento">
          <Card className="col-6" title="晨间体重趋势" subtitle={`区间 ${filtered.length} 天 · kg · 阴影为周末`}>
            {filtered.some((r) => r.metrics.weight_kg != null) ? (
              <Chart
                option={trendOption(
                  filtered,
                  "weight_kg",
                  "晨间体重",
                  "kg",
                  p.green,
                  theme === "dark" ? "rgba(48,209,88,0.18)" : "rgba(36,184,65,0.12)",
                  theme,
                )}
                height={230}
              />
            ) : (
              <Empty text="所选区间没有晨间体重记录" />
            )}
          </Card>

          <Card className="col-6" title="晨间体脂率趋势" subtitle="晨间测量 · %">
            {filtered.some((r) => r.metrics.body_fat_percent != null) ? (
              <Chart
                option={trendOption(
                  filtered,
                  "body_fat_percent",
                  "体脂率",
                  "%",
                  p.run,
                  theme === "dark" ? "rgba(255,90,54,0.18)" : "rgba(255,90,54,0.11)",
                  theme,
                )}
                height={230}
              />
            ) : (
              <Empty text="所选区间没有体脂率记录" />
            )}
          </Card>

          <Card className="col-6" title="晨间肌肉量趋势" subtitle="仅晨间称重 · kg">
            {filtered.some((r) => r.metrics.muscle_mass_kg != null) ? (
              <Chart
                option={trendOption(
                  filtered,
                  "muscle_mass_kg",
                  "肌肉量",
                  "kg",
                  p.ink,
                  theme === "dark" ? "rgba(245,245,247,0.12)" : "rgba(17,17,20,0.08)",
                  theme,
                )}
                height={230}
              />
            ) : (
              <Empty text="所选区间暂无肌肉量记录" />
            )}
          </Card>
          <Card className="col-6" title="晚间 → 次日晨间差值" subtitle="绿色代表晨间更轻，橙红代表晨间偏重">
            {filteredDeltas.length > 0 ? (
              <Chart option={deltaOption(filteredDeltas, theme)} height={230} />
            ) : (
              <Empty text="所选区间没有可配对的晚间与晨间称重" />
            )}
          </Card>
        </div>
      </Suspense>
    </>
  );
}
