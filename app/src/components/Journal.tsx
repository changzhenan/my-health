import { useEffect, useState } from "react";
import { ChevronRight, RotateCcw } from "../icons";
import type { Activity, DateWindow, JournalEntry, JournalWeekSummary } from "../types";
import { formatLocalDate, parseLocalDate, shiftDays, weekStart } from "../lib/stats";
import { weekdayLabel } from "../lib/format";
import { tabActions, useSwipe } from "../lib/swipe";
import {
  clearRpe,
  effectiveEntryRpe,
  getActivityFeedback,
  groupJournalWeeks,
  loadRpeMap,
  normalizeResult,
  resolveJournalEntries,
  RESULT_META,
  rpeMeta,
  saveRpe,
  type RpeRecord,
} from "../lib/journal";
import { Card, Pill } from "./ui";

interface WeeklyProps {
  entries: JournalEntry[];
  summaries?: JournalWeekSummary[];
  dateWindow: DateWindow;
  activities: Activity[];
  onOpenActivity: (activity: Activity) => void;
  embedded?: boolean;
}

/**
 * Read-only weekly plan & completion card.
 * Plan entries come from AI + user collaboration in journal.json.
 */
export function WeeklyJournalCard({
  entries,
  summaries = [],
  dateWindow,
  activities,
  onOpenActivity,
  embedded = false,
}: WeeklyProps) {
  const [rpeMap, setRpeMap] = useState<Record<string, RpeRecord>>(() => loadRpeMap());
  const today = formatLocalDate(new Date());
  const [selected, setSelected] = useState("");
  const [showAllWeeks, setShowAllWeeks] = useState(false);

  useEffect(() => {
    const sync = () => setRpeMap(loadRpeMap());
    window.addEventListener("storage", sync);
    window.addEventListener("focus", sync);
    window.addEventListener("rpechange", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("focus", sync);
      window.removeEventListener("rpechange", sync);
    };
  }, []);

  // Include upcoming plans in the selected period without extending the measured training interval.
  const { range, offset, start, end } = dateWindow;
  const sunday = shiftDays(weekStart(end), 6);
  let planEnd = end;
  if (offset === 0) {
    if (range === "week") planEnd = sunday;
    if (range === "month") {
      const date = parseLocalDate(end);
      planEnd = formatLocalDate(new Date(date.getFullYear(), date.getMonth() + 1, 0));
    }
  }
  const resolvedEntries = resolveJournalEntries(entries, activities);
  const weeks = groupJournalWeeks(resolvedEntries, start, planEnd, summaries, rpeMap);
  const weekly = range === "week";
  const dates = weekly ? Array.from({ length: 7 }, (_, index) => shiftDays(start, index)) : [];
  const day = selected || (start <= today && today <= planEnd ? today : weeks[0]?.items[0]?.date ?? start);
  function selectDay(date: string) {
    setSelected(date);
    setShowAllWeeks(false);
  }
  const daySwipe = useSwipe(tabActions(dates, day, selectDay));
  if (!weeks.some((week) => week.planned > 0)) return null;

  const visibleWeeks = showAllWeeks || weekly ? weeks : [];
  const done = weeks.reduce((n, w) => n + w.done, 0);
  const partial = weeks.reduce((n, w) => n + w.partial, 0);
  const planned = weeks.reduce((n, w) => n + w.planned, 0);
  const percent = Math.round((done * 100) / planned);
  const expanded = !weekly || showAllWeeks;

  const content = (
    <>
      {embedded && (
        <div className="plan-embedded-head">
          <span className="plan-embedded-title">{weekly ? "周计划与打卡" : "周计划与复盘"}</span>
          <div className="plan-progress tnum">
            <span>
              完成 {done}/{planned}{partial > 0 && ` · 部分完成 ${partial}`}
            </span>
            <strong>{percent}%</strong>
          </div>
        </div>
      )}
      <div
        className="journal-bar"
        role="progressbar"
        aria-label="计划完成率"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="journal-bar__fill" style={{ width: percent + "%" }} />
      </div>
      {weekly && (
        <div className="plan-days" role="group" aria-label="选择计划日期" {...daySwipe}>
          {dates.map((date) => {
            const items = weeks[0].items.filter((item) => item.date === date && item.plan?.trim());
            const completed = items.length > 0 && items.every((item) => item.result === "done");
            return (
              <button
                key={date}
                aria-pressed={day === date}
                aria-current={date === today ? "date" : undefined}
                onClick={() => selectDay(date)}
              >
                <span>{date === today ? "今天" : weekdayLabel(date)}</span>
                <strong>{Number(date.slice(-2))}</strong>
                <i className={completed ? "done" : items.some((item) => item.result === "partial") ? "partial" : items.length ? "planned" : ""} />
              </button>
            );
          })}
        </div>
      )}
      <div className="journal-weeks">
        {visibleWeeks.map((week) => (
          <section key={week.from} className="journal-week">
            {!weekly && (
              <div className="journal-week__head">
                <strong>
                  {week.from.slice(5)} – {week.to.slice(5)}
                </strong>
                {week.percent != null && (
                  <span>
                    完成 {week.done}/{week.planned} · {week.percent}%
                  </span>
                )}
              </div>
            )}
            {expanded && <p className="journal-row__note">{week.summaryText}</p>}
            <div className="journal-list">
              {!expanded && !week.items.some((item) => item.date === day) && <p className="journal-row__note">当天没有计划</p>}
              {week.items
                .filter((item) => expanded || item.date === day)
                .map((item) => {
                  const links = activities.filter((a) => item.linkedActivityIds?.includes(a.id) || a.id === item.activity_id);
                  const resultKey = normalizeResult(item.result);
                  const meta = resultKey ? RESULT_META[resultKey] : null;
                  const score = effectiveEntryRpe(item, rpeMap);
                  return (
                    <div key={item.id} className={item.date === today ? "journal-row is-today" : "journal-row"}>
                      <div className="journal-row__top">
                        <span className="journal-row__date tnum">
                          {item.date === today ? "今日计划" : item.date.slice(5) + " " + weekdayLabel(item.date)}
                        </span>
                        <div className="journal-row__pills">
                          {score != null && <span className="journal-rpe-pill tnum">体感 {score}/10</span>}
                          {item.plan?.trim() &&
                            (meta ? (
                              <Pill tone={meta.tone}>{meta.label}</Pill>
                            ) : (
                              <Pill tone="neutral">{item.date >= today ? "待执行" : "待反馈"}</Pill>
                            ))}
                        </div>
                      </div>
                      {item.plan?.trim() && <div className="journal-row__plan">{item.plan}</div>}
                      {item.note?.trim() && <p className="journal-row__note">{item.note}</p>}
                      {links.map((linked) => (
                        <button key={linked.id} type="button" className="journal-row__link" onClick={() => onOpenActivity(linked)}>
                          <span>{linked.name}</span>
                          <ChevronRight size={13} />
                        </button>
                      ))}
                    </div>
                  );
                })}
            </div>
          </section>
        ))}
      </div>
      <button className="plan-expand" aria-expanded={showAllWeeks} onClick={() => setShowAllWeeks((v) => !v)}>
        {showAllWeeks ? "收起" : weekly ? "整周计划与复盘" : "展开 " + weeks.length + " 周"}
        <ChevronRight size={14} />
      </button>
    </>
  );

  if (embedded) {
    return <div className="plan-embedded">{content}</div>;
  }

  return (
    <Card
      className="plan-card"
      title={weekly ? dateWindow.label + "计划" : "周计划与复盘"}
      info="完成率按已完成项除以计划总数计算。部分完成和待执行均计入总数，计划外活动不计入。"
      actions={
        <div className="plan-progress tnum">
          <span>
            完成 {done}/{planned}{partial > 0 && ` · 部分完成 ${partial}`}
          </span>
          <strong>{percent}%</strong>
        </div>
      }
    >
      {content}
    </Card>
  );
}

