import { mapsEnabled } from "../transport";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapPin } from "../icons";
import { mapIconMarkup, paintMapIcon } from "../icons/map";
import "./TrackMap.css";
import type { Track, TrackPoint } from "../lib/fit";
import { wgs84ToGcj02, type LatLon } from "../lib/geo";
import { kilometerContent, kilometerPoints, layoutKilometers, paintKilometer } from "../lib/kilometer-markers";
import { createTrackViewport, fetchViewportTiles, paintMapTiles, type LoadedTile, type MapViewport } from "../lib/map-tiles";
import { paceColorAt, routeGreens } from "../lib/route-colors";

const LEGEND_GRADIENT = `linear-gradient(90deg, ${routeGreens.join(", ")})`;

const DEFAULT_MIN_PACE = 300;
const DEFAULT_MAX_PACE = 480;
const MIN_PACE_SPAN = 30;
const AMAP_COLOR_LEVELS = 32;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function formatPaceLabel(secondsPerKm: number): string {
  const rounded = Math.round(secondsPerKm);
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${mins}′${String(secs).padStart(2, "0")}″`;
}

interface PaceScale {
  fast: number;
  slow: number;
  ratios: number[];
  colors: string[];
  hasValidSpeed: boolean;
}

function buildPaceScale(points: TrackPoint[], showSpeed: boolean): PaceScale {
  const values: Array<number | null> = points.map((p) => {
    if (showSpeed) return p.speed != null && p.speed > 0 ? p.speed * 3.6 : null;
    if (!p.speed || p.speed <= 0.5) return null;
    const secPerKm = 1000 / p.speed;
    if (!Number.isFinite(secPerKm) || secPerKm < 150 || secPerKm > 1200) return null;
    return secPerKm;
  });

  const valid = values.filter((v): v is number => v !== null).sort((a, b) => a - b);
  if (valid.length < 2) {
    const midColor = paceColorAt(0.5);
    return {
      fast: DEFAULT_MIN_PACE,
      slow: DEFAULT_MAX_PACE,
      ratios: points.map(() => 0.5),
      colors: points.map(() => midColor),
      hasValidSpeed: false,
    };
  }

  const p05 = valid[Math.floor((valid.length - 1) * 0.05)];
  const p95 = valid[Math.floor((valid.length - 1) * 0.95)];
  let fast = showSpeed ? p95 : p05;
  let slow = showSpeed ? p05 : p95;
  if (!showSpeed && slow - fast < MIN_PACE_SPAN) {
    const mid = (fast + slow) / 2;
    fast = Math.max(150, mid - MIN_PACE_SPAN / 2);
    slow = fast + MIN_PACE_SPAN;
  }
  const span = slow - fast;
  const median = valid[Math.floor(valid.length / 2)];

  const windowRadius = 2;
  const ratios: number[] = new Array(points.length);
  const colors: string[] = new Array(points.length);
  for (let i = 0; i < points.length; i += 1) {
    let sum = 0;
    let count = 0;
    const start = Math.max(0, i - windowRadius);
    const end = Math.min(points.length - 1, i + windowRadius);
    for (let j = start; j <= end; j += 1) {
      const val = values[j];
      if (val !== null) {
        sum += val;
        count += 1;
      }
    }
    const smoothed = count > 0 ? sum / count : median;
    const ratio = span ? clamp((smoothed - fast) / span, 0, 1) : 0.5;
    ratios[i] = ratio;
    colors[i] = paceColorAt(ratio);
  }

  return { fast, slow, ratios, colors, hasValidSpeed: true };
}

interface AmapMarker {
  setPosition: (pos: [number, number]) => void;
  show: () => void;
  hide: () => void;
}

interface AmapMap {
  add: (overlay: unknown) => void;
  remove: (overlays: AmapMarker[]) => void;
  lngLatToContainer: (position: [number, number]) => { getX(): number; getY(): number };
  on: (event: string, handler: () => void) => void;
  setFitView: (overlays: unknown[], immediately: boolean, padding: number[]) => void;
  destroy: () => void;
}

interface AmapNamespace {
  Map: new (container: HTMLElement, options: Record<string, unknown>) => AmapMap;
  Polyline: new (options: Record<string, unknown>) => unknown;
  Marker: new (options: Record<string, unknown>) => AmapMarker;
  Scale?: new () => unknown;
}

interface AmapWindow {
  _AMapSecurityConfig?: { serviceHost: string };
}

const AMAP_KEY = mapsEnabled ? import.meta.env.VITE_AMAP_KEY?.trim() : undefined;

const START_HTML = mapIconMarkup("start");
const END_HTML = mapIconMarkup("end");
const CURSOR_HTML = mapIconMarkup("cursor");

function amapPosition(point: LatLon): [number, number] {
  const gcj = wgs84ToGcj02(point);
  return [gcj.lon, gcj.lat];
}

function addKilometers(map: AmapMap, amap: AmapNamespace, container: HTMLElement, points: TrackPoint[]) {
  const markers = kilometerPoints(points);
  if (!markers.length) return;
  const project = (point: LatLon) => {
    const pixel = map.lngLatToContainer(amapPosition(point));
    return { x: pixel.getX(), y: pixel.getY() };
  };
  let visible: AmapMarker[] = [];
  const refresh = () => {
    const endpoints = [project(points[0]), project(points[points.length - 1])];
    const labels = layoutKilometers(markers, project, endpoints, container.clientWidth, container.clientHeight);
    if (visible.length) map.remove(visible);
    visible = labels.map((label) => new amap.Marker({
      position: amapPosition(label.point),
      ...kilometerContent(label),
      zIndex: label.dx || label.dy ? 109 : 110,
      clickable: false,
      bubble: true,
    }));
    if (visible.length) map.add(visible);
  };
  refresh();
  map.on("moveend", refresh);
  map.on("zoomend", refresh);
  map.on("resize", refresh);
}

/**
 * High-DPI Canvas Map with REAL AMap road tiles (works instantly on LAN/HTTPS/offline-fallback)
 * + pace-colored glowing GPS route + live hover cursor.
 */
function TrackCanvas({
  track,
  paceScale,
  highlightPoint,
}: {
  track: Track;
  paceScale: PaceScale;
  highlightPoint?: LatLon | null;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [tiles, setTiles] = useState<LoadedTile[]>([]);

  useEffect(() => {
    const parent = canvasRef.current?.parentElement;
    if (!parent) return;
    const sync = () => {
      const w = parent.clientWidth;
      const h = parent.clientHeight;
      if (w > 0 && h > 0) setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(parent);
    return () => observer.disconnect();
  }, []);

  const viewport: MapViewport | null = useMemo(() => {
    if (size.w <= 0 || size.h <= 0) return null;
    return createTrackViewport(
      track.points,
      { x: 0, y: 0, w: size.w, h: size.h },
      { top: 13, right: 13, bottom: 13, left: 13 },
    );
  }, [track, size]);

  const labels = useMemo(() => {
    if (!viewport) return [];
    const points = track.points;
    const endpoints = [viewport.project(points[0]), viewport.project(points[points.length - 1])];
    return layoutKilometers(kilometerPoints(points), viewport.project, endpoints, size.w, size.h);
  }, [track, viewport, size]);

  useEffect(() => {
    if (!viewport) return undefined;
    let alive = true;
    void fetchViewportTiles(viewport, "light").then((loaded) => {
      if (alive) setTiles(loaded);
    });
    return () => {
      alive = false;
    };
  }, [viewport]);

  const paint = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !viewport || size.w <= 0 || size.h <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(size.w * dpr);
    canvas.height = Math.round(size.h * dpr);
    canvas.style.width = `${size.w}px`;
    canvas.style.height = `${size.h}px`;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.w, size.h);

    // 1. Real AMap road/water tiles
    paintMapTiles(ctx, viewport, tiles, "light");

    const points = track.points;
    if (points.length < 2) return;
    const projected = points.map((p) => viewport.project(p));

    // 2. Soft outer glow behind route
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(projected[0].x, projected[0].y);
    for (let i = 1; i < projected.length; i += 1) ctx.lineTo(projected[i].x, projected[i].y);
    ctx.strokeStyle = "rgba(0, 112, 58, 0.18)";
    ctx.lineWidth = 9;
    ctx.stroke();

    // 3. Crisp pace-gradient route
    ctx.lineWidth = 3.8;
    for (let i = 1; i < projected.length; i += 1) {
      const from = projected[i - 1];
      const to = projected[i];
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.strokeStyle = paceScale.colors[i];
      ctx.stroke();
    }

    for (const label of labels) paintKilometer(ctx, label);
    paintMapIcon(ctx, "start", projected[0], 24);
    paintMapIcon(ctx, "end", projected[projected.length - 1], 24);

    if (highlightPoint && (highlightPoint.lat !== 0 || highlightPoint.lon !== 0)) {
      const cur = viewport.project(highlightPoint);
      paintMapIcon(ctx, "cursor", cur, 24);
    }
  }, [track, paceScale, highlightPoint, viewport, tiles, size, labels]);

  useEffect(() => {
    paint();
  }, [paint]);

  return <canvas ref={canvasRef} className="track-canvas" />;
}

function AmapTrack({
  track,
  paceScale,
  height,
  highlightPoint,
}: {
  track: Track;
  paceScale: PaceScale;
  height: number | string;
  highlightPoint?: LatLon | null;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cursorRef = useRef<AmapMarker | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    const marker = cursorRef.current;
    if (!marker) return;
    if (highlightPoint && (highlightPoint.lat !== 0 || highlightPoint.lon !== 0)) {
      marker.setPosition(amapPosition(highlightPoint));
      marker.show();
    } else {
      marker.hide();
    }
  }, [highlightPoint]);

  useEffect(() => {
    let cancelled = false;
    let map: AmapMap | null = null;
    setState("loading");

    const timeout = window.setTimeout(() => {
      if (!cancelled) setState("failed");
    }, 8000);

    void (async () => {
      try {
        if (!AMAP_KEY) return;
        // The private proxy attaches the security code. Never embed it in browser code.
        (window as unknown as AmapWindow)._AMapSecurityConfig = {
          serviceHost: window.location.origin + "/_AMapService",
        };
        const { load } = await import("@amap/amap-jsapi-loader");
        const amap = (await load({
          key: AMAP_KEY,
          version: "2.0",
          plugins: ["AMap.Scale"],
        })) as unknown as AmapNamespace;
        if (cancelled || !containerRef.current) return;

        // 防止 AMap 在二次挂载或热更新时残留重复容器
        containerRef.current.innerHTML = "";
        map = new amap.Map(containerRef.current, {
          viewMode: "2D",
          zoom: 13,
          zoomEnable: true,
        });

        const coords = track.points.map(amapPosition);

        const runs: Array<{ color: string; path: [number, number][] }> = [];
        for (let i = 1; i < coords.length; i += 1) {
          const avgRatio = (paceScale.ratios[i - 1] + paceScale.ratios[i]) / 2;
          const level = Math.round(avgRatio * (AMAP_COLOR_LEVELS - 1));
          const color = paceColorAt(level / (AMAP_COLOR_LEVELS - 1));
          const prev = runs[runs.length - 1];
          if (prev && prev.color === color) {
            prev.path.push(coords[i]);
          } else {
            runs.push({ color, path: [coords[i - 1], coords[i]] });
          }
        }

        const overlays: unknown[] = [];
        for (const run of runs) {
          const line = new amap.Polyline({
            path: run.path,
            strokeColor: run.color,
            strokeWeight: 4.5,
            strokeOpacity: 0.96,
            lineJoin: "round",
            lineCap: "round",
            showDir: false,
          });
          overlays.push(line);
          map.add(line);
        }

        const startMarker = new amap.Marker({
          position: coords[0],
          content: START_HTML,
          offset: [-12, -12],
          zIndex: 120,
        });
        const endMarker = new amap.Marker({
          position: coords[coords.length - 1],
          content: END_HTML,
          offset: [-12, -12],
          zIndex: 121,
        });
        const cursorMarker = new amap.Marker({
          position: coords[0],
          content: CURSOR_HTML,
          offset: [-12, -12],
          zIndex: 140,
          visible: false,
        });
        cursorRef.current = cursorMarker;
        map.add(startMarker);
        map.add(endMarker);
        map.add(cursorMarker);
        map.setFitView([...overlays, startMarker, endMarker], true, [14, 14, 14, 14]);
        addKilometers(map, amap, containerRef.current, track.points);

        window.clearTimeout(timeout);
        if (!cancelled) setState("ready");
      } catch {
        window.clearTimeout(timeout);
        if (!cancelled) setState("failed");
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      cursorRef.current = null;
      map?.destroy();
      if (containerRef.current) containerRef.current.innerHTML = "";
    };
  }, [track, paceScale]);

  const wrapStyle = typeof height === "number" ? ({ "--map-h": `${height}px` } as React.CSSProperties) : { height };

  return (
    <div className="track-map-wrap" style={wrapStyle}>
      {/* AMap 就绪前显示高清瓦片兜底，就绪后卸载底层 Canvas 确保只存在一张地图 */}
      {state !== "ready" && (
        <TrackCanvas track={track} paceScale={paceScale} highlightPoint={highlightPoint} />
      )}
      {state !== "failed" && (
        <div
          ref={containerRef}
          className="track-map"
          style={{ opacity: state === "ready" ? 1 : 0, transition: "opacity 220ms ease" }}
        />
      )}
    </div>
  );
}

export default function TrackMap({
  track,
  showSpeed = false,
  height = 288,
  highlightPoint,
  overlayText,
}: {
  track: Track;
  showSpeed?: boolean;
  height?: number | string;
  highlightPoint?: LatLon | null;
  overlayText?: string;
}) {
  const hasKey = Boolean(AMAP_KEY);
  const paceScale = useMemo(() => buildPaceScale(track.points, showSpeed), [track, showSpeed]);
  const formatBound = showSpeed ? (value: number) => value.toFixed(1) : formatPaceLabel;
  const legend = showSpeed ? "速度分布 (km/h)" : "配速分布";

  return (
    <div className="track-block">
      <div style={{ position: "relative" }}>
        {overlayText && <div className="track-overlay-pill">{overlayText}</div>}
        {hasKey ? (
          <AmapTrack track={track} paceScale={paceScale} height={height} highlightPoint={highlightPoint} />
        ) : (
          <div
            className="track-map-wrap"
            style={typeof height === "number" ? ({ "--map-h": `${height}px` } as React.CSSProperties) : { height }}
          >
            <TrackCanvas track={track} paceScale={paceScale} highlightPoint={highlightPoint} />
          </div>
        )}
      </div>
      {paceScale.hasValidSpeed && (
        <div className="track-legend">
          <span className="track-legend-title">
            <MapPin size={12} />
            {legend}
          </span>
          <div className="track-legend-scale" aria-label={`${legend}渐变图例`}>
            <span className="track-legend-bound">慢 {formatBound(paceScale.slow)}</span>
            <span className="track-legend-bar" style={{ background: LEGEND_GRADIENT }} />
            <span className="track-legend-bound">快 {formatBound(paceScale.fast)}</span>
          </div>
        </div>
      )}
    </div>
  );
}
