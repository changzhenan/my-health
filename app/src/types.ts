export interface Overview {
  schema_version: string;
  generated_from: string;
  activity_count: number;
  running_distance_meters_total: number;
  latest_activity: Activity | null;
  latest_daily_record: LatestDaily | null;
}

export interface LatestDaily {
  date: string;
  sleep_duration_seconds?: number | null;
  sleep_score?: number | null;
  steps?: number | null;
  distance_meters?: number | null;
  calories_total_kcal?: number | null;
  resting_heart_rate_bpm?: number | null;
  body_battery_latest?: number | null;
}

export interface Activity {
  id: string;
  date: string;
  started_at?: string | null;
  name: string;
  sport: string;
  sport_label?: string | null;
  duration_seconds?: number | null;
  distance_meters?: number | null;
  calories_kcal?: number | null;
  average_heart_rate_bpm?: number | null;
  average_pace_seconds_per_km?: number | null;
  detail_file?: string | null;
  steps?: number | null;
  ground_contact_time_ms?: number | null;
  stride_length_cm?: number | null;
  vertical_oscillation_cm?: number | null;
  vertical_ratio_percent?: number | null;
  average_power_watts?: number | null;
  normalized_power_watts?: number | null;
  total_work_kj?: number | null;
  activity_training_load?: number | null;
  training_effect_label?: string | null;
  workout_compliance_score?: number | null;
  average_grade_adjusted_speed_mps?: number | null;
  average_gap_seconds_per_km?: number | null;
  body_battery_diff?: number | null;
  water_estimated_ml?: number | null;
  vigorous_intensity_minutes?: number | null;
  moderate_intensity_minutes?: number | null;
  aerobic_training_effect?: number | null;
  anaerobic_training_effect?: number | null;
}

export interface DailyRecord {
  resting_kcal_per_day?: number | null;
  date: string;
  calories_active_kcal?: number | null;
  sleep_duration_seconds?: number | null;
  sleep_score?: number | null;
  sleep_deep_seconds?: number | null;
  sleep_light_seconds?: number | null;
  sleep_rem_seconds?: number | null;
  sleep_awake_seconds?: number | null;
  sleep_average_stress_level?: number | null;
  sleep_lowest_spo2_percent?: number | null;
  sleep_average_respiration_bpm?: number | null;
  sleep_need_minutes?: number | null;
  next_sleep_need_minutes?: number | null;
  hrv_last_night_average_ms?: number | null;
  hrv_weekly_average_ms?: number | null;
  hrv_last_night_5min_high_ms?: number | null;
  hrv_baseline_low_ms?: number | null;
  hrv_baseline_high_ms?: number | null;
  hrv_status?: string | null;
  steps?: number | null;
  distance_meters?: number | null;
  calories_total_kcal?: number | null;
  resting_heart_rate_bpm?: number | null;
  average_stress_level?: number | null;
  body_battery_latest?: number | null;
  average_spo2_percent?: number | null;
}

export interface HrvReading {
  time_local?: string | null;
  value_ms?: number | null;
}

export interface DailyDetail {
  date: string;
  hrv?: {
    last_night_average_ms?: number | null;
    weekly_average_ms?: number | null;
    last_night_5min_high_ms?: number | null;
    status?: string | null;
    baseline?: {
      unbalanced_low_upper_ms?: number | null;
      balanced_low_ms?: number | null;
      balanced_high_ms?: number | null;
    } | null;
    readings?: HrvReading[];
  } | null;
  sleep?: {
    duration_seconds?: number | null;
    deep_seconds?: number | null;
    light_seconds?: number | null;
    rem_seconds?: number | null;
    awake_seconds?: number | null;
    average_stress_level?: number | null;
    lowest_spo2_percent?: number | null;
    average_respiration_bpm?: number | null;
    sleep_need_minutes?: number | null;
    next_sleep_need_minutes?: number | null;
  } | null;
}

export interface PeriodSummary {
  period: string;
  activity_count: number;
  running_sessions: number;
  running_distance_meters: number;
  running_duration_seconds: number;
  strength_sessions: number;
  total_duration_seconds: number;
}

export interface ListData<T> {
  schema_version: string;
  count: number;
  items: T[];
}

export type MeasurementPeriod = "morning" | "evening" | "other";

