import type { ActivityShareModel } from "../share-data";
import { dotDate, weekdayEn } from "../share-data";
import { durationClock, num, pace } from "../format";
import { paintMapTiles } from "../map-tiles";
import {
  DISPLAY,
  drawHairline,
  drawText,
  fitFontSize,
  formatCoordStamp,
  getPosterHeight,
  kmText,
  measureText,
  MONO,
  paintGrain,
  paintMinimalBrandMark,
  paintPureVectorRoute,
  paintSubtleGrid,
  paintTelemetryWaveform,
  paintViewportRoute,
  paintZonesRibbon,
  SANS,
  SERIF,
  sessionKicker,
  W,
  type Ctx,
  type PosterRenderOptions,
} from "./primitives";

export interface MetricCell {
  label: string;
  value: string;
  unit?: string;
}

export function buildActivityMetrics(model: ActivityShareModel): {
  heroVal: string;
  heroUnit: string;
  cells: MetricCell[];
} {
  const hasDist = Boolean(model.distanceMeters && model.distanceMeters >= 200);
  if (hasDist && model.distanceMeters) {
    const fourth: MetricCell =
      model.ascent && model.ascent >= 5
        ? { label: "ELEV GAIN", value: `+${Math.round(model.ascent)}`, unit: "m" }
        : { label: "CALORIES", value: model.calories ? num(model.calories) : "—", unit: model.calories ? "kcal" : "" };
    return {
      heroVal: kmText(model.distanceMeters),
      heroUnit: "KM",
      cells: [
        { label: "TIME", value: durationClock(model.durationSeconds) },
        { label: "AVG PACE", value: model.paceSecondsPerKm ? pace(model.paceSecondsPerKm) : "—", unit: model.paceSecondsPerKm ? "/km" : "" },
        { label: "AVG HR", value: model.avgHeartRate ? num(model.avgHeartRate) : "—", unit: model.avgHeartRate ? "bpm" : "" },
        fourth,
      ],
    };
  }

  const fourth: MetricCell = model.aerobicTe
    ? { label: "AEROBIC TE", value: model.aerobicTe.toFixed(1) }
    : { label: "MAX HR", value: model.maxHeartRate ? num(model.maxHeartRate) : "—", unit: model.maxHeartRate ? "bpm" : "" };

  return {
    heroVal: durationClock(model.durationSeconds),
    heroUnit: "",
    cells: [
      { label: "CALORIES", value: model.calories ? num(model.calories) : "—", unit: model.calories ? "kcal" : "" },
      { label: "AVG HR", value: model.avgHeartRate ? num(model.avgHeartRate) : "—", unit: model.avgHeartRate ? "bpm" : "" },
      { label: "MAX HR", value: model.maxHeartRate ? num(model.maxHeartRate) : "—", unit: model.maxHeartRate ? "bpm" : "" },
      fourth,
    ].slice(0, 3),
  };
}

export function drawMetricsRow(
  ctx: Ctx,
  cells: MetricCell[],
  x: number,
  y: number,
  w: number,
  colors: { label: string; value: string; unit: string; divider: string },
  opts: { compact?: boolean } = {},
) {
  const count = cells.length;
  const colW = w / count;
  const labelSize = opts.compact ? 17 : 18;
  const maxValSize = opts.compact ? 42 : 48;
  const valOffsetY = opts.compact ? 62 : 70;

  cells.forEach((cell, i) => {
    const cx = x + i * colW;
    const leftPad = i === 0 ? 0 : 22;
    if (i > 0) {
      drawHairline(ctx, cx, y + 6, cx, y + valOffsetY + 6, colors.divider, 1.2);
    }
    drawText(ctx, cell.label, cx + leftPad, y + 18, {
      size: labelSize,
      weight: 600,
      color: colors.label,
      tracking: 2.2,
      family: MONO,
    });

    const availW = colW - leftPad - 12;
    const unitSize = 19;
    const unitW = cell.unit ? measureText(ctx, cell.unit, unitSize, 500, 0.5, SANS) + 6 : 0;
    const valSize = fitFontSize(ctx, cell.value, Math.max(40, availW - unitW), maxValSize, 28, 700, -0.5, DISPLAY);

    drawText(ctx, cell.value, cx + leftPad, y + valOffsetY, {
      size: valSize,
      weight: 700,
      color: colors.value,
      tracking: -0.5,
      family: DISPLAY,
    });
    if (cell.unit) {
      const vw = measureText(ctx, cell.value, valSize, 700, -0.5, DISPLAY);
      drawText(ctx, cell.unit, cx + leftPad + vw + 6, y + valOffsetY - 2, {
        size: unitSize,
        weight: 500,
        color: colors.unit,
        family: SANS,
      });
    }
  });
}

