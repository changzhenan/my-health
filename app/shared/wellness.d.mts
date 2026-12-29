export interface Checkin {
  date: string;
  score: number | null;
  tags: string[];
  note: string;
  updatedAt: string;
}

export interface HealthCondition {
  id: string;
  tag: string;
  bodyPart: string;
  note: string;
  startedOn: string;
  recoveredOn: string | null;
  updatedAt: string;
}

export interface WellnessData {
  checkins: Checkin[];
  conditions: HealthCondition[];
}

export const WELLNESS_TAGS: ReadonlyArray<{ id: string; label: string; cap: number | null }>;
export function readinessRestriction(
  checkin: Checkin | undefined,
  conditions: HealthCondition[],
  date: string,
): { cap: number | null; labels: string[] };
