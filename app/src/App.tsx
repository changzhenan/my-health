import { storageKey, demoMode } from "./transport";
import { resolveJournalEntries } from "./lib/journal";
import { useCallback, useEffect, useMemo, lazy, Suspense, useState, Component, type ReactNode } from "react";
import { ChevronLeft, Share2, SlidersHorizontal } from "./icons";
import type { DashboardData, PageKey, RangeKey } from "./types";
import { fetchSyncStatus, loadDashboardWithCache, loadInstantCache, triggerLatestSync } from "./data";
import { computeDateWindow, formatLocalDate, earliestDateOf, inDateWindow, latestDateOf } from "./lib/stats";
import { TimeRangeBar, type PeriodRangeControls } from "./components/TimeRangeBar";
import { tabActions, useSwipe } from "./lib/swipe";
import { syncResultNotice } from "./lib/sync-notice";
import { primaryViews, useNavigation } from "./lib/navigation";
import { BrandLogo } from "./components/BrandLogo";
import { DashboardSkeleton } from "./components/ui";
import { SettingsDrawer } from "./components/SettingsDrawer";
import { buildMorningWeightLookup } from "./lib/body";
import { ActivitiesTabIcon, SummaryTabIcon, TrainingTabIcon } from "./components/TabIcons";
import Overview from "./pages/Overview";
const Training = lazy(() => import("./pages/Training"));
const Recovery = lazy(() => import("./pages/Recovery"));
const Activities = lazy(() => import("./pages/Activities"));
const ActivityDetailPage = lazy(() => import("./pages/ActivityDetail"));
const MapDiary = lazy(() => import("./pages/MapDiary"));
const DataExplorer = lazy(() => import("./pages/DataExplorer"));
const Checkups = lazy(() => import("./pages/Checkups"));
const BodyComposition = lazy(() => import("./pages/BodyComposition"));
const Energy = lazy(() => import("./pages/Energy"));
const RunningRecords = lazy(() => import("./pages/RunningRecords"));
const ENABLE_SHARE_FEATURE = false;
const ShareSheet = lazy(() => import("./components/ShareSheet").then((m) => ({ default: m.ShareSheet })));

// A previously unopened route may not be cached when the PWA is offline.
class PageBoundary extends Component<{ children: ReactNode; route: string }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidUpdate(previous: { route: string }) {
    if (this.state.failed && previous.route !== this.props.route) this.setState({ failed: false });
  }
  render() {
    return this.state.failed ? (
      <div className="empty" role="alert">
        页面暂时不可用，请检查网络连接
        <button className="btn" onClick={() => window.location.reload()}>
          重新加载
        </button>
        <button className="btn" onClick={() => window.history.back()}>
          返回
        </button>
      </div>
    ) : (
      this.props.children
    );
  }
}

type Period = { range: RangeKey; offset: number; start?: string; end?: string };

const PRIMARY_TABS: Array<{
  key: PageKey;
  label: string;
  Icon: typeof SummaryTabIcon;
}> = [
  { key: "overview", label: "概览", Icon: SummaryTabIcon },
  { key: "training", label: "训练", Icon: TrainingTabIcon },
  { key: "activities", label: "活动", Icon: ActivitiesTabIcon },
];

const MAX_HR_KEY = storageKey("max-hr");
const LAST_GARMIN_SYNC_KEY = storageKey("sync");

function loadSavedMaxHr(): number {
  try {
    const raw = window.sessionStorage.getItem(MAX_HR_KEY);
    const parsed = raw ? Number(raw) : NaN;
    if (Number.isFinite(parsed) && parsed >= 150 && parsed <= 220) return Math.round(parsed);
  } catch {
    // ignore storage errors
  }
  return 190;
}

