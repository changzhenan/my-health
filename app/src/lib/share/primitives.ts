import type { HeartRateZone, SamplePoint, TrackPoint } from "../fit";
import {
  createTrackViewport,
  type LoadedTile,
  type MapTileStyle,
  type MapViewport,
} from "../map-tiles";

/* ------------------------------------------------------------------ */
/*  高端运动海报渲染基础库（支持 3:4 杂志比例 & 9:16 故事比例）              */
/* ------------------------------------------------------------------ */

export type PosterStyle = "editorial" | "obsidian" | "cinema" | "leica" | "sticker";
export type PosterAspect = "3:4" | "9:16";
export type StickerInk = "light" | "dark";

export const POSTER_WIDTH = 1080;

export function getPosterHeight(aspect: PosterAspect): number {
  return aspect === "3:4" ? 1440 : 1920;
}

export interface PosterStyleMeta {
  key: PosterStyle;
  label: string;
  en: string;
  desc: string;
  mapStyle: MapTileStyle;
  swatch: [string, string];
  supportsPhoto: boolean;
  isTransparent?: boolean;
  isLightPreview?: boolean;
}

export const POSTER_STYLES: PosterStyleMeta[] = [
  {
    key: "editorial",
    label: "纸韵画廊",
    en: "EDITORIAL",
    desc: "暖白棉纸 · 纯净矢量轨迹",
    mapStyle: "light",
    swatch: ["#F3EFE6", "#C84628"],
    supportsPhoto: false,
    isLightPreview: true,
  },
  {
    key: "obsidian",
    label: "暗夜黑胶",
    en: "OBSIDIAN",
    desc: "哑光深黑 · 荧光轨迹仪表",
    mapStyle: "dark",
    swatch: ["#0B0C10", "#FF542E"],
    supportsPhoto: false,
  },
  {
    key: "cinema",
    label: "实景大片",
    en: "CINEMA",
    desc: "照片/航拍底图 · 电影压字",
    mapStyle: "satellite",
    swatch: ["#1C242B", "#FFFFFF"],
    supportsPhoto: true,
  },
  {
    key: "leica",
    label: "徕卡相纸",
    en: "GALLERY",
    desc: "宽边留白相框 · 展签排版",
    mapStyle: "satellite",
    swatch: ["#FAFAFA", "#18181B"],
    supportsPhoto: true,
    isLightPreview: true,
  },
  {
    key: "sticker",
    label: "透明贴纸",
    en: "STICKER",
    desc: "无底 PNG · 叠图/发视频专用",
    mapStyle: "dark",
    swatch: ["#2A2D34", "#FFFFFF"],
    supportsPhoto: false,
    isTransparent: true,
  },
];

export interface PosterRenderOptions {
  style: PosterStyle;
  aspect: PosterAspect;
  stickerInk?: StickerInk;
  photo?: HTMLImageElement | null;
  showMapBg?: boolean;
  customNote?: string;
  mapViewport?: MapViewport | null;
  mapTiles?: LoadedTile[];
}

export const W = POSTER_WIDTH;

// 零外部依赖的高级字体栈：充分利用 iOS/macOS 原生内置的高端西文与中文字体
export const DISPLAY =
  '"DIN Alternate", "Avenir Next Condensed", "SF Pro Display", -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
export const SANS =
  '"Avenir Next", "SF Pro Display", -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", sans-serif';
export const SERIF =
  '"Georgia", "New York", "Songti SC", "STSong", "Noto Serif SC", serif';
export const MONO =
  '"SF Mono", ui-monospace, Menlo, Consolas, monospace';

export const ZONE_COLORS = ["#8E929B", "#5AC8FA", "#34C759", "#FF9F0A", "#FF4D2D"];

const PACE_STOPS: Array<{ pos: number; rgb: [number, number, number] }> = [
  { pos: 0.0, rgb: [255, 72, 42] },
  { pos: 0.4, rgb: [255, 132, 54] },
  { pos: 0.75, rgb: [242, 196, 76] },
  { pos: 1.0, rgb: [64, 206, 130] },
];

