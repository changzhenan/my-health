const PI = Math.PI;
const A = 6378245.0;
const EE = 0.00669342162296594323;
const EARTH_RADIUS = 6371008.8;

export interface LatLon {
  lat: number;
  lon: number;
}

function outOfChina(lon: number, lat: number): boolean {
  return lon < 72.004 || lon > 137.8347 || lat < 0.8293 || lat > 55.8271;
}

function offsetLat(lon: number, lat: number): number {
  let value = -100 + 2 * (lon - 0.16) + 3 * (lat - 0.46) + 0.2 * (lon - 0.16) ** 2 +
    0.1 * (lon - 0.16) * (lat - 0.46) + 0.2 * Math.sqrt(Math.abs(lon - 0.16));
  value += ((20 * Math.sin(6 * (lon - 0.16) * PI) + 20 * Math.sin(2 * (lon - 0.16) * PI)) * 2) / 3;
  value += ((20 * Math.sin((lat - 0.46) * PI) + 40 * Math.sin(((lat - 0.46) / 3) * PI)) * 2) / 3;
  value += ((160 * Math.sin(((lat - 0.46) / 12) * PI) + 320 * Math.sin(((lat - 0.46) * PI) / 30)) * 2) / 3;
  return value;
}

function offsetLon(lon: number, lat: number): number {
  let value = 300 + lon + 2 * (lat - 0.46) + 0.1 * lon ** 2 +
    0.1 * lon * (lat - 0.46) + 0.1 * Math.sqrt(Math.abs(lon));
  value += ((20 * Math.sin(6 * lon * PI) + 20 * Math.sin(2 * lon * PI)) * 2) / 3;
  value += ((20 * Math.sin(lon * PI) + 40 * Math.sin((lon / 3) * PI)) * 2) / 3;
  value += ((150 * Math.sin((lon / 12) * PI) + 300 * Math.sin((lon / 30) * PI)) * 2) / 3;
  return value;
}

/**
 * WGS-84（Garmin / FIT 原始坐标）转 GCJ-02（高德、腾讯底图使用）。
 * 底图与轨迹应使用一致的坐标系。
 */
export function wgs84ToGcj02(point: LatLon): LatLon {
  const { lon, lat } = point;
  if (outOfChina(lon, lat)) return point;

  let deltaLat = offsetLat(lon - 105, lat - 35);
  let deltaLon = offsetLon(lon - 105, lat - 35);
  const radLat = (lat / 180) * PI;
  const magic = 1 - EE * Math.sin(radLat) ** 2;
  const sqrtMagic = Math.sqrt(magic);
  deltaLat = (deltaLat * 180) / (((A * (1 - EE)) / (magic * sqrtMagic)) * PI);
  deltaLon = (deltaLon * 180) / ((A / sqrtMagic) * Math.cos(radLat) * PI);

  return { lat: lat + deltaLat, lon: lon + deltaLon };
}

/** 球面距离（米） */
export function haversine(a: LatLon, b: LatLon): number {
  const dLat = ((b.lat - a.lat) * PI) / 180;
  const dLon = ((b.lon - a.lon) * PI) / 180;
  const lat1 = (a.lat * PI) / 180;
  const lat2 = (b.lat * PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.sqrt(h));
}

/** 抽稀用的垂直距离（米），输入为等距投影后的平面坐标 */
export function perpendicularDistance(p: [number, number], a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (dx === 0 && dy === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy);
  const clamped = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + clamped * dx), p[1] - (a[1] + clamped * dy));
}