function loadSavedGarminSync(): number | null {
  try {
    const raw = window.sessionStorage.getItem(LAST_GARMIN_SYNC_KEY);
    if (!raw) return null;
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function saveGarminSyncIso(iso: string): void {
  try {
    window.sessionStorage.setItem(LAST_GARMIN_SYNC_KEY, iso);
  } catch {
    // ignore storage errors
  }
}

function formatSyncClock(epoch: number | null): string {
  if (!epoch) return "";
  const d = new Date(epoch);
  const now = new Date();
  const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  if (sameDay) return `今天 ${hh}:${min}`;
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${mm}/${dd} ${hh}:${min}`;
}

function App() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [dataSource, setDataSource] = useState<"network" | "cache">("network");
  const [syncedAt, setSyncedAt] = useState<number | null>(null);
  const [garminSyncedAt, setGarminSyncedAt] = useState<number | null>(loadSavedGarminSync);
  const [syncNotice, setSyncNotice] = useState<{ tone: "ok" | "warn" | "error"; text: string } | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [focusSection, setFocusSection] = useState<string | null>(null);
  const { route, navigate, selectView, back, openActivity, overlay } = useNavigation();
  const navigateTo = useCallback(
    (nextPage: PageKey, section?: string) => {
      setFocusSection(section ?? null);
      navigate(nextPage);
    },
    [navigate],
  );
  const { tab, page, detail: detailId } = route;
  const [today, setToday] = useState(() => formatLocalDate(new Date()));
  useEffect(() => {
    const syncDay = () => setToday(formatLocalDate(new Date()));
    const timer = window.setInterval(syncDay, 60000);
    document.addEventListener("visibilitychange", syncDay);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", syncDay);
    };
  }, []);
  const settingsOpen = route.overlay === "settings";
  const [periods, setPeriods] = useState<Partial<Record<PageKey, Period>>>({});
  const periodKey = page === "data" || page === "checkups" ? tab : page;
  const {
    range,
    offset: periodOffset,
    start: customStart,
    end: customEnd,
  } = periods[periodKey] ?? {
    range: periodKey === "training" || periodKey === "energy" ? "week" : "month",
    offset: 0,
  };
  const selectPeriod = useCallback(
    (period: Period, key = page) => setPeriods((prev) => ({ ...prev, [key]: period })),
    [page],
  );
  const [maxHr, setMaxHrState] = useState<number>(loadSavedMaxHr);

  const updateMaxHr = useCallback((next: number) => {
    const clamped = Math.max(150, Math.min(220, Math.round(next)));
    setMaxHrState(clamped);
    try {
      window.sessionStorage.setItem(MAX_HR_KEY, String(clamped));
    } catch {
      // ignore storage errors
    }
  }, []);

  const refresh = useCallback(async (isInitial = false) => {
    if (isInitial) {
      const instant = await loadInstantCache();
      if (instant) {
        setData(instant.data);
        setDataSource("cache");
        setSyncedAt(instant.syncedAt);
        setLoading(false);
        setRefreshing(true);
      } else {
        setLoading(true);
      }
    } else {
      setRefreshing(true);
    }
    setError("");
    try {
      const result = await loadDashboardWithCache();
      setData(result.data);
      setDataSource(result.source);
      setSyncedAt(result.syncedAt);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "数据读取失败");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const loadServerSyncStatus = useCallback(async () => {
    const status = await fetchSyncStatus();
    if (status?.syncedAt) {
      const parsed = Date.parse(status.syncedAt);
      if (Number.isFinite(parsed)) {
        setGarminSyncedAt(parsed);
        saveGarminSyncIso(status.syncedAt);
      }
    }
  }, []);

  const syncNow = useCallback(async () => {
    setRefreshing(true);
    setSyncNotice(null);
    try {
      const result = await triggerLatestSync();
      if (result.syncedAt) {
        const parsed = Date.parse(result.syncedAt);
        if (Number.isFinite(parsed)) {
          setGarminSyncedAt(parsed);
          saveGarminSyncIso(result.syncedAt);
        }
      }

      if (result.status === "ok" || result.status === "weight_only") {
        const fresh = await loadDashboardWithCache();
        setData(fresh.data);
        setDataSource(fresh.source);
        setSyncedAt(fresh.syncedAt);
        setSyncNotice(syncResultNotice(result));
      } else if (result.status === "cooldown") {
        const fresh = await loadDashboardWithCache();
        setData(fresh.data);
        setDataSource(fresh.source);
        setSyncedAt(fresh.syncedAt);
        const waitSec = result.retryAfterSeconds ?? 60;
        setSyncNotice({ tone: "warn", text: `刚同步过，请 ${waitSec} 秒后再试` });
      } else if (result.status === "in_progress") {
        setSyncNotice({ tone: "warn", text: "后台正在同步中，请稍候" });
      } else {
        setSyncNotice({
          tone: "error",
          text: result.error ? `同步失败：${result.error}` : "同步失败，请稍后重试",
        });
      }
    } catch (reason) {
      const message =
        reason instanceof DOMException && reason.name === "AbortError"
          ? "同步请求超时，请稍后再试"
          : reason instanceof Error
            ? reason.message
            : "无法连接本地同步服务";
      setSyncNotice({ tone: "error", text: `同步失败：${message}` });
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refresh(true);
    void loadServerSyncStatus();
  }, [refresh, loadServerSyncStatus]);

  useEffect(() => {
    if (settingsOpen) {
      void loadServerSyncStatus();
    }
  }, [settingsOpen, loadServerSyncStatus]);

  const allDays = useMemo(() => data?.daily.items ?? [], [data]);
  const allActivities = useMemo(() => data?.activities.items ?? [], [data]);
  const latestDate = useMemo(() => latestDateOf(allDays, allActivities), [allDays, allActivities]);
  const earliestDate = useMemo(() => earliestDateOf(allDays, allActivities), [allDays, allActivities]);

  const anchor = periodKey === "training" || periodKey === "energy" ? today : latestDate;
  const dateWindow = useMemo(
    () => computeDateWindow(range, anchor, earliestDate, periodOffset, customStart, customEnd, periodKey === "training" ? data?.journal?.items : undefined),
    [range, anchor, earliestDate, periodOffset, customStart, customEnd, periodKey, data?.journal],
  );

  const rangeControls = useMemo<PeriodRangeControls>(
    () => ({
      dateWindow,
      minDate: earliestDate,
      maxDate: anchor,
      onSelectRange: (nextRange, offset = 0) => selectPeriod({ range: nextRange, offset }),
      onShiftPeriod: (delta) => selectPeriod({ range, offset: Math.min(0, periodOffset + delta) }),
      onCustomChange: (start, end) => selectPeriod({ range: "custom", start, end, offset: 0 }),
    }),
    [dateWindow, earliestDate, anchor, selectPeriod, range, periodOffset],
  );

  const days = useMemo(() => inDateWindow(allDays, dateWindow.start, dateWindow.end), [allDays, dateWindow]);
  const activities = useMemo(() => inDateWindow(allActivities, dateWindow.start, dateWindow.end), [allActivities, dateWindow]);

  const prevDays = useMemo(
    () => (dateWindow.prevStart && dateWindow.prevEnd ? inDateWindow(allDays, dateWindow.prevStart, dateWindow.prevEnd) : []),
    [allDays, dateWindow],
  );
  const prevActivities = useMemo(
    () =>
      dateWindow.prevStart && dateWindow.prevEnd ? inDateWindow(allActivities, dateWindow.prevStart, dateWindow.prevEnd) : [],
    [allActivities, dateWindow],
  );

  const detailActivity = detailId ? (allActivities.find((item) => item.id === detailId) ?? null) : null;
  const weightLookup = useMemo(
    () => buildMorningWeightLookup(data?.bodyComposition.items ?? []),
    [data?.bodyComposition.items],
  );
  const detailMorningWeightKg = detailActivity ? weightLookup(detailActivity.date) : null;
  const isSecondaryView = Boolean(detailId) || page !== tab;
  const trainingView = route.view === "analysis" ? "analysis" : "week";
  const activityView = route.view === "list" ? "list" : "calendar";
  const currentView = tab === "training" ? trainingView : tab === "activities" ? activityView : "overview";
  const swipe = useSwipe(!isSecondaryView && !route.overlay ? tabActions(primaryViews, currentView, selectView) : undefined);
  const neighbours = useMemo(() => {
    if (!route.sequence) return allActivities;
    const lookup = new Map(allActivities.map((item) => [item.id, item]));
    return route.sequence.flatMap((id) => lookup.get(id) ?? []);
  }, [route.sequence, allActivities]);
  const showTrainingReportBtn = !detailActivity && page === "training";

  const pageMeta: Record<PageKey, { title: string; subtitle: string; showRange: boolean }> = {
    overview: {
      title: "概览",
      subtitle: `更新至 ${latestDate}`,
      showRange: false,
    },
    training: {
      title: "训练",
      subtitle: "准备度、周计划与长期趋势",
      showRange: false,
    },
    recovery: {
      title: "恢复与体征",
      subtitle: "最近一晚与长期恢复",
      showRange: false,
    },
    activities: {
      title: "活动",
      subtitle: `共 ${allActivities.length} 次历史记录`,
      showRange: false,
    },
    body: {
      title: "体成分",
      subtitle: "最近一次与晨间趋势",
      showRange: false,
    },
    energy: {
      title: "热量消耗",
      subtitle: "今日构成与消耗趋势",
      showRange: false,
    },
    "map-diary": { title: "地图日记", subtitle: "", showRange: false },
    "running-records": { title: "个人跑步记录", subtitle: "", showRange: false },
    data: {
      title: "原始数据",
      subtitle: "本地归档与导出",
      showRange: false,
    },
    checkups: {
      title: "体检报告",
      subtitle: "历年体检记录与跨年对比",
      showRange: false,
    },
  };

  if (loading) {
    return <DashboardSkeleton />;
  }

  if (error || !data) {
    return (
      <main className="error-screen">
        <h2>数据暂时无法加载</h2>
        <p>{error}</p>
        <button type="button" className="btn btn--primary" onClick={() => void refresh(true)}>
          重新加载
        </button>
      </main>
    );
  }

  const meta = pageMeta[page];

  const headerActionButtons = (
    <>
      {ENABLE_SHARE_FEATURE && showTrainingReportBtn && (
        <button type="button" className="report-pill-btn" onClick={() => overlay("share")} aria-label="生成阶段运动战报">
          <Share2 size={13} />
          <span>战报</span>
        </button>
      )}
      <button
        type="button"
        className="icon-btn icon-btn--profile"
        onClick={() => overlay("settings")}
        title="设置与数据"
        aria-label="打开设置"
      >
        <SlidersHorizontal size={16} />
      </button>
    </>
  );

  return (
    <div {...swipe} className={`shell ${isSecondaryView ? "shell--detail" : ""}`}>
      {/* Desktop Top Navigation Bar */}
      <header className="topbar">
        <div className="topbar__row">
          <a
            className="brand"
            href="#overview"
            onClick={(event) => {
              event.preventDefault();
              navigate("overview");
            }}
          >
            <BrandLogo size={26} className="brand__rings" />
            <span>My Health</span>
          </a>

          <nav className="nav" aria-label="主导航">
            {PRIMARY_TABS.map((item) => {
              const active = tab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  className={active ? "nav__item is-active" : "nav__item"}
                  onClick={() => navigate(item.key)}
                >
                  <item.Icon active={active} size={15} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="topbar__right">{!isSecondaryView && headerActionButtons}</div>
        </div>
      </header>

      {!detailId && page !== tab && (
        <header className="ios-subbar">
          <button className="ios-subbar__back" onClick={back}>
            <ChevronLeft size={20} />
            返回
          </button>
          <span className="ios-subbar__title">{meta.title}</span>
        </header>
      )}
      {!detailId && (page === tab || meta.showRange) && (
        <TimeRangeBar
          title={page === tab ? meta.title : ""}
          subtitle={page === tab ? meta.subtitle : undefined}
          dateWindow={dateWindow}
          minDate={earliestDate}
          maxDate={anchor}
          showRangeControls={meta.showRange}
          headerActions={page === tab ? headerActionButtons : undefined}
          onSelectRange={rangeControls.onSelectRange}
          onShiftPeriod={rangeControls.onShiftPeriod}
          onCustomChange={rangeControls.onCustomChange}
        />
      )}
      <PageBoundary route={page + (detailId ?? "")}>
        <main className={`page ${isSecondaryView ? "page--detail" : ""}`}>
          <div hidden={isSecondaryView}>
            <Suspense
              fallback={
                <div className="empty" role="status">
                  加载中…
                </div>
              }
            >
              <div key={tab} className="page-transition page-stack">
                {demoMode && <div className="demo-label">演示模式 · 合成数据 · 请勿输入个人信息</div>}
                {tab === "overview" ? (
                  <Overview
                    today={today}
                    data={data}
                    latestDate={latestDate}
                    onOpenActivity={openActivity}
                    onNavigate={navigateTo}
                    onOpenAnalysis={() => selectView("analysis")}
                    onOpenPlan={() => {
                      selectPeriod({ range: "week", offset: 0 }, "training");
                      navigate("training");
                    }}
                  />
                ) : tab === "training" ? (
                  <Training
                    view={trainingView}
                    onChangeView={selectView}
                    canShiftBack={dateWindow.start > earliestDate || !!data.journal?.items.some((entry) => entry.date < dateWindow.start)}
                    today={today}
                    journal={data.journal}
                    allDays={allDays}
                    allActivities={allActivities}
                    dateWindow={dateWindow}
                    activities={activities}
                    prevActivities={prevActivities}
                    onOpenActivity={openActivity}
                    onShiftWeek={(delta) =>
                      selectPeriod({ range: "week", offset: dateWindow.offset + delta }, "training")
                    }
                    onResetWeek={() => selectPeriod({ range: "week", offset: 0 }, "training")}
                  />
                ) : (
                  <Activities
                    view={activityView}
                    onChangeView={selectView}
                    today={today}
                    allActivities={allActivities}
                    onOpenActivity={openActivity}
                    onOpenDiary={() => navigate("map-diary")}
                    onOpenRecords={() => navigate("running-records")}
                  />
                )}
              </div>
            </Suspense>
          </div>
          {page === "map-diary" && (
            <div hidden={!!detailId}>
              <Suspense
                fallback={
                  <div className="empty" role="status">
                    加载中…
                  </div>
                }
              >
                <MapDiary activities={allActivities} onOpenActivity={openActivity} />
              </Suspense>
            </div>
          )}
          <Suspense
            fallback={
              <div className="empty" role="status">
                加载中…
              </div>
            }
          >
            {detailActivity ? (
              <ActivityDetailPage
                key={detailActivity.id}
                activity={detailActivity}
                morningWeightKg={detailMorningWeightKg}
                journalEntries={resolveJournalEntries(data.journal?.items ?? [], allActivities, today)}
                onBack={back}
                onNavigate={openActivity}
                neighbours={neighbours}
                onShare={ENABLE_SHARE_FEATURE ? () => overlay("share") : undefined}
                personalMaxHr={maxHr}
              />
            ) : detailId ? (
              <button className="btn" onClick={back}>
                活动不存在，返回
              </button>
            ) : page === "body" ? (
              <BodyComposition data={data.bodyComposition} rangeControls={rangeControls} />
            ) : page === "recovery" ? (
              <Recovery
                allDays={allDays}
                days={days}
                prevDays={prevDays}
                rangeControls={rangeControls}
                focusSection={focusSection}
                onFocused={() => setFocusSection(null)}
              />
            ) : page === "energy" ? (
              <Energy
                allDays={allDays}
                allActivities={allActivities}
                today={today}
                rangeControls={rangeControls}
              />
            ) : page === "data" ? (
              <DataExplorer data={data} />
            ) : page === "checkups" ? (
              <Checkups />
            ) : page === "running-records" ? (
              <RunningRecords records={data.runningRecords} activities={allActivities} onOpenActivity={openActivity} />
            ) : null}
          </Suspense>
        </main>
      </PageBoundary>

      {/* Mobile Bottom Tab Bar — hidden on secondary detail pages */}
      {!isSecondaryView && (
        <nav className="mobile-nav" aria-label="移动端主导航">
          {PRIMARY_TABS.map((item) => {
            const active = page === item.key;
            return (
              <button
                key={item.key}
                type="button"
                className={active ? "mobile-nav__item is-active" : "mobile-nav__item"}
                onClick={() => navigate(item.key)}
              >
                <item.Icon active={active} size={22} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      <SettingsDrawer
        open={settingsOpen}
        onClose={back}
        dataSource={dataSource}
        syncedText={formatSyncClock(garminSyncedAt ?? syncedAt)}
        latestDate={latestDate}
        activityCount={data.activities.count}
        dailyCount={data.daily.count}
        refreshing={refreshing}
        syncNotice={syncNotice}
        onSyncNow={() => void syncNow()}
        onOpenCheckups={() => navigate("checkups")}
        onOpenData={() => navigate("data")}
        maxHr={maxHr}
        onChangeMaxHr={updateMaxHr}
      />

      {ENABLE_SHARE_FEATURE && route.overlay === "share" && (
        <PageBoundary route="share">
          <Suspense fallback={null}>
            <ShareSheet
              target={detailActivity ? { kind: "activity", activity: detailActivity } : { kind: "period" }}
              onClose={back}
              allActivities={allActivities}
              allDays={allDays}
              today={today}
              windowStart={dateWindow.start}
              windowEnd={dateWindow.end}
            />
          </Suspense>
        </PageBoundary>
      )}
    </div>
  );
}

export default App;
