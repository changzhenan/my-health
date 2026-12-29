import type { PeriodBucket, PeriodShareModel } from "../share-data";
import { dotDate } from "../share-data";
import { num, pace } from "../format";
import { drawMetricsRow, type MetricCell } from "./activity-posters";
import {
  DISPLAY,
  drawHairline,
  drawText,
  fitFontSize,
  getPosterHeight,
  kmText,
  measureText,
  MONO,
  paintCoverPhoto,
  paintGrain,
  paintMinimalBrandMark,
  paintSubtleGrid,
  roundRect,
  SANS,
  SERIF,
  W,
  type Ctx,
  type PosterRenderOptions,
} from "./primitives";

function buildPeriodSummary(model: PeriodShareModel): {
  heroVal: string;
  heroUnit: string;
  heroSub: string;
  cells: MetricCell[];
} {
  const runRatio = model.durationSeconds > 0 ? model.runDurationSeconds / model.durationSeconds : 0;
  const runPrimary = model.runDistanceMeters >= 5000 && runRatio >= 0.65;

  const heroVal = runPrimary ? kmText(model.runDistanceMeters, true) : (model.durationSeconds / 3600).toFixed(1);
  const heroUnit = runPrimary ? "KM" : "HRS";
  const heroSub = runPrimary
    ? `TOTAL RUN DISTANCE · ${model.runCount} RUNS`
    : `TOTAL ACTIVE TIME${model.runDistanceMeters > 0 ? ` · ${kmText(model.runDistanceMeters, true)} KM RUN` : ""}`;

  const fourth: MetricCell =
    model.runDistanceMeters > 0 && model.avgRunPace
      ? { label: "AVG PACE", value: pace(model.avgRunPace), unit: "/km" }
      : { label: "CALORIES", value: model.calories > 0 ? num(model.calories) : "—", unit: model.calories > 0 ? "kcal" : "" };

  return {
    heroVal,
    heroUnit,
    heroSub,
    cells: [
      { label: "SESSIONS", value: `${model.activityCount}` },
      { label: "ACTIVE DAYS", value: `${model.activeDays}`, unit: "d" },
      { label: "DURATION", value: (model.durationSeconds / 3600).toFixed(1), unit: "h" },
      fourth,
    ],
  };
}

function paintRhythmBars(
  ctx: Ctx,
  buckets: PeriodBucket[],
  box: { x: number; y: number; w: number; h: number },
  colors: {
    active: string;
    peak: string;
    empty: string;
    baseline: string;
    label: string;
  },
  dateLabels?: { start: string; end: string },
) {
  const values = buckets.map((b) => b.runMinutes + b.otherMinutes);
  const maxVal = Math.max(...values, 15);
  const peakIdx = values.indexOf(Math.max(...values));
  const count = Math.max(1, buckets.length);
  const gap = Math.max(6, Math.min(18, (box.w / count) * 0.36));
  const bw = Math.max(5, (box.w - gap * (count - 1)) / count);
  const baseY = box.y + box.h - (dateLabels ? 36 : 8);
  const usableH = baseY - box.y - 24;

  // 细虚线中线 + 底部实线
  ctx.save();
  ctx.setLineDash([4, 8]);
  drawHairline(ctx, box.x, box.y + 24 + usableH * 0.5, box.x + box.w, box.y + 24 + usableH * 0.5, colors.baseline, 1);
  ctx.restore();
  drawHairline(ctx, box.x, baseY + 1, box.x + box.w, baseY + 1, colors.baseline, 1.3);

  buckets.forEach((b, i) => {
    const val = values[i];
    const isPeak = i === peakIdx && val > 0;
    const bh = val > 0 ? Math.max(12, (val / (maxVal * 1.06)) * usableH) : 5;
    const bx = box.x + i * (bw + gap);
    const radius = Math.min(6, bw / 2);

    roundRect(ctx, bx, baseY - bh, bw, bh, radius);
    if (b.future || val <= 0) {
      ctx.fillStyle = colors.empty;
    } else if (isPeak) {
      ctx.fillStyle = colors.peak;
    } else {
      ctx.fillStyle = colors.active;
    }
    ctx.fill();

    if (isPeak && val >= 20) {
      drawText(ctx, `${Math.round(val)}m`, bx + bw / 2, baseY - bh - 10, {
        size: 16,
        weight: 600,
        color: colors.peak,
        align: "center",
        family: MONO,
      });
    }
  });

  if (dateLabels) {
    drawText(ctx, dateLabels.start, box.x, baseY + 28, {
      size: 18,
      weight: 500,
      color: colors.label,
      tracking: 1.2,
      family: MONO,
    });
    drawText(ctx, dateLabels.end, box.x + box.w, baseY + 28, {
      size: 18,
      weight: 500,
      color: colors.label,
      align: "right",
      tracking: 1.2,
      family: MONO,
    });
  }
}

