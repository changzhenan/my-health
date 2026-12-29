import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, MapPinned, Search, Trophy, X } from "../icons";
import type { Activity } from "../types";
import { dateLabel, durationClock, km, monthLabel, num, pace, weekdayLabel } from "../lib/format";
import { formatLocalDate, isRun, monthKey, parseLocalDate, sportColor, sportName, sum, weekdayIndex } from "../lib/stats";
import { detailProfile, trainingEffectLabelInfo } from "../lib/activity-presentation";
import { Empty, Segmented, SportAvatar } from "../components/ui";
import type { ActivityView } from "../lib/navigation";
import { useSwipe } from "../lib/swipe";

type Props = {
  view: ActivityView;
  onChangeView: (view: ActivityView) => void;
  allActivities: Activity[];
  today: string;
  onOpenActivity: (activity: Activity, sequence: Activity[]) => void;
  onOpenDiary: () => void;
  onOpenRecords: () => void;
};

const sorts = { date: "最新优先", distance: "距离最远", duration: "时长最长", pace: "配速最快" };
type Sort = keyof typeof sorts;
const category = (item: Activity) => (isRun(item) ? "run" : item.sport);

export function ActivityRow({ item, onOpen, byPace = false }: { item: Activity; onOpen: () => void; byPace?: boolean }) {
  const profile = detailProfile(item.sport);
  const distance = !profile.court && (item.distance_meters ?? 0) >= 50;
  const effectMeta = trainingEffectLabelInfo(item.training_effect_label);
  const primaryValue = byPace
    ? pace(item.average_pace_seconds_per_km) + "/km"
    : distance
      ? km(item.distance_meters, 2) + " km"
      : durationClock(item.duration_seconds);
  const secondaryValue =
    distance || byPace
      ? durationClock(item.duration_seconds)
      : profile.court && item.steps != null && item.steps > 0
        ? `${num(item.steps)} 步${item.activity_training_load != null ? ` · 负荷 ${item.activity_training_load.toFixed(0)}` : ""}`
        : item.activity_training_load != null
          ? `负荷 ${item.activity_training_load.toFixed(0)}${item.calories_kcal != null ? ` · ${Math.round(item.calories_kcal)} kcal` : ""}`
          : item.calories_kcal != null
            ? Math.round(item.calories_kcal) + " kcal"
            : "";

  return (
    <button className="compact-row" onClick={onOpen}>
      <SportAvatar sport={item.sport} size={34} />
      <span className="compact-row__name">
        <strong>{item.name}</strong>
        <small>
          {dateLabel(item.date)} {weekdayLabel(item.date)} · {sportName(item.sport, item.sport_label)}
        </small>
        {(effectMeta || item.workout_compliance_score != null) && (
          <span className="activity-badges">
            {effectMeta && <span className={`activity-badge activity-badge--${effectMeta.tone}`}>{effectMeta.short}</span>}
            {item.workout_compliance_score != null && (
              <span className="activity-badge activity-badge--neutral">执行 {Math.round(item.workout_compliance_score)}%</span>
            )}
          </span>
        )}
      </span>
      <span className="compact-row__values">
        <strong>{primaryValue}</strong>
        <small>{secondaryValue}</small>
      </span>
      <ChevronRight size={15} />
    </button>
  );
}

