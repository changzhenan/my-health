import { lazy, useId, useState, type CSSProperties, type ReactNode } from "react";
import { RUN_SPORTS } from "../lib/stats";
import { ChevronRight, Info, SportIcon, MetricIcon } from "../icons";
import { useSwipe, type SwipeActions } from "../lib/swipe";
import type { ReadinessFactor, VitalMetricAssessment } from "../lib/science";

export function Card({
  title,
  subtitle,
  summary,
  info,
  actions,
  children,
  className = "",
  flush = false,
  onClick,
  swipe,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  summary?: ReactNode;
  info?: ReactNode;
  icon?: ReactNode;
  accent?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  flush?: boolean;
  onClick?: () => void;
  swipe?: SwipeActions;
}) {
  const [infoOpen, setInfoOpen] = useState(false);
  const gestures = useSwipe(swipe);

  return (
    <section
      {...gestures}
      className={`card ${flush ? "card--flush" : ""} ${onClick ? "card--interactive" : ""} ${className}`.trim()}
      onClick={onClick}
    >
      {(title || actions || info) && (
        <header
          className={`card__head ${!actions && info ? "card__head--compact" : ""}`.trim()}
          style={flush ? { padding: "22px 22px 0", marginBottom: 12 } : undefined}
        >
          <div className="card__titles">
            {title && <h3 className="card__title">{title}</h3>}
            {subtitle && <p className="card__sub">{subtitle}</p>}
          </div>
          {(actions || info) && (
            <div className="card__actions">
              {actions}
              {info && (
                <button
                  type="button"
                  className={`info-icon-btn ${infoOpen ? "is-active" : ""}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setInfoOpen((v) => !v);
                  }}
                  aria-label="查看指标口径说明"
                  aria-expanded={infoOpen}
                  title="口径说明"
                >
                  <Info size={15} />
                </button>
              )}
            </div>
          )}
        </header>
      )}
      {info && infoOpen && (
        <div
          className="info-popover-inline"
          style={flush ? { margin: "0 22px 14px" } : undefined}
          onClick={(e) => e.stopPropagation()}
        >
          {info}
        </div>
      )}
      {summary && <div className="card__summary">{summary}</div>}
      {children}
    </section>
  );
}

export const Chart = lazy(() => import("./Chart"));

export function Sparkline({
  values,
  color,
  height = 28,
}: {
  values: Array<number | null>;
  color: string;
  height?: number;
}) {
  const uid = useId().replace(/:/g, "");
  const gradId = `sp_area_${uid}`;

  const valid = values
    .map((v, idx) => (v != null && Number.isFinite(v) ? { idx, v } : null))
    .filter((item): item is { idx: number; v: number } => item !== null);
  if (valid.length < 2) return null;

  const width = 78;
  const padX = 4.5;
  const padY = 4.5;
  const min = Math.min(...valid.map((p) => p.v));
  const max = Math.max(...valid.map((p) => p.v));
  const span = Math.max(max - min, 1e-4);
  const maxIdx = Math.max(values.length - 1, 1);

  const pts = valid.map((p) => {
    const x = padX + (p.idx / maxIdx) * (width - padX * 2);
    const y = height - padY - ((p.v - min) / span) * (height - padY * 2);
    return { x, y };
  });

  const linePath = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const first = pts[0];
  const last = pts[pts.length - 1];
  const areaPath = `${linePath} L${last.x.toFixed(1)},${(height - 1).toFixed(1)} L${first.x.toFixed(1)},${(height - 1).toFixed(1)} Z`;

  return (
    <svg className="sparkline" viewBox={`0 0 ${width} ${height}`} fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path d={linePath} stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={last.x} cy={last.y} r="5" fill={color} opacity="0.24" />
      <circle cx={last.x} cy={last.y} r="2.4" fill={color} />
    </svg>
  );
}

export type PillTone = "neutral" | "ok" | "warn" | "alert" | "accent";

export function Pill({ tone = "neutral", children }: { tone?: PillTone; children: ReactNode }) {
  return <span className={tone === "neutral" ? "pill" : `pill pill--${tone}`}>{children}</span>;
}

export function MetricCard({
  label,
  icon,
  color = "var(--c-recover)",
  value,
  unit,
  badge,
  sub,
  sparkline,
  onClick,
}: {
  label: string;
  icon?: ReactNode;
  color?: string;
  value: string;
  unit?: string;
  badge?: { text: string; tone: PillTone } | null;
  sub?: ReactNode;
  sparkline?: Array<number | null>;
  onClick?: () => void;
}) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      className={`metric-card ${onClick ? "metric-card--clickable" : ""}`.trim()}
      onClick={onClick}
    >
      <div className={`metric-card__top ${badge ? "metric-card__top--has-badge" : ""}`.trim()}>
        <span className="metric-card__label">{icon}{label}</span>
        {badge ? (
          <Pill tone={badge.tone}>{badge.text}</Pill>
        ) : onClick ? (
          <ChevronRight size={14} style={{ color: "var(--muted)" }} />
        ) : null}
      </div>

      <div className="metric-card__main">
        <div className="metric-card__val-wrap">
          <span className="metric-card__val">{value}</span>
          {unit && <span className="metric-card__unit">{unit}</span>}
        </div>
        {sparkline && <Sparkline values={sparkline} color={color} />}
      </div>

      {sub && <div className="metric-card__foot">{sub}</div>}
    </Tag>
  );
}

export function readinessToneColor(t: ReadinessFactor["tone"]) {
  return t === "ok"
    ? "var(--c-recover)"
    : t === "warn"
      ? "var(--c-amber)"
      : t === "alert"
        ? "var(--c-train)"
        : "var(--muted)";
}

export function ReadinessRing({
  score,
  factors = [],
  size = 108,
}: {
  score: number | null;
  factors?: ReadinessFactor[];
  size?: number;
}) {
  const center = size / 2;
  const stroke = 9;
  const radius = (size - stroke) / 2 - 2;
  const gapDegrees = 9;

  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const point = (degrees: number) => ({
    x: center + radius * Math.cos(toRadians(degrees)),
    y: center + radius * Math.sin(toRadians(degrees)),
  });
  const arcPath = (startDegrees: number, endDegrees: number) => {
    const start = point(startDegrees);
    const end = point(endDegrees);
    const large = Math.abs(endDegrees - startDegrees) > 180 ? 1 : 0;
    return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${large} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
  };

  const activeFactors = factors.filter((factor) => factor.key !== "exercise" && factor.weight > 0);
  const totalWeight = activeFactors.reduce((acc, factor) => acc + factor.weight, 0) || 1;

  let cursor = -90;
  const segments = activeFactors.map((factor) => {
    const slot = (factor.weight / totalWeight) * 360;
    const startDegrees = cursor + gapDegrees / 2;
    const endDegrees = startDegrees + Math.max(slot - gapDegrees, 1);
    const progress = factor.score != null ? Math.max(0.06, Math.min(1, factor.score / 100)) : 0;
    const fillDegrees = startDegrees + (endDegrees - startDegrees) * progress;
    cursor += slot;
    return {
      key: factor.key,
      trackD: arcPath(startDegrees, endDegrees),
      fillD: factor.score != null ? arcPath(startDegrees, fillDegrees) : "",
      color: readinessToneColor(factor.tone),
    };
  });

  return (
    <div
      className="readiness-ring"
      style={{ "--readiness-size": `${size}px` } as CSSProperties}
      role="img"
      aria-label={`训练准备度 ${score ?? "无"} 分`}
    >
      <svg viewBox={`0 0 ${size} ${size}`} fill="none" aria-hidden="true">
        {segments.map((segment) => (
          <g key={segment.key}>
            <path d={segment.trackD} stroke="var(--surface-3)" strokeWidth={stroke} strokeLinecap="round" />
            {segment.fillD && (
              <path
                d={segment.fillD}
                stroke={segment.color}
                strokeWidth={stroke}
                strokeLinecap="round"
                style={{ transition: "all 480ms cubic-bezier(0.22, 1, 0.36, 1)" }}
              />
            )}
          </g>
        ))}
      </svg>
      <span className="readiness-ring__score tnum" style={{ color: score != null ? "var(--ink)" : "var(--muted)" }}>
        {score ?? "—"}
      </span>
    </div>
  );
}

export function VitalBaselineRow({ item }: { item: VitalMetricAssessment }) {
  const bandColor = "var(--c-recover)";
  const dotColor =
    item.tone === "alert" ? "var(--c-train)" : item.tone === "warn" ? "var(--c-amber)" : "var(--c-recover)";

  const formatVal = (v: number) => (item.key === "sleep" ? v.toFixed(1) : String(Math.round(v)));

  return (
    <div className="vital-row">
      <div className="vital-row__top">
        <span className="vital-row__name">
          <MetricIcon
            name={item.key === "rhr" ? "resting_heart_rate" : item.key === "battery" ? "body_battery" : item.key}
            size={16}
            style={{ color: dotColor }}
          />
          {item.label}
        </span>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <Pill tone={item.tone}>{item.statusText}</Pill>
          <span className="vital-row__val">
            {item.latest != null ? formatVal(item.latest) : "—"}
            <span className="vital-row__unit">{item.unit}</span>
          </span>
        </div>
      </div>

      {(item.key !== "hrv" || item.baseline != null) && <div className="vital-track" aria-hidden="true">
        <div
          className="vital-track__band"
          style={{
            left: `${item.bandStartRatio * 100}%`,
            width: `${Math.max(8, (item.bandEndRatio - item.bandStartRatio) * 100)}%`,
            background: bandColor,
          }}
        />
        {item.markerRatio != null && (
          <div
            className="vital-track__dot"
            style={{
              left: `${item.markerRatio * 100}%`,
              background: dotColor,
            }}
          />
        )}
      </div>}

      <div className="vital-row__foot">
        <span>
          {item.baseline
            ? `${item.key === "hrv" ? "佳明平衡带" : "典型区间"} ${formatVal(item.baseline.low)}–${formatVal(item.baseline.high)} ${item.unit}`
            : item.key === "hrv" ? "暂无同日佳明平衡带" : "样本累积中（需 ≥5 天记录）"}
        </span>
        <span className="tnum">{item.latestDate ? item.latestDate.slice(5) : ""}</span>
      </div>
    </div>
  );
}

export function SportAvatar({ sport, size = 38 }: { sport: string; size?: number }) {
  const iconSize = Math.round(size * 0.52);
  const isRunning = RUN_SPORTS.has(sport) || sport === "hiit";
  const isRecovery = sport === "yoga" || sport === "pilates" || sport === "breathwork" || sport === "walk";

  const color = isRunning ? "var(--c-train)" : isRecovery ? "var(--c-recover)" : "var(--ink-2)";
  const background = isRunning
    ? "var(--accent-soft)"
    : isRecovery
      ? "var(--ok-bg)"
      : "var(--surface-2)";
  const borderColor = isRunning
    ? "rgba(255, 90, 54, 0.22)"
    : isRecovery
      ? "rgba(48, 209, 88, 0.22)"
      : "var(--border-card)";

  return (
    <span
      className="sport-avatar"
      style={{
        width: size,
        height: size,
        color,
        background,
        borderColor,
      }}
    >
      <SportIcon sport={sport} size={iconSize} />
    </span>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="segmented" role="tablist">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={value === option.value}
          className={value === option.value ? "is-active" : ""}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Empty({ text = "当前时间区间暂无数据" }: { text?: string }) {
  return <div className="empty">{text}</div>;
}

/** Shimmer skeleton mirroring the Overview layout for refined perceived load speed */
export function DashboardSkeleton() {
  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar__row">
          <div className="skeleton skeleton--pill" style={{ width: 112, height: 26 }} />
          <div className="skeleton skeleton--pill" style={{ width: 290, height: 34 }} />
          <div className="topbar__right">
            <div className="skeleton skeleton--circle" style={{ width: 36, height: 36 }} />
          </div>
        </div>
      </header>
      <div className="page-head">
        <div className="page-head__left">
          <div className="skeleton" style={{ width: 92, height: 34, borderRadius: 10 }} />
          <div className="skeleton" style={{ width: 148, height: 14, borderRadius: 6, marginTop: 4 }} />
        </div>
      </div>
      <main className="page" aria-busy="true" aria-label="正在加载健康数据">
        <section className="card skeleton-card">
          <div className="skeleton-hero">
            <div className="skeleton skeleton--circle" style={{ width: 156, height: 156 }} />
            <div style={{ display: "flex", flexDirection: "column", gap: 12, flex: 1 }}>
              <div className="skeleton" style={{ width: "68%", height: 18, borderRadius: 8 }} />
              <div className="skeleton" style={{ width: "44%", height: 14, borderRadius: 6 }} />
              <div className="skeleton-grid-2">
                <div className="skeleton" style={{ height: 42, borderRadius: 10 }} />
                <div className="skeleton" style={{ height: 42, borderRadius: 10 }} />
                <div className="skeleton" style={{ height: 42, borderRadius: 10 }} />
                <div className="skeleton" style={{ height: 42, borderRadius: 10 }} />
              </div>
            </div>
          </div>
        </section>
        <div className="metric-grid">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="metric-card">
              <div className="skeleton" style={{ width: 64, height: 12, borderRadius: 6 }} />
              <div className="skeleton" style={{ width: 104, height: 30, borderRadius: 8 }} />
              <div className="skeleton" style={{ width: 88, height: 11, borderRadius: 6 }} />
            </div>
          ))}
        </div>
        <section className="card">
          <div className="skeleton" style={{ width: 132, height: 16, borderRadius: 6, marginBottom: 14 }} />
          <div className="skeleton" style={{ width: "100%", height: 12, borderRadius: 999, marginBottom: 16 }} />
          <div className="load-progress__stats">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} style={{ gap: 6 }}>
                <div className="skeleton" style={{ width: 56, height: 11, borderRadius: 5 }} />
                <div className="skeleton" style={{ width: 48, height: 22, borderRadius: 6 }} />
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
