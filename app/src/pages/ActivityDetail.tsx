import { tabActions, useSwipe } from "../lib/swipe";
import { ActivityFeedbackCard } from "../components/Journal";
import type { JournalEntry } from "../types";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Code2, Copy, MetricIcon, MoreHorizontal, Share2, X, type MetricIconName } from "../icons";
import type { Activity } from "../types";
import { durationClock, fullDate, num, pace, timeLabel } from "../lib/format";
import { isRun, sportName } from "../lib/stats";
import { computeHrZones, loadDetail, toTrack, type ActivityDetail as DetailData } from "../lib/fit";
import { buildActivityCharts, findNearestSampleIndex, HR_ZONE_COLORS, type AxisMode } from "../lib/activity-charts";
import { useTheme } from "../lib/theme";
import { Card, Chart, Pill, Segmented, SportAvatar } from "../components/ui";
import TrackMap from "../components/TrackMap";
import { detailMetrics, detailProfile, splitDistance, splitGroups, splitRate, trainingEffectLabelInfo } from "../lib/activity-presentation";

const CHART_LABELS = {
  pace: "配速（向上更快）",
  speed: "速度 (km/h)",
  elevation: "海拔 (m)",
  heartRate: "心率 (bpm)",
};

interface Props {
  journalEntries: JournalEntry[];
  activity: Activity;
  morningWeightKg?: number | null;
  onBack: () => void;
  onNavigate: (activity: Activity) => void;
  neighbours: Activity[];
  onShare?: (activity: Activity) => void;
  personalMaxHr: number;
}

const AXIS_OPTIONS: Array<{ value: AxisMode; label: string }> = [
  { value: "distance", label: "按距离" },
  { value: "time", label: "按时间" },
];

const DETAIL_METRIC_ICONS: Partial<Record<string, MetricIconName>> = {
  "运动时长": "duration",
  "平均配速": "pace",
  "平均速度": "pace",
  "百米配速": "pace",
  "平均心率": "heart_rate",
  "最高心率": "heart_rate",
  "消耗热量": "calories",
};