export type Ctx = CanvasRenderingContext2D;

export function setFont(ctx: Ctx, size: number, weight = 600, family = SANS, italic = false) {
  ctx.font = `${italic ? "italic " : ""}${weight} ${size}px ${family}`;
}

export function setTracking(ctx: Ctx, value: number) {
  (ctx as unknown as { letterSpacing: string }).letterSpacing = `${value}px`;
}

export interface TextOpts {
  size?: number;
  weight?: number;
  color?: string;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  tracking?: number;
  family?: string;
  italic?: boolean;
}

export function drawText(ctx: Ctx, text: string, x: number, y: number, opts: TextOpts = {}) {
  const {
    size = 24,
    weight = 600,
    color = "#ffffff",
    align = "left",
    baseline = "alphabetic",
    tracking = 0,
    family = SANS,
    italic = false,
  } = opts;
  setFont(ctx, size, weight, family, italic);
  setTracking(ctx, tracking);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.fillText(text, x, y);
  setTracking(ctx, 0);
}

export function measureText(
  ctx: Ctx,
  text: string,
  size: number,
  weight = 600,
  tracking = 0,
  family = SANS,
  italic = false,
): number {
  setFont(ctx, size, weight, family, italic);
  setTracking(ctx, tracking);
  const w = ctx.measureText(text).width;
  setTracking(ctx, 0);
  return w;
}

export function fitFontSize(
  ctx: Ctx,
  text: string,
  maxWidth: number,
  idealSize: number,
  minSize: number,
  weight = 700,
  tracking = 0,
  family = DISPLAY,
): number {
  const raw = measureText(ctx, text, idealSize, weight, tracking, family);
  if (raw <= maxWidth) return idealSize;
  return Math.max(minSize, Math.floor((idealSize * maxWidth) / Math.max(raw, 1)));
}

export function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, radius);
    return;
  }
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function drawHairline(
  ctx: Ctx,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  width = 1.2,
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
}

export function kmText(meters: number, forceOneDecimal = false): string {
  const value = meters / 1000;
  if (forceOneDecimal) return value.toFixed(1);
  return value >= 10 ? value.toFixed(1) : value.toFixed(2);
}

export function paceColorAt(t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  for (let i = 1; i < PACE_STOPS.length; i += 1) {
    const prev = PACE_STOPS[i - 1];
    const next = PACE_STOPS[i];
    if (clamped <= next.pos) {
      const local = (clamped - prev.pos) / Math.max(next.pos - prev.pos, 1e-6);
      const r = Math.round(prev.rgb[0] + (next.rgb[0] - prev.rgb[0]) * local);
      const g = Math.round(prev.rgb[1] + (next.rgb[1] - prev.rgb[1]) * local);
      const b = Math.round(prev.rgb[2] + (next.rgb[2] - prev.rgb[2]) * local);
      return `rgb(${r},${g},${b})`;
    }
  }
  return "#40CE82";
}

export function formatCoordStamp(points: TrackPoint[] | null): string | null {
  if (!points || points.length === 0) return null;
  const pt = points[0];
  if (!Number.isFinite(pt.lat) || !Number.isFinite(pt.lon) || (pt.lat === 0 && pt.lon === 0)) return null;
  const ns = pt.lat >= 0 ? "N" : "S";
  const ew = pt.lon >= 0 ? "E" : "W";
  return `${Math.abs(pt.lat).toFixed(4)}°${ns} · ${Math.abs(pt.lon).toFixed(4)}°${ew}`;
}

export function sessionKicker(startedAt: string | null | undefined, sportEn: string): string {
  if (!startedAt) return sportEn;
  const m = startedAt.match(/T(\d{2}):(\d{2})/);
  if (!m) return sportEn;
  const hour = Number(m[1]);
  const timeStr = `${m[1]}:${m[2]}`;
  const slot =
    hour < 6 ? "DAWN" : hour < 11 ? "MORNING" : hour < 14 ? "MIDDAY" : hour < 18 ? "AFTERNOON" : hour < 21 ? "EVENING" : "NIGHT";
  return `${slot} ${sportEn} · ${timeStr}`;
}

