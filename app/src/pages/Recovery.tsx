import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, MetricIcon } from "../icons";
import type { DailyDetail, DailyRecord } from "../types";
import { loadDailyDetail } from "../data";
import { durationShort, num, weekdayLabel } from "../lib/format";
import { absDelta, coverage, mean } from "../lib/stats";
import { assessVitals, computeBaseline, garminHrvBaseline, garminHrvStatus } from "../lib/science";
import { useTheme } from "../lib/theme";
import { indexActions, tabActions } from "../lib/swipe";
import { Card, Chart, Empty, Pill, Segmented, VitalBaselineRow, type PillTone } from "../components/ui";
import { TimeRangeBar, type PeriodRangeControls } from "../components/TimeRangeBar";
import {
  hrvBaselineChart,
  overnightHrvChart,
  rhrBaselineChart,
  sleepChart,
  sleepScoreBars,
  sleepStagesChart,
  stressBatteryChart,
} from "../components/charts";

interface Props {
  allDays: DailyRecord[];
  days: DailyRecord[];
  prevDays: DailyRecord[];
  rangeControls: PeriodRangeControls;
  focusSection?: string | null;
  onFocused?: () => void;
}

function deltaPill(delta: number | null, unit: string, invertGood = false): { text: string; tone: PillTone } | null {
  if (delta == null || !Number.isFinite(delta)) return null;
  if (Math.abs(delta) < 0.05) return { text: "持平", tone: "neutral" };
  const isUp = delta > 0;
  const good = invertGood ? !isUp : isUp;
  return { text: `${isUp ? "+" : ""}${delta.toFixed(1)}${unit}`, tone: good ? "ok" : "warn" };
}

