import { useMemo } from "react";
import { CheckCircle2, ChevronRight, MetricIcon } from "../icons";
import type { Activity, DashboardData, PageKey } from "../types";
import { dateLabel, durationClock, durationShort, km, num, signed } from "../lib/format";
import { shiftDays, sum } from "../lib/stats";
import { morningDaily } from "../lib/body";
import { normalizeResult, resolveJournalEntries } from "../lib/journal";
import { buildCurrentWeekStrip, computeLoadStatus, computeTrainingReadiness, garminHrvStatus, type ReadinessSummary } from "../lib/science";
import EnergyCard from "../components/EnergyCard";
import { Card, MetricCard, readinessToneColor, SportAvatar } from "../components/ui";
import { useWellness } from "../lib/wellness";
import { WellnessEntry } from "../components/WellnessCard";

function MiniScoreRing({ score, tone }: { score: number | null; tone: "ok" | "warn" | "alert" | "neutral" }) {
  const radius = 15;
  const circumference = 2 * Math.PI * radius;
  const progress = score != null ? Math.max(0, Math.min(1, score / 100)) : 0;

  return (
    <div className="mini-ring" role="img" aria-label={`训练准备度 ${score ?? "无"} 分`}>
      <svg width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="18" cy="18" r={radius} stroke="var(--surface-3)" strokeWidth="3.2" />
        {score != null && (
          <circle
            cx="18"
            cy="18"
            r={radius}
            stroke={readinessToneColor(tone)}
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - progress)}
            transform="rotate(-90 18 18)"
          />
        )}
      </svg>
      <span className="mini-ring__val tnum">{score ?? "—"}</span>
    </div>
  );
}

function compactReadinessAdvice(readiness: ReadinessSummary, loadRatio: number | null): string {
  if (readiness.restriction.cap === 49) return "伤病恢复期，暂停训练，按实际恢复情况处理。";
  if (readiness.restriction.cap != null) return "身体不适，降低强度，按体感调整活动。";
  if (readiness.score == null) return "同步健康数据后评估训练准备度。";
  if (readiness.todayLoad > 0) {
    const recovery = readiness.score >= 82 ? "恢复良好，放松拉伸，避免追加高强度。"
      : readiness.score >= 68 ? "补水、拉伸，避免追加高强度。"
      : readiness.score >= 52 ? "疲劳较明显，优先低强度恢复。"
      : "准备度偏低，优先休息。";
    return `今日负荷 ${readiness.todayLoad}，${recovery}`;
  }
  if (readiness.score >= 82) {
    return loadRatio != null && loadRatio > 1.35
      ? "本周负荷偏高，以稳态有氧为主。"
      : "恢复充分，可安排间歇、阈值或力量训练。";
  }
  if (readiness.score >= 68) return "恢复良好，适合常规有氧或中等强度力量。";
  if (readiness.score >= 52) return "轻度疲劳，以 Z2 轻松跑或交叉训练为主。";
  return "准备度偏低，优先休息与放松。";
}

interface Props {
  data: DashboardData;
  today: string;
  onOpenPlan: () => void;
  onOpenAnalysis: () => void;
  latestDate: string;
  onOpenActivity: (activity: Activity) => void;
  onNavigate: (page: PageKey, focusSection?: string) => void;
}