interface ActivityProps {
  entries: JournalEntry[];
  activityId: string;
}

/**
 * Activity detail subjective feeling (1-10 RPE) + linked AI plan/feedback.
 * RPE ratings persist locally in the browser so every activity can be rated immediately.
 */
export function ActivityFeedbackCard({ entries, activityId }: ActivityProps) {
  const items = getActivityFeedback(entries, activityId);
  const entryRpe = items.map((item) => effectiveEntryRpe(item)).find((score) => score != null);

  const [savedRecord, setSavedRecord] = useState<RpeRecord | null>(() => loadRpeMap()[activityId] ?? null);
  const [noteDraft, setNoteDraft] = useState<string>(() => loadRpeMap()[activityId]?.note ?? "");
  const [status, setStatus] = useState<"saved" | "error" | null>(null);
  const activeScore = savedRecord?.score ?? entryRpe;
  const meta = activeScore != null ? rpeMeta(activeScore) : null;

  useEffect(() => {
    if (status !== "saved") return;
    const timer = window.setTimeout(() => setStatus(null), 1400);
    return () => window.clearTimeout(timer);
  }, [status, savedRecord]);

  const handleSelectScore = (score: number) => {
    try {
      setSavedRecord(saveRpe(activityId, score, noteDraft)[activityId]);
      window.dispatchEvent(new Event("rpechange"));
      setStatus("saved");
    } catch {
      setStatus("error");
    }
  };

  const handleSaveNote = () => {
    if (activeScore != null && noteDraft.trim() !== (savedRecord?.note ?? "")) {
      handleSelectScore(activeScore);
    }
  };

  const handleClear = () => {
    try {
      clearRpe(activityId);
      window.dispatchEvent(new Event("rpechange"));
      setSavedRecord(null);
      setNoteDraft("");
      setStatus(null);
    } catch {
      setStatus("error");
    }
  };

  return (
    <Card
      title="主观体感反馈"
      subtitle={meta ? `${activeScore}/10 · ${meta.label}` : "未评分 · 滑动记录训练强度"}
      actions={
        status === "saved" ? (
          <Pill tone="ok">已保存到当前标签页</Pill>
        ) : savedRecord ? (
          <button type="button" className="btn btn--ghost" onClick={handleClear} aria-label="清除本地体感记录">
            <RotateCcw size={12} />
            <span>重置</span>
          </button>
        ) : undefined
      }
    >
      <div className="rpe-card">
        {status === "error" && <p role="alert">无法更新本地记录，请检查浏览器存储权限或空间。</p>}
        <input
          type="range"
          min={1}
          max={10}
          step={1}
          value={activeScore ?? 5}
          aria-label="主观体感评分 1 到 10"
          aria-valuetext={meta ? activeScore + " 分，" + meta.label : "未评分"}
          className="rpe-slider"
          style={{ accentColor: meta?.color ?? "var(--muted)" }}
          onChange={(event) => handleSelectScore(event.currentTarget.valueAsNumber)}
          onClick={(event) => {
            if (activeScore == null) handleSelectScore(event.currentTarget.valueAsNumber);
          }}
        />

        <div className="rpe-legend">
          <span>1 轻松</span>
          <span>5 适中</span>
          <span>10 极限</span>
        </div>

        {activeScore != null && (
          <div className="rpe-note-row">
            <input
              type="text"
              className="rpe-note-input"
              placeholder="补一句体感备注（选填，回车保存）"
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              onBlur={handleSaveNote}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.currentTarget.blur();
                }
              }}
            />
          </div>
        )}

        {items.length > 0 && (
          <div className="journal-list rpe-linked-journal">
            {items.map((item) => {
              const resultKey = normalizeResult(item.result);
              const rMeta = resultKey ? RESULT_META[resultKey] : null;
              return (
                <div key={item.id} className="journal-row">
                  {item.plan?.trim() && (
                    <div className="journal-row__top">
                      <span className="journal-row__plan">{item.plan}</span>
                      {rMeta ? <Pill tone={rMeta.tone}>{rMeta.label}</Pill> : <Pill tone="neutral">待反馈</Pill>}
                    </div>
                  )}
                  {item.note?.trim() && <p className="journal-row__note">{item.note}</p>}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Card>
  );
}
