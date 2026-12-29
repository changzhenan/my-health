import { useMemo, useState } from "react";
import { Empty, Pill } from "./ui";
import {
  buildExamComparison,
  buildLabComparison,
  examStatusLabel,
  examStatusTone,
  labFlagShort,
} from "../lib/checkups";
import type { CheckupsData } from "../types/checkups";

type CompareSection = "labs" | "exams";

export function CheckupCompareView({ data }: { data: CheckupsData }) {
  const [section, setSection] = useState<CompareSection>("labs");
  const [onlyAbnormal, setOnlyAbnormal] = useState(true);
  const [onlyMultiYear, setOnlyMultiYear] = useState(false);
  const [catFilter, setCatFilter] = useState<string>("all");

  const chronoReports = useMemo(
    () => [...data.reports].sort((a, b) => a.year - b.year),
    [data.reports],
  );

  const labRows = useMemo(
    () => buildLabComparison(chronoReports, data.metrics),
    [chronoReports, data.metrics],
  );

  const examRows = useMemo(() => buildExamComparison(chronoReports), [chronoReports]);

  const categories = useMemo(() => {
    const seen = new Map<string, string>();
    for (const row of labRows) {
      if (!seen.has(row.category)) seen.set(row.category, row.category_label);
    }
    return Array.from(seen.entries()).map(([key, label]) => ({ key, label }));
  }, [labRows]);

  const filteredLabs = useMemo(() => {
    return labRows.filter((row) => {
      if (onlyAbnormal && !row.hasAnyAbnormal) return false;
      if (onlyMultiYear && row.testedCount < 2) return false;
      if (catFilter !== "all" && row.category !== catFilter) return false;
      return true;
    });
  }, [labRows, onlyAbnormal, onlyMultiYear, catFilter]);

  return (
    <div className="ck-stack">
      <div className="ck-subtabs ck-subtabs--2" role="tablist" aria-label="对比维度">
        <button
          type="button"
          role="tab"
          aria-selected={section === "labs"}
          className={`ck-subtab ${section === "labs" ? "is-active" : ""}`}
          onClick={() => setSection("labs")}
        >
          检验趋势
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === "exams"}
          className={`ck-subtab ${section === "exams" ? "is-active" : ""}`}
          onClick={() => setSection("exams")}
        >
          影像与专科演变
        </button>
      </div>

      {section === "labs" && (
        <div className="ck-stack">
          <div className="ck-chip-scroll" aria-label="筛选条件">
            <button
              type="button"
              className={`ck-chip ${onlyAbnormal ? "is-active" : ""}`}
              onClick={() => setOnlyAbnormal((v) => !v)}
            >
              仅异常项
            </button>
            <button
              type="button"
              className={`ck-chip ${onlyMultiYear ? "is-active" : ""}`}
              onClick={() => setOnlyMultiYear((v) => !v)}
            >
              多年共测
            </button>
            <button
              type="button"
              className={`ck-chip ${catFilter === "all" ? "is-active" : ""}`}
              onClick={() => setCatFilter("all")}
            >
              全部分类
            </button>
            {categories.map((cat) => (
              <button
                key={cat.key}
                type="button"
                className={`ck-chip ${catFilter === cat.key ? "is-active" : ""}`}
                onClick={() => setCatFilter(cat.key)}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <p className="ck-hint">不同机构参考值可能不同，各年均保留当年机构参考范围；未含项目标注「未查」</p>

          {filteredLabs.length === 0 ? (
            <Empty text="当前筛选条件下无匹配指标" />
          ) : (
            <div className="ck-list">
              {filteredLabs.map((row) => {
                const numericVals = chronoReports
                  .map((r) => row.byYear[r.year]?.value)
                  .filter((v): v is number => v != null && Number.isFinite(v));
                const maxVal = numericVals.length > 0 ? Math.max(...numericVals) : 0;

                return (
                  <article key={row.metric_key} className="card ck-trend-card">
                    <div className="ck-trend-card__head">
                      <div>
                        <div className="ck-trend-card__title">
                          <strong>{row.name}</strong>
                          {row.short && <span>{row.short}</span>}
                        </div>
                        <div className="ck-trend-card__sub">
                          {row.unit || row.category_label}
                          {row.hasDifferingRefs && <span className="ck-diff-ref"> · 参考值因院而异</span>}
                        </div>
                      </div>
                      {row.hasAnyAbnormal && <Pill tone="warn">曾异常</Pill>}
                    </div>

                    <div className="ck-trend-rows">
                      {chronoReports.map((rep) => {
                        const cell = row.byYear[rep.year];
                        const widthPct =
                          cell?.value != null && maxVal > 0 ? Math.max(10, Math.round((cell.value / maxVal) * 100)) : 0;
                        const badge = cell ? labFlagShort(cell.flag) : "";
                        return (
                          <div key={rep.id} className="ck-trend-row">
                            <div className="ck-trend-row__top">
                              <div className="ck-trend-row__year">
                                <strong className="tnum">{rep.year}</strong>
                                <span>{rep.institution_short ?? rep.institution}</span>
                              </div>
                              {cell ? (
                                <div className="ck-trend-row__val tnum">
                                  <span className={`ck-val--${cell.flag}`}>
                                    {cell.value_text ?? String(cell.value ?? "—")}
                                    {badge ? ` ${badge}` : ""}
                                  </span>
                                </div>
                              ) : (
                                <span className="ck-untested">未查</span>
                              )}
                            </div>

                            {cell && (
                              <div className="ck-trend-row__bottom">
                                {widthPct > 0 && (
                                  <div className="ck-bar-track" aria-hidden="true">
                                    <div
                                      className={`ck-bar-fill ck-bar-fill--${cell.flag}`}
                                      style={{ width: `${widthPct}%` }}
                                    />
                                  </div>
                                )}
                                {cell.ref_range && cell.ref_range !== "—" && (
                                  <span className="ck-trend-row__ref tnum">参考 {cell.ref_range}</span>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {section === "exams" && (
        <div className="ck-list">
          {examRows.map((row) => (
            <article key={row.exam_key} className="card ck-timeline-card">
              <div className="ck-timeline-card__head">
                <strong>{row.department}</strong>
                {row.hasAnyIssue && <Pill tone="warn">重点追踪</Pill>}
              </div>

              <div className="ck-timeline">
                {[...chronoReports].reverse().map((rep) => {
                  const cell = row.byYear[rep.year];
                  const isSkipped = !cell || cell.status === "skipped";
                  const status = cell?.status ?? "skipped";
                  return (
                    <div key={rep.id} className={`ck-timeline-node ck-timeline-node--${status}`}>
                      <span className="ck-timeline-dot" aria-hidden="true" />
                      <div className="ck-timeline-body">
                        <div className="ck-timeline-meta">
                          <span className="ck-timeline-year tnum">
                            {rep.year} · {rep.institution_short ?? rep.institution}
                          </span>
                          <Pill tone={examStatusTone(status)}>{examStatusLabel(status)}</Pill>
                        </div>
                        <p className={isSkipped ? "ck-untested" : "ck-timeline-text"}>
                          {cell?.summary || "本年未查"}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
