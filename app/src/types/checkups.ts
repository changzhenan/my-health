export type CheckupCompleteness = "summary" | "partial" | "full";
export type CheckupSeverity = "alert" | "warn" | "info";
export type CheckupLabFlag = "normal" | "high" | "low" | "abnormal" | "benign_high";
export type CheckupExamStatus = "normal" | "abnormal" | "warn" | "skipped";

export interface CheckupMetricMeta {
  key: string;
  name: string;
  short?: string | null;
  category: string;
  category_label: string;
  unit?: string | null;
}

export interface CheckupVitals {
  age?: number | null;
  height_cm?: number | null;
  weight_kg?: number | null;
  bmi?: number | null;
  waist_cm?: number | null;
  bp_sys?: number | null;
  bp_dia?: number | null;
  heart_rate_bpm?: number | null;
}

export interface CheckupFinding {
  id: string;
  track_key?: string | null;
  title: string;
  category: string;
  severity: CheckupSeverity;
  summary: string;
  advice?: string | null;
  department?: string | null;
}

export interface CheckupLab {
  metric_key: string;
  raw_name: string;
  short?: string | null;
  category: string;
  category_label: string;
  value?: number | null;
  value_text?: string | null;
  unit?: string | null;
  ref_range?: string | null;
  flag: CheckupLabFlag;
  note?: string | null;
}

export interface CheckupExam {
  exam_key: string;
  department: string;
  status: CheckupExamStatus;
  summary: string;
  detail?: string | null;
  advice?: string | null;
}

export interface CheckupReport {
  id: string;
  year: number;
  date: string;
  institution: string;
  institution_short?: string | null;
  completeness: CheckupCompleteness;
  source_note?: string | null;
  pdf_file?: string | null;
  pdf_available?: boolean;
  pdf_url?: string | null;
  vitals?: CheckupVitals | null;
  findings: CheckupFinding[];
  labs: CheckupLab[];
  exams: CheckupExam[];
  notes?: string[];
}

export interface CheckupsData {
  schema_version: string;
  updated_at?: string | null;
  metrics?: CheckupMetricMeta[];
  reports: CheckupReport[];
}
