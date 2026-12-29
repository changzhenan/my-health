import { persistent } from "../lib/offline-db";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, SubjectiveFeedback, X } from "../icons";
import { WELLNESS_TAGS, type HealthCondition } from "../../shared/wellness.mjs";
import { useWellness } from "../lib/wellness";
import { daysBetween } from "../lib/stats";

export function WellnessEntry({ today }: { today: string }) {
  const wellness = useWellness();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(today);
  const saved = wellness.checkins.find((entry) => entry.date === date);
  const [score, setScore] = useState<number | null>(saved?.score ?? null);
  const [tags, setTags] = useState<string[]>(saved?.tags ?? []);
  const [note, setNote] = useState(saved?.note ?? "");
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState<"close" | { nextDate: string } | null>(null);
  const saving = useRef(false);
  const [saveError, setSaveError] = useState("");
  const [message, setMessage] = useState("");
  const [conditionTag, setConditionTag] = useState("sprain");
  const [bodyPart, setBodyPart] = useState("");
  const [startedOn, setStartedOn] = useState(today);
  const [conditionNote, setConditionNote] = useState("");
  const [editing, setEditing] = useState<HealthCondition | null>(null);
  const [showConditionForm, setShowConditionForm] = useState(false);
  const disabled = !wellness.ready || wellness.busy;

  useEffect(() => {
    if (!dirty) {
      setScore(saved?.score ?? null);
      setTags(saved?.tags ?? []);
      setNote(saved?.note ?? "");
    }
  }, [saved, dirty]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPending("close");
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!pending || saving.current || (dirty && disabled)) return;
    const nextDate = pending === "close" ? null : pending.nextDate;
    async function finishDaily() {
      saving.current = true;
      try {
        if (dirty) await wellness.saveCheckin({ date, score, tags, note: note.trim() });
        setDirty(false);
        setSaveError("");
        setMessage("");
        if (nextDate) setDate(nextDate);
        else setOpen(false);
      } catch (reason) {
        setSaveError(reason instanceof Error ? reason.message : "保存失败");
      } finally {
        saving.current = false;
        setPending(null);
      }
    }
    void finishDaily();
  }, [pending, dirty, disabled, wellness, date, score, tags, note]);

  function openSheet() {
    setDate(today);
    setDirty(false);
    setEditing(null);
    setShowConditionForm(false);
    setMessage("");
    setOpen(true);
  }

  function changeDate(next: string) {
    if (next && next <= today && next !== date) setPending({ nextDate: next });
  }

  async function saveCondition() {
    try {
      await wellness.saveCondition({
        id: editing?.id ?? crypto.randomUUID(), tag: conditionTag, bodyPart: bodyPart.trim(),
        note: conditionNote.trim(), startedOn, recoveredOn: editing?.recoveredOn ?? null,
      });
      setEditing(null);
      setShowConditionForm(false);
      setBodyPart("");
      setConditionNote("");
      setMessage(persistent ? "伤病记录已在本机保存" : "伤病记录已添加到当前页面");
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "保存失败");
    }
  }

  async function recover(condition: HealthCondition) {
    try {
      await wellness.saveCondition({ ...condition, recoveredOn: today });
      setMessage("已标记恢复；历史伤病记录会保留");
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "保存失败");
    }
  }

  function editCondition(condition: HealthCondition) {
    setEditing(condition);
    setConditionTag(condition.tag);
    setBodyPart(condition.bodyPart);
    setConditionNote(condition.note);
    setStartedOn(condition.startedOn);
    setShowConditionForm(true);
  }

  const todayCheckin = wellness.checkins.find((entry) => entry.date === today);
  const active = wellness.conditions.filter((condition) => !condition.recoveredOn);
  const recovered = wellness.conditions.filter((condition) => condition.recoveredOn);
  const tagLabel = (tag: string) => WELLNESS_TAGS.find((item) => item.id === tag)?.label ?? tag;
  const summary = [
    todayCheckin?.score != null ? `${todayCheckin.score}/10` : null,
    active.length ? `伤病 ${active.length}` : null,
  ].filter(Boolean).join(" · ");

  return (
    <>
      <button
        type="button"
        className={`wellness-trigger ${active.length ? "wellness-trigger--alert" : ""}`.trim()}
        onClick={openSheet}
        aria-label={`今日状态与伤病${summary ? `，${summary}` : ""}`}
      >
        <SubjectiveFeedback size={14} />
        <span>状态</span>
        {summary && <b>{summary}</b>}
      </button>
      {open && createPortal(
        <div
          className="sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="wellness-dialog-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) setPending("close");
          }}
        >
          <div className="settings-sheet wellness-sheet" onClick={(event) => event.stopPropagation()}>
            <div className="settings-sheet__handle" aria-hidden="true" />
            <header className="settings-sheet__head">
              <div>
                <h2 id="wellness-dialog-title">今日状态与伤病</h2>
                <p className={`wellness-sync ${saveError || wellness.error ? "is-warn" : ""}`.trim()} role="status">
                  {pending && dirty ? "保存中" : saveError ? saveError : dirty ? "关闭时自动保存" :
                    !wellness.ready ? "读取中" : wellness.busy ? "同步中" : wellness.pendingCount
                    ? `${wellness.pendingCount} 项待同步` : wellness.error ? "服务未连接" : "已同步"}
                </p>
                {saveError && !pending && <button type="button" className="wellness-link" onClick={() => {
                  setDirty(false);
                  setSaveError("");
                  setOpen(false);
                }}>放弃本次修改并关闭</button>}
              </div>
              <button type="button" className="icon-btn" onClick={() => setPending("close")} aria-label="关闭状态与伤病">
                <X size={16} />
              </button>
            </header>
            <section className="wellness-section" aria-labelledby="wellness-daily-title">
              <h3 id="wellness-daily-title">状态评分</h3>
              <div className="wellness-form" inert={!wellness.ready || !!pending}>
                <label>记录日期<input type="date" value={date} max={today} required
                  onChange={(event) => changeDate(event.target.value)} /></label>
                <div className="wellness-score" role="group" aria-label="今日状态评分，1 最差，10 最好">
                  {Array.from({ length: 10 }, (_, index) => index + 1).map((value) => (
                    <button key={value} type="button" aria-pressed={score === value} className={score === value ? "is-selected" : ""}
                      onClick={() => { setScore(value); setDirty(true); }}>{value}</button>
                  ))}
                </div>
                <div className="wellness-hint"><span>1 很差 · 5 一般 · 10 很好</span>
                  <button type="button" className="wellness-link" onClick={() => { setScore(null); setDirty(true); }}>不评分</button>
                </div>
                <div className="wellness-tags" role="group" aria-label="状态标签">
                  {WELLNESS_TAGS.map((tag) => (
                    <button key={tag.id} type="button" aria-pressed={tags.includes(tag.id)}
                      className={`${tags.includes(tag.id) ? "is-selected" : ""} ${tag.cap === 49 ? "wellness-tag--injury" : ""}`}
                      onClick={() => {
                        setTags(tags.includes(tag.id) ? tags.filter((item) => item !== tag.id) : [...tags, tag.id]);
                        setDirty(true);
                      }}>{tag.label}{tag.cap != null ? ` · ≤${tag.cap}` : ""}</button>
                  ))}
                </div>
                <label>备注<textarea value={note} maxLength={2000} rows={2} placeholder="例如：昨天打球后小腿发沉"
                  onChange={(event) => { setNote(event.target.value); setDirty(true); }} /></label>
                <p className="wellness-hint">关闭或切换日期时自动保存。评分仅影响当天，伤病标签会持续生效，请在下方标记恢复。</p>
              </div>
            </section>
            <section className="wellness-section" aria-labelledby="wellness-condition-title">
              <div className="wellness-section__head">
                <h3 id="wellness-condition-title">伤病与持续不适</h3>
                <button type="button" className="wellness-link" onClick={() => {
                  setEditing(null); setConditionTag("sprain"); setBodyPart(""); setStartedOn(today); setConditionNote("");
                  setShowConditionForm(!showConditionForm);
                }}><Plus size={12} /> 记录</button>
              </div>
              {active.length > 0 && <div className="wellness-conditions" aria-label="当前伤病">
                {active.map((condition) => (
                  <div key={condition.id} className="wellness-condition">
                    <div><strong>{tagLabel(condition.tag)}{condition.bodyPart ? ` · ${condition.bodyPart}` : ""}</strong>
                      <p>{condition.startedOn} 起 · 已记录 {daysBetween(condition.startedOn, today)} 天</p>
                      {condition.note && <p>{condition.note}</p>}</div>
                    <div className="wellness-actions">
                      <button type="button" className="wellness-link" disabled={disabled} onClick={() => editCondition(condition)}>编辑</button>
                      <button type="button" className="btn" disabled={disabled || condition.startedOn > today} onClick={() => void recover(condition)}>已恢复</button>
                    </div>
                  </div>
                ))}
              </div>}
              {showConditionForm && <form className="wellness-form wellness-condition-form" onSubmit={(event) => { event.preventDefault(); void saveCondition(); }}>
                <label>类型<select value={conditionTag} onChange={(event) => setConditionTag(event.target.value)}>
                  {WELLNESS_TAGS.filter((tag) => tag.cap != null).map((tag) => <option key={tag.id} value={tag.id}>{tag.label} · 上限 {tag.cap}</option>)}
                </select></label>
                <label>部位<input value={bodyPart} maxLength={100} placeholder="例如：右脚踝、左膝" onChange={(event) => setBodyPart(event.target.value)} /></label>
                <label>开始日期<input type="date" value={startedOn} max={editing?.recoveredOn ?? today} required onChange={(event) => setStartedOn(event.target.value)} /></label>
                <label>备注<textarea value={conditionNote} rows={2} maxLength={2000} onChange={(event) => setConditionNote(event.target.value)} /></label>
                <button className="btn btn--primary" disabled={disabled || !startedOn}>{editing ? "保存伤病修改" : "开始追踪"}</button>
              </form>}
              {recovered.length > 0 && <details className="wellness-history"><summary>已恢复伤病 · {recovered.length} 项</summary>
                {recovered.map((condition) => <div key={condition.id} className="wellness-condition">
                  <div><strong>{tagLabel(condition.tag)}{condition.bodyPart ? ` · ${condition.bodyPart}` : ""}</strong>
                    <p>{condition.startedOn} → {condition.recoveredOn} · 持续 {Math.max(0, daysBetween(condition.startedOn, condition.recoveredOn!))} 天</p>
                    {condition.note && <p>{condition.note}</p>}
                  </div>
                </div>)}
              </details>}
            </section>
            {wellness.checkins.length > 0 && <details className="wellness-history wellness-recent"><summary>最近状态记录 · {wellness.checkins.length} 条</summary>
              {wellness.checkins.slice(0, 14).map((entry) => <button type="button" key={entry.date} className="wellness-history-row"
                onClick={() => changeDate(entry.date)}>
                <strong>{entry.date} · {entry.score == null ? "未评分" : `${entry.score}/10`}</strong>
                <span>{entry.tags.map(tagLabel).join("、")}{entry.note ? ` · ${entry.note}` : ""}</span>
              </button>)}
            </details>}
            <div className="wellness-status" role="status">
              {message && <p>{message}</p>}
              {wellness.error && <p>{wellness.pendingCount ? (persistent ? "本机记录已保留，尚未同步。" : "尚未同步，刷新会丢失修改。") : ""}{wellness.error}
                <button type="button" className="wellness-link" disabled={disabled} onClick={() => void wellness.sync()}>重试同步</button>
              </p>}
              {wellness.conflict && <button type="button" className="btn" disabled={disabled} onClick={() => {
                if (window.confirm("放弃本机所有待同步修改，采用服务端记录？")) {
                  setDirty(false);
                  setSaveError("");
                  void wellness.discardPending();
                }
              }}>放弃本机待同步修改，采用服务端记录</button>}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