function paintSportLegend(
  ctx: Ctx,
  model: PeriodShareModel,
  x: number,
  y: number,
  w: number,
  palette: string[],
  textColor: string,
) {
  const top = model.sports.slice(0, 4);
  const totalSec = Math.max(1, model.durationSeconds);
  let lx = x;
  top.forEach((sp, idx) => {
    const pct = Math.round((sp.seconds / totalSec) * 100);
    const text = `${sp.label} ${pct}%`;
    const tw = measureText(ctx, text, 20, 600, 0.5, SANS);
    if (lx + 24 + tw > x + w + 4) return;
    ctx.beginPath();
    ctx.arc(lx + 5, y - 7, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = palette[idx % palette.length];
    ctx.fill();
    drawText(ctx, text, lx + 16, y, { size: 20, weight: 600, color: textColor, family: SANS });
    lx += 16 + tw + 28;
  });
}

/* ------------------------------------------------------------------ */
/*  统一阶段战报入口（适配 5 套风格）                                    */
/* ------------------------------------------------------------------ */

export function renderPeriodPoster(ctx: Ctx, model: PeriodShareModel, opts: PosterRenderOptions) {
  if (opts.style === "sticker") {
    renderPeriodSticker(ctx, model, opts);
    return;
  }
  if (opts.style === "cinema") {
    renderPeriodCinema(ctx, model, opts);
    return;
  }
  if (opts.style === "leica") {
    renderPeriodLeica(ctx, model, opts);
    return;
  }
  renderPeriodEditorialOrObsidian(ctx, model, opts);
}

/* ------------------------------------------------------------------ */
/*  1 & 2. 纸韵画廊 / 暗夜黑胶 阶段战报                                  */
/* ------------------------------------------------------------------ */

function renderPeriodEditorialOrObsidian(ctx: Ctx, model: PeriodShareModel, opts: PosterRenderOptions) {
  const H = getPosterHeight(opts.aspect);
  const isTall = opts.aspect === "9:16";
  const light = opts.style === "editorial";

  const ink = light ? "#171614" : "#F5F6FA";
  const ink2 = light ? "#3D3A35" : "rgba(245, 246, 250, 0.78)";
  const muted = light ? "#7A746B" : "rgba(245, 246, 250, 0.50)";
  const accent = light ? "#C84628" : "#FF542E";
  const line = light ? "rgba(23, 22, 20, 0.13)" : "rgba(255, 255, 255, 0.12)";

  if (light) {
    ctx.fillStyle = "#F3EFE6";
    ctx.fillRect(0, 0, W, H);
    paintGrain(ctx, W, H, 0.34);
    ctx.strokeStyle = "rgba(23, 22, 20, 0.16)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(38, 38, W - 76, H - 76);
  } else {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#0D0E13");
    bg.addColorStop(1, "#050507");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    paintSubtleGrid(ctx, 0, 0, W, H, 72, "rgba(255, 255, 255, 0.025)");
    const glow = ctx.createRadialGradient(W * 0.25, 340, 20, W * 0.25, 340, 680);
    glow.addColorStop(0, "rgba(255, 84, 46, 0.16)");
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    paintGrain(ctx, W, H, 0.2);
  }

  const pad = light ? 74 : 64;
  const cw = W - pad * 2;
  const dateRange = `${dotDate(model.range.start)} – ${dotDate(model.range.end).slice(5)}`;

  // 顶栏
  drawText(ctx, model.range.kicker, pad, 102, {
    size: 20,
    weight: 700,
    color: accent,
    tracking: 3.4,
    family: MONO,
  });
  drawText(ctx, dateRange, W - pad, 102, {
    size: 20,
    weight: 500,
    color: muted,
    align: "right",
    tracking: 1.8,
    family: MONO,
  });
  drawHairline(ctx, pad, 126, W - pad, 126, line, 1.2);

  // 主标题 + 巨型主数字
  drawText(ctx, model.range.title, pad, 198, {
    size: 46,
    weight: 600,
    color: ink,
    family: SERIF,
  });

  const { heroVal, heroUnit, heroSub, cells } = buildPeriodSummary(model);
  const heroY = isTall ? 430 : 390;
  const heroSize = fitFontSize(ctx, heroVal, cw - 140, isTall ? 236 : 210, 120, 700, -5, DISPLAY);

  drawText(ctx, heroVal, pad - 6, heroY, {
    size: heroSize,
    weight: 700,
    color: ink,
    tracking: -5,
    family: DISPLAY,
  });
  const vw = measureText(ctx, heroVal, heroSize, 700, -5, DISPLAY);
  drawText(ctx, heroUnit, pad + vw + 14, heroY - 14, {
    size: 44,
    weight: 700,
    color: accent,
    tracking: 3,
    family: SANS,
  });

  drawText(ctx, heroSub, pad, heroY + 46, {
    size: 20,
    weight: 600,
    color: muted,
    tracking: 2.2,
    family: MONO,
  });

  // 4 列指标
  const metricsTop = heroY + (isTall ? 92 : 76);
  drawHairline(ctx, pad, metricsTop, W - pad, metricsTop, line, 1.2);
  drawMetricsRow(ctx, cells, pad, metricsTop + 26, cw, {
    label: muted,
    value: ink,
    unit: muted,
    divider: line,
  });

  // 活跃节奏柱状图
  const chartTop = metricsTop + 154;
  drawHairline(ctx, pad, chartTop - 22, W - pad, chartTop - 22, line, 1.2);
  drawText(ctx, "TRAINING RHYTHM", pad, chartTop + 16, {
    size: 18,
    weight: 600,
    color: muted,
    tracking: 2.6,
    family: MONO,
  });

  const chartH = isTall ? 640 : 410;
  paintRhythmBars(
    ctx,
    model.buckets,
    { x: pad, y: chartTop + 36, w: cw, h: chartH },
    {
      active: light ? "rgba(23, 22, 20, 0.72)" : "rgba(245, 246, 250, 0.42)",
      peak: accent,
      empty: light ? "rgba(23, 22, 20, 0.08)" : "rgba(255, 255, 255, 0.08)",
      baseline: line,
      label: muted,
    },
    { start: dotDate(model.range.start), end: dotDate(model.range.end) },
  );

  // 运动构成图例
  const legendY = chartTop + 36 + chartH + (isTall ? 64 : 44);
  if (model.sports.length > 0) {
    paintSportLegend(
      ctx,
      model,
      pad,
      legendY,
      cw,
      [accent, light ? "#171614" : "#F5F6FA", "#34C759", muted],
      ink2,
    );
  }

  // 底部落款
  const footY = H - (light ? 102 : 74);
  drawHairline(ctx, pad, footY - 36, W - pad, footY - 36, line, 1.2);
  const note = opts.customNote?.trim() || model.tagline || model.range.subtitle;
  drawText(ctx, note.slice(0, 32), pad, footY + 10, {
    size: 24,
    weight: 500,
    color: ink2,
    family: SERIF,
    italic: true,
  });
  paintMinimalBrandMark(ctx, W - pad, footY + 10, ink, accent, "right");
}

/* ------------------------------------------------------------------ */
/*  3. 实景大片 · CINEMA 阶段战报                                        */
/* ------------------------------------------------------------------ */

function renderPeriodCinema(ctx: Ctx, model: PeriodShareModel, opts: PosterRenderOptions) {
  const H = getPosterHeight(opts.aspect);
  const isTall = opts.aspect === "9:16";

  if (opts.photo) {
    paintCoverPhoto(ctx, opts.photo, { x: 0, y: 0, w: W, h: H }, "contrast(106%) saturate(92%)");
  } else {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#1C242E");
    bg.addColorStop(0.55, "#0D1016");
    bg.addColorStop(1, "#06070A");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const glow = ctx.createRadialGradient(W * 0.72, H * 0.24, 20, W * 0.72, H * 0.24, 680);
    glow.addColorStop(0, "rgba(255, 94, 58, 0.22)");
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
  }

  const topScrim = ctx.createLinearGradient(0, 0, 0, H * 0.25);
  topScrim.addColorStop(0, "rgba(0, 0, 0, 0.72)");
  topScrim.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, W, H * 0.25);

  const botScrim = ctx.createLinearGradient(0, H * 0.36, 0, H);
  botScrim.addColorStop(0, "rgba(0, 0, 0, 0)");
  botScrim.addColorStop(0.45, "rgba(0, 0, 0, 0.64)");
  botScrim.addColorStop(1, "rgba(0, 0, 0, 0.94)");
  ctx.fillStyle = botScrim;
  ctx.fillRect(0, H * 0.36, W, H * 0.64);

  paintGrain(ctx, W, H, 0.16);

  const pad = 64;
  const cw = W - pad * 2;
  const ink = "#FFFFFF";
  const muted = "rgba(255, 255, 255, 0.68)";
  const line = "rgba(255, 255, 255, 0.22)";

  paintMinimalBrandMark(ctx, pad, 92, ink, "#FF5A36", "left");
  drawText(ctx, `${model.range.kicker}  ·  ${dotDate(model.range.start)}–${dotDate(model.range.end).slice(5)}`, W - pad, 92, {
    size: 19,
    weight: 600,
    color: "rgba(255, 255, 255, 0.84)",
    align: "right",
    tracking: 1.8,
    family: MONO,
  });

  const { heroVal, heroUnit, cells } = buildPeriodSummary(model);
  const footY = H - 62;
  const metricsTop = footY - 166;
  const chartH = isTall ? 230 : 170;
  const chartTop = metricsTop - chartH - 36;
  const heroY = chartTop - 32;

  drawText(ctx, model.range.title, pad, heroY - (isTall ? 186 : 168), {
    size: 36,
    weight: 600,
    color: "rgba(255, 255, 255, 0.90)",
    family: SERIF,
  });

  const heroSize = fitFontSize(ctx, heroVal, cw - 140, isTall ? 220 : 194, 118, 700, -5, DISPLAY);
  drawText(ctx, heroVal, pad - 6, heroY, {
    size: heroSize,
    weight: 700,
    color: ink,
    tracking: -5,
    family: DISPLAY,
  });
  const vw = measureText(ctx, heroVal, heroSize, 700, -5, DISPLAY);
  drawText(ctx, heroUnit, pad + vw + 14, heroY - 12, {
    size: 42,
    weight: 700,
    color: "#FF5A36",
    tracking: 3,
    family: SANS,
  });

  // 半透明悬浮节奏柱状图
  paintRhythmBars(
    ctx,
    model.buckets,
    { x: pad, y: chartTop, w: cw, h: chartH },
    {
      active: "rgba(255, 255, 255, 0.56)",
      peak: "#FF5A36",
      empty: "rgba(255, 255, 255, 0.14)",
      baseline: line,
      label: muted,
    },
  );

  drawHairline(ctx, pad, metricsTop, W - pad, metricsTop, line, 1.2);
  drawMetricsRow(ctx, cells, pad, metricsTop + 22, cw, { label: muted, value: ink, unit: muted, divider: line }, { compact: true });

  const note = opts.customNote?.trim() || model.tagline || model.range.subtitle;
  drawText(ctx, note.slice(0, 36), pad, footY, {
    size: 21,
    weight: 500,
    color: muted,
    family: SERIF,
    italic: true,
  });
}

