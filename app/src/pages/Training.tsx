import { WeeklyJournalCard } from "../components/Journal";
import { Suspense, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, MetricIcon, SubjectiveFeedback } from "../icons";
import type { Activity, DailyRecord, DateWindow, JournalData, RunBands } from "../types";
import { loadEfficiencySnapshot } from "../data";
import { durationClock, durationCompact, num, pace } from "../lib/format";
import { inDateWindow, isRun, mean, runningVolume, pctDelta, shiftDays, sum } from "../lib/stats";
import { activityLoad, computePmcSeries, computeTrainingReadiness, type PmcPoint, type ReadinessFactor } from "../lib/science";
import { useTheme, type ThemeMode } from "../lib/theme";
import type { TrainingView } from "../lib/navigation";
import { useSwipe } from "../lib/swipe";
import { useWellness } from "../lib/wellness";
import { WellnessEntry } from "../components/WellnessCard";
import { Card, Chart, Empty, Pill, ReadinessRing, readinessToneColor, Segmented, Sparkline, type PillTone } from "../components/ui";
import { pmcChart } from "../components/charts";
import { EfficiencyCard } from "../components/EfficiencyCard";

const READINESS_FACTOR_ORDER: ReadinessFactor["key"][] = ["battery", "sleep", "load", "hrv", "rhr", "subjective"];
const READINESS_SHORT_LABELS: Partial<Record<ReadinessFactor["key"], string>> = {
  battery: "电量",
  sleep: "睡眠",
  load: "负荷",
  hrv: "HRV",
  rhr: "心率",
  subjective: "状态",
};

function LoadTrend({ points, runs, theme }: { points: PmcPoint[]; runs: Activity[]; theme: ThemeMode }) {
  const current = points.at(-1);
  if (!current) return <Empty />;
  const status: { text: string; tone: PillTone } = current.tsb >= 5 ? { text: "状态饱满", tone: "ok" }
    : current.tsb <= -15 ? { text: "疲劳偏高", tone: "warn" } : { text: "正常训练", tone: "neutral" };
  const signed = (value: number) => `${value > 0 ? "+" : ""}${value.toFixed(0)}`;
  const race = runs.filter(run => /半程马拉松|半马/.test(run.name) && (run.distance_meters ?? 0) >= 21000)
    .sort((first, second) => second.date.localeCompare(first.date))[0];
  const events = race ? [{ date: race.date, text: `半马 ${durationClock(Math.round(race.duration_seconds ?? 0))}` }] : [];
  const { load, recovery, colors } = pmcChart(points, theme, events);
  const legend = [
    [colors.ctl, "体能", "line"], [colors.atl, "疲劳", "line"],
    [colors.fresh, "轻松", "area"], [colors.tired, "偏累", "area"],
  ];
  return (
    <div className="load-trend">
      <div className="training-numbers">
        <div>
          <span>体能</span>
          <strong>{current.ctl.toFixed(0)}</strong>
          <small>长期积累</small>
        </div>
        <div>
          <span>疲劳</span>
          <strong>{current.atl.toFixed(0)}</strong>
          <small>近一周负荷</small>
        </div>
        <div>
          <span>状态</span>
          <strong>{signed(current.tsb)}</strong>
          <Pill tone={status.tone}>{status.text}</Pill>
        </div>
      </div>
      <Chart option={load} height={200} group="training-load" />
      <Chart option={recovery} height={110} group="training-load" />
      <div className="load-legend">
        {legend.map(([color, label, kind]) => <span key={label}><i className={`load-legend__${kind}`} style={{ background: color }} />{label}</span>)}
      </div>
    </div>
  );
}

interface Props {
  view: TrainingView;
  onChangeView: (view: TrainingView) => void;
  canShiftBack: boolean;
  journal?: JournalData;
  today: string;
  allDays: DailyRecord[];
  allActivities: Activity[];
  dateWindow: DateWindow;
  activities: Activity[];
  prevActivities: Activity[];
  onOpenActivity: (activity: Activity, sequence?: Activity[]) => void;
  onShiftWeek: (delta: number) => void;
  onResetWeek?: () => void;
}

function pctBadge(cur: number, prev: number | null): { text: string; tone: PillTone } | null {
  const pct = pctDelta(cur, prev);
  if (pct == null || !Number.isFinite(pct)) return null;
  if (Math.abs(pct) < 0.5) return { text: "持平", tone: "neutral" };
  return { text: `${pct > 0 ? "+" : ""}${pct.toFixed(1)}%`, tone: pct > 0 ? "ok" : "warn" };
}