export default function Overview({ today, data, onOpenPlan, onOpenAnalysis, onOpenActivity, onNavigate }: Props) {
  const { checkins, conditions } = useWellness();
  const allDays = data.daily.items;
  const allActivities = data.activities.items;
  const todayPlanEntries = useMemo(
    () => resolveJournalEntries(data.journal?.items ?? [], allActivities).filter((item) => item.date === today && item.plan?.trim()),
    [data.journal, allActivities, today],
  );
  const todayPlan = todayPlanEntries.map((item) => item.plan!.trim()).join(" · ");
  const todayPlanResults = todayPlanEntries.map((item) => normalizeResult(item.result));

  const loadStatus = useMemo(() => computeLoadStatus(allActivities, today), [allActivities, today]);
  const readiness = useMemo(
    () => computeTrainingReadiness(allDays, allActivities, today, { checkins, conditions }),
    [allDays, allActivities, today, checkins, conditions],
  );
  const weekStrip = useMemo(() => buildCurrentWeekStrip(allActivities, today), [allActivities, today]);

  const start = shiftDays(today, -6);
  const last7Days = allDays.filter((row) => row.date >= start && row.date <= today);
  const lastNight = last7Days.find(day => day.date === today) ?? last7Days.at(-1);
  const sleepGapMinutes = lastNight?.sleep_need_minutes != null && lastNight.sleep_duration_seconds != null
    ? Math.round(lastNight.sleep_need_minutes - lastNight.sleep_duration_seconds / 60)
    : null;

  const overviewHint = useMemo<{ text: string; page: PageKey; section?: string } | null>(() => {
    if (readiness.restriction.cap != null) {
      return {
        text: `${readiness.restriction.labels.join("、")} · 已触发准备度上限 ${readiness.restriction.cap}`,
        page: "training",
      };
    }
    const hrvStatus = garminHrvStatus(lastNight);
    if (hrvStatus.tone === "warn" || hrvStatus.tone === "alert") {
      return {
        text: `佳明 HRV ${hrvStatus.statusText}${lastNight?.hrv_weekly_average_ms != null ? ` · 7 日均值 ${Math.round(lastNight.hrv_weekly_average_ms)} ms` : ""}`,
        page: "recovery",
        section: "hrv-section",
      };
    }
    return null;
  }, [readiness.restriction, lastNight]);

  const morningRows = useMemo(() => morningDaily(data.bodyComposition.items ?? []), [data.bodyComposition]);
  const latestWeight = morningRows.at(-1) ?? null;
  const recentWeights = useMemo(() => morningRows.slice(-14).map((r) => r.metrics.weight_kg ?? null), [morningRows]);
  const weightDelta30 = useMemo(() => {
    if (!latestWeight?.metrics.weight_kg) return null;
    const cutoff = shiftDays(latestWeight.date, -30);
    const base = morningRows.find((r) => r.date >= cutoff && r.metrics.weight_kg != null);
    if (!base || base.date === latestWeight.date || base.metrics.weight_kg == null) return null;
    return latestWeight.metrics.weight_kg - base.metrics.weight_kg;
  }, [morningRows, latestWeight]);

  const todayActivities = allActivities.filter((item) => item.date === today);
  const hasPlan = Boolean(todayPlan);
  const hasActivities = todayActivities.length > 0;
  const planDone = hasPlan
    ? todayPlanResults.length > 0 && todayPlanResults.every((result) => result === "done")
    : hasActivities;
  const planPartial = hasPlan && !planDone && todayPlanResults.some((result) => result === "partial");
  const readinessAdvice = compactReadinessAdvice(readiness, loadStatus.ratio);
  const weekRunKm = sum(weekStrip.map((slot) => slot.runningKm));

  return (
    <>
      <Card
        className="today-hub-card"
        title="今日计划"
        subtitle={
          readiness.date && readiness.date !== today ? `数据更新至 ${readiness.date}` : undefined
        }
        actions={<WellnessEntry today={today} />}
      >
        <div className="today-hub">
          <button
            type="button"
            className={`today-hub__row today-hub__plan${planDone ? " is-done" : !hasPlan ? " is-rest" : ""}`}
            onClick={onOpenPlan}
          >
            <span className="today-hub__lead">
              {planDone ? (
                <CheckCircle2 size={18} className="today-hub__check" />
              ) : planPartial ? (
                <CheckCircle2 size={18} className="today-hub__check today-hub__check--partial" />
              ) : null}
            </span>
            <span className="today-hub__plan-text">
              {hasPlan ? todayPlan : hasActivities ? `今日已完成 ${todayActivities.length} 次训练` : "今日无训练计划 · 休整"}
            </span>
            <ChevronRight size={15} className="today-hub__chevron" />
          </button>
          {hasActivities && (
            <>
              {todayActivities.map((item) => (
                <button key={item.id} type="button" className="today-hub__row today-hub__act" onClick={() => onOpenActivity(item)}>
                  <span className="today-hub__lead"><SportAvatar sport={item.sport} size={24} /></span>
                  <span className="today-hub__act-text">
                    <strong className="today-hub__act-name">{item.name}</strong>
                    <span className="today-hub__act-meta tnum">
                      {(item.distance_meters ?? 0) >= 50 ? `${km(item.distance_meters, 1)} km · ` : ""}
                      {durationClock(item.duration_seconds)}
                      {item.calories_kcal ? ` · ${num(item.calories_kcal)} kcal` : ""}
                    </span>
                  </span>
                  <ChevronRight size={14} className="today-hub__chevron" />
                </button>
              ))}
            </>
          )}
          <div className="today-hub__row today-hub__footer">
            <span className="today-hub__lead"><MiniScoreRing score={readiness.score} tone={readiness.tone} /></span>
            <p className="today-hub__advice" title={readiness.advice}>{readinessAdvice}</p>
          </div>
          {overviewHint && (
            <button
              type="button"
              className="today-hub__row today-hub__hint"
              onClick={() => onNavigate(overviewHint.page, overviewHint.section)}
            >
              <span className="today-hub__lead"><i className="today-hub__hint-dot" aria-hidden="true" /></span>
              <span className="today-hub__hint-text" title={overviewHint.text}>{overviewHint.text}</span>
              <ChevronRight size={13} className="today-hub__chevron" />
            </button>
          )}
        </div>
      </Card>
      <Card
        className="focus-week-card"
        title="本周运动"
        subtitle={weekStrip.filter((d) => d.activityCount).length + " 个活跃日"}
        actions={<strong className="week-distance">{num(weekRunKm, 1)} km</strong>}
        onClick={onOpenPlan}
      >
        <div className="week-strip" aria-label="本周训练打卡节奏">
          {weekStrip.map((slot) => {
            const pct = Math.min(1, slot.totalMinutes / 45);
            const r = 13.5;
            const circ = 2 * Math.PI * r;
            const offset = circ * (1 - pct);
            const ringColor = slot.runningKm > 0 ? "var(--c-train)" : "var(--c-recover)";
            return (
              <div key={slot.date} className={`week-day ${slot.isLatest ? "is-latest" : ""}`}>
                <span className="week-day__name">周{slot.weekday}</span>
                <div className="week-day__ring">
                  <svg width="34" height="34" viewBox="0 0 34 34" fill="none">
                    <circle
                      cx="17"
                      cy="17"
                      r={r}
                      fill={slot.isLatest ? "var(--surface-2)" : "none"}
                      stroke="var(--surface-3)"
                      strokeWidth="2.8"
                    />
                    {slot.totalMinutes > 0 && (
                      <g transform="rotate(-90 17 17)">
                        <circle
                          cx="17"
                          cy="17"
                          r={r}
                          fill="none"
                          stroke={ringColor}
                          strokeWidth="2.8"
                          strokeLinecap="round"
                          strokeDasharray={circ}
                          strokeDashoffset={offset}
                        />
                      </g>
                    )}
                  </svg>
                  <span
                    className="week-day__num"
                    style={{
                      position: "absolute",
                      color: slot.totalMinutes > 0 || slot.isLatest ? "var(--ink)" : "var(--muted)",
                    }}
                  >
                    {slot.dayNum}
                  </span>
                </div>
                <span className="week-day__meta">
                  {slot.runningKm > 0
                    ? `${slot.runningKm.toFixed(1)}k`
                    : slot.totalMinutes > 0
                      ? `${slot.totalMinutes}m`
                      : slot.date > today
                        ? "·"
                        : "休"}
                </span>
              </div>
            );
          })}
        </div>
      </Card>
      <div className="metric-grid overview-metrics">
        <MetricCard
          label="晨间体重"
          icon={<MetricIcon name="weight" size={14} />}
          color="var(--c-recover)"
          value={latestWeight?.metrics.weight_kg != null ? num(latestWeight.metrics.weight_kg, 1) : "—"}
          unit="kg"
          badge={
            weightDelta30 != null
              ? { text: `30日 ${signed(weightDelta30, "kg")}`, tone: weightDelta30 <= 0 ? "ok" : "neutral" }
              : null
          }
          sparkline={recentWeights}
          sub={
            latestWeight?.metrics.body_fat_percent != null
              ? `体脂 ${num(latestWeight.metrics.body_fat_percent, 1)}%`
              : latestWeight
                ? dateLabel(latestWeight.date)
                : "暂无称重"
          }
          onClick={() => onNavigate("body")}
        />
        <button className="metric-card metric-card--clickable" onClick={() => onNavigate("recovery", "sleep-stages")}>
          <span className="metric-card__top">
            <span className="metric-card__label"><MetricIcon name="sleep" size={14} />昨晚睡眠与 HRV</span>
            <ChevronRight size={14} />
          </span>
          <span className="sleep-pair">
            <strong>{durationShort(lastNight?.sleep_duration_seconds)} <small>h</small></strong>
            <strong>{num(lastNight?.hrv_last_night_average_ms)} <small>ms</small></strong>
          </span>
          <span className="metric-card__label">睡眠评分 {num(lastNight?.sleep_score)}</span>
          {sleepGapMinutes != null && sleepGapMinutes >= 20 && (
            <span className="metric-card__label sleep-advice">建议补觉 {sleepGapMinutes} 分钟</span>
          )}
        </button>
        <EnergyCard
          days={allDays}
          activities={allActivities}
          today={today}
          onOpen={() => onNavigate("energy")}
        />
        <MetricCard
          label="训练负荷"
          value={loadStatus.ratio == null ? "—" : num(loadStatus.ratio * 100)}
          unit="%"
          badge={{ text: loadStatus.statusLabel, tone: loadStatus.tone }}
          sub="近 7 天 / 4 周周均"
          onClick={onOpenAnalysis}
        />
      </div>
    </>
  );
}
