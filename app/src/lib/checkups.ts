import { healthFetch } from "../transport";
import type { PillTone } from "../components/ui";
import type {
  CheckupCompleteness,
  CheckupExam,
  CheckupExamStatus,
  CheckupLab,
  CheckupLabFlag,
  CheckupMetricMeta,
  CheckupReport,
  CheckupsData,
  CheckupSeverity,
} from "../types/checkups";

export async function loadCheckups(): Promise<CheckupsData> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 6000);
  try {
    const response = await healthFetch(`/api/checkups?v=${Date.now()}`, {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`读取体检数据失败（HTTP ${response.status}）`);
    }
    const payload = (await response.json()) as CheckupsData;
    const reports = [...(payload.reports ?? [])].sort((a, b) => b.year - a.year || b.date.localeCompare(a.date));
    return { ...payload, reports };
  } finally {
    window.clearTimeout(timer);
  }
}

export function isAbnormalLab(flag: CheckupLabFlag): boolean {
  return flag === "high" || flag === "low" || flag === "abnormal";
}

export function labFlagLabel(flag: CheckupLabFlag): string {
  switch (flag) {
    case "high":
      return "偏高 ↑";
    case "low":
      return "偏低 ↓";
    case "abnormal":
      return "异常";
    case "benign_high":
      return "良性 ↑";
    default:
      return "正常";
  }
}

export function labFlagShort(flag: CheckupLabFlag): string {
  switch (flag) {
    case "high":
      return "↑";
    case "low":
      return "↓";
    case "abnormal":
      return "!";
    case "benign_high":
      return "良性↑";
    default:
      return "";
  }
}

export function labFlagTone(flag: CheckupLabFlag): PillTone {
  switch (flag) {
    case "high":
    case "low":
    case "abnormal":
      return "warn";
    case "benign_high":
      return "ok";
    default:
      return "neutral";
  }
}

export function severityTone(severity: CheckupSeverity): PillTone {
  if (severity === "alert") return "alert";
  if (severity === "warn") return "warn";
  return "neutral";
}

export function severityLabel(severity: CheckupSeverity): string {
  if (severity === "alert") return "重点关注";
  if (severity === "warn") return "需随访";
  return "提示";
}

export function examStatusTone(status: CheckupExamStatus): PillTone {
  switch (status) {
    case "abnormal":
      return "alert";
    case "warn":
      return "warn";
    case "normal":
      return "ok";
    default:
      return "neutral";
  }
}

export function examStatusLabel(status: CheckupExamStatus): string {
  switch (status) {
    case "abnormal":
      return "异常";
    case "warn":
      return "关注";
    case "normal":
      return "正常";
    default:
      return "未查";
  }
}

export function completenessLabel(completeness: CheckupCompleteness): string {
  switch (completeness) {
    case "full":
      return "完整报告";
    case "partial":
      return "汇编整理版";
    default:
      return "概览";
  }
}

export interface AlignedLabRow {
  metric_key: string;
  name: string;
  short: string | null;
  category: string;
  category_label: string;
  unit: string | null;
  hasAnyAbnormal: boolean;
  hasDifferingRefs: boolean;
  testedCount: number;
  byYear: Record<number, CheckupLab | null>;
}

export function buildLabComparison(
  reports: CheckupReport[],
  metricsCatalog: CheckupMetricMeta[] = [],
): AlignedLabRow[] {
  const catalogMap = new Map(metricsCatalog.map((m) => [m.key, m]));
  const rowMap = new Map<string, AlignedLabRow>();

  // Seed order from catalog if present, then append any ad-hoc metrics from reports
  const seenKeys: string[] = [];
  const register = (key: string, lab: CheckupLab) => {
    let row = rowMap.get(key);
    if (!row) {
      const meta = catalogMap.get(key);
      row = {
        metric_key: key,
        name: meta?.name ?? lab.raw_name,
        short: meta?.short ?? lab.short ?? null,
        category: meta?.category ?? lab.category,
        category_label: meta?.category_label ?? lab.category_label,
        unit: meta?.unit ?? lab.unit ?? null,
        hasAnyAbnormal: false,
        hasDifferingRefs: false,
        testedCount: 0,
        byYear: {},
      };
      rowMap.set(key, row);
      seenKeys.push(key);
    }
    return row;
  };

  for (const report of reports) {
    for (const lab of report.labs) {
      const row = register(lab.metric_key, lab);
      row.byYear[report.year] = lab;
    }
  }

  const catalogOrder = new Map(metricsCatalog.map((m, idx) => [m.key, idx]));

  const rows = seenKeys.map((key) => {
    const row = rowMap.get(key)!;
    const refs = new Set<string>();
    let tested = 0;
    let abnormal = false;
    for (const report of reports) {
      const cell = row.byYear[report.year] ?? null;
      row.byYear[report.year] = cell;
      if (cell) {
        tested += 1;
        if (isAbnormalLab(cell.flag)) abnormal = true;
        if (cell.ref_range && cell.ref_range !== "—" && cell.ref_range !== "参考范围内") {
          refs.add(cell.ref_range.trim());
        }
      }
    }
    row.testedCount = tested;
    row.hasAnyAbnormal = abnormal;
    row.hasDifferingRefs = refs.size > 1;
    return row;
  });

  return rows.sort((a, b) => {
    const orderA = catalogOrder.get(a.metric_key) ?? 9999;
    const orderB = catalogOrder.get(b.metric_key) ?? 9999;
    if (orderA !== orderB) return orderA - orderB;
    return a.name.localeCompare(b.name, "zh-CN");
  });
}

export interface AlignedExamRow {
  exam_key: string;
  department: string;
  hasAnyIssue: boolean;
  byYear: Record<number, CheckupExam | null>;
}

const EXAM_ORDER = [
  "thyroid_us",
  "chest_xray",
  "cervical_spine",
  "ecg",
  "abdominal_us",
  "eye",
  "ent",
  "dental",
  "urine",
  "hp_breath",
  "stool_ob",
];

export function buildExamComparison(reports: CheckupReport[]): AlignedExamRow[] {
  const map = new Map<string, AlignedExamRow>();
  for (const report of reports) {
    for (const exam of report.exams) {
      let row = map.get(exam.exam_key);
      if (!row) {
        row = {
          exam_key: exam.exam_key,
          department: exam.department,
          hasAnyIssue: false,
          byYear: {},
        };
        map.set(exam.exam_key, row);
      }
      row.byYear[report.year] = exam;
      if (exam.status === "abnormal" || exam.status === "warn") {
        row.hasAnyIssue = true;
      }
    }
  }
  const rows = Array.from(map.values()).map((row) => {
    for (const report of reports) {
      if (!(report.year in row.byYear)) row.byYear[report.year] = null;
    }
    return row;
  });

  return rows.sort((a, b) => {
    const ia = EXAM_ORDER.indexOf(a.exam_key);
    const ib = EXAM_ORDER.indexOf(b.exam_key);
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    return a.department.localeCompare(b.department, "zh-CN");
  });
}