/* ------------------------------------------------------------------ */
/*  4. 徕卡相纸 · LEICA GALLERY 阶段战报                                 */
/* ------------------------------------------------------------------ */

function renderPeriodLeica(ctx: Ctx, model: PeriodShareModel, opts: PosterRenderOptions) {
  const H = getPosterHeight(opts.aspect);
  const isTall = opts.aspect === "9:16";
  const mat = "#FAF9F6";
  const ink = "#161618";
  const muted = "#7C7C82";
  const accent = "#D63626";
  const line = "rgba(22, 22, 24, 0.12)";

  ctx.fillStyle = mat;
  ctx.fillRect(0, 0, W, H);
  paintGrain(ctx, W, H, 0.16);

  const pad = 48;
  const frameW = W - pad * 2;
  const frameH = Math.round(H * 0.60);
  const frameRect = { x: pad, y: pad, w: frameW, h: frameH };

  ctx.save();
  ctx.beginPath();
  ctx.rect(frameRect.x, frameRect.y, frameRect.w, frameRect.h);
  ctx.clip();
  if (opts.photo) {
    paintCoverPhoto(ctx, opts.photo, frameRect, "contrast(104%) saturate(94%)");
  } else {
    ctx.fillStyle = "#111216";
    ctx.fillRect(frameRect.x, frameRect.y, frameRect.w, frameRect.h);
    paintSubtleGrid(ctx, frameRect.x, frameRect.y, frameRect.w, frameRect.h, 64, "rgba(255, 255, 255, 0.03)");
    drawText(ctx, `${model.range.kicker} // ${model.range.title}`, frameRect.x + 56, frameRect.y + 84, {
      size: 22,
      weight: 600,
      color: "rgba(255, 255, 255, 0.56)",
      tracking: 2.6,
      family: MONO,
    });
    paintRhythmBars(
      ctx,
      model.buckets,
      { x: frameRect.x + 56, y: frameRect.y + 130, w: frameRect.w - 112, h: frameRect.h - 210 },
      {
        active: "rgba(255, 255, 255, 0.65)",
        peak: accent,
        empty: "rgba(255, 255, 255, 0.10)",
        baseline: "rgba(255, 255, 255, 0.16)",
        label: "rgba(255, 255, 255, 0.48)",
      },
      { start: dotDate(model.range.start), end: dotDate(model.range.end) },
    );
  }
  ctx.restore();

  ctx.strokeStyle = "rgba(0, 0, 0, 0.08)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(frameRect.x, frameRect.y, frameRect.w, frameRect.h);

  const plateTop = frameRect.y + frameRect.h + (isTall ? 72 : 54);
  const { heroVal, heroUnit, cells } = buildPeriodSummary(model);
  const leftW = Math.round(frameW * 0.5);
  const heroSize = fitFontSize(ctx, heroVal, leftW - 96, isTall ? 156 : 138, 84, 700, -3.5, DISPLAY);
  const heroY = plateTop + (isTall ? 132 : 112);

  drawText(ctx, heroVal, pad - 4, heroY, { size: heroSize, weight: 700, color: ink, tracking: -3.5, family: DISPLAY });
  const vw = measureText(ctx, heroVal, heroSize, 700, -3.5, DISPLAY);
  drawText(ctx, heroUnit, pad + vw + 10, heroY - 10, { size: 32, weight: 700, color: accent, tracking: 2, family: SANS });

  drawText(ctx, model.range.title, pad, heroY + 52, { size: 28, weight: 600, color: ink, family: SERIF });
  const note = opts.customNote?.trim() || model.tagline;
  drawText(ctx, note.slice(0, 26), pad, heroY + 92, { size: 20, weight: 500, color: muted, family: SANS });

  const divX = pad + leftW + 14;
  drawHairline(ctx, divX, plateTop + 12, divX, heroY + 96, line, 1.4);

  const rightX = divX + 36;
  const rightW = W - pad - rightX;
  const specColW = rightW / 2;
  const specRowH = isTall ? 112 : 98;
  cells.slice(0, 4).forEach((cell, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const sx = rightX + col * specColW;
    const sy = plateTop + 26 + row * specRowH;
    drawText(ctx, cell.label, sx, sy, { size: 16, weight: 600, color: muted, tracking: 2, family: MONO });
    const valStr = cell.unit ? `${cell.value} ${cell.unit}` : cell.value;
    const valSize = fitFontSize(ctx, valStr, specColW - 14, 34, 22, 700, -0.5, DISPLAY);
    drawText(ctx, cell.value, sx, sy + 44, { size: valSize, weight: 700, color: ink, tracking: -0.5, family: DISPLAY });
    if (cell.unit) {
      const wv = measureText(ctx, cell.value, valSize, 700, -0.5, DISPLAY);
      drawText(ctx, cell.unit, sx + wv + 5, sy + 42, { size: 16, weight: 500, color: muted, family: SANS });
    }
  });

  const footY = H - 56;
  drawHairline(ctx, pad, footY - 40, W - pad, footY - 40, line, 1.2);
  paintMinimalBrandMark(ctx, pad, footY, ink, accent, "left");
  drawText(ctx, `${model.range.kicker}  ·  ${dotDate(model.range.start)}–${dotDate(model.range.end).slice(5)}`, W - pad, footY, {
    size: 18,
    weight: 500,
    color: muted,
    align: "right",
    tracking: 1.4,
    family: MONO,
  });
}

