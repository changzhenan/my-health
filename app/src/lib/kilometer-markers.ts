import type { TrackPoint } from "./fit";
import type { LatLon } from "./geo";

interface Kilometer extends LatLon {
  km: number;
}

interface Pixel {
  x: number;
  y: number;
}

interface Label extends Pixel {
  point: Kilometer;
  dx: number;
  dy: number;
}

export function kilometerPoints(points: Pick<TrackPoint, "lat" | "lon" | "distance">[]): Kilometer[] {
  const markers: Kilometer[] = [];
  let next = 1000;
  for (let index = 1; index < points.length; index++) {
    const from = points[index - 1];
    const to = points[index];
    const span = to.distance - from.distance;
    if (!Number.isFinite(span) || span <= 0) continue;
    next = Math.max(next, Math.ceil(from.distance / 1000) * 1000);
    while (next <= to.distance) {
      const fraction = (next - from.distance) / span;
      markers.push({
        km: next / 1000,
        lat: from.lat + (to.lat - from.lat) * fraction,
        lon: from.lon + (to.lon - from.lon) * fraction,
      });
      next += 1000;
    }
  }
  return markers;
}

const offsets = [
  [0, 0],
  [0, -26], [0, 26], [26, 0], [-26, 0],
  [26, -26], [-26, -26], [26, 26], [-26, 26],
];

export function layoutKilometers(
  markers: Kilometer[],
  project: (point: LatLon) => Pixel,
  endpoints: Pixel[],
  width: number,
  height: number,
): Label[] {
  const occupied = [...endpoints];
  const labels: Label[] = [];
  for (const point of markers) {
    const anchor = project(point);
    if (anchor.x < 0 || anchor.x > width || anchor.y < 0 || anchor.y > height) continue;
    for (const [dx, dy] of offsets) {
      const x = anchor.x + dx;
      const y = anchor.y + dy;
      if (x < 12 || x > width - 12 || y < 12 || y > height - 12) continue;
      if (occupied.some((other) => Math.hypot(x - other.x, y - other.y) < 24)) continue;
      occupied.push({ x, y });
      labels.push({ point, ...anchor, dx, dy });
      break;
    }
  }
  return labels.sort((first, second) => Math.hypot(second.dx, second.dy) - Math.hypot(first.dx, first.dy));
}

export function paintKilometer(ctx: CanvasRenderingContext2D, label: Label) {
  const { x, y, dx, dy, point } = label;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "#123c34";
  ctx.strokeStyle = "#123c34";
  ctx.lineWidth = 2;
  if (dx || dy) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(dx, dy);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(dx, dy, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#fff";
  ctx.stroke();
  ctx.fillStyle = "#fff";
  ctx.font = `700 ${point.km >= 100 ? 9 : 11}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(point.km), dx, dy + 0.5, 17);
  ctx.restore();
}

export function kilometerContent(label: Label) {
  const canvas = document.createElement("canvas");
  const dpr = window.devicePixelRatio || 1;
  const width = 24 + Math.abs(label.dx);
  const height = 24 + Math.abs(label.dy);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.cssText = `display:block;width:${width}px;height:${height}px;pointer-events:none`;
  canvas.setAttribute("aria-label", `${label.point.km} 公里`);
  const x = 12 - Math.min(0, label.dx);
  const y = 12 - Math.min(0, label.dy);
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.scale(dpr, dpr);
    paintKilometer(ctx, { ...label, x, y });
  }
  return { content: canvas, offset: [-x, -y] };
}