/* ------------------------------------------------------------------ */
/*  1. 纸韵画廊 · EDITORIAL（Kinfolk / Tracksmith / 极简杂志风）          */
/* ------------------------------------------------------------------ */

export function renderActivityEditorial(ctx: Ctx, model: ActivityShareModel, opts: PosterRenderOptions) {
  const H = getPosterHeight(opts.aspect);
  const isTall = opts.aspect === "9:16";
  const paper = "#F3EFE6";
  const ink = "#171614";
  const ink2 = "#3D3A35";
  const muted = "#7A746B";
  const accent = "#C84628";
  const line = "rgba(23, 22, 20, 0.13)";

  // 暖白棉纸底色 + 细腻纸纹
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, W, H);
  paintGrain(ctx, W, H, 0.34);

  // 建筑感外框
  const frameInset = 38;
  ctx.strokeStyle = "rgba(23, 22, 20, 0.16)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(frameInset, frameInset, W - frameInset * 2, H - frameInset * 2);

  const pad = 74;
  const cw = W - pad * 2;

  // 顶栏：英文时间段标签 + 日期
  const kicker = sessionKicker(model.activity.started_at, model.sportEn);
  drawText(ctx, kicker, pad, 102, {
    size: 20,
    weight: 700,
    color: accent,
    tracking: 3.2,
    family: MONO,
  });
  drawText(ctx, `${dotDate(model.activity.date)} · ${weekdayEn(model.activity.date)}`, W - pad, 102, {
    size: 20,
    weight: 500,
    color: muted,
    align: "right",
    tracking: 2.0,
    family: MONO,
  });
  drawHairline(ctx, pad, 126, W - pad, 126, line, 1.2);

  // 中部主视觉舞台（纯净雕塑矢量轨迹 / 室内心率波形）
  const stageTop = 160;
  const stageH = isTall ? 840 : 540;
  const hasTrack = Boolean(model.track && model.track.length >= 2);

  // 舞台极淡网格点缀
  paintSubtleGrid(ctx, pad, stageTop, cw, stageH, 96, "rgba(23, 22, 20, 0.032)");

  if (hasTrack && model.track) {
    paintPureVectorRoute(
      ctx,
      model.track,
      { x: pad + 36, y: stageTop + 44, w: cw - 72, h: stageH - 96 },
      {
        strokeColor: ink,
        glowColor: "rgba(200, 70, 40, 0.09)",
        lineWidth: 6.5,
        showEndpoints: true,
        endpointAccent: accent,
        endpointBg: paper,
      },
    );
    const coord = formatCoordStamp(model.track);
    if (coord) {
      drawText(ctx, coord, W - pad, stageTop + stageH - 14, {
        size: 18,
        weight: 500,
        color: muted,
        align: "right",
        tracking: 1.4,
        family: MONO,
      });
    }
    drawText(ctx, "ROUTE TOPOLOGY", pad, stageTop + stageH - 14, {
      size: 17,
      weight: 600,
      color: "rgba(122, 116, 107, 0.65)",
      tracking: 2.6,
      family: MONO,
    });
  } else {
    paintTelemetryWaveform(
      ctx,
      model.samples,
      { x: pad, y: stageTop + 36, w: cw, h: stageH - 72 },
      {
        stroke: accent,
        fillTop: "rgba(200, 70, 40, 0.16)",
        fillBottom: "rgba(200, 70, 40, 0.0)",
        gridColor: "rgba(23, 22, 20, 0.09)",
        labelColor: muted,
      },
    );
  }

  // 下半部杂志排版区
  const lowerTop = stageTop + stageH + 22;
  drawHairline(ctx, pad, lowerTop, W - pad, lowerTop, line, 1.4);

  const { heroVal, heroUnit, cells } = buildActivityMetrics(model);
  const heroY = lowerTop + (isTall ? 210 : 186);
  const unitReserve = heroUnit ? 110 : 0;
  const heroSize = fitFontSize(ctx, heroVal, cw * 0.66 - unitReserve, isTall ? 208 : 186, 112, 700, -4, DISPLAY);

  drawText(ctx, heroVal, pad - 4, heroY, {
    size: heroSize,
    weight: 700,
    color: ink,
    tracking: -4,
    family: DISPLAY,
  });
  if (heroUnit) {
    const vw = measureText(ctx, heroVal, heroSize, 700, -4, DISPLAY);
    drawText(ctx, heroUnit, pad + vw + 12, heroY - 12, {
      size: 38,
      weight: 700,
      color: accent,
      tracking: 2.5,
      family: SANS,
    });
  }

  // 右侧杂志式标题与序数
  const titleText = model.activity.name.slice(0, 14);
  drawText(ctx, titleText, W - pad, heroY - 62, {
    size: 32,
    weight: 600,
    color: ink,
    align: "right",
    family: SERIF,
  });
  drawText(ctx, model.ordinal, W - pad, heroY - 16, {
    size: 21,
    weight: 500,
    color: muted,
    align: "right",
    family: SANS,
  });

  // 指标条
  const metricsTop = heroY + (isTall ? 68 : 48);
  drawHairline(ctx, pad, metricsTop, W - pad, metricsTop, line, 1.2);
  drawMetricsRow(ctx, cells, pad, metricsTop + 26, cw, {
    label: muted,
    value: ink,
    unit: muted,
    divider: line,
  });

  // 心率区间丝带（9:16 宽裕或室内训练展示）
  const metricsBottom = metricsTop + 126;
  if (model.zones.length > 0 && (isTall || !hasTrack)) {
    drawHairline(ctx, pad, metricsBottom, W - pad, metricsBottom, line, 1.2);
    paintZonesRibbon(ctx, model.zones, pad, metricsBottom + 30, cw, muted);
  }

  // 底部落款栏
  const footY = H - 104;
  drawHairline(ctx, pad, footY - 36, W - pad, footY - 36, line, 1.2);
  const note = opts.customNote?.trim() || model.monthNote || `${model.sportLabel} · 保持节奏`;
  drawText(ctx, note.slice(0, 32), pad, footY + 12, {
    size: 24,
    weight: 500,
    color: ink2,
    family: SERIF,
    italic: true,
  });
  paintMinimalBrandMark(ctx, W - pad, footY + 12, ink, accent, "right");
}

