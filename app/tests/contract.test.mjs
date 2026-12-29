import test from "node:test";
import assert from "node:assert/strict";
import { demoFiles, demoResponse } from "../src/demo.ts";
import { dailyEnergy } from "../src/lib/energy.ts";

test("dashboard has sorted rows, consistent totals and no device identifiers", () => {
  const files = demoFiles(new Date(2030, 0, 1));
  const { items: activities, count } = files["activities.json"];
  const days = files["daily-trends.json"].items;
  assert.equal(count, activities.length);
  assert.equal(count, files["overview.json"].activity_count);
  assert.ok(activities.every(a => a.id.startsWith("demo-") && !a.detail_file));
  assert.equal(new Set(activities.map(a => a.id)).size, count);
  assert.ok(activities.every((a, i) => !i || activities[i - 1].date > a.date));
  assert.ok(days.every((d, i) => !i || days[i - 1].date < d.date));
  assert.equal(days.at(-1).date, "2030-01-01");
  assert.equal(files["weekly-summary.json"].items.at(-1).period, "2030-W01");
  for (const period of ["weekly", "monthly"]) {
    const rows = files[period + "-summary.json"].items;
    assert.equal(rows.reduce((n, row) => n + row.activity_count, 0), count);
    assert.equal(rows.reduce((n, row) => n + row.running_distance_meters, 0),
      files["overview.json"].running_distance_meters_total);
  }
});

test("demo charts use complete sleep stages, rolling HRV and training loads", () => {
  const files = demoFiles(new Date(2030, 0, 1));
  const days = files["daily-trends.json"].items;
  days.forEach((day, i) => {
    assert.equal(day.sleep_deep_seconds + day.sleep_light_seconds + day.sleep_rem_seconds, day.sleep_duration_seconds);
    const week = days.slice(Math.max(0, i - 6), i + 1);
    const average = week.reduce((sum, d) => sum + d.hrv_last_night_average_ms, 0) / week.length;
    assert.equal(day.hrv_weekly_average_ms, i < 6 ? null : average);
  });
  assert.ok(files["activities.json"].items.every(a => a.activity_training_load > 0));
});

test("demo answers required requests, fails closed on other routes, never claims device sync", async () => {
  for (const name of ["overview", "activities", "daily-trends", "weekly-summary", "monthly-summary", "body-composition"]) {
    const result = demoResponse(`/data/dashboard/${name}.json?v=1`);
    assert.equal((await result.json()).schema_version, "1.0");
  }
  for (const route of ["/api/unknown", "/data/dashboard/constructor", "/data/raw/unknown.zip"]) {
    assert.equal(demoResponse(route).status, 404);
  }
  assert.equal((await demoResponse("/api/sync/latest", { method: "POST" }).json()).status, "error");
});

test("demo check-in is idempotent by day", async () => {
  const entry = { date: "2030-01-01", score: 5, tags: [], note: "", updatedAt: "2030-01-01T00:00:00Z" };
  const body = JSON.stringify({ type: "checkin", id: "demo", entry, baseUpdatedAt: null });
  for (let i = 0; i < 2; i++) demoResponse("/api/wellness", { method: "POST", body });
  assert.deepEqual((await demoResponse("/api/wellness").json()).checkins, [entry]);
});

test("missing resting rate stays unknown, supplied rate is prorated once", () => {
  const date = "2030-01-01";
  const day = { date, calories_active_kcal: 300 };
  const noon = new Date(2030, 0, 1, 12);
  assert.equal(dailyEnergy([day], [], date, noon)[0].total, null);
  assert.equal(dailyEnergy([{ ...day, resting_kcal_per_day: 1600 }], [], date, noon)[0].total, 1100);
});
