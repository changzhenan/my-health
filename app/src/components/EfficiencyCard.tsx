import { useMemo } from "react";
import type { Activity, RunBands } from "../types";
import { pace } from "../lib/format";
import { EF_BASELINE, efficiencyTrend, equivalentPace, MIN_BAND_COUNT, REFERENCE_HR } from "../lib/efficiency";
import { useTheme } from "../lib/theme";
import { efficiencyChart } from "./charts";
import { Card, Chart, Empty, Pill } from "./ui";

export function EfficiencyCard({
  runs, records, start, today, period, retry,
}: {
  runs: Activity[];
  records: RunBands[];
  start: string;
  today: string;
  period?: string;
  retry: () => void;
}) {
  const { theme } = useTheme();
  const plot = useMemo(() => efficiencyTrend(runs, records, start, today), [runs, records, start, today]);
  const option = useMemo(() => efficiencyChart(plot.months, theme), [plot.months, theme]);
  const valid = plot.months.filter(point => point.rawEf != null);
  const latest = valid.at(-1);
  const previous = valid.at(-2);
  const paceOf = (point?: typeof latest) => equivalentPace(point ? point.adjustedEf ?? point.rawEf : null);
  const gain = latest && previous && paceOf(latest) != null && paceOf(previous) != null
    ? Math.round(paceOf(previous)! - paceOf(latest)!) : null;
  const rate = (counts: { above: number; total: number }) =>
    counts.total ? `${Math.round(100 * counts.above / counts.total)}%` : "—";
  const benchmark = pace(equivalentPace(EF_BASELINE));

  return (
    <Card
      className="pace-plot"
      title="跑步效率"
      subtitle={`根据户外跑折算成 ${REFERENCE_HR}bpm 的配速`}
      info={`效率用“同一心率下能跑多快”衡量：把 ≥3 km 户外跑按 5:30–7:00/km 分段，用速度与心率中位数算出 EF，再换算成 ${REFERENCE_HR} bpm 时的配速，越快说明心肺越有效率。每月每段至少 ${MIN_BAND_COUNT} 次跑步才计入；有气温数据时会按温湿度估算心率影响，未校正坡度、风速和疲劳。高效跑占比 = 整次户外跑（超过 500 米）按 ${REFERENCE_HR} bpm 折算后配速快于 ${benchmark}/km（EF ≥ ${EF_BASELINE.toFixed(2)}）的比例。${period && period < today ? `分段数据截至 ${period}。` : ""}`}
    >
      {!period ? (
        <div className="efficiency-detail" role="status">分段数据暂不可用，请同步后重试。 <button className="btn btn--ghost" type="button" onClick={retry}>重试</button></div>
      ) : latest ? (
        <>
          <div className="training-numbers">
            <div>
              <span>{REFERENCE_HR} 心率配速 · {Number(latest.month.slice(5))} 月</span>
              <div className="efficiency-headline">
                <strong>{pace(paceOf(latest))}<small>/km</small></strong>
                {gain != null && <Pill tone={gain >= 2 ? "ok" : gain <= -2 ? "warn" : "neutral"}>
                  {gain >= 2 ? `比上月快 ${gain} 秒` : gain <= -2 ? `比上月慢 ${-gain} 秒` : "与上月持平"}
                </Pill>}
              </div>
            </div>
          </div>
          <Chart option={option} height={170} />
        </>
      ) : <Empty text="数据不足，暂无趋势" />}
      {plot.overall.total > 0 && (
        <div className="training-numbers efficiency-rates">
          {[{ days: 30, ...plot.recent }, { days: 180, ...plot.overall }].map(({ days, above, total }) => (
            <div key={days}>
              <span>近 {days} 天高效跑</span>
              <strong>{rate({ above, total })}</strong>
              <span>{total ? `${above}/${total} 次` : "暂无"}</span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