/* ------------------------------------------------------------------ */
/*  2. 暗夜黑胶 · OBSIDIAN（Apple Watch Ultra / WHOOP / Strava Dark）    */
/* ------------------------------------------------------------------ */

export function renderActivityObsidian(ctx: Ctx, model: ActivityShareModel, opts: PosterRenderOptions) {
  const H = getPosterHeight(opts.aspect);
  const isTall = opts.aspect === "9:16";
  const ink = "#F5F6FA";
  const muted = "rgba(245, 246, 250, 0.50)";
  const line = "rgba(255, 255, 255, 0.12)";
  const accent = model.activity.sport === "trail_run" || model.activity.sport === "hike" ? "#B8FF3B" : "#FF542E";
  const accentGlow =
    model.activity.sport === "trail_run" || model.activity.sport === "hike"
      ? "rgba(184, 255, 59, 0.18)"
      : "rgba(255, 84, 46, 0.20)";

  // 哑光深黑底色
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#0D0E13");
  bg.addColorStop(0.55, "#08090C");
  bg.addColorStop(1, "#050507");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const hasTrack = Boolean(model.track && model.track.length >= 2);
  const useMap = Boolean(opts.showMapBg && hasTrack && opts.mapViewport && (opts.mapTiles?.length ?? 0) > 0);

  if (useMap && opts.mapViewport) {
    paintMapTiles(ctx, opts.mapViewport, opts.mapTiles ?? [], "dark");
    // 电影级压暗遮罩，保留暗纹路网又不喧宾夺主
    const topMask = ctx.createLinearGradient(0, 0, 0, H * 0.24);
    topMask.addColorStop(0, "rgba(6, 7, 10, 0.88)");
    topMask.addColorStop(1, "rgba(6, 7, 10, 0)");
    ctx.fillStyle = topMask;
    ctx.fillRect(0, 0, W, H * 0.24);

    const botMask = ctx.createLinearGradient(0, H * 0.48, 0, H);
    botMask.addColorStop(0, "rgba(6, 7, 10, 0)");
    botMask.addColorStop(0.45, "rgba(6, 7, 10, 0.84)");
    botMask.addColorStop(1, "rgba(5, 5, 7, 0.99)");
    ctx.fillStyle = botMask;
    ctx.fillRect(0, H * 0.48, W, H * 0.52);
  } else {
    // 精密极微坐标网 + 环境氛围聚光
    paintSubtleGrid(ctx, 0, 0, W, H, 72, "rgba(255, 255, 255, 0.026)");
    const spotlight = ctx.createRadialGradient(W * 0.5, H * 0.34, 20, W * 0.5, H * 0.34, 620);
    spotlight.addColorStop(0, accentGlow);
    spotlight.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = spotlight;
    ctx.fillRect(0, 0, W, H);
  }

  paintGrain(ctx, W, H, 0.2);

  const pad = 64;
  const cw = W - pad * 2;

  // 顶部栏
  paintMinimalBrandMark(ctx, pad, 92, ink, accent, "left");
  drawText(ctx, `${dotDate(model.activity.date)} · ${weekdayEn(model.activity.date)}`, W - pad, 92, {
    size: 20,
    weight: 500,
    color: "rgba(245, 246, 250, 0.78)",
    align: "right",
    tracking: 2,
    family: MONO,
  });
  const coord = formatCoordStamp(model.track);
  if (coord) {
    drawText(ctx, coord, W - pad, 124, {
      size: 17,
      weight: 500,
      color: muted,
      align: "right",
      tracking: 1.4,
      family: MONO,
    });
  }

  // 主视觉区域
  const stageTop = 160;
  const stageH = isTall ? 840 : 540;
  if (hasTrack && model.track) {
    if (useMap && opts.mapViewport) {
      paintViewportRoute(ctx, model.track, opts.mapViewport, {
        strokeColor: accent,
        glowColor: accentGlow,
        lineWidth: 7,
        paceColored: true,
        showEndpoints: true,
        endpointAccent: "#FFFFFF",
        endpointBg: "#08090C",
      });
    } else {
      paintPureVectorRoute(
        ctx,
        model.track,
        { x: pad + 32, y: stageTop + 36, w: cw - 64, h: stageH - 72 },
        {
          strokeColor: accent,
          glowColor: accentGlow,
          lineWidth: 7.5,
          paceColored: true,
          showEndpoints: true,
          endpointAccent: "#FFFFFF",
          endpointBg: "#08090C",
        },
      );
    }
  } else {
    paintTelemetryWaveform(
      ctx,
      model.samples,
      { x: pad, y: stageTop + 44, w: cw, h: stageH - 88 },
      {
        stroke: accent,
        fillTop: accentGlow,
        fillBottom: "rgba(0, 0, 0, 0)",
        gridColor: "rgba(255, 255, 255, 0.08)",
        labelColor: muted,
      },
    );
  }

  // 下方精密数据面板
  const lowerTop = stageTop + stageH + 10;
  const kicker = sessionKicker(model.activity.started_at, model.sportEn);
  drawText(ctx, `${kicker}  //  ${model.activity.name.slice(0, 14)}`, pad, lowerTop + 26, {
    size: 21,
    weight: 600,
    color: accent,
    tracking: 2.2,
    family: MONO,
  });

  const { heroVal, heroUnit, cells } = buildActivityMetrics(model);
  const heroY = lowerTop + (isTall ? 236 : 204);
  const unitReserve = heroUnit ? 120 : 0;
  const heroSize = fitFontSize(ctx, heroVal, cw - unitReserve, isTall ? 228 : 196, 118, 700, -5, DISPLAY);

  drawText(ctx, heroVal, pad - 6, heroY, {
    size: heroSize,
    weight: 700,
    color: ink,
    tracking: -5,
    family: DISPLAY,
  });
  if (heroUnit) {
    const vw = measureText(ctx, heroVal, heroSize, 700, -5, DISPLAY);
    drawText(ctx, heroUnit, pad + vw + 14, heroY - 14, {
      size: 42,
      weight: 700,
      color: accent,
      tracking: 3,
      family: SANS,
    });
  }

  const metricsTop = heroY + (isTall ? 56 : 42);
  drawHairline(ctx, pad, metricsTop, W - pad, metricsTop, line, 1.2);
  drawMetricsRow(ctx, cells, pad, metricsTop + 26, cw, {
    label: muted,
    value: ink,
    unit: muted,
    divider: line,
  });

  const metricsBottom = metricsTop + 124;
  if (model.zones.length > 0 && (isTall || !hasTrack)) {
    drawHairline(ctx, pad, metricsBottom, W - pad, metricsBottom, line, 1.2);
    paintZonesRibbon(ctx, model.zones, pad, metricsBottom + 28, cw, muted);
  }

  // 底部备注
  const footY = H - 64;
  const note = opts.customNote?.trim() || model.monthNote || model.ordinal;
  drawText(ctx, note.slice(0, 34), pad, footY, {
    size: 22,
    weight: 500,
    color: muted,
    family: SANS,
  });
  drawText(ctx, model.ordinal, W - pad, footY, {
    size: 19,
    weight: 500,
    color: "rgba(245, 246, 250, 0.34)",
    align: "right",
    tracking: 1.2,
    family: MONO,
  });
}