export default function Training({
  view,
  onChangeView,
  canShiftBack,
  journal,
  today,
  allDays,
  allActivities,
  dateWindow,
  activities,
  prevActivities,
  onOpenActivity,
  onShiftWeek,
  onResetWeek,
}: Props) {
  const { theme } = useTheme();
  const { checkins, conditions } = useWellness();
  const weekSwipe = useSwipe({
    previous: canShiftBack ? () => onShiftWeek(-1) : undefined,
    next: dateWindow.canNext ? () => onShiftWeek(1) : undefined,
  });
  const start = shiftDays(today, -179);
  const trendActivities = useMemo(() => inDateWindow(allActivities, start, today), [allActivities, start, today]);
  const trendRuns = useMemo(() => trendActivities.filter((a) => isRun(a) && (a.distance_meters ?? 0) > 0), [trendActivities]);
  const [efficiency, setEfficiency] = useState<{ records: RunBands[]; end: string } | null>();
  const [retry, setRetry] = useState(0);

  const runs = useMemo(() => activities.filter((run) => isRun(run) && (run.distance_meters ?? 0) > 0), [activities]);
  const prevRuns = useMemo(() => prevActivities.filter((run) => isRun(run) && (run.distance_meters ?? 0) > 0), [prevActivities]);

  useEffect(() => {
    if (view !== "analysis") return;
    let active = true;
    setEfficiency(undefined);
    void loadEfficiencySnapshot().then(snapshot => {
      if (!active) return;
      setEfficiency(snapshot && Array.isArray(snapshot.run_bands)
        ? { records: snapshot.run_bands, end: snapshot.window_end } : null);
    });
    return () => { active = false; };
  }, [view, trendActivities, retry]);

  const distanceKm = sum(runs.map((r) => r.distance_meters)) / 1000;
  const prevKm = prevRuns.length ? sum(prevRuns.map((r) => r.distance_meters)) / 1000 : null;
  const runSec = sum(runs.map((r) => r.duration_seconds));
  const avgPace = distanceKm > 0 ? runSec / distanceKm : null;
  const avgHr = mean(runs.map((r) => r.average_heart_rate_bpm));
  const totalSec = sum(activities.map((a) => a.duration_seconds));
  const readiness = useMemo(
    () => computeTrainingReadiness(allDays, allActivities, today, { checkins, conditions }),
    [allDays, allActivities, today, checkins, conditions],
  );
  const readinessRows = readiness.factors
    .filter((factor) => factor.key !== "exercise" && factor.weight > 0)
    .sort((first, second) => READINESS_FACTOR_ORDER.indexOf(first.key) - READINESS_FACTOR_ORDER.indexOf(second.key));
  const pmcSeries = useMemo(
    () => computePmcSeries(allActivities, today, 180).filter((pt) => pt.date >= start),
    [allActivities, start, today],
  );
  const nativeLoadCount = trendActivities.filter((activity) => activityLoad(activity) != null).length;
  const volume = useMemo(
    () => runningVolume(trendRuns, start, today, "week").map((row) => row.distanceKm),
    [trendRuns, start, today],
  );
  const kmDeltaBadge = pctBadge(distanceKm, prevKm);
  const weekRangeText = `${dateWindow.start.slice(5).replace("-", ".")} – ${dateWindow.end.slice(5).replace("-", ".")}`;

  return (
    <>
      <div className="section-switch">
        <Segmented
          options={[
            { value: "week", label: "本周训练" },
            { value: "analysis", label: "长期分析" },
          ]}
          value={view}
          onChange={onChangeView}
        />
      </div>

      {view === "week" ? (
        <div key="week" className="page-transition page-stack">
          <Card
            className="training-readiness-card"
            title={<span className="icon-label"><MetricIcon name="training_readiness" size={16} />训练准备度</span>}
            subtitle="本应用综合评估 · HRV 平衡带与睡眠需求来自佳明"
            actions={<>
              <Pill tone={readiness.tone}>{readiness.level}</Pill>
              <WellnessEntry today={today} />
            </>}
            info="本应用计算的综合分，并非佳明原生训练准备度。HRV 使用同日佳明平衡带；睡眠优先取佳明评分，缺失时按同晚佳明需求估分。未评分：电量 30%、睡眠 25%、负荷 20%、HRV 15%、心率 10%。有评分：电量 25%、睡眠 20%、负荷 15%、HRV 15%、心率 10%、主观状态 15%。扣除当天运动负荷后，再应用不适 / 伤病上限。"
          >
            <div className="tr-compact">
              <ReadinessRing score={readiness.score} factors={readinessRows} />
              <div className="tr-list" aria-label="准备度因子明细">
                {readinessRows.map((factor) => (
                  <div key={factor.key} className="tr-row">
                    {factor.key === "subjective" ? (
                      <SubjectiveFeedback size={14} style={{ color: readinessToneColor(factor.tone) }} />
                    ) : factor.key === "load" || factor.key === "exercise" ? (
                      <i className="tr-row__dot" style={{ background: readinessToneColor(factor.tone) }} aria-hidden="true" />
                    ) : (
                      <MetricIcon
                        name={factor.key === "rhr" ? "resting_heart_rate" : factor.key === "battery" ? "body_battery" : factor.key}
                        size={14}
                        style={{ color: readinessToneColor(factor.tone), flexShrink: 0 }}
                      />
                    )}
                    <span className="tr-row__label">{READINESS_SHORT_LABELS[factor.key] ?? factor.label}</span>
                    <strong className="tr-row__val tnum">{factor.value}</strong>
                  </div>
                ))}
              </div>
            </div>
            {readiness.exercisePenalty > 0 && (
              <div className="tr-penalty">今日运动 · 已扣 {readiness.exercisePenalty} 分</div>
            )}
            {readiness.restriction.cap != null && (
              <div
                className={`tr-penalty tr-penalty--${readiness.restriction.cap === 49 ? "alert" : "warn"}`}
                role="status"
              >
                {readiness.restriction.labels.join("、")} · 准备度上限 {readiness.restriction.cap}
              </div>
            )}
          </Card>

          <section className="card week-training-card" {...weekSwipe}>
            <div className="week-training-head">
              <div>
                <h2 className="card__title">{dateWindow.offset === 0 ? "本周训练" : dateWindow.offset > 0 ? dateWindow.offset === 1 ? "下周计划" : "训练计划" : "历史周训练"}</h2>
                <div className="card__subtitle tnum">{weekRangeText}</div>
              </div>
              <div className="week-training-nav" role="group" aria-label="切换训练周">
                <button type="button" className="icon-btn" aria-label="上一周" disabled={!canShiftBack} onClick={() => onShiftWeek(-1)}>
                  <ChevronLeft size={15} />
                </button>
                {dateWindow.offset !== 0 && onResetWeek && (
                  <button type="button" className="snapshot-nav__reset" onClick={onResetWeek}>
                    回本周
                  </button>
                )}
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="下一周"
                  disabled={!dateWindow.canNext}
                  onClick={() => onShiftWeek(1)}
                >
                  <ChevronRight size={15} />
                </button>
              </div>
            </div>

            {dateWindow.offset <= 0 && (
              <>
                <div className="training-line">
                  <span>{dateWindow.offset === 0 ? "本周" : "当周"}跑量</span>
                  <strong>
                    {num(distanceKm, 1)} <small>km</small>
                  </strong>
                  {kmDeltaBadge && <Pill tone={kmDeltaBadge.tone}>较上期 {kmDeltaBadge.text}</Pill>}
                </div>
                <div className="training-numbers">
                  <div>
                    <span>跑步次数</span>
                    <strong>{runs.length}</strong>
                  </div>
                  <div>
                    <span>平均配速</span>
                    <strong>{pace(avgPace)}</strong>
                  </div>
                  <div>
                    <span>平均心率</span>
                    <strong>{num(avgHr)}</strong>
                  </div>
                  <div>
                    <span>总时长</span>
                    <strong>{durationCompact(totalSec)}</strong>
                  </div>
                </div>
              </>
            )}

            {dateWindow.range !== "year" && dateWindow.range !== "all" && (
              <WeeklyJournalCard
                key={dateWindow.displayRange}
                embedded
                entries={journal?.items ?? []}
                summaries={journal?.summaries}
                dateWindow={dateWindow}
                activities={allActivities}
                onOpenActivity={onOpenActivity}
              />
            )}
          </section>
        </div>
      ) : (
        <div key="analysis" className="page-transition page-stack">
          <Suspense fallback={<Empty text="加载趋势图…" />}>
            <Card
              title="体能与疲劳"
              subtitle="近 180 天"
              info={`体能（CTL）是 42 天加权的长期训练负荷，疲劳（ATL）是 7 天加权的近期负荷，状态（TSB）= 体能 − 疲劳：≥ +5 状态饱满，−15 以下疲劳偏高。基于佳明记录的每次运动负荷（EPOC）由本应用计算，并非佳明官方急性 / 慢性负荷。近 180 天 ${nativeLoadCount} / ${trendActivities.length} 次活动有负荷数据${nativeLoadCount < trendActivities.length ? "，缺失活动未计入，数值可能偏低" : ""}。`}
            >
              <LoadTrend points={pmcSeries} runs={trendRuns} theme={theme} />
              <div className="training-line trend-volume">
                <span>近 180 天跑量</span>
                <strong>
                  {num(sum(volume), 1)} <small>km</small>
                </strong>
                <div aria-label="周跑量趋势">
                  <Sparkline values={volume} height={36} color="var(--c-train)" />
                </div>
              </div>
            </Card>
            {efficiency !== undefined ? (
              <EfficiencyCard runs={trendRuns} records={efficiency?.records ?? []} start={start} today={today}
                period={efficiency?.end} retry={() => setRetry(value => value + 1)} />
            ) : (
              <Card className="pace-plot" title="跑步效率" subtitle="近 180 天 · 户外跑">
                <div className="empty"><Loader2 size={20} className="spin" /><span>正在读取…</span></div>
              </Card>
            )}
          </Suspense>
        </div>
      )}
    </>
  );
}