function ActivityCalendar({
  rows,
  today,
  selected,
  select,
  onOpenActivity,
}: {
  rows: Activity[];
  today: string;
  selected: string;
  select: (date: string) => void;
  onOpenActivity: Props["onOpenActivity"];
}) {
  const month = monthKey(selected);
  const first = month + "-01";
  const date = parseLocalDate(first);
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  const monthRows = rows.filter((item) => monthKey(item.date) === month);
  const byDay = new Map<string, Activity[]>();
  for (const item of monthRows) {
    const day = byDay.get(item.date) ?? [];
    day.push(item);
    byDay.set(item.date, day);
  }
  const selectedRows = byDay.get(selected) ?? [];
  const meters = sum(monthRows.filter(isRun).map((item) => item.distance_meters));
  function move(delta: number) {
    const next = formatLocalDate(new Date(date.getFullYear(), date.getMonth() + delta, 1));
    select(rows.find((item) => monthKey(item.date) === monthKey(next))?.date ?? next);
  }
  const canPrevious = month > monthKey(rows.at(-1)?.date ?? today);
  const canNext = month < monthKey(today);
  const monthSwipe = useSwipe({
    previous: canPrevious ? () => move(-1) : undefined,
    next: canNext ? () => move(1) : undefined,
  });
  return (
    <div className="calendar-layout">
      <section className="card activity-calendar" aria-label="活动日历" {...monthSwipe}>
        <div className="calendar-head">
          <button
            className="icon-btn"
            aria-label="上个月"
            disabled={!canPrevious}
            onClick={() => move(-1)}
          >
            <ChevronLeft size={19} />
          </button>
          <strong>
            {date.getFullYear()} 年 {date.getMonth() + 1} 月
          </strong>
          <button className="icon-btn" aria-label="下个月" disabled={!canNext} onClick={() => move(1)}>
            <ChevronRight size={19} />
          </button>
          <button className="calendar-now" onClick={() => select(today)}>
            今天
          </button>
        </div>
        <p>
          {monthRows.length} 次活动 · {byDay.size} 个活跃日 · 跑量 {km(meters)} km
        </p>
        <div className="calendar-grid">
          {Array.from("一二三四五六日", (d) => (
            <small key={d}>{d}</small>
          ))}
          {Array.from({ length: last }, (_, i) => {
            const key = month + "-" + String(i + 1).padStart(2, "0");
            const items = byDay.get(key) ?? [];
            return (
              <button
                key={key}
                style={i === 0 ? { gridColumnStart: weekdayIndex(first) + 1 } : undefined}
                aria-label={key + " · " + items.length + " 次活动"}
                aria-pressed={selected === key}
                aria-current={key === today ? "date" : undefined}
                className={items.length ? "has-activity" : ""}
                disabled={key > today}
                onClick={() => select(key)}
              >
                {i + 1}
                <span>
                  {items.slice(0, 3).map((item) => (
                    <i key={item.id} style={{ background: sportColor(category(item)) }} />
                  ))}
                </span>
              </button>
            );
          })}
        </div>
      </section>
      <section aria-live="polite" className="calendar-selected">
        <h3>
          {dateLabel(selected)} {weekdayLabel(selected)}
          <small>{selectedRows.length} 次活动</small>
        </h3>
        {selectedRows.length === 0 ? (
          <p>当天暂无匹配活动</p>
        ) : (
          <div className="row-list">
            {selectedRows.map((item) => (
              <ActivityRow key={item.id} item={item} onOpen={() => onOpenActivity(item, monthRows)} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default function Activities({ view, onChangeView, allActivities, onOpenActivity, onOpenDiary, onOpenRecords, today }: Props) {
  const [selected, select] = useState("");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState(false);
  const [sport, setSport] = useState("all");
  const [effectFilter, setEffectFilter] = useState("all");
  const [sort, setSort] = useState<Sort>("date");
  const order = view === "list" ? sort : "date";
  const [limit, setLimit] = useState(48);
  const effectLabels = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of allActivities) {
      if (item.training_effect_label) {
        const key = item.training_effect_label.trim().toUpperCase();
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([key]) => ({ key, label: trainingEffectLabelInfo(key)?.short ?? key }));
  }, [allActivities]);
  const sports = useMemo(() => {
    const groups = new Map<string, { count: number; label: string }>();
    for (const item of allActivities) {
      const key = category(item);
      groups.set(key, { count: (groups.get(key)?.count ?? 0) + 1, label: sportName(key, item.sport_label) });
    }
    return [...groups].sort((a, b) => b[1].count - a[1].count);
  }, [allActivities]);
  const rows = useMemo(() => {
    const text = query.trim().toLowerCase();
    const result = allActivities.filter(
      (item) =>
        (sport === "all" || category(item) === sport) &&
        (view !== "list" || effectFilter === "all" || (item.training_effect_label?.trim().toUpperCase() ?? "") === effectFilter) &&
        (order !== "pace" || ((item.average_pace_seconds_per_km ?? 0) > 0 && !detailProfile(item.sport).court)) &&
        [
          item.name,
          item.date,
          item.sport,
          item.sport_label,
          sportName(category(item)),
          item.training_effect_label,
          trainingEffectLabelInfo(item.training_effect_label)?.text,
        ]
          .join(" ")
          .toLowerCase()
          .includes(text),
    );
    if (order === "distance") result.sort((a, b) => (b.distance_meters ?? 0) - (a.distance_meters ?? 0));
    if (order === "duration") result.sort((a, b) => (b.duration_seconds ?? 0) - (a.duration_seconds ?? 0));
    if (order === "pace") result.sort((a, b) => a.average_pace_seconds_per_km! - b.average_pace_seconds_per_km!);
    return result;
  }, [allActivities, query, order, sport, effectFilter, view]);
  const more = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!more.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setLimit((n) => n + 48);
      },
      { rootMargin: "240px" },
    );
    observer.observe(more.current);
    return () => observer.disconnect();
  }, [rows, limit, view]);
  const groups = new Map<string, Activity[]>();
  if (view === "list")
    for (const row of rows) {
      const key = sort === "date" ? row.date.slice(0, 7) : "";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(row);
    }
  let offset = 0;
  return (
    <>
      <div className="activity-assets" aria-label="活动资产入口">
        <button type="button" className="activity-asset-btn" onClick={onOpenDiary}>
          <MapPinned size={16} />
          <span>地图日记</span>
          <ChevronRight size={14} />
        </button>
        <button type="button" className="activity-asset-btn" onClick={onOpenRecords}>
          <Trophy size={16} />
          <span>个人纪录</span>
          <ChevronRight size={14} />
        </button>
      </div>
      <div className="section-switch">
        <Segmented
          options={[
            { value: "calendar", label: "日历" },
            { value: "list", label: "列表" },
          ]}
          value={view}
          onChange={onChangeView}
        />
      </div>
      <div className={view === "list" ? "activity-tools activity-tools--list" : "activity-tools"}>
        <div className="activity-tools__primary">
          <button
            className="icon-btn"
            aria-label="搜索活动"
            aria-expanded={search}
            onClick={() => {
              setSearch(!search);
              setQuery("");
              select("");
              setLimit(48);
            }}
          >
            {search ? <X size={16} /> : <Search size={16} />}
          </button>
          {search ? (
            <input
              className="search-box"
              aria-label="活动关键词"
              placeholder="名称、日期或运动类型"
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                select("");
                setLimit(48);
              }}
            />
          ) : (
            <div className="chip-strip">
              {([["all", { label: "全部" }], ...sports] as [string, { label: string }][]).map(([key, entry]) => (
                <button
                  key={key}
                  aria-pressed={sport === key}
                  onClick={() => {
                    setSport(key);
                    select("");
                    setLimit(48);
                  }}
                >
                  {entry.label}
                </button>
              ))}
            </div>
          )}
        </div>
        {view === "list" && (
          <div className="activity-tools__selects">
            {effectLabels.length > 0 && (
              <select
                aria-label="按训练标签筛选"
                value={effectFilter}
                onChange={(e) => {
                  setEffectFilter(e.target.value);
                  setLimit(48);
                }}
              >
                <option value="all">全部标签</option>
                {effectLabels.map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.label}
                  </option>
                ))}
              </select>
            )}
            <select
              aria-label="活动排序"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as Sort);
                setLimit(48);
              }}
            >
              {Object.entries(sorts).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      {search && sport !== "all" && (
        <button className="btn" onClick={() => setSport("all")}>
          仅搜{sportName(sport)} · 取消筛选
        </button>
      )}
      {view === "calendar" && rows.length > 0 && (
        <ActivityCalendar
          rows={rows}
          today={today}
          selected={selected || rows[0].date}
          select={select}
          onOpenActivity={onOpenActivity}
        />
      )}
      {!rows.length && <Empty text="未找到匹配活动" />}
      {[...groups].map(([key, entries]) => {
        const visible = limit - offset;
        offset += entries.length;
        if (visible <= 0) return null;
        const meters = sum(entries.filter(isRun).map((item) => item.distance_meters));
        return (
          <section className="month-group" key={key}>
            <h3>
              {key ? monthLabel(entries[0].date) : sorts[sort]}
              <small>
                {entries.length} 次{meters > 0 && " · 跑量 " + km(meters) + " km"}
              </small>
            </h3>
            <div className="row-list">
              {entries.slice(0, visible).map((item) => (
                <ActivityRow key={item.id} item={item} byPace={sort === "pace"} onOpen={() => onOpenActivity(item, rows)} />
              ))}
            </div>
          </section>
        );
      })}
      {view === "list" && limit < rows.length && (
        <button ref={more} className="btn" onClick={() => setLimit(limit + 48)}>
          查看更多 · 剩余 {rows.length - limit} 次
        </button>
      )}
    </>
  );
}