/* ------------------------------------------------------------------ */
/*  3. 透明贴纸 · STICKER（Strava / PacePost 透明 PNG 叠图专用）          */
/* ------------------------------------------------------------------ */

export function renderActivitySticker(ctx: Ctx, model: ActivityShareModel, opts: PosterRenderOptions) {
  const H = getPosterHeight(opts.aspect);
  const darkInk = opts.stickerInk === "dark";
  const ink = darkInk ? "#111114" : "#FFFFFF";
  const muted = darkInk ? "rgba(17, 17, 20, 0.68)" : "rgba(255, 255, 255, 0.78)";
  const accent = darkInk ? "#D84324" : "#FF5A36";

  // 透明画布，不填充背景；浅色字增加克制阴影，叠在任意亮暗照片上都清晰锐利
  ctx.save();
  if (!darkInk) {
    ctx.shadowColor = "rgba(0, 0, 0, 0.36)";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 4;
  }

  const centerX = W / 2;
  const pad = 80;
  const cw = W - pad * 2;
  const hasTrack = Boolean(model.track && model.track.length >= 2);
  const { heroVal, heroUnit } = buildActivityMetrics(model);

  const kicker = `${sessionKicker(model.activity.started_at, model.sportEn)} · ${dotDate(model.activity.date)}`;
  const topY = Math.round(H * 0.14);
  drawText(ctx, kicker, centerX, topY, {
    size: 22,
    weight: 700,
    color: muted,
    align: "center",
    tracking: 3.6,
    family: MONO,
  });

  // 中央矢量轨迹 / 波形
  const artTop = topY + 60;
  const artH = Math.round(H * 0.38);
  if (hasTrack && model.track) {
    paintPureVectorRoute(
      ctx,
      model.track,
      { x: pad + 60, y: artTop, w: cw - 120, h: artH },
      {
        strokeColor: ink,
        lineWidth: 9,
        showEndpoints: true,
        endpointAccent: accent,
        endpointBg: darkInk ? "#FFFFFF" : "#111114",
      },
    );
  } else {
    paintTelemetryWaveform(
      ctx,
      model.samples,
      { x: pad + 40, y: artTop + 40, w: cw - 80, h: artH - 80 },
      {
        stroke: ink,
        fillTop: darkInk ? "rgba(17,17,20,0.12)" : "rgba(255,255,255,0.16)",
        fillBottom: "rgba(0,0,0,0)",
        gridColor: darkInk ? "rgba(17,17,20,0.12)" : "rgba(255,255,255,0.18)",
        labelColor: muted,
        showLabels: false,
      },
    );
  }

  // 居中超大主数字
  const heroY = artTop + artH + 210;
  const heroText = heroUnit ? `${heroVal} ${heroUnit}` : heroVal;
  const heroSize = fitFontSize(ctx, heroText, cw, 192, 108, 700, -4, DISPLAY);
  drawText(ctx, heroText, centerX, heroY, {
    size: heroSize,
    weight: 700,
    color: ink,
    align: "center",
    tracking: -4,
    family: DISPLAY,
  });

  // 单行极简遥测条
  const parts: string[] = [];
  if (model.durationSeconds) parts.push(durationClock(model.durationSeconds));
  if (model.paceSecondsPerKm && model.distanceMeters) parts.push(`${pace(model.paceSecondsPerKm)}/KM`);
  if (model.avgHeartRate) parts.push(`${num(model.avgHeartRate)} BPM`);
  if (model.calories && parts.length < 3) parts.push(`${num(model.calories)} KCAL`);

  drawText(ctx, parts.join("   /   "), centerX, heroY + 76, {
    size: 30,
    weight: 600,
    color: muted,
    align: "center",
    tracking: 2.2,
    family: MONO,
  });

  // 底部极简落款
  drawText(ctx, opts.customNote?.trim() || "MY HEALTH", centerX, heroY + 148, {
    size: 20,
    weight: 700,
    color: muted,
    align: "center",
    tracking: 5.5,
    family: SANS,
  });

  ctx.restore();
}