/* ------------------------------------------------------------------ */
/*  微粒纸纹 / 胶片噪点纹理（离屏缓存，零卡顿）                            */
/* ------------------------------------------------------------------ */

let cachedGrain: HTMLCanvasElement | null = null;

function getGrainTile(): HTMLCanvasElement {
  if (cachedGrain) return cachedGrain;
  const size = 180;
  const off = document.createElement("canvas");
  off.width = size;
  off.height = size;
  const gctx = off.getContext("2d");
  if (gctx) {
    const img = gctx.createImageData(size, size);
    const data = img.data;
    let seed = 1337;
    for (let i = 0; i < data.length; i += 4) {
      seed = (seed * 16807) % 2147483647;
      const v = (seed & 255);
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 22;
    }
    gctx.putImageData(img, 0, 0);
  }
  cachedGrain = off;
  return off;
}

export function paintGrain(ctx: Ctx, w: number, h: number, alpha = 0.22) {
  const tile = getGrainTile();
  const pattern = ctx.createPattern(tile, "repeat");
  if (!pattern) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

export function paintSubtleGrid(ctx: Ctx, x: number, y: number, w: number, h: number, step: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = x; gx <= x + w; gx += step) {
    ctx.moveTo(gx, y);
    ctx.lineTo(gx, y + h);
  }
  for (let gy = y; gy <= y + h; gy += step) {
    ctx.moveTo(x, gy);
    ctx.lineTo(x + w, gy);
  }
  ctx.stroke();
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/*  自定义照片 Cover 裁切绘制（支持轻微电影调色）                          */
/* ------------------------------------------------------------------ */

export function paintCoverPhoto(
  ctx: Ctx,
  img: HTMLImageElement,
  rect: { x: number; y: number; w: number; h: number },
  filter?: string,
) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;

  const scale = Math.max(rect.w / iw, rect.h / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  const dx = rect.x + (rect.w - dw) / 2;
  const dy = rect.y + (rect.h - dh) / 2;

  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();
  if (filter) ctx.filter = filter;
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.filter = "none";
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/*  地图视口计算（仅在需要底图的模板使用）                                */
/* ------------------------------------------------------------------ */

export function getPosterMapViewport(
  points: TrackPoint[] | null,
  style: PosterStyle,
  aspect: PosterAspect,
): MapViewport | null {
  if (!points || points.length < 2) return null;
  const H = getPosterHeight(aspect);
  if (style === "leica") {
    const pad = 48;
    const frameH = Math.round(H * 0.63);
    return createTrackViewport(
      points,
      { x: pad, y: pad, w: W - pad * 2, h: frameH },
      { top: 76, right: 76, bottom: 76, left: 76 },
    );
  }
  if (style === "cinema" || style === "obsidian") {
    return createTrackViewport(
      points,
      { x: 0, y: 0, w: W, h: H },
      { top: Math.round(H * 0.14), right: 92, bottom: Math.round(H * 0.44), left: 92 },
    );
  }
  return null;
}

/* ------------------------------------------------------------------ */
/*  纯净雕塑感矢量轨迹绘制（脱离杂乱路网，高级感核心）                      */
/* ------------------------------------------------------------------ */

export interface VectorRouteOpts {
  strokeColor: string;
  glowColor?: string;
  lineWidth?: number;
  paceColored?: boolean;
  showEndpoints?: boolean;
  endpointAccent?: string;
  endpointBg?: string;
}

export function paintPureVectorRoute(
  ctx: Ctx,
  points: TrackPoint[],
  box: { x: number; y: number; w: number; h: number },
  opts: VectorRouteOpts,
) {
  const valid = points.filter(
    (p) => Number.isFinite(p.lat) && Number.isFinite(p.lon) && (p.lat !== 0 || p.lon !== 0),
  );
  if (valid.length < 2) return;

  const step = Math.max(1, Math.floor(valid.length / 420));
  const sampled = valid.filter((_, i) => i % step === 0 || i === valid.length - 1);

  // 经纬度按平均纬度修正纵横比，避免高纬度轨迹拉伸
  const meanLatRad = (sampled.reduce((acc, p) => acc + p.lat, 0) / sampled.length) * (Math.PI / 180);
  const cosLat = Math.max(0.2, Math.cos(meanLatRad));

  const xs = sampled.map((p) => p.lon * cosLat);
  const ys = sampled.map((p) => -p.lat);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = Math.max(maxX - minX, 1e-6);
  const spanY = Math.max(maxY - minY, 1e-6);

  const scale = Math.min(box.w / spanX, box.h / spanY);
  const drawW = spanX * scale;
  const drawH = spanY * scale;
  const offX = box.x + (box.w - drawW) / 2;
  const offY = box.y + (box.h - drawH) / 2;

  const projected = sampled.map((_, i) => ({
    x: offX + (xs[i] - minX) * scale,
    y: offY + (ys[i] - minY) * scale,
  }));

  paintProjectedRoute(ctx, projected, sampled, opts);
}

export function paintViewportRoute(
  ctx: Ctx,
  points: TrackPoint[],
  viewport: MapViewport,
  opts: VectorRouteOpts,
) {
  const valid = points.filter(
    (p) => Number.isFinite(p.lat) && Number.isFinite(p.lon) && (p.lat !== 0 || p.lon !== 0),
  );
  if (valid.length < 2) return;

  const step = Math.max(1, Math.floor(valid.length / 440));
  const sampled = valid.filter((_, i) => i % step === 0 || i === valid.length - 1);
  const projected = sampled.map((p) => viewport.project(p));

  ctx.save();
  ctx.beginPath();
  ctx.rect(viewport.rect.x, viewport.rect.y, viewport.rect.w, viewport.rect.h);
  ctx.clip();
  paintProjectedRoute(ctx, projected, sampled, opts);
  ctx.restore();
}

function paintProjectedRoute(
  ctx: Ctx,
  projected: Array<{ x: number; y: number }>,
  sampled: TrackPoint[],
  opts: VectorRouteOpts,
) {
  const lw = opts.lineWidth ?? 6;
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  const trace = () => {
    ctx.beginPath();
    ctx.moveTo(projected[0].x, projected[0].y);
    for (let i = 1; i < projected.length; i += 1) {
      ctx.lineTo(projected[i].x, projected[i].y);
    }
  };

  // 外层柔和光晕 / 阴影
  if (opts.glowColor) {
    trace();
    ctx.strokeStyle = opts.glowColor;
    ctx.lineWidth = lw * 3.8;
    ctx.stroke();

    trace();
    ctx.strokeStyle = opts.glowColor;
    ctx.lineWidth = lw * 2.0;
    ctx.stroke();
  }

  if (opts.paceColored) {
    const paces = sampled.map((p) => (p.speed && p.speed > 0.5 ? 1000 / p.speed : null));
    const ok = paces.filter((v): v is number => v !== null && v > 150 && v < 1200).sort((a, b) => a - b);
    const p05 = ok.length > 2 ? ok[Math.floor(ok.length * 0.05)] : 300;
    const p95 = ok.length > 2 ? ok[Math.floor(ok.length * 0.95)] : 450;
    const span = Math.max(p95 - p05, 30);

    ctx.lineWidth = lw;
    for (let i = 1; i < projected.length; i += 1) {
      const val = paces[i] ?? (p05 + p95) / 2;
      const t = Math.max(0, Math.min(1, (val - p05) / span));
      ctx.beginPath();
      ctx.moveTo(projected[i - 1].x, projected[i - 1].y);
      ctx.lineTo(projected[i].x, projected[i].y);
      ctx.strokeStyle = paceColorAt(t);
      ctx.stroke();
    }
  } else {
    trace();
    ctx.strokeStyle = opts.strokeColor;
    ctx.lineWidth = lw;
    ctx.stroke();
  }

  // 极简几何起终点（摒弃廉价卡通大头针，改用建筑感圆环与实心点）
  if (opts.showEndpoints !== false) {
    const start = projected[0];
    const end = projected[projected.length - 1];
    const accent = opts.endpointAccent ?? opts.strokeColor;
    const bg = opts.endpointBg ?? "#09090B";

    // 起点：空心精雕环
    ctx.beginPath();
    ctx.arc(start.x, start.y, lw * 1.45, 0, Math.PI * 2);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.lineWidth = Math.max(2.5, lw * 0.55);
    ctx.strokeStyle = opts.strokeColor;
    ctx.stroke();

    // 终点：双环强调点
    ctx.beginPath();
    ctx.arc(end.x, end.y, lw * 2.1, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.24;
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.beginPath();
    ctx.arc(end.x, end.y, lw * 1.15, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();
  }

  ctx.restore();
}

/* ------------------------------------------------------------------ */
/*  室内心率 / 强度雕塑波形（建筑感精密仪表风格）                          */
/* ------------------------------------------------------------------ */

export function paintTelemetryWaveform(
  ctx: Ctx,
  samples: SamplePoint[],
  box: { x: number; y: number; w: number; h: number },
  opts: {
    stroke: string;
    fillTop: string;
    fillBottom: string;
    gridColor: string;
    labelColor: string;
    showLabels?: boolean;
  },
) {
  const raw = samples
    .map((s) => (s.heartRate && s.heartRate > 45 ? s.heartRate : null))
    .filter((v): v is number => v !== null);

  // 精密参考线
  ctx.save();
  ctx.setLineDash([4, 8]);
  ctx.strokeStyle = opts.gridColor;
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 3; i += 1) {
    const ly = box.y + 24 + (i / 2) * (box.h - 48);
    ctx.beginPath();
    ctx.moveTo(box.x, ly);
    ctx.lineTo(box.x + box.w, ly);
    ctx.stroke();
  }
  ctx.restore();

  if (raw.length < 4) {
    // 若无逐秒心率样本，绘制极简等距节奏条作为视觉装饰
    const bars = 28;
    const gap = 10;
    const bw = (box.w - gap * (bars - 1)) / bars;
    ctx.save();
    for (let i = 0; i < bars; i += 1) {
      const wave = 0.22 + 0.55 * Math.abs(Math.sin(i * 0.42 + 0.8)) * Math.sin((i / (bars - 1)) * Math.PI);
      const bh = Math.max(10, wave * (box.h - 56));
      roundRect(ctx, box.x + i * (bw + gap), box.y + (box.h - bh) / 2, bw, bh, bw / 2);
      ctx.fillStyle = opts.gridColor;
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  const step = Math.max(1, Math.floor(raw.length / 110));
  const picked = raw.filter((_, i) => i % step === 0 || i === raw.length - 1);
  const smoothed = picked.map((_, i) => {
    const slice = picked.slice(Math.max(0, i - 2), Math.min(picked.length, i + 3));
    return slice.reduce((a, b) => a + b, 0) / slice.length;
  });

  const minVal = Math.min(...smoothed);
  const maxVal = Math.max(...smoothed);
  const padVal = Math.max(8, (maxVal - minVal) * 0.16);
  const lo = Math.max(40, minVal - padVal);
  const hi = maxVal + padVal;
  const span = Math.max(1, hi - lo);

  const pts = smoothed.map((v, i) => ({
    x: box.x + (i / (smoothed.length - 1)) * box.w,
    y: box.y + box.h - 24 - ((v - lo) / span) * (box.h - 48),
  }));

  // 面积渐隐
  ctx.beginPath();
  ctx.moveTo(pts[0].x, box.y + box.h - 16);
  ctx.lineTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) {
    const prev = pts[i - 1];
    const cur = pts[i];
    ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + cur.x) / 2, (prev.y + cur.y) / 2);
  }
  ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
  ctx.lineTo(pts[pts.length - 1].x, box.y + box.h - 16);
  ctx.closePath();

  const grad = ctx.createLinearGradient(0, box.y, 0, box.y + box.h);
  grad.addColorStop(0, opts.fillTop);
  grad.addColorStop(1, opts.fillBottom);
  ctx.fillStyle = grad;
  ctx.fill();

  // 主曲线
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) {
    const prev = pts[i - 1];
    const cur = pts[i];
    ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + cur.x) / 2, (prev.y + cur.y) / 2);
  }
  ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
  ctx.strokeStyle = opts.stroke;
  ctx.lineWidth = 4.5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke();

  // 峰值标点
  const peakIdx = smoothed.indexOf(maxVal);
  if (peakIdx >= 0 && pts[peakIdx]) {
    const p = pts[peakIdx];
    ctx.beginPath();
    ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
    ctx.fillStyle = opts.stroke;
    ctx.globalAlpha = 0.25;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = opts.stroke;
    ctx.fill();
  }

  if (opts.showLabels !== false) {
    drawText(ctx, `PEAK ${Math.round(maxVal)} BPM`, box.x, box.y + 16, {
      size: 19,
      weight: 600,
      color: opts.labelColor,
      tracking: 1.5,
      family: MONO,
    });
    drawText(ctx, `BASE ${Math.round(minVal)} BPM`, box.x + box.w, box.y + 16, {
      size: 19,
      weight: 500,
      color: opts.labelColor,
      align: "right",
      tracking: 1.5,
      family: MONO,
    });
  }
}

