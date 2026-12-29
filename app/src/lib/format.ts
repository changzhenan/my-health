const intFmt = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 0 });
const oneFmt = new Intl.NumberFormat("zh-CN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function num(value?: number | null, digits = 0): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return digits === 0 ? intFmt.format(Math.round(value)) : oneFmt.format(value);
}

export function km(meters?: number | null, digits = 1): string {
  if (meters == null || !Number.isFinite(meters)) return "—";
  return (meters / 1000).toFixed(digits);
}

export function kmAxis(meters?: number | null): string {
  if (meters == null) return "—";
  return new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 1 }).format(meters / 1000);
}

/** 秒 → 6 小时 46 分 */
export function duration(seconds?: number | null): string {
  if (seconds == null || seconds <= 0) return "—";
  const totalMin = Math.round(seconds / 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m} 分钟`;
  if (m === 0) return `${h} 小时`;
  return `${h} 小时 ${m} 分`;
}

/** 秒 → 6:46 */
export function durationShort(seconds?: number | null): string {
  if (seconds == null || seconds <= 0) return "—";
  const totalMin = Math.round(seconds / 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}:${String(m).padStart(2, "0")}`;
}

/** 秒 → 4h 18m 或 45m */
export function durationCompact(seconds?: number | null): string {
  if (seconds == null || seconds <= 0) return "—";
  const totalMin = Math.round(seconds / 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

/** 秒 → 1:32:56 */
export function durationClock(seconds?: number | null): string {
  if (seconds == null || seconds <= 0) return "—";
  const totalSec = Math.round(seconds);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}

/** 秒/公里 → 5′32″ */
export function pace(secondsPerKm?: number | null): string {
  if (secondsPerKm == null || !Number.isFinite(secondsPerKm) || secondsPerKm <= 0) return "—";
  if (secondsPerKm > 3600) return "—";
  const totalSec = Math.round(secondsPerKm);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}′${String(s).padStart(2, "0")}″`;
}

export function percent(value?: number | null, digits = 0): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return `${value.toFixed(digits)}%`;
}

export function dateLabel(date: string): string {
  const d = new Date(`${date.slice(0, 10)}T00:00:00`);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

export function monthLabel(date: string): string {
  const d = new Date(`${date.slice(0, 10)}T00:00:00`);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function weekdayLabel(date: string): string {
  const d = new Date(`${date.slice(0, 10)}T00:00:00`);
  return ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][d.getDay()];
}

export function fullDate(date?: string | null): string {
  if (!date) return "—";
  const d = new Date(`${date.slice(0, 10)}T00:00:00`);
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`;
}

export function timeLabel(iso?: string | null): string {
  if (!iso) return "—";
  const match = iso.match(/T(\d{2}:\d{2})/);
  return match ? match[1] : "—";
}

/** ISO 周 → 周一日期 */
export function weekLabel(period: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(period)) return `${dateLabel(period)} 周`;
  const match = period.match(/(\d{4})-W(\d{2})/);
  if (!match) return period;
  const year = Number(match[1]);
  const week = Number(match[2]);
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const firstMonday = new Date(jan4.getTime() - ((jan4.getUTCDay() + 6) % 7) * 86400000);
  const monday = new Date(firstMonday.getTime() + (week - 1) * 7 * 86400000);
  return `${monday.getUTCMonth() + 1}/${monday.getUTCDate()} 周`;
}

export function signed(value: number, unit = ""): string {
  return `${value > 0 ? "+" : ""}${value.toFixed(1)}${unit}`;
}