export default function ActivityDetailPage({
  journalEntries,
  activity,
  morningWeightKg,
  onBack,
  onNavigate,
  neighbours,
  onShare,
  personalMaxHr,
}: Props) {
  const { theme } = useTheme();
  const [detail, setDetail] = useState<DetailData | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "none" | "error">("loading");
  const [axisMode, setAxisMode] = useState<AxisMode>("distance");
  const [tab, setTab] = useState("概述");
  const [splitView, setSplitView] = useState("");
  const [step, setStep] = useState("全部");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showRawModal, setShowRawModal] = useState(false);
  const [copied, setCopied] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [menuOpen]);

  useEffect(() => {
    let alive = true;
    setDetail(null);
    setHoverIdx(null);
    setMenuOpen(false);
    setShowRawModal(false);
    setState("loading");

    setAxisMode("distance");
    setTab("概述");
    setSplitView("");
    setStep("全部");

    loadDetail(activity)
      .then((result) => {
        if (!alive) return;
        if (result) {
          setDetail(result);
          setState("ready");
        } else {
          setState("none");
        }
      })
      .catch(() => {
        if (!alive) return;
        setState("error");
      });

    return () => {
      alive = false;
    };
  }, [activity]);

  const profile = useMemo(() => detailProfile(activity.sport), [activity.sport]);
  const hasChartDistance = profile.outdoor && (detail?.samples.at(-1)?.distance ?? 0) >= 100;
  const effectiveAxisMode: AxisMode = hasChartDistance ? axisMode : "time";
  const charts = useMemo(
    () => detail ? buildActivityCharts(detail, effectiveAxisMode, theme, profile) : null,
    [detail, effectiveAxisMode, theme, profile],
  );
  const track = useMemo(() => profile.outdoor && detail ? toTrack(detail) : null, [profile, detail]);

  const hoveredSample = useMemo(() => {
    if (!detail || hoverIdx == null) return null;
    return detail.samples[hoverIdx] ?? null;
  }, [detail, hoverIdx]);

  const highlightPoint = useMemo(() => {
    if (!hoveredSample || (hoveredSample.lat === 0 && hoveredSample.lon === 0)) return null;
    return { lat: hoveredSample.lat, lon: hoveredSample.lon };
  }, [hoveredSample]);

  const liveOverlay = useMemo(() => {
    if (!hoveredSample) return undefined;
    const dist = hoveredSample.distance >= 50 ? `${(hoveredSample.distance / 1000).toFixed(2)} km` : null;
    const speed = hoveredSample.speed;
    const rate = profile.speed && speed != null ? `${(speed * 3.6).toFixed(1)} km/h`
      : speed && speed > 0.8 ? `${pace(Math.round(1000 / speed))}/km` : null;
    const hr = hoveredSample.heartRate != null ? `${Math.round(hoveredSample.heartRate)} bpm` : null;
    const alt = hoveredSample.altitude != null ? `${Math.round(hoveredSample.altitude)}m` : null;
    return [dist, rate, hr, alt].filter(Boolean).join(" · ");
  }, [hoveredSample, profile]);

  const handleAxisHover = (axisVal: number | null) => {
    if (!detail || axisVal == null) {
      setHoverIdx(null);
      return;
    }
    setHoverIdx(findNearestSampleIndex(detail.samples, effectiveAxisMode, axisVal));
  };

  const index = neighbours.findIndex((item) => item.id === activity.id);
  const newer = index > 0 ? neighbours[index - 1] : null;
  const older = index >= 0 && index < neighbours.length - 1 ? neighbours[index + 1] : null;

  const { tiles, stats, dynamics, extra, maxHr } = useMemo(
    () => detailMetrics(activity, detail, profile, morningWeightKg),
    [activity, detail, profile, morningWeightKg],
  );
  const effectMeta = useMemo(() => trainingEffectLabelInfo(activity.training_effect_label), [activity.training_effect_label]);
  const [lead, ...heroTiles] = tiles;
  const groups = splitGroups(profile, detail);
  const modes = Object.keys(groups);
  const splitMode = modes.includes(splitView) ? splitView : modes[0];
  const splits = groups[splitMode] ?? [];
  const stepLabels = [...new Set(detail?.workoutSplits?.map((row) => row.stepLabel ?? "分段"))];
  const filteredSplits = splitMode === "训练步骤" && step !== "全部"
    ? splits.filter((row) => "stepLabel" in row && (row.stepLabel ?? "分段") === step)
    : splits;
  const effectiveMaxHr = Math.max(personalMaxHr, Math.round(maxHr ?? 0));
  const zones = useMemo(
    () => (detail ? (detail.garminZones ?? computeHrZones(detail.samples, effectiveMaxHr)) : []),
    [detail, effectiveMaxHr],
  );
  const totalZoneSeconds = zones.reduce((total, zone) => total + zone.seconds, 0);

  const copyRaw = () => {
    void navigator.clipboard.writeText(JSON.stringify({ activity, metrics: detail?.metrics }, null, 2));
    setCopied(true);
    setMenuOpen(false);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const expectMapWhileLoading = state === "loading" && Boolean(activity.detail_file) && profile.outdoor;
  const showMapCard = Boolean(track) || expectMapWhileLoading;
  const hasAnyChart = charts && Object.values(charts).some(Boolean);
  const tabs = ["概述", "统计", ...(modes.length ? ["分段"] : []), ...(hasAnyChart ? ["图表"] : [])];
  const current = tabs.includes(tab) ? tab : "概述";
  const selectTab = (next: string) => {
    setTab(next);
    setHoverIdx(null);
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  const selectAxis = (mode: AxisMode) => {
    setHoverIdx(null);
    setAxisMode(mode);
  };
  const selectSplit = (mode: string) => {
    setSplitView(mode);
    setStep("全部");
  };
  const swipeEnabled = !menuOpen && !showRawModal;
  const swipe = useSwipe(swipeEnabled ? tabActions(tabs, current, selectTab) : undefined);

  return (
    <div className="page-stack activity-detail" {...swipe}>
      <header className="ios-subbar">
        <button type="button" className="ios-subbar__back" onClick={onBack}>
          <ChevronLeft size={20} />
          <span>返回</span>
        </button>

        <span className="ios-subbar__title">{activity.name}</span>

        <div className="ios-subbar__actions" ref={menuRef}>
          {onShare && (
            <button
              type="button"
              className="ios-subbar__icon"
              onClick={() => onShare(activity)}
              aria-label="分享本次运动海报"
              title="分享本次运动海报"
            >
              <Share2 size={17} />
            </button>
          )}
          <button
            type="button"
            className="ios-subbar__icon"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="更多操作"
            aria-expanded={menuOpen}
            title="更多操作"
          >
            <MoreHorizontal size={18} />
          </button>

          {menuOpen && (
            <div className="more-menu" role="menu">
              <button
                type="button"
                className="more-menu__item"
                disabled={!older}
                onClick={() => {
                  setMenuOpen(false);
                  if (older) onNavigate(older);
                }}
              >
                <ChevronLeft size={15} />
                <span>更早一条活动</span>
              </button>
              <button
                type="button"
                className="more-menu__item"
                disabled={!newer}
                onClick={() => {
                  setMenuOpen(false);
                  if (newer) onNavigate(newer);
                }}
              >
                <ChevronRight size={15} />
                <span>更新一条活动</span>
              </button>
              <div className="more-menu__divider" />
              <button
                type="button"
                className="more-menu__item"
                onClick={() => {
                  setMenuOpen(false);
                  setShowRawModal(true);
                }}
              >
                <Code2 size={15} />
                <span>查看原始 JSON</span>
              </button>
              <button type="button" className="more-menu__item" onClick={copyRaw}>
                {copied ? <Check size={15} /> : <Copy size={15} />}
                <span>{copied ? "已复制 JSON" : "复制原始 JSON"}</span>
              </button>
            </div>
          )}
        </div>
      </header>

      <div className="section-switch detail-tabs">
        <Segmented options={tabs.map((value) => ({ value, label: value }))} value={current} onChange={selectTab} />
      </div>
      <div className="detail-identity">
        <SportAvatar sport={activity.sport} size={42} />
        <div style={{ minWidth: 0 }}>
          <h1 className="detail-bar__title">{activity.name}</h1>
          <div className="detail-meta">
            <Pill tone={isRun(activity) ? "accent" : "neutral"}>{sportName(activity.sport, activity.sport_label)}</Pill>
            {effectMeta && <Pill tone={effectMeta.tone}>{effectMeta.text}</Pill>}
            {activity.workout_compliance_score != null && (
              <Pill tone={activity.workout_compliance_score >= 80 ? "ok" : "warn"}>
                课表执行 {Math.round(activity.workout_compliance_score)} 分
              </Pill>
            )}
            {fullDate(activity.date)}
            {activity.started_at ? ` · ${timeLabel(activity.started_at)}` : ""}
          </div>
        </div>
      </div>
      {current === "概述" && (
        <>
          <div className="bento">
            {showMapCard && (
              <section className="col-7 detail-track" aria-label="运动轨迹">
                {state === "loading" ? (
                  <div className="empty" style={{ minHeight: 340 }}>
                    <div className="loader" />
                    <span>正在加载轨迹…</span>
                  </div>
                ) : (
                  track && (
                    <TrackMap
                      track={track}
                      showSpeed={profile.speed}
                      height="clamp(340px, 48dvh, 480px)"
                      highlightPoint={highlightPoint}
                      overlayText={liveOverlay}
                    />
                  )
                )}
              </section>
            )}

            <Card className={showMapCard ? "col-5" : "col-12"}>
              <div className="detail-stat-box__label">{lead.label}</div>
              <div className="distance-head">
                {lead.value} {lead.unit && <small>{lead.unit}</small>}
              </div>
              <div className="detail-hero-metrics">
                {heroTiles.map((tile) => (
                  <div key={tile.label} className="detail-stat-box">
                    <span className="detail-stat-box__label icon-label">
                      {DETAIL_METRIC_ICONS[tile.label] && <MetricIcon name={DETAIL_METRIC_ICONS[tile.label]!} size={14} />}
                      {tile.label}
                    </span>
                    <span className="detail-stat-box__val">
                      {tile.value}
                      {tile.unit && <small className="detail-stat-box__unit">{tile.unit}</small>}
                    </span>
                    {tile.sub && <span className="detail-stat-box__sub">{tile.sub}</span>}
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {state === "error" && <p>详细记录暂不可用，当前展示活动摘要。</p>}
          <ActivityFeedbackCard key={activity.id} entries={journalEntries} activityId={activity.id} />
        </>
      )}
      {current === "图表" && charts && (
        <>
          {track && <TrackMap track={track} showSpeed={profile.speed} height={185} highlightPoint={highlightPoint} overlayText={liveOverlay} />}
          <Card
            title="运动过程曲线"
            swipe={swipeEnabled && hasChartDistance ? tabActions(AXIS_OPTIONS.map((option) => option.value), effectiveAxisMode, selectAxis) : undefined}
            subtitle={track ? "拖动曲线查看实时数据并同步轨迹点" : "拖动曲线查看实时数据"}
            actions={
              hasChartDistance ? <Segmented options={AXIS_OPTIONS} value={effectiveAxisMode} onChange={selectAxis} /> : <span className="detail-stat-box__label">按时间</span>
            }
          >
            <div className="detail-charts-stack">
              {(profile.hike ? ["elevation", "heartRate", "speed"] as const : ["pace", "speed", "heartRate", "elevation"] as const).map((key) => {
                const option = charts[key];
                if (!option) return null;
                return (
                  <div className="detail-chart-item" key={key}>
                    <div className="detail-chart-label">{CHART_LABELS[key]}</div>
                    <Chart option={option} height={185} group="activity-sync" onHoverAxisValue={handleAxisHover} />
                  </div>
                );
              })}
              {(charts.cadence || charts.power) && (
                <div className="bento">
                  {charts.cadence && (
                    <div className={charts.power ? "col-6" : "col-12"}>
                      <div className="detail-chart-label">步频 (spm)</div>
                      <Chart option={charts.cadence} height={150} group="activity-sync" onHoverAxisValue={handleAxisHover} />
                    </div>
                  )}
                  {charts.power && (
                    <div className={charts.cadence ? "col-6" : "col-12"}>
                      <div className="detail-chart-label">功率 (W)</div>
                      <Chart option={charts.power} height={150} group="activity-sync" onHoverAxisValue={handleAxisHover} />
                    </div>
                  )}
                </div>
              )}
            </div>
          </Card>
        </>
      )}

      {current === "分段" && (
        <Card
          title="分段"
          swipe={swipeEnabled && modes.length > 1 ? tabActions(modes, splitMode, selectSplit) : undefined}
          actions={
            modes.length > 1 ? (
              <Segmented
                options={modes.map((value) => ({ value, label: value }))}
                value={splitMode}
                onChange={selectSplit}
              />
            ) : undefined
          }
        >
          {splitMode === "训练步骤" && stepLabels.length > 1 && (
            <div className="chip-strip">
              {["全部", ...stepLabels].map((label) => (
                <button key={label} aria-pressed={step === label} onClick={() => setStep(label)}>
                  {label}
                </button>
              ))}
            </div>
          )}
          <div className="lap-grid">
            <strong>
              <span>{splitMode}</span>
              <span>距离</span>
              <span>用时</span>
              <span>{profile.bike ? "km/h" : profile.swim ? "/100m" : "配速"}</span>
              <span>心率</span>
            </strong>
            {filteredSplits.map((row) => (
              <div key={row.index}>
                <span>
                  {row.index} {"stepLabel" in row && row.stepLabel}
                </span>
                <span>{splitDistance(row.distance, profile)}</span>
                <span>{durationClock(Math.round(row.duration))}</span>
                <span>{splitRate(row, profile)}</span>
                <span>{num(row.avgHeartRate)}</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {current === "统计" && (
        <>
          <Card title="运动数据">
            <dl className="kv-grid">
              {stats.map((item) => (
                <div key={item.label} className="kv-item">
                  <dt>{item.label}</dt>
                  <dd>
                    {item.value} {item.unit}
                  </dd>
                </div>
              ))}
            </dl>
          </Card>
          {dynamics.length > 0 && (
            <Card title="跑步动态与经济性" subtitle="触地时间、步幅、垂直振幅比、等坡配速与机械做功">
              <dl className="kv-grid">
                {dynamics.map((item) => (
                  <div key={item.label} className="kv-item">
                    <dt>{item.label}</dt>
                    <dd>
                      {item.value} {item.unit}
                      {item.sub && <small style={{ display: "block", fontSize: 11, color: "var(--muted)", fontWeight: 400 }}>{item.sub}</small>}
                    </dd>
                  </div>
                ))}
              </dl>
            </Card>
          )}
          {totalZoneSeconds > 0 && !profile.breath && (
            <Card
              title="心率区间 · Z1–Z5"
              subtitle={detail?.garminZones ? "佳明记录 · 按本次活动区间统计" : `按个人最大心率 ${effectiveMaxHr} bpm 划分`}
            >
              <div className="zones-stack">
                {zones.map((z) => {
                  const pct = Math.round((z.seconds / totalZoneSeconds) * 100);
                  const color = HR_ZONE_COLORS[z.zone - 1] ?? "var(--muted)";
                  return (
                    <div key={z.zone} className="zone-row">
                      <div className="zone-row__head">
                        <span style={{ fontWeight: 600, color: z.seconds > 0 ? "var(--ink)" : "var(--muted)" }}>
                          <span
                            style={{
                              display: "inline-block",
                              width: 7,
                              height: 7,
                              borderRadius: "50%",
                              background: color,
                              opacity: z.seconds > 0 ? 1 : 0.35,
                              marginRight: 7,
                            }}
                          />
                          {z.label}
                          <span style={{ fontWeight: 400, color: "var(--muted)", marginLeft: 6, fontSize: 11.5 }}>
                            {z.zone === 0 ? `≤${z.max}` : z.zone === 6 ? `≥${z.min}` : `${z.min}–${z.max}`} bpm
                          </span>
                        </span>
                        <span style={{ fontWeight: 600, color: z.seconds > 0 ? "var(--ink)" : "var(--muted)" }}>
                          {durationClock(Math.round(z.seconds))}{" "}
                          <span style={{ color: "var(--muted)", fontWeight: 400 }}>({pct}%)</span>
                        </span>
                      </div>
                      <div className="zone-row__track">
                        {z.seconds > 0 && (
                          <div className="zone-row__fill" style={{ width: `${Math.max(3, pct)}%`, background: color }} />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          {/* 有效扩展参数 */}
          {extra.length > 0 && (
            <Card title="更多数据">
              <dl className="kv-grid">
                {extra.map((item) => (
                  <div key={item.label} className="kv-item">
                    <dt>{item.label}</dt>
                    <dd>{item.value} {item.unit}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          )}
        </>
      )}
      {(older || newer) && (
        <nav className="detail-pager" aria-label="切换相邻活动">
          <button
            type="button"
            className="detail-pager__btn"
            disabled={!older}
            onClick={() => older && onNavigate(older)}
          >
            <ChevronLeft size={16} />
            <span className="detail-pager__text">
              <small>上一次</small>
              <strong>{older ? older.name : "已是更早"}</strong>
            </span>
          </button>
          <button
            type="button"
            className="detail-pager__btn detail-pager__btn--next"
            disabled={!newer}
            onClick={() => newer && onNavigate(newer)}
          >
            <span className="detail-pager__text">
              <small>下一次</small>
              <strong>{newer ? newer.name : "已是最新"}</strong>
            </span>
            <ChevronRight size={16} />
          </button>
        </nav>
      )}
      {/* 原始 JSON 弹窗 */}
      {showRawModal && (
        <div
          className="sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="原始活动数据"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowRawModal(false);
          }}
        >
          <div className="settings-sheet settings-sheet--wide" onClick={(e) => e.stopPropagation()}>
            <div className="settings-sheet__handle" aria-hidden="true" />
            <header className="settings-sheet__head">
              <div>
                <h2 style={{ fontSize: 16 }}>原始数据 (JSON)</h2>
                <p style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{activity.name}</p>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="btn" onClick={copyRaw}>
                  {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "已复制" : "复制"}
                </button>
                <button type="button" className="icon-btn" onClick={() => setShowRawModal(false)} aria-label="关闭">
                  <X size={16} />
                </button>
              </div>
            </header>
            <pre className="code-pre" style={{ maxHeight: "55dvh" }}>
              {JSON.stringify({ activity, metrics: detail?.metrics }, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
