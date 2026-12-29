import { wgs84ToGcj02, type LatLon } from "./geo";

import { mapsEnabled } from "../transport";

export type MapTileStyle = "dark" | "light" | "satellite" | "topo";

export interface MapViewport {
  zoom: number;
  /** Canvas pixels per 1 Web Mercator tile */
  tilePx: number;
  centerTileX: number;
  centerTileY: number;
  centerCanvasX: number;
  centerCanvasY: number;
  rect: { x: number; y: number; w: number; h: number };
  project: (point: LatLon) => { x: number; y: number };
}

export interface LoadedTile {
  x: number;
  y: number;
  z: number;
  img: HTMLImageElement;
}

const tileCache = new Map<string, Promise<HTMLImageElement | null>>();

function lngLatToTile(lon: number, lat: number, zoom: number): { tx: number; ty: number } {
  const n = 2 ** zoom;
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const rad = (clampedLat * Math.PI) / 180;
  const tx = ((lon + 180) / 360) * n;
  const ty = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
  return { tx, ty };
}

function tileUrl(x: number, y: number, z: number, style: MapTileStyle): string {
  const sub = ((x + y) & 3) + 1; // 1..4
  if (style === "satellite") {
    return `https://webst0${sub}.is.autonavi.com/appmaptile?style=6&x=${x}&y=${y}&z=${z}`;
  }
  // style=8 scale=2 returns crisp 512x512 Retina Chinese road & water map with CORS *
  return `https://webrd0${sub}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=2&style=8&x=${x}&y=${y}&z=${z}`;
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  const cached = tileCache.get(url);
  if (cached) return cached;

  const task = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = window.setTimeout(() => resolve(null), 7000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });

  tileCache.set(url, task);
  return task;
}

/**
 * Compute an exact Web Mercator viewport (using GCJ-02 for China AMap alignment)
 * so the GPS route fills the target safe box cleanly while tiles stay @2x Retina sharp.
 */
export function createTrackViewport(
  wgsPoints: LatLon[],
  rect: { x: number; y: number; w: number; h: number },
  padding: { top: number; right: number; bottom: number; left: number },
): MapViewport | null {
  const gcjPoints = wgsPoints
    .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon) && (p.lat !== 0 || p.lon !== 0))
    .map((p) => wgs84ToGcj02(p));
  if (gcjPoints.length < 2) return null;

  const availW = Math.max(40, rect.w - padding.left - padding.right);
  const availH = Math.max(40, rect.h - padding.top - padding.bottom);
  const centerCanvasX = rect.x + padding.left + availW / 2;
  const centerCanvasY = rect.y + padding.top + availH / 2;

  let bestZoom = 15;
  let bestTilePx = 384;
  let centerTileX = 0;
  let centerTileY = 0;

  // Find highest zoom (up to 17) where track fits cleanly with tilePx in [256, 560]
  for (let z = 17; z >= 4; z -= 1) {
    let minTx = Infinity;
    let maxTx = -Infinity;
    let minTy = Infinity;
    let maxTy = -Infinity;
    for (const pt of gcjPoints) {
      const { tx, ty } = lngLatToTile(pt.lon, pt.lat, z);
      if (tx < minTx) minTx = tx;
      if (tx > maxTx) maxTx = tx;
      if (ty < minTy) minTy = ty;
      if (ty > maxTy) maxTy = ty;
    }
    const spanTx = Math.max(maxTx - minTx, 1e-5);
    const spanTy = Math.max(maxTy - minTy, 1e-5);
    const tilePx = Math.min(availW / spanTx, availH / spanTy);
    bestZoom = z;
    bestTilePx = Math.min(560, Math.max(220, tilePx));
    centerTileX = (minTx + maxTx) / 2;
    centerTileY = (minTy + maxTy) / 2;
    if (tilePx >= 260) break;
  }

  const project = (wgs: LatLon) => {
    const gcj = wgs84ToGcj02(wgs);
    const { tx, ty } = lngLatToTile(gcj.lon, gcj.lat, bestZoom);
    return {
      x: centerCanvasX + (tx - centerTileX) * bestTilePx,
      y: centerCanvasY + (ty - centerTileY) * bestTilePx,
    };
  };

  return {
    zoom: bestZoom,
    tilePx: bestTilePx,
    centerTileX,
    centerTileY,
    centerCanvasX,
    centerCanvasY,
    rect,
    project,
  };
}

