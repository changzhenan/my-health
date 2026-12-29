import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import ReactECharts from "echarts-for-react/lib/core";
import * as echarts from "echarts/core";
import { BarChart, CustomChart, LineChart, ScatterChart } from "echarts/charts";
import { GraphicComponent, GridComponent, LegendComponent, MarkAreaComponent, MarkLineComponent, TooltipComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import type { EChartsOption } from "echarts";
import { X } from "../icons";
import "./Chart.css";

echarts.use([
  BarChart,
  CustomChart,
  LineChart,
  ScatterChart,
  GridComponent,
  GraphicComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  TooltipComponent,
  CanvasRenderer,
]);

function inferChartTitle(option: EChartsOption): string {
  const rawSeries = option.series;
  const list = Array.isArray(rawSeries) ? rawSeries : rawSeries ? [rawSeries] : [];
  const names: string[] = [];
  for (const item of list) {
    const name = typeof item?.name === "string" ? item.name.trim() : "";
    if (name && !names.includes(name)) names.push(name);
    if (names.length >= 3) break;
  }
  return names.length > 0 ? names.join(" · ") : "图表详情";
}

function ExpandIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="15 3 21 3 21 9" />
      <polyline points="9 21 3 21 3 15" />
      <line x1="21" y1="3" x2="14" y2="10" />
      <line x1="3" y1="21" x2="10" y2="14" />
    </svg>
  );
}

export default function Chart({
  option,
  height = 240,
  group,
  title,
  expandable = true,
  onHoverDataIndex,
  onHoverAxisValue,
  onClickDataIndex,
  onLeave,
}: {
  option: EChartsOption;
  height?: number;
  group?: string;
  title?: string;
  expandable?: boolean;
  onHoverDataIndex?: (index: number | null) => void;
  onHoverAxisValue?: (axisVal: number | null) => void;
  onClickDataIndex?: (index: number) => void;
  onLeave?: () => void;
}) {
  const [fullscreen, setFullscreen] = useState(false);
  const [isPortrait, setIsPortrait] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < window.innerHeight : false,
  );
  const fsChartRef = useRef<{ resize: () => void } | null>(null);

  useEffect(() => {
    if (!fullscreen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const updateOrientation = () => {
      setIsPortrait(window.innerWidth < window.innerHeight);
      requestAnimationFrame(() => {
        fsChartRef.current?.resize();
      });
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFullscreen(false);
    };

    updateOrientation();
    window.addEventListener("resize", updateOrientation);
    window.addEventListener("orientationchange", updateOrientation);
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("resize", updateOrientation);
      window.removeEventListener("orientationchange", updateOrientation);
      window.removeEventListener("keydown", onKeyDown);
      fsChartRef.current = null;
    };
  }, [fullscreen]);

  const onEvents: Record<string, (event: { axesInfo?: Array<{ value?: number }>; dataIndex?: number }) => void> = {};
  if (onHoverDataIndex || onHoverAxisValue) {
    onEvents.updateAxisPointer = (event) => {
      const axisVal = event.axesInfo?.[0]?.value;
      if (onHoverAxisValue && typeof axisVal === "number" && Number.isFinite(axisVal)) {
        onHoverAxisValue(axisVal);
      }
      if (onHoverDataIndex) {
        if (typeof event.dataIndex === "number") {
          onHoverDataIndex(event.dataIndex);
          return;
        }
        if (typeof axisVal === "number") onHoverDataIndex(axisVal);
      }
    };
    onEvents.globalout = () => {
      onHoverDataIndex?.(null);
      onHoverAxisValue?.(null);
      onLeave?.();
    };
  }
  if (onClickDataIndex) {
    onEvents.click = (event) => {
      if (typeof event.dataIndex === "number") {
        onClickDataIndex(event.dataIndex);
      }
    };
  }
  const hasEvents = Object.keys(onEvents).length > 0;

  const baseOption = useMemo<EChartsOption>(
    () => ({
      animation: true,
      animationDuration: 220,
      animationEasing: "cubicOut",
      ...option,
      backgroundColor: "transparent",
    }),
    [option],
  );

  const fsOption = useMemo<EChartsOption>(() => {
    const tooltip = option.tooltip;
    const mergedTooltip =
      tooltip && !Array.isArray(tooltip) && typeof tooltip === "object"
        ? { ...tooltip, confine: true }
        : tooltip;
    return {
      ...baseOption,
      ...(mergedTooltip ? { tooltip: mergedTooltip } : {}),
    };
  }, [baseOption, option.tooltip]);

  const resolvedTitle = title ?? inferChartTitle(option);

  return (
    <div className="chart-wrap">
      {expandable && (
        <button
          type="button"
          className="chart-expand-btn"
          onClick={(e) => {
            e.stopPropagation();
            setFullscreen(true);
          }}
          aria-label="全屏横向查看"
          title="全屏横向查看"
        >
          <ExpandIcon />
        </button>
      )}
      <ReactECharts
        echarts={echarts}
        onChartReady={(chart) => {
          if (group) {
            chart.group = group;
            echarts.connect(group);
          }
        }}
        className="chart"
        option={baseOption}
        style={{ height, width: "100%", touchAction: "pan-y" }}
        notMerge
        lazyUpdate
        opts={{ renderer: "canvas" }}
        onEvents={hasEvents ? onEvents : undefined}
      />

      {fullscreen &&
        createPortal(
          <div className="chart-fs-backdrop" role="dialog" aria-modal="true" aria-label={`${resolvedTitle} 全屏横向视图`}>
            <div className={`chart-fs-stage${isPortrait ? " chart-fs-stage--rotated" : ""}`}>
              <header className="chart-fs-head">
                <span className="chart-fs-title">{resolvedTitle}</span>
                <button
                  type="button"
                  className="chart-fs-close"
                  onClick={() => setFullscreen(false)}
                  aria-label="退出全屏"
                >
                  <X size={15} />
                  <span>退出全屏</span>
                </button>
              </header>
              <div className="chart-fs-body">
                <ReactECharts
                  key={isPortrait ? "fs-rotated" : "fs-landscape"}
                  echarts={echarts}
                  onChartReady={(chart) => {
                    fsChartRef.current = chart;
                    requestAnimationFrame(() => chart.resize());
                  }}
                  className="chart"
                  option={fsOption}
                  style={{ height: "100%", width: "100%", touchAction: "none" }}
                  notMerge
                  lazyUpdate
                  opts={{ renderer: "canvas" }}
                />
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
