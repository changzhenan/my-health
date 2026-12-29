import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { Copy, Download, Loader2, Plus, X } from "../icons";
import type { Activity, DailyRecord } from "../types";
import { loadDetail, type ActivityDetail } from "../lib/fit";
import { fetchViewportTiles, type LoadedTile } from "../lib/map-tiles";
import { daysBetween } from "../lib/stats";
import {
  PERIOD_OPTIONS,
  buildActivityModel,
  buildPeriodModel,
  resolvePeriod,
  type PeriodKind,
  type ShareModel,
} from "../lib/share-data";
import {
  POSTER_STYLES,
  POSTER_WIDTH,
  drawPoster,
  getPosterHeight,
  getPosterMapViewport,
  posterFileName,
  shareCaption,
  type PosterAspect,
  type PosterStyle,
  type StickerInk,
} from "../lib/share-render";

export type ShareTarget = { kind: "activity"; activity: Activity } | { kind: "period" };

interface Props {
  target: ShareTarget;
  onClose: () => void;
  allActivities: Activity[];
  allDays: DailyRecord[];
  today: string;
  windowStart: string;
  windowEnd: string;
}

export function ShareSheet({ target, onClose, allActivities, allDays, today, windowStart, windowEnd }: Props) {
  const [style, setStyle] = useState<PosterStyle>("editorial");
  const [aspect, setAspect] = useState<PosterAspect>("3:4");
  const [stickerInk, setStickerInk] = useState<StickerInk>("light");
  const [showMapBg, setShowMapBg] = useState(false);
  const [customNote, setCustomNote] = useState("");
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);

  const [periodKind, setPeriodKind] = useState<PeriodKind>("window");
  const [customStart, setCustomStart] = useState(windowStart);
  const [customEnd, setCustomEnd] = useState(windowEnd);
  const [detail, setDetail] = useState<ActivityDetail | null>(null);
  const [detailState, setDetailState] = useState<"idle" | "loading" | "ready" | "none">(
    target.kind === "activity" ? "loading" : "idle",
  );
  const [mapTiles, setMapTiles] = useState<LoadedTile[]>([]);
  const [mapLoading, setMapLoading] = useState(false);
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimer = useRef<number | null>(null);

  const windowSpan = useMemo(() => daysBetween(windowStart, windowEnd), [windowStart, windowEnd]);
  const styleMeta = useMemo(
    () => POSTER_STYLES.find((s) => s.key === style) ?? POSTER_STYLES[0],
    [style],
  );

  const flash = (message: string) => {
    setToast(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 2200);
  };

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
      if (photoUrl) URL.revokeObjectURL(photoUrl);
    };
  }, [photoUrl]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  useEffect(() => {
    if (target.kind !== "activity") return undefined;
    let alive = true;
    setDetail(null);
    setDetailState("loading");
    loadDetail(target.activity)
      .then((result) => {
        if (!alive) return;
        if (result) {
          setDetail(result);
          setDetailState("ready");
        } else {
          setDetailState("none");
        }
      })
      .catch(() => {
        if (alive) setDetailState("none");
      });
    return () => {
      alive = false;
    };
  }, [target]);

  const model = useMemo<ShareModel | null>(() => {
    if (target.kind === "activity") return buildActivityModel(target.activity, detail, allActivities);
    const range = resolvePeriod(periodKind, { today, windowStart, windowEnd, customStart, customEnd });
    return buildPeriodModel(range, allActivities, allDays, today);
  }, [target, detail, allActivities, allDays, periodKind, today, windowStart, windowEnd, customStart, customEnd]);

  const hasMapTrack = Boolean(model && model.kind === "activity" && model.track && model.track.length >= 2);

  // 仅当当前模板确实需要地图瓦片底图时才拉取，避免冗余请求
  const needsMapTiles = useMemo(() => {
    if (!hasMapTrack) return false;
    if (style === "cinema" || style === "leica") return !photo;
    if (style === "obsidian") return showMapBg;
    return false;
  }, [hasMapTrack, style, photo, showMapBg]);

  const mapViewport = useMemo(() => {
    if (!needsMapTiles || !model || model.kind !== "activity" || !model.track) return null;
    return getPosterMapViewport(model.track, style, aspect);
  }, [needsMapTiles, model, style, aspect]);

  useEffect(() => {
    if (!mapViewport) {
      setMapTiles([]);
      setMapLoading(false);
      return undefined;
    }
    let alive = true;
    setMapLoading(true);
    void fetchViewportTiles(mapViewport, styleMeta.mapStyle)
      .then((tiles) => {
        if (alive) {
          setMapTiles(tiles);
          setMapLoading(false);
        }
      })
      .catch(() => {
        if (alive) setMapLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [mapViewport, styleMeta.mapStyle]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !model) return;
    const h = getPosterHeight(aspect);
    canvas.width = POSTER_WIDTH;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, POSTER_WIDTH, h);
    drawPoster(ctx, model, {
      style,
      aspect,
      stickerInk,
      photo,
      showMapBg,
      customNote,
      mapViewport,
      mapTiles,
    });
  }, [model, style, aspect, stickerInk, photo, showMapBg, customNote, mapViewport, mapTiles]);

  const handlePhotoChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      setPhotoUrl(url);
      setPhoto(img);
      if (!styleMeta.supportsPhoto) setStyle("cinema");
      flash("已替换实拍底图");
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      flash("图片读取失败");
    };
    img.src = url;
  };

  const clearPhoto = () => {
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    setPhotoUrl(null);
    setPhoto(null);
  };

  const exportBlob = (): Promise<Blob> =>
    new Promise((resolve, reject) => {
      const canvas = canvasRef.current;
      if (!canvas) {
        reject(new Error("海报尚未生成"));
        return;
      }
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("图片导出失败"));
      }, "image/png");
    });

  const downloadFile = async (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    flash(style === "sticker" ? "透明贴纸已保存" : "海报已保存");
  };

  const saveOrShare = async () => {
    if (!model) return;
    setBusy(true);
    try {
      const blob = await exportBlob();
      const filename = posterFileName(model, style);
      const file = new File([blob], filename, { type: "image/png" });
      const canShare = typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
      if (canShare && typeof navigator.share === "function") {
        await navigator.share({ files: [file], text: shareCaption(model, customNote) });
        flash("已打开系统分享");
      } else {
        await downloadFile(blob, filename);
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        flash("已取消");
      } else {
        flash(error instanceof Error ? error.message : "保存失败");
      }
    } finally {
      setBusy(false);
    }
  };

  const copyCaption = async () => {
    if (!model) return;
    try {
      await navigator.clipboard.writeText(shareCaption(model, customNote));
      flash("文案已复制");
    } catch {
      flash("复制失败，请检查权限");
    }
  };

  const titleText = target.kind === "activity" ? "运动海报" : "阶段战报";
  const loadingHint = detailState === "loading" ? "正在加载运动数据…" : mapLoading ? "正在加载航拍底图…" : "";
  const previewClass = styleMeta.isTransparent
    ? "share-preview share-preview--checker"
    : styleMeta.isLightPreview
      ? "share-preview share-preview--light"
      : "share-preview";

  return (
    <div
      className="share-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="分享运动海报"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="share-file-input"
        onChange={handlePhotoChange}
      />

      <div className="share-panel" onClick={(event) => event.stopPropagation()}>
        <header className="share-mobile-bar">
          <div>
            <strong>{titleText}</strong>
            <span>{styleMeta.label} · {aspect}</span>
          </div>
          <div className="share-mobile-bar__right">
            <div className="share-aspect" role="group" aria-label="画幅比例">
              <button
                type="button"
                className={aspect === "3:4" ? "is-active" : ""}
                onClick={() => setAspect("3:4")}
              >
                3:4
              </button>
              <button
                type="button"
                className={aspect === "9:16" ? "is-active" : ""}
                onClick={() => setAspect("9:16")}
              >
                9:16
              </button>
            </div>
            <button
              type="button"
              className="share-mobile-close"
              onClick={(event) => {
                event.stopPropagation();
                onClose();
              }}
            >
              完成
            </button>
          </div>
        </header>

        <div className={previewClass}>
          <canvas
            ref={canvasRef}
            className="share-canvas"
            style={{ aspectRatio: aspect === "3:4" ? "3 / 4" : "9 / 16" }}
            aria-label="分享海报预览"
          />
          {loadingHint && (
            <div className="share-preview__loading">
              <Loader2 size={14} className="spin" />
              {loadingHint}
            </div>
          )}
          {toast && <div className="share-toast">{toast}</div>}
        </div>

        <aside className="share-side">
          <div className="share-side__head">
            <div>
              <h3>{titleText}</h3>
              <p>{styleMeta.label} · {styleMeta.desc}</p>
            </div>
            <div className="share-side__head-actions">
              <div className="share-aspect" role="group" aria-label="画幅比例">
                <button
                  type="button"
                  className={aspect === "3:4" ? "is-active" : ""}
                  onClick={() => setAspect("3:4")}
                >
                  3:4
                </button>
                <button
                  type="button"
                  className={aspect === "9:16" ? "is-active" : ""}
                  onClick={() => setAspect("9:16")}
                >
                  9:16
                </button>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={(event) => {
                  event.stopPropagation();
                  onClose();
                }}
                aria-label="关闭"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="share-field">
            <div className="share-templates">
              {POSTER_STYLES.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={style === item.key ? "share-template is-active" : "share-template"}
                  onClick={() => setStyle(item.key)}
                >
                  <span
                    className={`share-template__swatch ${item.isTransparent ? "is-checker" : ""}`}
                    style={
                      item.isTransparent
                        ? undefined
                        : { background: `linear-gradient(135deg, ${item.swatch[0]} 52%, ${item.swatch[1]} 100%)` }
                    }
                  />
                  <div className="share-template__text">
                    <strong>{item.label}</strong>
                    <span>{item.desc}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* 模板专属快捷工具栏 */}
          <div className="share-tools-row">
            {styleMeta.supportsPhoto && (
              <>
                <button
                  type="button"
                  className={photo ? "share-pill is-active" : "share-pill"}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Plus size={13} /> {photo ? "更换实拍照片" : "选一张实拍照片"}
                </button>
                {photo && (
                  <button type="button" className="share-pill" onClick={clearPhoto}>
                    清除照片
                  </button>
                )}
              </>
            )}

            {style === "obsidian" && hasMapTrack && (
              <button
                type="button"
                className={showMapBg ? "share-pill is-active" : "share-pill"}
                onClick={() => setShowMapBg((v) => !v)}
              >
                暗夜路网底图：{showMapBg ? "开" : "关"}
              </button>
            )}

            {style === "sticker" && (
              <div className="share-ink-switch" role="group" aria-label="贴纸字色">
                <button
                  type="button"
                  className={stickerInk === "light" ? "is-active" : ""}
                  onClick={() => setStickerInk("light")}
                >
                  纯白字（暗图）
                </button>
                <button
                  type="button"
                  className={stickerInk === "dark" ? "is-active" : ""}
                  onClick={() => setStickerInk("dark")}
                >
                  墨黑字（亮图）
                </button>
              </div>
            )}

            <input
              type="text"
              className="share-note-input"
              maxLength={32}
              value={customNote}
              onChange={(event) => setCustomNote(event.target.value)}
              placeholder="自定义落款配文（留空自动生成）"
              aria-label="自定义落款配文"
            />
          </div>

          {target.kind === "period" && (
            <div className="share-field">
              <div className="share-chips">
                {PERIOD_OPTIONS.map((option) => {
                  const label = option.value === "window" ? `近 ${windowSpan} 天` : option.label;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      className={periodKind === option.value ? "share-chip is-active" : "share-chip"}
                      onClick={() => setPeriodKind(option.value)}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              {periodKind === "custom" && (
                <div className="share-dates">
                  <label>
                    <span>开始</span>
                    <input
                      type="date"
                      value={customStart}
                      max={customEnd || today}
                      onChange={(event) => setCustomStart(event.target.value)}
                    />
                  </label>
                  <label>
                    <span>结束</span>
                    <input
                      type="date"
                      value={customEnd}
                      min={customStart}
                      max={today}
                      onChange={(event) => setCustomEnd(event.target.value)}
                    />
                  </label>
                </div>
              )}
            </div>
          )}

          <div className="share-actions">
            <button
              type="button"
              className="btn btn--primary share-action"
              onClick={() => void saveOrShare()}
              disabled={busy || !model}
            >
              <Download size={15} /> {style === "sticker" ? "保存透明贴纸" : "保存 / 分享海报"}
            </button>
            <button
              type="button"
              className="btn share-action"
              onClick={() => void copyCaption()}
              disabled={!model}
            >
              <Copy size={14} /> 复制文案
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
