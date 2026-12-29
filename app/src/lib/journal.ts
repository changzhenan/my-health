import { storageKey } from "../transport";
import type { Activity, JournalEntry, JournalResult, JournalWeekSummary } from "../types";
import { formatLocalDate, isRun, shiftDays, weekStart } from "./stats";

export interface RpeRecord {
  score: number;
  note?: string;
  updatedAt: string;
}

const RPE_STORAGE_KEY = storageKey("rpe");

export function loadRpeMap(): Record<string, RpeRecord> {
  try {
    const raw = window.sessionStorage.getItem(RPE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    return parsed as Record<string, RpeRecord>;
  } catch {
    return {};
  }
}

export function saveRpe(activityId: string, score: number, note?: string): Record<string, RpeRecord> {
  const clamped = Math.max(1, Math.min(10, Math.round(score)));
  const current = loadRpeMap();
  const next: Record<string, RpeRecord> = {
    ...current,
    [activityId]: {
      score: clamped,
      ...(note && note.trim() ? { note: note.trim() } : {}),
      updatedAt: new Date().toISOString(),
    },
  };
  window.sessionStorage.setItem(RPE_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function clearRpe(activityId: string): Record<string, RpeRecord> {
  const current = loadRpeMap();
  const next = { ...current };
  delete next[activityId];
  window.sessionStorage.setItem(RPE_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function rpeMeta(score: number): { label: string; color: string; tone: "ok" | "accent" | "warn" | "alert" } {
  if (score <= 3) return { label: "轻松恢复", color: "var(--c-recover)", tone: "ok" };
  if (score <= 6) return { label: "适中可控", color: "var(--c-train)", tone: "accent" };
  if (score <= 8) return { label: "吃力刺激", color: "var(--c-amber)", tone: "warn" };
  return { label: "极限力竭", color: "var(--c-heart)", tone: "alert" };
}

export interface JournalWeekGroup {
  from: string;
  to: string;
  items: JournalEntry[];
  done: number;
  partial: number;
  missed: number;
  pending: number;
  planned: number;
  decided: number;
  percent: number | null;
  summaryText: string;
  summarySource: "ai" | "auto";
  avgRpe: number | null;
}

export const RESULT_META: Record<Exclude<JournalResult, "">, { label: string; tone: "ok" | "warn" | "alert" }> = {
  done: { label: "完成", tone: "ok" },
  partial: { label: "部分完成", tone: "warn" },
  missed: { label: "未完成", tone: "alert" },
};

export function normalizeResult(result: JournalEntry["result"]): JournalResult {
  if (result === "done" || result === "partial" || result === "missed") return result;
  return "";
}

function effectiveEntryRpe(entry: JournalEntry, rpeMap?: Record<string, RpeRecord>): number | null {
  if (entry.activity_id && rpeMap?.[entry.activity_id]?.score != null) {
    return rpeMap[entry.activity_id].score;
  }
  if (entry.rpe != null && Number.isFinite(entry.rpe) && entry.rpe >= 1 && entry.rpe <= 10) {
    return Math.round(entry.rpe);
  }
  return null;
}

function activityKind(a: Activity) {
  if (isRun(a)) return "run";
  const text = [a.sport, a.sport_label, a.name].join(" ").toLowerCase();
  if (/pilates|普拉提/.test(text)) return "pilates";
  if (/strength|fitness|杠铃|力量/.test(text)) return "strength";
  if (/badminton|羽毛球/.test(text)) return "badminton";
  if (/swim|游泳/.test(text)) return "swim";
  if (/cycl|bike|骑行/.test(text)) return "bike";
}

const planKinds = {
  run: /跑|间歇|节奏|配速|马拉松|公里|km/i,
  strength: /力量|杠铃|上肢|核心|健身/,
  pilates: /普拉提/,
  badminton: /羽毛球/,
  swim: /游泳/,
  bike: /骑行/,
};

export function resolveJournalEntries(entries: JournalEntry[], activities: Activity[], today = formatLocalDate(new Date())): JournalEntry[] {
  const byDate = new Map<string, Activity[]>();
  for (const act of activities) {
    const list = byDate.get(act.date) ?? [];
    list.push(act);
    byDate.set(act.date, list);
  }

  const claimed = new Set<string>();
  for (const entry of entries) {
    // Feedback-only notes can coexist with a plan for the same activity.
    if (entry.plan?.trim() && entry.activity_id) claimed.add(entry.activity_id);
  }

  return entries.map((entry) => {
    const plan = entry.plan?.trim();
    if (!plan) return entry;
    const day = byDate.get(entry.date) ?? [];
    const result = normalizeResult(entry.result);
    if (/^完全休息/.test(plan)) {
      return !result && !entry.activity_id && entry.date < today && !day.length && activities.length
        ? { ...entry, result: "done" as const }
        : entry;
    }

    const intent = plan.replace(/(?:不加|不补|不做|避免|取消)[^，。；、]*/g, "");
    const ids = entry.activity_id ? [entry.activity_id] : [];
    const primary = day.find((a) => a.id === entry.activity_id);
    const matches = day.filter((a) => !claimed.has(a.id))
      .sort((a, b) => (b.duration_seconds ?? 0) - (a.duration_seconds ?? 0));
    for (const [kind, pattern] of Object.entries(planKinds)) {
      if (!pattern.test(intent) || (primary && activityKind(primary) === kind)) continue;
      const match = matches.find((a) => activityKind(a) === kind);
      if (match) {
        claimed.add(match.id);
        ids.push(match.id);
      }
    }
    if (!ids.length) return entry;
    return {
      ...entry,
      activity_id: ids[0],
      linkedActivityIds: ids,
      result: result || (primary || ids.length > (entry.activity_id ? 1 : 0) ? "done" : entry.result),
    };
  });
}

/**
 * Group journal entries within [start, end] by natural Monday-Sunday week.
 * Always count all planned items. Historical summaries supply text only.
 */
export function groupJournalWeeks(
  entries: JournalEntry[],
  start: string,
  end: string,
  summaries: JournalWeekSummary[] = [],
  rpeMap?: Record<string, RpeRecord>,
): JournalWeekGroup[] {
  const inRange = entries
    .filter((item) => item.date >= start && item.date <= end && (item.plan?.trim() || item.note?.trim()))
    .sort((a, b) => a.date.localeCompare(b.date));

  if (inRange.length === 0) return [];

  const summaryByWeek = new Map<string, JournalWeekSummary>();
  for (const s of summaries) {
    if (s.week_start) summaryByWeek.set(s.week_start, s);
  }

  const buckets = new Map<string, JournalEntry[]>();
  for (const entry of inRange) {
    const monday = weekStart(entry.date);
    const list = buckets.get(monday) ?? [];
    list.push(entry);
    buckets.set(monday, list);
  }

  return [...buckets.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([from, items]) => {
      let done = 0;
      let partial = 0;
      let missed = 0;
      let pending = 0;
      const rpes: number[] = [];

      for (const item of items) {
        const score = effectiveEntryRpe(item, rpeMap);
        if (score != null) rpes.push(score);

        if (!item.plan?.trim()) continue;
        const r = normalizeResult(item.result);
        if (r === "done") done += 1;
        else if (r === "partial") partial += 1;
        else if (r === "missed") missed += 1;
        else pending += 1;
      }

      const planned = done + partial + missed + pending;
      const decided = done + partial + missed;
      const percent = planned > 0 ? Math.round((done / planned) * 100) : null;
      const avgRpe = rpes.length > 0 ? Math.round((rpes.reduce((a, b) => a + b, 0) / rpes.length) * 10) / 10 : null;

      const ai = summaryByWeek.get(from);
      const aiText = ai?.summary?.trim() ?? "";
      const summarySource: "ai" | "auto" = aiText ? "ai" : "auto";
      let summaryText = aiText;
      if (!summaryText) {
        const parts: string[] = [];
        if (planned > 0) parts.push(`计划 ${planned} 项，完成 ${done} 项（${percent}%）`);
        if (pending > 0) parts.push(`待反馈 ${pending} 项`);
        if (avgRpe != null) parts.push(`均体感 ${avgRpe.toFixed(1)}/10`);
        summaryText = parts.join(" · ") || `本周记录 ${items.length} 条计划`;
      }

      return {
        from,
        to: shiftDays(from, 6),
        items,
        done,
        partial,
        missed,
        pending,
        planned,
        decided,
        percent,
        summaryText,
        summarySource,
        avgRpe,
      };
    });
}

export function getCurrentWeekPlanSummary(
  entries: JournalEntry[],
  anchorDate: string,
): { done: number; planned: number } | null {
  const from = weekStart(anchorDate);
  const to = shiftDays(from, 6);
  const groups = groupJournalWeeks(entries, from, to);
  if (groups.length === 0 || groups[0].planned === 0) return null;
  return { done: groups[0].done, planned: groups[0].planned };
}

export function getActivityFeedback(entries: JournalEntry[], activityId: string): JournalEntry[] {
  return entries.filter((entry) => (entry.activity_id === activityId || entry.linkedActivityIds?.includes(activityId)) && (entry.plan?.trim() || entry.note?.trim() || entry.rpe != null));
}

export { effectiveEntryRpe };
