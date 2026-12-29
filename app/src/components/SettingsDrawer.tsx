import { useEffect } from "react";
import { ChevronRight, Database, HeartPulse, Minus, Moon, Plus, RefreshCw, Sun, X } from "../icons";
import { useTheme } from "../lib/theme";
import { BrandLogo } from "./BrandLogo";

interface SyncNotice {
  tone: "ok" | "warn" | "error";
  text: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  dataSource: "network" | "cache";
  syncedText: string;
  latestDate: string;
  activityCount: number;
  dailyCount: number;
  refreshing: boolean;
  syncNotice: SyncNotice | null;
  onSyncNow: () => void;
  onOpenCheckups: () => void;
  onOpenData: () => void;
  maxHr: number;
  onChangeMaxHr: (next: number) => void;
}

export function SettingsDrawer({
  open,
  onClose,
  dataSource,
  syncedText,
  latestDate,
  activityCount,
  dailyCount,
  refreshing,
  syncNotice,
  onSyncNow,
  onOpenCheckups,
  onOpenData,
  maxHr,
  onChangeMaxHr,
}: Props) {
  const { theme, setTheme } = useTheme();

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="设置与数据"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="settings-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="settings-sheet__handle" aria-hidden="true" />
        <header className="settings-sheet__head">
          <div className="settings-sheet__brand">
            <BrandLogo size={36} />
            <div>
              <h2>My Health</h2>
              <p>
                <span className={dataSource === "cache" ? "sync-dot sync-dot--cache" : "sync-dot"} />
                {dataSource === "cache"
                  ? `离线缓存 · ${syncedText || latestDate}`
                  : syncedText
                    ? `上次同步 ${syncedText}`
                    : `已更新至 ${latestDate}`}
              </p>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭设置">
            <X size={16} />
          </button>
        </header>

        <div className="settings-group">
          <div className="settings-row">
            <div className="settings-row__info">
              <span className="settings-row__icon">
                {theme === "dark" ? <Moon size={16} /> : <Sun size={16} />}
              </span>
              <div>
                <div className="settings-row__title">外观显示</div>
                <div className="settings-row__sub">{theme === "dark" ? "深色仪表盘" : "极简浅色"}</div>
              </div>
            </div>
            <div className="segmented" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={theme === "dark"}
                className={theme === "dark" ? "is-active" : ""}
                onClick={() => setTheme("dark")}
              >
                深色
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={theme === "light"}
                className={theme === "light" ? "is-active" : ""}
                onClick={() => setTheme("light")}
              >
                浅色
              </button>
            </div>
          </div>

          <div className="settings-row">
            <div className="settings-row__info">
              <span className="settings-row__icon">
                <HeartPulse size={16} />
              </span>
              <div>
                <div className="settings-row__title">个人最大心率</div>
                <div className="settings-row__sub">计算 Z1–Z5 心率区间</div>
              </div>
            </div>
            <div className="stepper">
              <button
                type="button"
                className="stepper__btn"
                onClick={() => onChangeMaxHr(Math.max(150, maxHr - 1))}
                aria-label="降低最大心率"
              >
                <Minus size={14} />
              </button>
              <span className="stepper__val tnum">{maxHr}</span>
              <button
                type="button"
                className="stepper__btn"
                onClick={() => onChangeMaxHr(Math.min(220, maxHr + 1))}
                aria-label="提高最大心率"
              >
                <Plus size={14} />
              </button>
            </div>
          </div>
        </div>

        <div className="settings-group">
          <button
            type="button"
            className="settings-row settings-row--btn"
            onClick={onSyncNow}
            disabled={refreshing}
          >
            <div className="settings-row__info">
              <span className="settings-row__icon">
                <RefreshCw size={16} className={refreshing ? "spin" : ""} />
              </span>
              <div className="settings-row__text">
                <div className="settings-row__title">{refreshing ? "正在同步数据…" : "立即同步"}</div>
                <div className="settings-row__sub">
                  {refreshing
                    ? "正在同步数据…"
                    : syncedText
                      ? `上次同步：${syncedText}`
                      : `数据更新至 ${latestDate}`}
                </div>
                {!refreshing && syncNotice && (
                  <div className={`settings-row__status settings-row__status--${syncNotice.tone}`}>
                    {syncNotice.text}
                  </div>
                )}
              </div>
            </div>
            <span className={`settings-row__badge ${refreshing ? "is-loading" : ""}`}>
              {refreshing ? "同步中" : "同步"}
            </span>
          </button>

          <button
            type="button"
            className="settings-row settings-row--btn"
            onClick={onOpenCheckups}
          >
            <div className="settings-row__info">
              <span className="settings-row__icon">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
                  <rect x="9" y="3" width="6" height="4" rx="1" />
                  <path d="M9 12h6" />
                  <path d="M9 16h4" />
                </svg>
              </span>
              <div>
                <div className="settings-row__title">体检报告</div>
                <div className="settings-row__sub">历年体检记录、异常追踪与跨年对比</div>
              </div>
            </div>
            <ChevronRight size={15} style={{ color: "var(--muted)" }} />
          </button>

          <button
            type="button"
            className="settings-row settings-row--btn"
            onClick={onOpenData}
          >
            <div className="settings-row__info">
              <span className="settings-row__icon">
                <Database size={16} />
              </span>
              <div>
                <div className="settings-row__title">原始数据与导出</div>
                <div className="settings-row__sub">
                  本地归档 · {activityCount} 次运动 · {dailyCount} 天体征
                </div>
              </div>
            </div>
            <ChevronRight size={15} style={{ color: "var(--muted)" }} />
          </button>
        </div>
      </div>
    </div>
  );
}
