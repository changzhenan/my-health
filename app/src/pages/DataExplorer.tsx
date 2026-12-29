import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Download, Search } from "../icons";
import type { DashboardData } from "../types";
import { DASHBOARD_FILES, downloadAsCsv, downloadAsJson, filePayload, fileRows } from "../data";
import { dateLabel, num } from "../lib/format";
import { Card, Empty, Segmented } from "../components/ui";
import { tabActions } from "../lib/swipe";

type FileKey = keyof DashboardData;
type ViewMode = "table" | "json";
const PAGE_SIZE = 25;

const FIELD_NOTES: Record<string, string> = {
  date: "本地日期",
  started_at: "开始时间（本地）",
  sleep_duration_seconds: "睡眠时长",
  sleep_score: "Garmin 睡眠评分",
  hrv_last_night_average_ms: "夜间 HRV 均值",
  hrv_weekly_average_ms: "HRV 周均值",
  hrv_status: "HRV 状态",
  resting_heart_rate_bpm: "静息心率",
  average_stress_level: "全天平均压力",
  body_battery_latest: "最新 Body Battery",
  average_spo2_percent: "平均血氧",
  steps: "步数",
  distance_meters: "距离（米）",
  resting_kcal_per_day: "全天静息消耗（kcal）",
  calories_active_kcal: "动态热量（kcal）",
  calories_total_kcal: "原始总热量（kcal）",
  running_distance_meters: "跑步距离（米）",
  running_sessions: "跑步次数",
  running_duration_seconds: "跑步时长",
  total_duration_seconds: "总运动时长",
  activity_count: "活动数",
  strength_sessions: "力量训练次数",
};

function formatValue(value: unknown): string {
  if (value == null) return "—";
  if (typeof value === "number") return Number.isInteger(value) ? num(value) : num(value, 2);
  if (typeof value === "boolean") return value ? "是" : "否";
  if (typeof value === "object") return JSON.stringify(value);
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return dateLabel(text);
  return text;
}

function rawValue(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export default function DataExplorer({ data }: { data: DashboardData }) {
  const [fileKey, setFileKey] = useState<FileKey>("daily");
  const [view, setView] = useState<ViewMode>("table");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ column: string; direction: "asc" | "desc" } | null>(null);
  const [page, setPage] = useState(0);

  const meta = DASHBOARD_FILES.find((file) => file.key === fileKey) ?? DASHBOARD_FILES[0];
  const rows = useMemo(() => fileRows(data, fileKey), [data, fileKey]);
  const columns = useMemo(() => [...new Set(rows.flatMap((row) => Object.keys(row)))], [rows]);
  const payload = filePayload(data, fileKey);

  const filtered = useMemo(() => {
    const text = query.trim().toLowerCase();
    let result = rows;
    if (text) {
      result = rows.filter((row) => columns.some((column) => rawValue(row[column]).toLowerCase().includes(text)));
    }
    if (sort) {
      const factor = sort.direction === "asc" ? 1 : -1;
      result = [...result].sort((a, b) => {
        const va = a[sort.column];
        const vb = b[sort.column];
        if (va == null) return 1;
        if (vb == null) return -1;
        if (typeof va === "number" && typeof vb === "number") return (va - vb) * factor;
        return String(va).localeCompare(String(vb)) * factor;
      });
    }
    return result;
  }, [rows, columns, query, sort]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pageCount - 1);
  const pageRows = filtered.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE);

  return (
    <>
      <Card
        flush
        swipe={tabActions(["table", "json"], view, setView)}
        title="本地数据表（只读）"
        subtitle={`${meta.file} · ${meta.description} · 共 ${filtered.length}/${rows.length} 条，${columns.length} 个字段`}
        actions={
          <div style={{ display: "flex", gap: 6 }}>
            <Segmented
              options={[
                { value: "table", label: "表格" },
                { value: "json", label: "JSON" },
              ]}
              value={view}
              onChange={setView}
            />
            <button type="button" className="btn" onClick={() => downloadAsJson(meta.file, payload)}>
              <Download size={13} /> JSON
            </button>
            <button type="button" className="btn" onClick={() => downloadAsCsv(meta.file.replace(".json", ".csv"), rows)}>
              <Download size={13} /> CSV
            </button>
          </div>
        }
      >
        <div style={{ padding: "0 16px 12px", display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="chips">
            {DASHBOARD_FILES.map((file) => {
              const count = fileRows(data, file.key).length;
              return (
                <button
                  key={file.key}
                  type="button"
                  className={fileKey === file.key ? "chip is-active" : "chip"}
                  onClick={() => {
                    setFileKey(file.key);
                    setPage(0);
                    setQuery("");
                    setSort(null);
                  }}
                >
                  {file.title} <span className="chip__count">{count}</span>
                </button>
              );
            })}
          </div>

          <label className="search-box" style={{ maxWidth: 320 }}>
            <Search size={14} />
            <input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(0);
              }}
              placeholder="在全部字段中搜索…"
              aria-label="搜索原始数据"
            />
          </label>
        </div>

        {view === "json" ? (
          <div style={{ padding: "0 16px 16px" }}>
            <pre className="code-pre">{JSON.stringify(payload, null, 2)}</pre>
          </div>
        ) : (
          <>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    {columns.map((column) => (
                      <th
                        key={column}
                        onClick={() =>
                          setSort((prev) => ({
                            column,
                            direction: prev?.column === column && prev.direction === "asc" ? "desc" : "asc",
                          }))
                        }
                        style={{ cursor: "pointer" }}
                        title={FIELD_NOTES[column] ?? column}
                      >
                        {column}
                        {sort?.column === column ? (
                          sort.direction === "asc" ? (
                            <ArrowUp size={11} style={{ marginLeft: 3, verticalAlign: "-1px" }} />
                          ) : (
                            <ArrowDown size={11} style={{ marginLeft: 3, verticalAlign: "-1px" }} />
                          )
                        ) : null}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((row, index) => (
                    <tr key={index}>
                      {columns.map((column) => (
                        <td key={column} className="mono" style={{ fontSize: 11.5 }}>
                          {formatValue(row[column])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {filtered.length === 0 && (
              <div style={{ padding: 16 }}>
                <Empty text="没有匹配的记录" />
              </div>
            )}
            {filtered.length > PAGE_SIZE && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "10px 16px",
                  borderTop: "1px solid var(--line)",
                  fontSize: 12,
                  color: "var(--muted)",
                }}
              >
                <span>
                  第 {current + 1} / {pageCount} 页
                </span>
                <div style={{ display: "flex", gap: 6 }}>
                  <button type="button" className="btn" disabled={current === 0} onClick={() => setPage(current - 1)}>
                    上一页
                  </button>
                  <button type="button" className="btn" disabled={current >= pageCount - 1} onClick={() => setPage(current + 1)}>
                    下一页
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>

      <Card title="字段覆盖率" subtitle={`基于 ${rows.length} 条记录统计非空字段比例`}>
        <dl className="kv-grid">
          {columns.map((column) => {
            const valid = rows.filter((row) => row[column] != null).length;
            return (
              <div key={column} className="kv-item">
                <dt>{FIELD_NOTES[column] ?? column}</dt>
                <dd>
                  {valid}/{rows.length}
                </dd>
              </div>
            );
          })}
        </dl>
      </Card>
    </>
  );
}