function fmtMin(sec?: number | null): string {
  if (sec == null || sec <= 0) return "—";
  const m = Math.round(sec / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem > 0 ? `${h}h ${rem}m` : `${h}h`;
}

export default function Recovery({ allDays, days, prevDays, rangeControls, focusSection, onFocused }: Props) {
  const { theme } = useTheme();
  const { dateWindow } = rangeControls;
  const vitals = useMemo(() => assessVitals(allDays), [allDays]);

  useEffect(() => {
    if (!focusSection) return;
    const timer = window.setTimeout(() => {
      const target = document.getElementById(focusSection);
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      onFocused?.();
    }, 80);
    return () => window.clearTimeout(timer);
  }, [focusSection, onFocused]);

  // 上半区 1：单晚睡眠快照（默认最新一晚，独立按晚翻看，不受下方趋势区间截断）
  const allSleepDays = useMemo(
    () => allDays.filter((d) => d.sleep_duration_seconds != null || d.sleep_score != null),
    [allDays],
  );
  const [sleepNightIdx, setSleepNightIdx] = useState<number>(-1);
  const effectiveSleepIdx =
    sleepNightIdx >= 0 && sleepNightIdx < allSleepDays.length ? sleepNightIdx : allSleepDays.length - 1;
  const selectedSleepDay = effectiveSleepIdx >= 0 ? allSleepDays[effectiveSleepIdx] : null;
  const isLatestSleep = effectiveSleepIdx === allSleepDays.length - 1;
  const sleepNights = indexActions(effectiveSleepIdx, allSleepDays.length, setSleepNightIdx);

  const sleepSnapshotGapMin =
    selectedSleepDay?.sleep_need_minutes != null && selectedSleepDay?.sleep_duration_seconds != null
      ? Math.round(selectedSleepDay.sleep_duration_seconds / 60 - selectedSleepDay.sleep_need_minutes)
      : null;
  const stageTotalSec =
    (selectedSleepDay?.sleep_deep_seconds ?? 0) +
    (selectedSleepDay?.sleep_light_seconds ?? 0) +
    (selectedSleepDay?.sleep_rem_seconds ?? 0) +
    (selectedSleepDay?.sleep_awake_seconds ?? 0);

  // 上半区 2：整夜 5 分钟 HRV 曲线（同样跨全量按晚翻看，不受下方趋势区间截断）
  const allHrvDays = useMemo(() => allDays.filter((d) => d.hrv_last_night_average_ms != null), [allDays]);
  const [hrvNightIdx, setHrvNightIdx] = useState<number>(-1);
  const effectiveNightIdx = hrvNightIdx >= 0 && hrvNightIdx < allHrvDays.length ? hrvNightIdx : allHrvDays.length - 1;
  const selectedHrvDay = effectiveNightIdx >= 0 ? allHrvDays[effectiveNightIdx] : null;
  const isLatestHrv = effectiveNightIdx === allHrvDays.length - 1;
  const hrvNights = indexActions(effectiveNightIdx, allHrvDays.length, setHrvNightIdx);
  const [nightDetail, setNightDetail] = useState<DailyDetail | null>(null);
  const [nightLoading, setNightLoading] = useState(false);

  useEffect(() => {
    if (!selectedHrvDay) {
      setNightDetail(null);
      return;
    }
    let alive = true;
    setNightLoading(true);
    loadDailyDetail(selectedHrvDay.date)
      .then((res) => {
        if (alive) setNightDetail(res);
      })
      .finally(() => {
        if (alive) setNightLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [selectedHrvDay?.date]);

  // 下半区：区间趋势指标（受内嵌 TimeRangeBar 控制）
  const hrvBaseline = useMemo(
    () => garminHrvBaseline([...days].reverse().find((day) => garminHrvBaseline(day) != null)),
    [days],
  );
  const rhrBaseline = useMemo(
    () => computeBaseline(allDays.slice(-60).map((d) => d.resting_heart_rate_bpm)),
    [allDays],
  );

  const avgSleep = mean(days.map((d) => d.sleep_duration_seconds));
  const prevSleep = mean(prevDays.map((d) => d.sleep_duration_seconds));
  const avgScore = mean(days.map((d) => d.sleep_score));
  const avgDeepMin = mean(days.map((d) => (d.sleep_deep_seconds != null ? d.sleep_deep_seconds / 60 : null)));
  const avgRemMin = mean(days.map((d) => (d.sleep_rem_seconds != null ? d.sleep_rem_seconds / 60 : null)));
  const avgSleepStress = mean(days.map((d) => d.sleep_average_stress_level));
  const minNightSpo2 = useMemo(() => {
    const vals = days.map((d) => d.sleep_lowest_spo2_percent).filter((v): v is number => v != null);
    return vals.length ? Math.min(...vals) : null;
  }, [days]);
  const avgResp = mean(days.map((d) => d.sleep_average_respiration_bpm));
  const anomalyNights = useMemo(
    () =>
      days.filter(
        (d) =>
          (d.sleep_average_stress_level != null && d.sleep_average_stress_level >= 25) ||
          (d.sleep_deep_seconds != null && d.sleep_deep_seconds > 0 && d.sleep_deep_seconds < 30 * 60) ||
          (d.sleep_lowest_spo2_percent != null && d.sleep_lowest_spo2_percent <= 81),
      ),
    [days],
  );
  const hasSleepStages = useMemo(
    () => days.some((d) => (d.sleep_deep_seconds ?? 0) > 0 || (d.sleep_light_seconds ?? 0) > 0),
    [days],
  );
  const [sleepTab, setSleepTab] = useState<"stages" | "duration">("stages");
  const activeSleepTab = hasSleepStages ? sleepTab : "duration";

  const avgHrv = mean(days.map((d) => d.hrv_last_night_average_ms));
  const prevHrv = mean(prevDays.map((d) => d.hrv_last_night_average_ms));
  const avgRhr = mean(days.map((d) => d.resting_heart_rate_bpm));
  const prevRhr = mean(prevDays.map((d) => d.resting_heart_rate_bpm));
  const avgStress = mean(days.map((d) => d.average_stress_level));
  const avgBattery = mean(days.map((d) => d.body_battery_latest));

  const sleepCov = coverage(days, "sleep_duration_seconds", dateWindow.dayCount);
  const hrvCov = coverage(days, "hrv_last_night_average_ms", dateWindow.dayCount);
  const scored = useMemo(() => days.filter((d) => d.sleep_score != null), [days]);

  const okVitalsCount = vitals.filter((v) => v.tone === "ok").length;
  const measuredVitalsCount = vitals.filter((v) => v.latest != null).length;

  const hrvDelta = deltaPill(absDelta(avgHrv, prevHrv), "ms");
  const rhrDelta = deltaPill(absDelta(avgRhr, prevRhr), "bpm", true);
  const sleepDelta = deltaPill(avgSleep && prevSleep ? (avgSleep - prevSleep) / 3600 : null, "h");

  return (
    <>
      {/* 上半区 1：最近一晚睡眠快照（默认最新，独立按晚切换） */}
      {selectedSleepDay && (
        <div id="sleep-stages" style={{ scrollMarginTop: 64 }}>
          <Card
            swipe={sleepNights}
            title={<span className="icon-label"><MetricIcon name="sleep" size={16} />{isLatestSleep ? "最近一晚睡眠" : "单晚睡眠记录"}</span>}
            subtitle={`${selectedSleepDay.date} ${weekdayLabel(selectedSleepDay.date)}`}
            actions={
              <div className="snapshot-nav" role="group" aria-label="切换睡眠日期">
                {!isLatestSleep && (
                  <button
                    type="button"
                    className="snapshot-nav__reset"
                    onClick={() => setSleepNightIdx(-1)}
                  >
                    最新
                  </button>
                )}
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="前一晚"
                  disabled={!sleepNights.previous}
                  onClick={sleepNights.previous}
                >
                  <ChevronLeft size={15} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="后一晚"
                  disabled={!sleepNights.next}
                  onClick={sleepNights.next}
                >
                  <ChevronRight size={15} />
                </button>
              </div>
            }
          >
            <div className="chart-kpi chart-kpi--hero">
              <div className="chart-kpi__val-wrap">
                <span className="hero-num">{durationShort(selectedSleepDay.sleep_duration_seconds)}</span>
                <span className="hero-unit">h</span>
              </div>
              {selectedSleepDay.sleep_score != null && (
                <Pill tone={selectedSleepDay.sleep_score >= 80 ? "ok" : selectedSleepDay.sleep_score >= 65 ? "neutral" : "warn"}>
                  评分 {Math.round(selectedSleepDay.sleep_score)}
                </Pill>
              )}
              {sleepSnapshotGapMin != null && (
                <Pill tone={sleepSnapshotGapMin >= -15 ? "ok" : "warn"}>
                  {sleepSnapshotGapMin >= 0 ? `超建议 +${sleepSnapshotGapMin}m` : `差建议 ${sleepSnapshotGapMin}m`}
                </Pill>
              )}
            </div>

            {stageTotalSec > 0 && (
              <>
                <div className="sleep-stage-bar" aria-label="睡眠分期比例">
                  {[
                    { key: "deep", sec: selectedSleepDay.sleep_deep_seconds ?? 0, color: "#0a84ff" },
                    { key: "light", sec: selectedSleepDay.sleep_light_seconds ?? 0, color: "#5ac8fa" },
                    { key: "rem", sec: selectedSleepDay.sleep_rem_seconds ?? 0, color: "#af52de" },
                    { key: "awake", sec: selectedSleepDay.sleep_awake_seconds ?? 0, color: "#ff9f0a" },
                  ].map((seg) =>
                    seg.sec > 0 ? (
                      <span
                        key={seg.key}
                        style={{ width: `${(seg.sec / stageTotalSec) * 100}%`, background: seg.color }}
                      />
                    ) : null,
                  )}
                </div>
                <dl className="sleep-stage-grid">
                  <div>
                    <dt><i style={{ background: "#0a84ff" }} />深睡</dt>
                    <dd className="tnum">{fmtMin(selectedSleepDay.sleep_deep_seconds)}</dd>
                  </div>
                  <div>
                    <dt><i style={{ background: "#5ac8fa" }} />浅睡</dt>
                    <dd className="tnum">{fmtMin(selectedSleepDay.sleep_light_seconds)}</dd>
                  </div>
                  <div>
                    <dt><i style={{ background: "#af52de" }} />REM</dt>
                    <dd className="tnum">{fmtMin(selectedSleepDay.sleep_rem_seconds)}</dd>
                  </div>
                  <div>
                    <dt><i style={{ background: "#ff9f0a" }} />清醒</dt>
                    <dd className="tnum">{fmtMin(selectedSleepDay.sleep_awake_seconds)}</dd>
                  </div>
                </dl>
              </>
            )}

            <div className="sleep-snapshot-meta tnum">
              {selectedSleepDay.sleep_need_minutes != null && (
                <span>建议 {(selectedSleepDay.sleep_need_minutes / 60).toFixed(1)}h</span>
              )}
              {selectedSleepDay.sleep_average_stress_level != null && (
                <span>夜间压力 {Math.round(selectedSleepDay.sleep_average_stress_level)}</span>
              )}
              {selectedSleepDay.sleep_lowest_spo2_percent != null && (
                <span>最低血氧 {Math.round(selectedSleepDay.sleep_lowest_spo2_percent)}%</span>
              )}
              {selectedSleepDay.sleep_average_respiration_bpm != null && (
                <span>呼吸 {selectedSleepDay.sleep_average_respiration_bpm.toFixed(1)} 次/分</span>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* 上半区 2：生命体征基线 */}
      <Card
        title="生命体征基线"
        subtitle="HRV 采用佳明平衡带 · 其余指标采用近 60 天典型区间"
        info="HRV 色带取同日佳明个人平衡带，圆点为单晚均值，状态直接取佳明基于 7 日均值的判断。其余指标色带为过去 60 天实测值的 20%–80% 典型区间（需至少 5 天有效记录）。"
        actions={
          measuredVitalsCount > 0 ? (
            <Pill tone={okVitalsCount === measuredVitalsCount ? "ok" : "warn"}>
              {okVitalsCount}/{measuredVitalsCount} 项处于正常区间
            </Pill>
          ) : undefined
        }
      >
        <div className="vitals-grid">
          {vitals.map((item) => (
            <VitalBaselineRow key={item.key} item={item} />
          ))}
        </div>
      </Card>

      {/* 上半区 3：整夜 5 分钟 HRV 曲线（独立按晚翻看） */}
      {selectedHrvDay && (
        <Card
          swipe={hrvNights}
          title={`整夜 HRV 曲线 · ${selectedHrvDay.date}`}
          subtitle={
            nightDetail?.hrv?.readings?.length
              ? `每 5 分钟采样（共 ${nightDetail.hrv.readings.length} 点）· 识别前半夜压制或后半夜反弹`
              : "每 5 分钟夜间 HRV 采样"
          }
          actions={
            <div className="snapshot-nav" role="group" aria-label="切换 HRV 夜晚">
              {!isLatestHrv && (
                <button
                  type="button"
                  className="snapshot-nav__reset"
                  onClick={() => setHrvNightIdx(-1)}
                >
                  最新
                </button>
              )}
              <button
                type="button"
                className="icon-btn"
                aria-label="前一晚"
                disabled={!hrvNights.previous}
                onClick={hrvNights.previous}
              >
                <ChevronLeft size={15} />
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label="后一晚"
                disabled={!hrvNights.next}
                onClick={hrvNights.next}
              >
                <ChevronRight size={15} />
              </button>
            </div>
          }
          summary={
            <div className="chart-kpi">
              <div className="chart-kpi__val-wrap">
                <span className="chart-kpi__val">{num(selectedHrvDay.hrv_last_night_average_ms)}</span>
                <span className="chart-kpi__unit">ms 均值</span>
              </div>
              {selectedHrvDay.hrv_last_night_5min_high_ms != null && (
                <Pill tone="ok">5 分钟峰值 {num(selectedHrvDay.hrv_last_night_5min_high_ms)} ms</Pill>
              )}
              <Pill tone={garminHrvStatus(selectedHrvDay).tone}>{garminHrvStatus(selectedHrvDay).statusText}</Pill>
              {selectedHrvDay.hrv_baseline_low_ms != null &&
                selectedHrvDay.hrv_last_night_average_ms != null &&
                selectedHrvDay.hrv_last_night_average_ms < selectedHrvDay.hrv_baseline_low_ms && (
                  <Pill tone="warn">单晚低于平衡带下沿</Pill>
                )}
            </div>
          }
        >
          {nightLoading ? (
            <Empty text="正在读取整夜 HRV 采样…" />
          ) : nightDetail?.hrv?.readings?.length ? (
            <Chart
              option={overnightHrvChart(nightDetail.hrv.readings, selectedHrvDay.hrv_last_night_average_ms, theme)}
              height={190}
            />
          ) : (
            <Empty text="该晚暂无 5 分钟 HRV 采样明细" />
          )}
        </Card>
      )}

      {/* 下半区：时间区间趋势（独立周/月/年/全部切换） */}
      <TimeRangeBar
        inline
        title="恢复趋势"
        subtitle={`${dateWindow.label} · ${days.length} 天记录`}
        {...rangeControls}
      />

      {/* 趋势 1：睡眠分析 + 评分分布 */}
      <div className="bento">
        <Card
          className="col-8"
          swipe={hasSleepStages ? tabActions(["stages", "duration"], activeSleepTab, setSleepTab) : undefined}
          title={<span className="icon-label"><MetricIcon name="sleep" size={16} />睡眠趋势</span>}
          subtitle={
            activeSleepTab === "stages"
              ? "深睡 / 浅睡 / REM / 清醒堆叠 · 虚线为佳明建议睡眠"
              : "绿柱 ≥ 7.5h 达标 · 灰柱 < 7.5h · 折线为评分"
          }
          info={
            activeSleepTab === "stages"
              ? "展示各晚睡眠分期堆叠与佳明建议睡眠时长，异常夜自动标记深睡 <30m、夜间压力 ≥25 或最低血氧 ≤81%。"
              : "绿色高亮柱表示夜间睡眠 ≥ 7.5 小时达标，折线为佳明睡眠评分。"
          }
          actions={
            hasSleepStages ? (
              <Segmented
                options={[
                  { value: "stages", label: "分期与建议" },
                  { value: "duration", label: "时长与评分" },
                ]}
                value={activeSleepTab}
                onChange={setSleepTab}
              />
            ) : undefined
          }
          summary={
            activeSleepTab === "stages" ? (
              <div className="chart-kpi">
                <div className="chart-kpi__val-wrap">
                  <span className="chart-kpi__val">{avgDeepMin != null ? num(avgDeepMin) : "—"}</span>
                  <span className="chart-kpi__unit">min 均深睡</span>
                </div>
                <span className="chart-kpi__meta">
                  REM {avgRemMin != null ? `${num(avgRemMin)} min` : "—"}
                  {avgSleepStress != null ? ` · 夜间压力 ${num(avgSleepStress)}` : ""}
                  {minNightSpo2 != null ? ` · 最低血氧 ${num(minNightSpo2)}%` : ""}
                  {avgResp != null ? ` · 呼吸 ${avgResp.toFixed(1)} 次/分` : ""}
                </span>
              </div>
            ) : (
              <div className="chart-kpi">
                <div className="chart-kpi__val-wrap">
                  <span className="chart-kpi__val">{avgSleep ? durationShort(avgSleep) : "—"}</span>
                  <span className="chart-kpi__unit">h</span>
                </div>
                {sleepDelta && <Pill tone={sleepDelta.tone}>{sleepDelta.text} 较上期</Pill>}
                <span className="chart-kpi__meta">
                  均评分 {avgScore != null ? `${num(avgScore)} 分` : "—"} · 有效 {sleepCov.valid}/{sleepCov.total} 天
                </span>
              </div>
            )
          }
        >
          {activeSleepTab === "stages" ? (
            <>
              <Chart option={sleepStagesChart(days, theme)} height={235} />
              {anomalyNights.length > 0 && (
                <p className="recovery-anomaly-note" style={{ marginTop: 10, fontSize: 12, color: "var(--muted)" }}>
                  区间异常夜提醒（{anomalyNights.length} 晚，深睡 &lt;30m / 压力 ≥25 / 最低血氧 ≤81%）：
                  {anomalyNights
                    .slice(-3)
                    .map(
                      (d) =>
                        `${d.date.slice(5)}（深睡 ${d.sleep_deep_seconds != null ? Math.round(d.sleep_deep_seconds / 60) : "—"}m` +
                        `${d.sleep_average_stress_level != null ? ` · 压力 ${Math.round(d.sleep_average_stress_level)}` : ""}` +
                        `${d.sleep_lowest_spo2_percent != null ? ` · 血氧 ${Math.round(d.sleep_lowest_spo2_percent)}%` : ""}）`,
                    )
                    .join("、")}
                </p>
              )}
            </>
          ) : days.some((d) => d.sleep_duration_seconds != null) ? (
            <Chart option={sleepChart(days, theme)} height={235} />
          ) : (
            <Empty text="所选区间内没有睡眠记录" />
          )}
        </Card>

        <Card className="col-4" title="睡眠评分分布" subtitle={`共 ${scored.length} 晚有效评分`}>
          {scored.length > 0 ? <Chart option={sleepScoreBars(days, theme)} height={272} /> : <Empty />}
        </Card>
      </div>

      {/* 趋势 2：HRV 与 静息心率 */}
      <div id="hrv-section" className="bento" style={{ scrollMarginTop: 64 }}>
        <Card
          className="col-6"
          title={<span className="icon-label"><MetricIcon name="hrv" size={16} />夜间 HRV 与平衡带</span>}
          info="阴影带为每天对应的佳明个人平衡带，曲线直接取佳明 7 日均值；佳明状态按 7 日均值判断，单晚点位可能与周均状态不同。缺失的平衡带与周均值留空。"
          actions={
            hrvBaseline && (
              <Pill tone="ok">
                平衡带 {Math.round(hrvBaseline.low)}–{Math.round(hrvBaseline.high)} ms
              </Pill>
            )
          }
          summary={
            <div className="chart-kpi">
              <div className="chart-kpi__val-wrap">
                <span className="chart-kpi__val">{avgHrv != null ? num(avgHrv) : "—"}</span>
                <span className="chart-kpi__unit">ms</span>
              </div>
              {hrvDelta && <Pill tone={hrvDelta.tone}>{hrvDelta.text} 较上期</Pill>}
              <span className="chart-kpi__meta">区间均值 · {hrvCov.valid} 天有效</span>
            </div>
          }
        >
          {days.some((d) => d.hrv_last_night_average_ms != null) ? (
            <Chart option={hrvBaselineChart(days, theme)} height={235} />
          ) : (
            <Empty text="所选区间暂无夜间 HRV 记录" />
          )}
        </Card>

        <Card
          className="col-6"
          title={<span className="icon-label"><MetricIcon name="resting_heart_rate" size={16} />静息心率趋势</span>}
          info="阴影带为近 60 天个人典型静息心率区间；连续多日高于上沿通常提示疲劳累积或恢复不足。"
          actions={
            rhrBaseline && (
              <Pill>
                基线 {Math.round(rhrBaseline.low)}–{Math.round(rhrBaseline.high)} bpm
              </Pill>
            )
          }
          summary={
            <div className="chart-kpi">
              <div className="chart-kpi__val-wrap">
                <span className="chart-kpi__val">{avgRhr != null ? num(avgRhr, 1) : "—"}</span>
                <span className="chart-kpi__unit">bpm</span>
              </div>
              {rhrDelta && <Pill tone={rhrDelta.tone}>{rhrDelta.text} 较上期</Pill>}
              <span className="chart-kpi__meta">区间均值 · 越稳越佳</span>
            </div>
          }
        >
          {days.some((d) => d.resting_heart_rate_bpm != null) ? (
            <Chart option={rhrBaselineChart(days, rhrBaseline, theme)} height={235} />
          ) : (
            <Empty text="所选区间暂无静息心率记录" />
          )}
        </Card>
      </div>

      {/* 趋势 3：身体电量与全天压力 */}
      <Card
        title={<span className="icon-label"><MetricIcon name="body_battery" size={16} />身体电量与全天压力</span>}
        subtitle="绿线为身体电量，虚线为全天平均压力"
        summary={
          <div className="chart-kpi">
            <div className="chart-kpi__val-wrap">
              <span className="chart-kpi__val">{avgBattery != null ? num(avgBattery) : "—"}</span>
              <span className="chart-kpi__unit">/100 电量</span>
            </div>
            <span className="chart-kpi__meta">
              平均压力 {avgStress != null ? `${num(avgStress)} / 100` : "—"}
            </span>
          </div>
        }
      >
        {days.some((d) => d.average_stress_level != null || d.body_battery_latest != null) ? (
          <Chart option={stressBatteryChart(days, theme)} height={230} />
        ) : (
          <Empty text="所选区间暂无电量或压力数据" />
        )}
      </Card>
    </>
  );
}
