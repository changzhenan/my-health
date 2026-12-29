import { useEffect, useState } from "react";
import { Card, Empty, Segmented } from "../components/ui";
import { CheckupAnnualView } from "../components/CheckupAnnualView";
import { CheckupCompareView } from "../components/CheckupCompareView";
import { loadCheckups } from "../lib/checkups";
import type { CheckupsData } from "../types/checkups";
import "./Checkups.css";

type ViewMode = "annual" | "compare";

export default function Checkups() {
  const [data, setData] = useState<CheckupsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<ViewMode>("annual");
  const [selectedId, setSelectedId] = useState<string>("");

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    loadCheckups()
      .then((res) => {
        if (!alive) return;
        setData(res);
        if (res.reports.length > 0) setSelectedId(res.reports[0].id);
      })
      .catch((err) => {
        if (!alive) return;
        setError(err instanceof Error ? err.message : "体检数据读取失败");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="empty" role="status">
        正在读取历年体检报告…
      </div>
    );
  }

  if (error) {
    return <Empty text={error} />;
  }

  if (!data || data.reports.length === 0) {
    return (
      <div className="ck-shell">
        <Card title="体检报告" subtitle="暂无本地体检数据">
          <Empty text="接入体检接口后可查看年度报告。" />
        </Card>
      </div>
    );
  }

  const activeReport = data.reports.find((r) => r.id === selectedId) ?? data.reports[0];

  return (
    <div className="ck-shell ck-stack">
      <div className="ck-mode-switch">
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: "annual", label: "年度报告" },
            { value: "compare", label: "趋势对比" },
          ]}
        />
      </div>

      {mode === "annual" && (
        <>
          <div className="ck-year-strip" role="tablist" aria-label="选择体检年份">
            {data.reports.map((report) => {
              const active = report.id === activeReport.id;
              const alerts = report.findings.filter((f) => f.severity === "alert").length;
              return (
                <button
                  key={report.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`ck-year-pill ${active ? "is-active" : ""}`}
                  onClick={() => setSelectedId(report.id)}
                >
                  <span className="ck-year-pill__top">
                    <strong className="tnum">{report.year}</strong>
                    {alerts > 0 && <span className="ck-dot" aria-label={`${alerts} 项重点关注`} />}
                  </span>
                  <span className="ck-year-pill__inst">{report.institution_short ?? report.institution}</span>
                </button>
              );
            })}
          </div>
          <CheckupAnnualView report={activeReport} allReports={data.reports} />
        </>
      )}

      {mode === "compare" && <CheckupCompareView data={data} />}
    </div>
  );
}
