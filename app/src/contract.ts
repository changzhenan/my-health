import type {
  Activity, BodyCompositionData, DailyDetail, DailyRecord, EfficiencySnapshot,
  JournalData, ListData, Overview, PeriodSummary, RunningRecordsData,
} from "./types";
import type { CheckupsData } from "./types/checkups";
import type { Checkin, HealthCondition, WellnessData } from "../shared/wellness.mjs";

export type City = {
  name: string;
  first: string;
  ids: string[];
  km: number;
  nodes: [number, number][];
  // Endpoints followed by indexes into this city's activity IDs.
  edges: [number, number, ...number[]][];
};

export type Operation =
  | { id: string; type: "checkin"; entry: Checkin; baseUpdatedAt: string | null }
  | { id: string; type: "condition"; entry: HealthCondition; baseUpdatedAt: string | null };

export interface SyncLatestResponse {
  syncedAt: string | null;
  newActivitiesCount: number;
  weight?: { status: "updated" | "current"; kg: number } | { status: "missing" | "unavailable" };
  status: "ok" | "cooldown" | "in_progress" | "weight_only" | "error";
  retryAfterSeconds?: number;
  error?: string;
}

export interface SyncStatusResponse {
  syncedAt: string | null;
  lastVitalsSyncAt: string | null;
  lastPollAt: string | null;
  newActivitiesCount: number;
  status: string;
  inProgress: boolean;
  cooldownRemainingSeconds: number;
}

/** Successful JSON responses. Optional routes may return 404. */
export interface DashboardFiles {
  "overview.json": Overview;
  "activities.json": ListData<Activity>;
  "daily-trends.json": ListData<DailyRecord>;
  "weekly-summary.json": ListData<PeriodSummary>;
  "monthly-summary.json": ListData<PeriodSummary>;
  "body-composition.json": BodyCompositionData;
  "journal.json"?: JournalData;
  "running-records.json"?: RunningRecordsData;
  "efficiency.json"?: EfficiencySnapshot;
  "map-diary.json"?: { cities: City[] };
}

export type ReadRoutes = {
  [File in keyof DashboardFiles as `/data/dashboard/${File}`]: DashboardFiles[File];
} & {
  [date: `/api/health/daily/${string}`]: DailyDetail;
  [archive: `/data/raw/garmin/activities/${string}/${string}/activity_${string}.zip`]: ArrayBuffer;
  "/api/checkups": CheckupsData;
  [report: `/api/checkups/pdf/${string}.pdf`]: ArrayBuffer;
  "/api/wellness": WellnessData;
  "/api/sync/status": SyncStatusResponse;
};

export interface WriteRoutes {
  "/api/wellness": { body: Operation; response: WellnessData };
  "/api/sync/latest": { body: undefined; response: SyncLatestResponse };
}