/* ------------------------------------------------------------------ */
/*  5. 透明贴纸 · STICKER 阶段战报                                       */
/* ------------------------------------------------------------------ */

function renderPeriodSticker(ctx: Ctx, model: PeriodShareModel, opts: PosterRenderOptions) {
  const H = getPosterHeight(opts.aspect);
  const darkInk = opts.stickerInk === "dark";
  const ink = darkInk ? "#111114" : "#FFFFFF";
  const muted = darkInk ? "rgba(17, 17, 20, 0.68)" : "rgba(255, 255, 255, 0.78)";
  const accent = darkInk ? "#D84324" : "#FF5A36";

  ctx.save();
  if (!darkInk) {
    ctx.shadowColor = "rgba(0, 0, 0, 0.36)";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 4;
  }

  const centerX = W / 2;
  const pad = 90;
  const cw = W - pad * 2;
  const { heroVal, heroUnit } = buildPeriodSummary(model);

  const topY = Math.round(H * 0.20);
  drawText(ctx, `${model.range.kicker} · ${model.range.title}`, centerX, topY, {
    size: 24,
    weight: 700,
    color: muted,
    align: "center",
    tracking: 3.6,
    family: MONO,
  });

  const chartTop = topY + 66;
  const chartH = Math.round(H * 0.24);
  paintRhythmBars(
    ctx,
    model.buckets,
    { x: pad + 40, y: chartTop, w: cw - 80, h: chartH },
    {
      active: ink,
      peak: accent,
      empty: darkInk ? "rgba(17,17,20,0.14)" : "rgba(255,255,255,0.22)",
      baseline: darkInk ? "rgba(17,17,20,0.22)" : "rgba(255,255,255,0.32)",
      label: muted,
    },
  );

  const heroY = chartTop + chartH + 190;
  const heroText = `${heroVal} ${heroUnit}`;
  const heroSize = fitFontSize(ctx, heroText, cw, 188, 104, 700, -4, DISPLAY);
  drawText(ctx, heroText, centerX, heroY, {
    size: heroSize,
    weight: 700,
    color: ink,
    align: "center",
    tracking: -4,
    family: DISPLAY,
  });

  const summary = `${model.activityCount} SESSIONS   /   ${(model.durationSeconds / 3600).toFixed(1)} H   /   ${model.activeDays} DAYS`;
  drawText(ctx, summary, centerX, heroY + 74, {
    size: 26,
    weight: 600,
    color: muted,
    align: "center",
    tracking: 2.0,
    family: MONO,
  });

  drawText(ctx, opts.customNote?.trim() || "MY HEALTH", centerX, heroY + 144, {
    size: 20,
    weight: 700,
    color: muted,
    align: "center",
    tracking: 5.5,
    family: SANS,
  });

  ctx.restore();
}
