import { useMemo } from "react";
import { ChevronRight, MetricIcon } from "../icons";
import type { Activity, DailyRecord } from "../types";
import { dailyEnergy } from "../lib/energy";
import { num } from "../lib/format";
import { useCurrentTime } from "../lib/use-current-time";

type Energy = ReturnType<typeof dailyEnergy>[number];

function ActiveBar({ row, max }: { row: Energy; max: number }) {
  return (
    <span className="energy-bar" aria-hidden="true">
      {row.active != null && (
        <span className={row.routine == null ? "is-pending" : undefined} style={{ width: `${100 * row.active / max}%` }}>
          {row.routine != null && row.active > 0 && (
            <span style={{ width: `${100 * (row.exercise ?? 0) / row.active}%` }} />
          )}
        </span>
      )}
    </span>
  );
}

interface Props {
  days: DailyRecord[];
  activities: Activity[];
  today: string;
  onOpen: () => void;
}

export default function EnergyCard({ days, activities, today, onOpen }: Props) {
  const now = useCurrentTime();
  const rows = useMemo(() => dailyEnergy(days, activities, today, now), [days, activities, today, now]);
  const current = rows[0];

  return (
    <button className="metric-card metric-card--clickable energy-card tnum" onClick={onOpen} aria-label="查看热量消耗详情">
      <span className="metric-card__top">
        <span className="metric-card__label"><MetricIcon name="calories" size={14} />今日热量消耗</span>
        <ChevronRight size={14} />
      </span>
      <span className="energy-total">
        <strong>{num(current.total)} <small>kcal</small></strong>
        <span>静息 {num(current.resting)} · 动态 {num(current.active)}</span>
      </span>
      <ActiveBar row={current} max={Math.max(1, current.active ?? 0)} />
      <span className="metric-card__top">
        <span className="energy-exercise">运动 {num(current.exercise)}</span>
        <span className="energy-routine">日常 {num(current.routine)}</span>
      </span>
      {current.mismatch && <span>动态低于运动，待核对</span>}
      {current.active == null && <span>动态消耗待同步</span>}
      {current.resting == null && <span>静息消耗待同步</span>}
    </button>
  );
}
