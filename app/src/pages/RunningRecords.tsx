import { ChevronRight, Trophy } from "../icons";
import type { Activity, RunningRecordsData } from "../types";
import { durationClock, fullDate, km, pace } from "../lib/format";
import { Card, Empty } from "../components/ui";
import "./RunningRecords.css";

interface Props {
  records?: RunningRecordsData | null;
  activities: Activity[];
  onOpenActivity: (activity: Activity, sequence: Activity[]) => void;
}

export default function RunningRecords({ records, activities, onOpenActivity }: Props) {
  if (!records) return <Empty text="跑步记录暂未同步，请联网刷新后重试" />;
  const lookup = new Map(activities.map((activity) => [activity.id, activity]));
  const sequence = Array.from(new Set(records.items.flatMap((record) => record.effort?.activity_id ?? [])))
    .flatMap((id) => lookup.get(id) ?? []);

  return (
    <div className="page-stack">
      <Card title="个人跑步记录" subtitle="每一次突破，都有迹可循" actions={<Trophy size={22} className="running-records__trophy" />}>
        <p className="running-records__intro">
          已分析 {records.analyzed_activities} / {records.running_activities} 次跑步的距离采样。
          各距离成绩取单次跑步中最快的连续路段，按实际经过时间计算，包含暂停；
          端点在相邻采样间插值。最长记录取单次跑步总距离。
        </p>
        {records.analyzed_activities < records.running_activities && (
          <p className="running-records__intro">缺少 FIT 距离采样的活动暂不参与最快用时评选。</p>
        )}
      </Card>
      <div className="running-records__grid">
        {records.items.map((record) => {
          const effort = record.effort;
          const activity = effort ? lookup.get(effort.activity_id) : undefined;
          const longest = record.key === "longest";
          const seconds = effort?.duration_seconds;
          const recordPace = seconds != null && record.distance_meters
            ? seconds / (record.distance_meters / 1000)
            : null;
          const startOffset = Math.round(effort?.start_offset_seconds ?? 0);
          const Tag = activity ? "button" : "div";
          return (
            <Tag
              key={record.key}
              type={activity ? "button" : undefined}
              className={`card running-record${activity ? " running-record--clickable" : ""}`}
              onClick={activity ? () => onOpenActivity(activity, sequence) : undefined}
              aria-label={activity ? `${record.label}，查看${activity.name}` : undefined}
            >
              <div className="running-record__head">
                <span>{record.label}</span>
                {activity ? <ChevronRight size={18} /> : <Trophy size={18} />}
              </div>
              <div className="running-record__value tnum">
                {effort ? longest ? km(record.distance_meters, 2) : durationClock(seconds == null ? null : Math.round(seconds)) : "—"}
                {longest && effort && <small>km</small>}
              </div>
              {effort ? (
                <>
                  <div className="running-record__pace tnum">
                    {longest ? `用时 ${durationClock(seconds == null ? null : Math.round(seconds))} · ` : ""}
                    {pace(recordPace == null ? null : Math.round(recordPace))} / km
                  </div>
                  <div className="running-record__activity">
                    <strong>{activity?.name ?? "活动详情尚未同步"}</strong>
                    <span>{activity ? fullDate(activity.date) : ""}</span>
                    {!longest && <span>起跑后 {startOffset === 0 ? "0:00" : durationClock(startOffset)} 开始的 {km(record.distance_meters, record.key === "half" || record.key === "marathon" ? 4 : 0)} km 路段</span>}
                  </div>
                </>
              ) : (
                <div className="running-record__activity">
                  <strong>尚无记录</strong>
                  <span>{longest ? "完成一次跑步，点亮最长记录" : "完成该距离并同步距离采样后点亮"}</span>
                </div>
              )}
            </Tag>
          );
        })}
      </div>
    </div>
  );
}