export interface BodyCompositionRecord {
  measurement_id: string;
  date: string;
  measured_at?: number | string | null;
  local_time?: string | null;
  period?: MeasurementPeriod | null;
  metrics: {
    weight_kg?: number | null;
    body_fat_percent?: number | null;
    muscle_mass_kg?: number | null;
    bone_mass_kg?: number | null;
    body_water_percent?: number | null;
    bmi?: number | null;
    visceral_fat?: number | null;
    physique_rating?: number | null;
  };
}

export interface EveningMorningDelta {
  evening_date: string;
  evening_time?: string | null;
  evening_weight_kg: number;
  morning_date: string;
  morning_time?: string | null;
  morning_weight_kg: number;
  delta_kg: number;
}

export interface BodyCompositionData {
  schema_version: string;
  generated_from: string;
  measurement_count: number;
  day_count: number;
  comparison?: string | null;
  morning_window_local?: string | null;
  morning_count?: number | null;
  evening_count?: number | null;
  other_count?: number | null;
  morning_day_count?: number | null;
  description?: string | null;
  items: BodyCompositionRecord[];
  daily: BodyCompositionRecord[];
  evening_morning_deltas?: EveningMorningDelta[];
}

export type JournalResult = "" | "done" | "partial" | "missed";

export interface JournalEntry {
  id: string;
  date: string;
  plan?: string | null;
  result?: JournalResult | null;
  note?: string | null;
  activity_id?: string | null;
  linkedActivityIds?: string[]; // Derived from synced activities, never persisted.
  rpe?: number | null;
}

export interface JournalWeekSummary {
  week_start: string;
  completion_percent?: number | null;
  summary?: string | null;
}

export interface JournalData {
  schema_version: string;
  count: number;
  items: JournalEntry[];
  summaries?: JournalWeekSummary[];
}

export interface EfficiencyBand {
  name: string;
  min: number;
  max: number;
}

export interface EfficiencySnapshotValue {
  value: number | null;
  count: number;
  temperature_c: number | null;
  humidity_percent: number | null;
  wind_speed_kmh: number | null;
  precipitation_mm: number | null;
}

export interface EfficiencySnapshotPoint {
  label: string;
  pace_at_heart_rate: Array<EfficiencySnapshotValue | null>;
  heart_rate_at_pace: Array<EfficiencySnapshotValue | null>;
}

export interface RunBands {
  id: string;
  heart_rate_at_pace: Array<number | null>;
  temperature_c: number | null;
  humidity_percent: number | null;
}

export interface EfficiencySnapshot {
  run_bands?: RunBands[];
  schema_version: string;
  generated_at: string;
  generated_from: string;
  window_start: string | null;
  window_end: string;
  days: number;
  eligible_activities: number;
  weather_matched_activities: number;
  weather_missing_activities: number;
  bands?: {
    heart_rate: EfficiencyBand[];
    pace: EfficiencyBand[];
  };
  months: EfficiencySnapshotPoint[];
  weather_groups: EfficiencySnapshotPoint[];
}

export interface DashboardData {
  overview: Overview;
  activities: ListData<Activity>;
  daily: ListData<DailyRecord>;
  weekly: ListData<PeriodSummary>;
  monthly: ListData<PeriodSummary>;
  bodyComposition: BodyCompositionData;
  journal?: JournalData;
  runningRecords?: RunningRecordsData | null;
}

export interface RunningRecord {
  key: string;
  label: string;
  distance_meters: number | null;
  effort: {
    activity_id: string;
    duration_seconds: number | null;
    start_offset_seconds: number;
  } | null;
}

export interface RunningRecordsData {
  schema_version: string;
  running_activities: number;
  analyzed_activities: number;
  items: RunningRecord[];
}

export type RangeKey = "week" | "month" | "year" | "all" | "30" | "90" | "custom";
export type PageKey = "overview" | "training" | "recovery" | "activities" | "body" | "energy" | "data" | "checkups" | "map-diary" | "running-records";

export interface DateWindow {
  range: RangeKey;
  offset: number;
  canNext: boolean;
  start: string;
  end: string;
  prevStart: string | null;
  prevEnd: string | null;
  dayCount: number;
  label: string;
  displayRange: string;
}
