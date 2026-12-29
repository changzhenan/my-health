import type { Activity, DailyRecord } from "../types";
export interface EnergyDay {
  date: string;
  resting: number | null;
  active: number | null;
  exercise: number | null;
  routine: number | null;
  mismatch: boolean;
  total: number | null;
}

export interface EnergyStack {
  resting: number;
  routine: number;
  exercise: number;
  total: number;
}

export function dailyEnergy(
  days: DailyRecord[],
  activities: Activity[],
  today: string,
  now: Date = new Date(),
): EnergyDay[] {
  const elapsedDay = (now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()) / 86400;
  const restingByDate = new Map(days.map(day => [day.date, day.resting_kcal_per_day]));
  const workouts = new Map<string, number | null>();
  for (const { date, calories_kcal, duration_seconds } of activities) {
    const previous = workouts.get(date);
    const bmr = restingByDate.get(date);
    if (previous === null || calories_kcal == null || duration_seconds == null || bmr == null) {
      workouts.set(date, null);
      continue;
    }
    const resting = bmr * duration_seconds / 86400;
    workouts.set(date, (previous ?? 0) + Math.max(0, calories_kcal - resting));
  }

  const activeByDate = new Map(days.map(day => [day.date, day.calories_active_kcal]));
  const displayDates = new Set([today, ...activeByDate.keys()]);
  return [...displayDates].filter(date => date <= today).sort().reverse().map(date => {
    const rate = restingByDate.get(date);
    const resting = rate == null ? null : Math.round(rate * (date === today ? elapsedDay : 1));
    const raw = activeByDate.get(date);
    const active = raw == null ? null : Math.round(raw);
    const workout = workouts.get(date);
    const exercise = workout === null ? null : Math.round(workout ?? 0);
    const mismatch = active != null && exercise != null && exercise > active;
    const routine = active == null || exercise == null || mismatch ? null : active - exercise;
    return {
      date,
      resting,
      active,
      exercise,
      routine,
      mismatch,
      total: active == null || resting == null ? null : resting + active,
    };
  });
}

export function energyStack(row: EnergyDay): EnergyStack | null {
  if (row.total == null || row.active == null || row.resting == null) return null;
  const exercise = row.exercise == null ? 0 : Math.min(row.exercise, row.active);
  const routine = row.routine ?? Math.max(0, row.active - exercise);
  return { resting: row.resting, routine, exercise, total: row.total };
}
