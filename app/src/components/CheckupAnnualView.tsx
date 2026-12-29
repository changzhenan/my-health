import { useEffect, useMemo, useState } from "react";
import { ChevronRight, Download } from "../icons";
import { Empty, Pill } from "./ui";
import {
  completenessLabel,
  examStatusLabel,
  examStatusTone,
  isAbnormalLab,
  labFlagLabel,
  labFlagShort,
  labFlagTone,
  severityLabel,
  severityTone,
} from "../lib/checkups";
import type { CheckupExamStatus, CheckupLab, CheckupReport } from "../types/checkups";

type AnnualSection = "findings" | "labs" | "exams";

const EXAM_STATUS_ORDER: Record<CheckupExamStatus, number> = {
  abnormal: 0,
  warn: 1,
  normal: 2,
  skipped: 3,
};

function formatVital(value: number | null | undefined, suffix: string): string | null {
  if (value == null || !Number.isFinite(value)) return null;
  return `${value}${suffix}`;
}

export function CheckupAnnualView({
  report,
  allReports,
}: {
  report: CheckupReport;
  allReports: CheckupReport[];
}) {
  const [section, setSection] = useState<AnnualSection>("findings");
  const [labFilter, setLabFilter] = useState<string>("all");
  const [expandedMetric, setExpandedMetric] = useState<string | null>(null);

  useEffect(() => {
    setLabFilter("all");
    setExpandedMetric(null);
  }, [report.id]);

  const chronoReports = useMemo(
    () => [...allReports].sort((a, b) => a.year - b.year),
    [allReports],
  );

  const historyByMetric = useMemo(() => {
    const map = new Map<string, Array<{ year: number; inst: string; lab: CheckupLab | null }>>();
    for (const r of chronoReports) {
      for (const lab of r.labs) {
        if (!map.has(lab.metric_key)) map.set(lab.metric_key, []);
      }
    }
    for (const key of map.keys()) {
      map.set(
        key,
        chronoReports.map((r) => ({
          year: r.year,
          inst: r.institution_short ?? r.institution,
          lab: r.labs.find((item) => item.metric_key === key) ?? null,
        })),
      );
    }
    return map;
  }, [chronoReports]);

  const categories = useMemo(() => {
    const seen = new Map<string, string>();
    for (const lab of report.labs) {
      if (!seen.has(lab.category)) seen.set(lab.category, lab.category_label);
    }
    return Array.from(seen.entries()).map(([key, label]) => ({ key, label }));
  }, [report.labs]);

  const abnormalLabCount = useMemo(
    () => report.labs.filter((lab) => isAbnormalLab(lab.flag)).length,
    [report.labs],
  );
  const alertCount = useMemo(
    () => report.findings.filter((f) => f.severity === "alert").length,
    [report.findings],
  );
  const abnormalExamCount = useMemo(
    () => report.exams.filter((e) => e.status === "abnormal" || e.status === "warn").length,
    [report.exams],
  );

  const filteredLabs = useMemo(() => {
    const list =
      labFilter === "all"
        ? report.labs
        : labFilter === "abnormal"
          ? report.labs.filter((lab) => isAbnormalLab(lab.flag))
          : report.labs.filter((lab) => lab.category === labFilter);
    return [...list].sort((a, b) => Number(isAbnormalLab(b.flag)) - Number(isAbnormalLab(a.flag)));
  }, [report.labs, labFilter]);

  const sortedExams = useMemo(
    () => [...report.exams].sort((a, b) => EXAM_STATUS_ORDER[a.status] - EXAM_STATUS_ORDER[b.status]),
    [report.exams],
  );

  const vitalItems = useMemo(() => {
    const v = report.vitals;
    if (!v) return [];
    const list: Array<{ label: string; value: string }> = [];
    if (v.bp_sys != null && v.bp_dia != null) list.push({ label: "血压", value: `${v.bp_sys}/${v.bp_dia}` });
    const bmi = formatVital(v.bmi, "");
    if (bmi) list.push({ label: "BMI", value: bmi });
    const weight = formatVital(v.weight_kg, " kg");
    if (weight) list.push({ label: "体重", value: weight });
    const height = formatVital(v.height_cm, " cm");
    if (height) list.push({ label: "身高", value: height });
    const waist = formatVital(v.waist_cm, " cm");
    if (waist) list.push({ label: "腰围", value: waist });
    const hr = formatVital(v.heart_rate_bpm, " bpm");
    if (hr) list.push({ label: "心率", value: hr });
    return list;
  }, [report.vitals]);

  return (
    <div className="ck-stack">
      <section className="card ck-summary-card">
        <div className="ck-summary-head">
          <div className="ck-summary-head__left">
            <div className="ck-summary-inst">{report.institution}</div>
            <div className="ck-summary-date tnum">
              {report.date} · {completenessLabel(report.completeness)}
            </div>
          </div>
          {report.pdf_available && report.pdf_url && /^\/api\/checkups\/pdf\/[a-zA-Z0-9_-]+\.pdf$/.test(report.pdf_url) && (
            <a className="ck-pdf-pill" href={report.pdf_url} target="_blank" rel="noopener noreferrer">
              <Download size={13} />
              <span>原始 PDF</span>
            </a>
          )}
        </div>

        <div className="ck-kpi-row">
          <button type="button" className="ck-kpi" onClick={() => setSection("findings")}>
            <strong className={alertCount > 0 ? "is-alert tnum" : "tnum"}>{alertCount}</strong>
            <span>重点关注</span>
          </button>
          <button
            type="button"
            className="ck-kpi"
            onClick={() => {
              setSection("labs");
              setLabFilter("abnormal");
            }}
          >
            <strong className={abnormalLabCount > 0 ? "is-warn tnum" : "tnum"}>{abnormalLabCount}</strong>
            <span>检验异常</span>
          </button>
          <button type="button" className="ck-kpi" onClick={() => setSection("exams")}>
            <strong className={abnormalExamCount > 0 ? "is-warn tnum" : "tnum"}>{abnormalExamCount}</strong>
            <span>影像/专科</span>
          </button>
        </div>

        {vitalItems.length > 0 && (
          <div className="ck-vitals-strip">
            {vitalItems.map((item) => (
              <div key={item.label} className="ck-vital-chip">
                <span>{item.label}</span>
                <strong className="tnum">{item.value}</strong>
              </div>
            ))}
          </div>
        )}

        {report.source_note && <p className="ck-source-note">{report.source_note}</p>}
      </section>

      <div className="ck-subtabs" role="tablist" aria-label="报告分区">
        <button
          type="button"
          role="tab"
          aria-selected={section === "findings"}
          className={`ck-subtab ${section === "findings" ? "is-active" : ""}`}
          onClick={() => setSection("findings")}
        >
          建议 <span className="tnum">{report.findings.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === "labs"}
          className={`ck-subtab ${section === "labs" ? "is-active" : ""}`}
          onClick={() => setSection("labs")}
        >
          检验 <span className="tnum">{report.labs.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === "exams"}
          className={`ck-subtab ${section === "exams" ? "is-active" : ""}`}
          onClick={() => setSection("exams")}
        >
          影像专科 <span className="tnum">{report.exams.length}</span>
        </button>
      </div>

      {section === "findings" && (
        <div className="ck-list">
          {report.findings.length === 0 ? (
            <Empty text="本年度无异常或待查项记录" />
          ) : (
            report.findings.map((item) => (
              <article key={item.id} className={`card ck-finding ck-finding--${item.severity}`}>
                <div className="ck-finding__top">
                  <Pill tone={severityTone(item.severity)}>{severityLabel(item.severity)}</Pill>
                  <div className="ck-finding__meta">
                    <span>{item.category}</span>
                    {item.department && <span>· {item.department}</span>}
                  </div>
                </div>
                <h4 className="ck-finding__title">{item.title}</h4>
                <p className="ck-finding__summary">{item.summary}</p>
                {item.advice && <div className="ck-finding__advice">{item.advice}</div>}
              </article>
            ))
          )}
        </div>
      )}

      {section === "labs" && (
        <div className="ck-stack">
          <div className="ck-chip-scroll" role="tablist" aria-label="检验分类">
            <button
              type="button"
              className={`ck-chip ${labFilter === "all" ? "is-active" : ""}`}
              onClick={() => setLabFilter("all")}
            >
              全部 {report.labs.length}
            </button>
            <button
              type="button"
              className={`ck-chip ${labFilter === "abnormal" ? "is-active" : ""}`}
              onClick={() => setLabFilter("abnormal")}
            >
              仅异常 {abnormalLabCount}
            </button>
            {categories.map((cat) => (
              <button
                key={cat.key}
                type="button"
                className={`ck-chip ${labFilter === cat.key ? "is-active" : ""}`}
                onClick={() => setLabFilter(cat.key)}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <p className="ck-hint">
            参考范围按「{report.institution_short ?? report.institution}」标准 · 点击任意指标可展开历年变化
          </p>

          {filteredLabs.length === 0 ? (
            <Empty text="当前筛选下无检验项目" />
          ) : (
            <div className="card ck-lab-list">
              {filteredLabs.map((lab) => {
                const open = expandedMetric === lab.metric_key;
                const history = historyByMetric.get(lab.metric_key) ?? [];
                return (
                  <div key={`${report.id}-${lab.metric_key}`} className={`ck-lab-item ${open ? "is-open" : ""}`}>
                    <button
                      type="button"
                      className="ck-lab-row"
                      aria-expanded={open}
                      onClick={() => setExpandedMetric(open ? null : lab.metric_key)}
                    >
                      <div className="ck-lab-row__left">
                        <div className="ck-lab-row__name">
                          <strong>{lab.raw_name}</strong>
                          {lab.short && <span>{lab.short}</span>}
                        </div>
                        <div className="ck-lab-row__sub">
                          <span className="tnum">参考 {lab.ref_range || "—"}</span>
                          {lab.note && <span> · {lab.note}</span>}
                        </div>
                      </div>
                      <div className="ck-lab-row__right">
                        <div className={`ck-lab-row__val tnum ck-val--${lab.flag}`}>
                          {lab.value_text ?? (lab.value != null ? String(lab.value) : "—")}
                          {lab.unit && <small>{lab.unit}</small>}
                        </div>
                        <div className="ck-lab-row__badge-row">
                          <Pill tone={labFlagTone(lab.flag)}>{labFlagLabel(lab.flag)}</Pill>
                          <ChevronRight size={14} className={`ck-chevron ${open ? "is-open" : ""}`} />
                        </div>
                      </div>
                    </button>

                    {open && (
                      <div className="ck-lab-history">
                        <div className="ck-lab-history__title">历年记录</div>
                        {history.map((h) => (
                          <div key={h.year} className={`ck-lab-history__row ${h.year === report.year ? "is-current" : ""}`}>
                            <div className="ck-lab-history__year">
                              <strong className="tnum">{h.year}</strong>
                              <span>{h.inst}</span>
                            </div>
                            {h.lab ? (
                              <div className="ck-lab-history__val tnum">
                                <span className={`ck-val--${h.lab.flag}`}>
                                  {h.lab.value_text ?? String(h.lab.value ?? "—")}
                                  {labFlagShort(h.lab.flag) ? ` ${labFlagShort(h.lab.flag)}` : ""}
                                </span>
                                {h.lab.ref_range && h.lab.ref_range !== "—" && (
                                  <small>参考 {h.lab.ref_range}</small>
                                )}
                              </div>
                            ) : (
                              <span className="ck-untested">未查</span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {section === "exams" && (
        <div className="ck-list">
          {sortedExams.length === 0 ? (
            <Empty text="本年度暂无影像与专科记录" />
          ) : (
            sortedExams.map((exam) => (
              <article key={`${report.id}-${exam.exam_key}`} className={`card ck-exam-card ck-exam-card--${exam.status}`}>
                <div className="ck-exam-card__head">
                  <strong>{exam.department}</strong>
                  <Pill tone={examStatusTone(exam.status)}>{examStatusLabel(exam.status)}</Pill>
                </div>
                <p className="ck-exam-card__summary">{exam.summary}</p>
                {exam.detail && exam.detail !== exam.summary && (
                  <p className="ck-exam-card__detail">{exam.detail}</p>
                )}
                {exam.advice && <div className="ck-finding__advice">{exam.advice}</div>}
              </article>
            ))
          )}
          {report.notes && report.notes.length > 0 && (
            <div className="card ck-notes-card">
              {report.notes.map((note, idx) => (
                <p key={idx}>{note}</p>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
