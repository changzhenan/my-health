import { useEffect, useRef, useState, type ReactNode } from "react";
import { Calendar, ChevronLeft, ChevronRight, RotateCcw } from "../icons";
import type { DateWindow, RangeKey } from "../types";
import { RANGE_PRESETS, ROLLING_PRESETS } from "../lib/stats";
import { indexActions, useSwipe } from "../lib/swipe";

export interface PeriodRangeControls {
  dateWindow: DateWindow;
  minDate: string;
  maxDate: string;
  onSelectRange: (range: Exclude<RangeKey, "custom">, offset?: number) => void;
  onShiftPeriod: (delta: number) => void;
  onCustomChange: (start: string, end: string) => void;
}

interface Props extends PeriodRangeControls {
  title: string;
  subtitle?: string;
  showRangeControls?: boolean;
  inline?: boolean;
  headerActions?: ReactNode;
}

export function TimeRangeBar({
  title,
  subtitle,
  dateWindow,
  minDate,
  maxDate,
  showRangeControls = true,
  inline = false,
  headerActions,
  onSelectRange,
  onShiftPeriod,
  onCustomChange,
}: Props) {
  const [open, setOpen] = useState(false);
  const [draftStart, setDraftStart] = useState(dateWindow.start);
  const [draftEnd, setDraftEnd] = useState(dateWindow.end);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDraftStart(dateWindow.start);
    setDraftEnd(dateWindow.end);
  }, [dateWindow.start, dateWindow.end]);

  useEffect(() => {
    if (!open) return undefined;
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  const applyCustom = () => {
    if (!draftStart || !draftEnd) return;
    const s = draftStart <= draftEnd ? draftStart : draftEnd;
    const e = draftStart <= draftEnd ? draftEnd : draftStart;
    onCustomChange(s, e);
    setOpen(false);
  };

  const isNatural = dateWindow.range === "week" || dateWindow.range === "month" || dateWindow.range === "year";
  const showStepper = isNatural || dateWindow.range === "30" || dateWindow.range === "90" || dateWindow.range === "custom";
  const canPrev = isNatural && dateWindow.start > minDate;
  const rangeIndex = RANGE_PRESETS.findIndex((item) => item.value === dateWindow.range);
  const rangeSwipe = useSwipe(indexActions(rangeIndex, RANGE_PRESETS.length, (index) => {
    onSelectRange(RANGE_PRESETS[index].value, 0);
    setOpen(false);
  }), 36);
  const stepSwipe = useSwipe({
    previous: canPrev ? () => onShiftPeriod(-1) : undefined,
    next: dateWindow.canNext ? () => onShiftPeriod(1) : undefined,
  }, 36);

  return (
    <div className={inline ? "section-range-bar" : "page-head"}>
      {(title || subtitle || headerActions) && (
        <div className="page-head__top">
          <div className="page-head__left">
            {title && (inline ? <h2 className="section-range-bar__title">{title}</h2> : <h1 className="page-head__title">{title}</h1>)}
            {subtitle && <span className="page-head__sub">{subtitle}</span>}
          </div>
          {headerActions && <div className="page-head__mobile-actions">{headerActions}</div>}
        </div>
      )}

      {showRangeControls && (
        <div className="period-picker" ref={ref}>
          <div className="period-tabs" role="group" aria-label="时间粒度" {...rangeSwipe}>
            {RANGE_PRESETS.map((item) => (
              <button
                key={item.value}
                type="button"
                aria-pressed={dateWindow.range === item.value}
                className={dateWindow.range === item.value ? "period-tabs__btn is-active" : "period-tabs__btn"}
                onClick={() => {
                  onSelectRange(item.value, 0);
                  setOpen(false);
                }}
              >
                {item.label}
              </button>
            ))}
          </div>

          {showStepper ? (
            <div className="period-stepper" role="group" aria-label="切换统计周期" {...stepSwipe}>
              <button
                type="button"
                className="period-stepper__btn"
                disabled={!canPrev}
                onClick={() => onShiftPeriod(-1)}
                aria-label="上一周期"
              >
                <ChevronLeft size={14} />
              </button>

              <button
                type="button"
                className="period-stepper__label"
                onClick={() => {
                  setOpen((v) => !v);
                }}
                aria-expanded={open}
                title={dateWindow.displayRange}
              >
                <span className="tnum">{dateWindow.label}</span>
              </button>

              <button
                type="button"
                className="period-stepper__btn"
                disabled={!dateWindow.canNext}
                onClick={() => onShiftPeriod(1)}
                aria-label="下一周期"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              className={open ? "icon-btn period-cal-btn is-active" : "icon-btn period-cal-btn"}
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              aria-label="自定义区间与滚动跨度"
              title="自定义区间与滚动跨度"
            >
              <Calendar size={14} />
            </button>
          )}

          {open && (
            <div className="date-popover">
              <div className="date-popover__head">
                <strong>周期与自定义区间</strong>
                {(isNatural && dateWindow.offset < 0) || !isNatural ? (
                  <button
                    type="button"
                    className="btn btn--ghost"
                    onClick={() => {
                      onSelectRange(
                        dateWindow.range === "week" || dateWindow.range === "month" || dateWindow.range === "year"
                          ? dateWindow.range
                          : "month",
                        0,
                      );
                      setOpen(false);
                    }}
                  >
                    <RotateCcw size={12} />
                    <span>回到当前</span>
                  </button>
                ) : null}
              </div>

              <div className="period-popover__presets">
                {ROLLING_PRESETS.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    className={dateWindow.range === item.value ? "period-preset is-active" : "period-preset"}
                    onClick={() => {
                      onSelectRange(item.value, 0);
                      setOpen(false);
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <label className="date-popover__row">
                <span className="date-popover__label">开始日期</span>
                <input
                  type="date"
                  className="date-popover__input"
                  min={minDate}
                  max={draftEnd || maxDate}
                  value={draftStart}
                  onChange={(e) => setDraftStart(e.target.value)}
                />
              </label>
              <label className="date-popover__row">
                <span className="date-popover__label">结束日期</span>
                <input
                  type="date"
                  className="date-popover__input"
                  min={draftStart || minDate}
                  max={maxDate}
                  value={draftEnd}
                  onChange={(e) => setDraftEnd(e.target.value)}
                />
              </label>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 2 }}>
                <button type="button" className="btn" onClick={() => setOpen(false)}>
                  取消
                </button>
                <button type="button" className="btn btn--primary" onClick={applyCustom}>
                  应用区间
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