export function paintZonesRibbon(
  ctx: Ctx,
  zones: HeartRateZone[],
  x: number,
  y: number,
  w: number,
  labelColor: string,
) {
  const active = zones.filter((z) => z.seconds > 0);
  const total = active.reduce((acc, z) => acc + z.seconds, 0);
  if (total <= 0) return;

  const barH = 8;
  roundRect(ctx, x, y, w, barH, barH / 2);
  ctx.save();
  ctx.clip();
  let cur = x;
  for (const z of active) {
    const seg = (z.seconds / total) * w;
    ctx.fillStyle = ZONE_COLORS[(z.zone - 1) % ZONE_COLORS.length];
    ctx.fillRect(cur, y, Math.max(2, seg - 2), barH);
    cur += seg;
  }
  ctx.restore();

  let lx = x;
  const textY = y + 32;
  active.slice(0, 5).forEach((z) => {
    const pct = Math.round((z.seconds / total) * 100);
    if (pct < 5) return;
    const text = `Z${z.zone} ${pct}%`;
    const tw = measureText(ctx, text, 19, 600, 0.8, MONO);
    if (lx + 20 + tw > x + w + 4) return;
    ctx.beginPath();
    ctx.arc(lx + 4, textY - 6, 4, 0, Math.PI * 2);
    ctx.fillStyle = ZONE_COLORS[(z.zone - 1) % ZONE_COLORS.length];
    ctx.fill();
    drawText(ctx, text, lx + 14, textY, { size: 19, weight: 600, color: labelColor, tracking: 0.8, family: MONO });
    lx += 14 + tw + 24;
  });
}

/* ------------------------------------------------------------------ */
/*  精简品牌印记（更克制的高级单色/点缀徽标）                              */
/* ------------------------------------------------------------------ */

export function paintMinimalBrandMark(
  ctx: Ctx,
  x: number,
  y: number,
  color: string,
  accent: string,
  align: "left" | "right" = "left",
) {
  const text = "MY HEALTH";
  const size = 20;
  const tracking = 4.2;
  const tw = measureText(ctx, text, size, 700, tracking, SANS);
  const dotR = 4.5;
  const gap = 12;

  if (align === "left") {
    ctx.beginPath();
    ctx.arc(x + dotR, y - 7, dotR, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();
    drawText(ctx, text, x + dotR * 2 + gap, y, {
      size,
      weight: 700,
      color,
      tracking,
      family: SANS,
    });
  } else {
    drawText(ctx, text, x, y, {
      size,
      weight: 700,
      color,
      align: "right",
      tracking,
      family: SANS,
    });
    ctx.beginPath();
    ctx.arc(x - tw - gap - dotR, y - 7, dotR, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();
  }
}