/** Fetch all visible AMap tiles covering `viewport.rect`. */
export async function fetchViewportTiles(viewport: MapViewport, style: MapTileStyle): Promise<LoadedTile[]> {
  if (!mapsEnabled) return [];
  const { rect, centerCanvasX, centerCanvasY, centerTileX, centerTileY, tilePx, zoom } = viewport;
  const maxIndex = (2 ** zoom) - 1;

  const minTileX = Math.max(0, Math.floor(centerTileX + (rect.x - centerCanvasX) / tilePx));
  const maxTileX = Math.min(maxIndex, Math.floor(centerTileX + (rect.x + rect.w - centerCanvasX) / tilePx));
  const minTileY = Math.max(0, Math.floor(centerTileY + (rect.y - centerCanvasY) / tilePx));
  const maxTileY = Math.min(maxIndex, Math.floor(centerTileY + (rect.y + rect.h - centerCanvasY) / tilePx));

  const jobs: Array<Promise<LoadedTile | null>> = [];
  for (let x = minTileX; x <= maxTileX; x += 1) {
    for (let y = minTileY; y <= maxTileY; y += 1) {
      const url = tileUrl(x, y, zoom, style);
      jobs.push(loadImage(url).then((img) => (img ? { x, y, z: zoom, img } : null)));
    }
  }

  const loaded = await Promise.all(jobs);
  return loaded.filter((t): t is LoadedTile => t !== null);
}

/** Paint fetched tiles onto a 2D Canvas without tinting the standard road map. */
export function paintMapTiles(
  ctx: CanvasRenderingContext2D,
  viewport: MapViewport,
  tiles: LoadedTile[],
  style: MapTileStyle,
) {
  const { rect, centerCanvasX, centerCanvasY, centerTileX, centerTileY, tilePx } = viewport;
  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();

  // Base fallback tone
  ctx.fillStyle =
    style === "dark"
      ? "#0c0e13"
      : style === "satellite"
        ? "#0a0e12"
        : style === "topo"
          ? "#101614"
          : "#edeef2";
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);

  if (tiles.length > 0) {
    // Artistic color grading via Canvas2D filter (supported on Safari 17+/Chrome/Firefox)
    if (style === "dark") {
      ctx.filter = "invert(94%) hue-rotate(196deg) brightness(72%) contrast(120%) saturate(42%)";
    } else if (style === "topo") {
      ctx.filter = "invert(92%) hue-rotate(142deg) brightness(62%) contrast(125%) saturate(55%)";
    } else if (style === "satellite") {
      ctx.filter = "brightness(72%) contrast(112%) saturate(92%)";
    }

    for (const tile of tiles) {
      const dx = centerCanvasX + (tile.x - centerTileX) * tilePx;
      const dy = centerCanvasY + (tile.y - centerTileY) * tilePx;
      ctx.drawImage(tile.img, dx, dy, tilePx + 0.75, tilePx + 0.75);
    }
    ctx.filter = "none";

    // Subtle atmospheric tint wash to harmonize roads with route glow
    if (style === "dark") {
      ctx.fillStyle = "rgba(8, 10, 16, 0.34)";
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    } else if (style === "topo") {
      ctx.fillStyle = "rgba(10, 22, 18, 0.36)";
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    } else if (style === "satellite") {
      ctx.fillStyle = "rgba(6, 9, 14, 0.24)";
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    }
  }

  ctx.restore();
}
