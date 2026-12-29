import type { ActivityShareModel } from "../share-data";
import { dotDate, weekdayEn } from "../share-data";
import { paintMapTiles } from "../map-tiles";
import { buildActivityMetrics, drawMetricsRow } from "./activity-posters";
import {
  DISPLAY,
  drawHairline,
  drawText,
  fitFontSize,
  formatCoordStamp,
  getPosterHeight,
  measureText,
  MONO,
  paintCoverPhoto,
  paintGrain,
  paintMinimalBrandMark,
  paintPureVectorRoute,
  paintSubtleGrid,
  paintTelemetryWaveform,
  paintViewportRoute,
  SANS,
  SERIF,
  sessionKicker,
  W,
  type Ctx,
  type PosterRenderOptions,
} from "./primitives";

/* ------------------------------------------------------------------ */
/*  4. 实景大片 · CINEMA（Nike Run Club / 电影质感照片叠字）              */
/* ------------------------------------------------------------------ */

export function renderActivityCinema(ctx: Ctx, model: ActivityShareModel, opts: PosterRenderOptions) {
  const H = getPosterHeight(opts.aspect);
  const isTall = opts.aspect === "9:16";
  const hasTrack = Boolean(model.track && model.track.length >= 2);
  const hasPhoto = Boolean(opts.photo);

  // 背景层：优先用户实拍照片 → 航拍卫星图 → 深邃电影氛围底色
  if (opts.photo) {
    paintCoverPhoto(ctx, opts.photo, { x: 0, y: 0, w: W, h: H }, "contrast(106%) saturate(94%)");
  } else if (hasTrack && opts.mapViewport && (opts.mapTiles?.length ?? 0) > 0) {
    paintMapTiles(ctx, opts.mapViewport, opts.mapTiles ?? [], "satellite");
  } else {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#1A222B");
    bg.addColorStop(0.5, "#0D1117");
    bg.addColorStop(1, "#07080B");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const glow = ctx.createRadialGradient(W * 0.72, H * 0.25, 20, W * 0.72, H * 0.25, 680);
    glow.addColorStop(0, "rgba(255, 110, 64, 0.20)");
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
  }

  // 柔和电影暗角遮罩，保证上下文字绝对清晰可读
  const topScrim = ctx.createLinearGradient(0, 0, 0, H * 0.24);
  topScrim.addColorStop(0, "rgba(0, 0, 0, 0.72)");
  topScrim.addColorStop(0.6, "rgba(0, 0, 0, 0.25)");
  topScrim.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, W, H * 0.24);

  const botScrim = ctx.createLinearGradient(0, H * 0.45, 0, H);
  botScrim.addColorStop(0, "rgba(0, 0, 0, 0)");
  botScrim.addColorStop(0.38, "rgba(0, 0, 0, 0.42)");
  botScrim.addColorStop(0.72, "rgba(0, 0, 0, 0.82)");
  botScrim.addColorStop(1, "rgba(0, 0, 0, 0.94)");
  ctx.fillStyle = botScrim;
  ctx.fillRect(0, H * 0.45, W, H * 0.55);

  paintGrain(ctx, W, H, 0.16);

  // 轨迹层：航拍图用地理投影轨迹；实拍照片在右上负空间悬浮精致白色矢量轨迹（NRC / Coros 经典构图）
  if (hasTrack && model.track) {
    if (!hasPhoto && opts.mapViewport) {
      paintViewportRoute(ctx, model.track, opts.mapViewport, {
        strokeColor: "#FFFFFF",
        glowColor: "rgba(0, 0, 0, 0.45)",
        lineWidth: 7.5,
        showEndpoints: true,
        endpointAccent: "#FF5A36",
        endpointBg: "#0D1117",
      });
    } else if (hasPhoto) {
      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
      ctx.shadowBlur = 16;
      paintPureVectorRoute(
        ctx,
        model.track,
        { x: W - 340, y: 158, w: 270, h: 250 },
        {
          strokeColor: "rgba(255, 255, 255, 0.94)",
          lineWidth: 5.5,
          showEndpoints: true,
          endpointAccent: "#FF5A36",
          endpointBg: "#111114",
        },
      );
      ctx.restore();
    }
  } else if (!hasPhoto) {
    paintTelemetryWaveform(
      ctx,
      model.samples,
      { x: 64, y: Math.round(H * 0.22), w: W - 128, h: Math.round(H * 0.28) },
      {
        stroke: "#FFFFFF",
        fillTop: "rgba(255, 255, 255, 0.16)",
        fillBottom: "rgba(255, 255, 255, 0)",
        gridColor: "rgba(255, 255, 255, 0.10)",
        labelColor: "rgba(255, 255, 255, 0.58)",
      },
    );
  }

  const pad = 64;
  const cw = W - pad * 2;
  const ink = "#FFFFFF";
  const muted = "rgba(255, 255, 255, 0.68)";
  const line = "rgba(255, 255, 255, 0.22)";

  // 顶栏
  paintMinimalBrandMark(ctx, pad, 92, ink, "#FF5A36", "left");
  drawText(ctx, `${dotDate(model.activity.date)} · ${weekdayEn(model.activity.date)}`, W - pad, 92, {
    size: 20,
    weight: 600,
    color: "rgba(255, 255, 255, 0.88)",
    align: "right",
    tracking: 2.2,
    family: MONO,
  });
  const coord = formatCoordStamp(model.track);
  if (coord) {
    drawText(ctx, coord, W - pad, 122, {
      size: 16,
      weight: 500,
      color: "rgba(255, 255, 255, 0.56)",
      align: "right",
      tracking: 1.4,
      family: MONO,
    });
  }

  // 底部电影海报排版
  const { heroVal, heroUnit, cells } = buildActivityMetrics(model);
  const footY = H - 62;
  const metricsTop = footY - 166;
  const heroY = metricsTop - 44;

  const kicker = sessionKicker(model.activity.started_at, model.sportEn);
  drawText(ctx, `${kicker}  ·  ${model.activity.name.slice(0, 14)}`, pad, heroY - (isTall ? 186 : 168), {
    size: 22,
    weight: 600,
    color: "rgba(255, 255, 255, 0.84)",
    tracking: 2.2,
    family: MONO,
  });

  const unitReserve = heroUnit ? 120 : 0;
  const heroSize = fitFontSize(ctx, heroVal, cw - unitReserve, isTall ? 220 : 196, 118, 700, -5, DISPLAY);

  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
  ctx.shadowBlur = 24;
  drawText(ctx, heroVal, pad - 6, heroY, {
    size: heroSize,
    weight: 700,
    color: ink,
    tracking: -5,
    family: DISPLAY,
  });
  if (heroUnit) {
    const vw = measureText(ctx, heroVal, heroSize, 700, -5, DISPLAY);
    drawText(ctx, heroUnit, pad + vw + 14, heroY - 12, {
      size: 42,
      weight: 700,
      color: "#FF5A36",
      tracking: 3,
      family: SANS,
    });
  }
  ctx.restore();

  drawHairline(ctx, pad, metricsTop, W - pad, metricsTop, line, 1.2);
  drawMetricsRow(
    ctx,
    cells,
    pad,
    metricsTop + 22,
    cw,
    { label: muted, value: ink, unit: muted, divider: line },
    { compact: true },
  );

  const note = opts.customNote?.trim() || model.monthNote || model.ordinal;
  drawText(ctx, note.slice(0, 34), pad, footY, {
    size: 21,
    weight: 500,
    color: muted,
    family: SERIF,
    italic: true,
  });
  drawText(ctx, model.ordinal, W - pad, footY, {
    size: 18,
    weight: 500,
    color: "rgba(255, 255, 255, 0.44)",
    align: "right",
    tracking: 1.2,
    family: MONO,
  });
}

/* ------------------------------------------------------------------ */
/*  5. 徕卡相纸 · LEICA GALLERY（宽边画廊留白 + 底部精密展签）             */
/* ------------------------------------------------------------------ */

export function renderActivityLeica(ctx: Ctx, model: ActivityShareModel, opts: PosterRenderOptions) {
  const H = getPosterHeight(opts.aspect);
  const isTall = opts.aspect === "9:16";
  const mat = "#FAF9F6";
  const ink = "#161618";
  const muted = "#7C7C82";
  const accent = "#D63626"; // 经典徕卡红点
  const line = "rgba(22, 22, 24, 0.12)";

  // 博物馆级无酸相纸底
  ctx.fillStyle = mat;
  ctx.fillRect(0, 0, W, H);
  paintGrain(ctx, W, H, 0.16);

  const pad = 48;
  const frameW = W - pad * 2;
  const frameH = Math.round(H * 0.63);
  const frameRect = { x: pad, y: pad, w: frameW, h: frameH };

  const hasTrack = Boolean(model.track && model.track.length >= 2);

  // 相框内画面
  ctx.save();
  ctx.beginPath();
  ctx.rect(frameRect.x, frameRect.y, frameRect.w, frameRect.h);
  ctx.clip();

  if (opts.photo) {
    paintCoverPhoto(ctx, opts.photo, frameRect, "contrast(104%) saturate(95%)");
    // 若有 GPS 轨迹，在照片右下角叠一枚极克制的纯白小轨迹印记
    if (hasTrack && model.track) {
      const cornerScrim = ctx.createRadialGradient(
        frameRect.x + frameRect.w - 110,
        frameRect.y + frameRect.h - 110,
        10,
        frameRect.x + frameRect.w - 110,
        frameRect.y + frameRect.h - 110,
        220,
      );
      cornerScrim.addColorStop(0, "rgba(0, 0, 0, 0.45)");
      cornerScrim.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = cornerScrim;
      ctx.fillRect(frameRect.x, frameRect.y, frameRect.w, frameRect.h);

      paintPureVectorRoute(
        ctx,
        model.track,
        {
          x: frameRect.x + frameRect.w - 220,
          y: frameRect.y + frameRect.h - 210,
          w: 176,
          h: 168,
        },
        {
          strokeColor: "rgba(255, 255, 255, 0.92)",
          lineWidth: 4.5,
          showEndpoints: false,
        },
      );
    }
  } else if (hasTrack && opts.mapViewport && (opts.mapTiles?.length ?? 0) > 0) {
    paintMapTiles(ctx, opts.mapViewport, opts.mapTiles ?? [], "satellite");
    // 轻微黑白胶片降饱和质感
    ctx.fillStyle = "rgba(12, 14, 18, 0.28)";
    ctx.fillRect(frameRect.x, frameRect.y, frameRect.w, frameRect.h);
    paintViewportRoute(ctx, model.track!, opts.mapViewport, {
      strokeColor: "#FFFFFF",
      glowColor: "rgba(0, 0, 0, 0.48)",
      lineWidth: 7,
      showEndpoints: true,
      endpointAccent: accent,
      endpointBg: "#121316",
    });
  } else {
    // 室内活动：深哑光黑胶版画风波形
    ctx.fillStyle = "#111216";
    ctx.fillRect(frameRect.x, frameRect.y, frameRect.w, frameRect.h);
    paintSubtleGrid(ctx, frameRect.x, frameRect.y, frameRect.w, frameRect.h, 64, "rgba(255, 255, 255, 0.03)");
    if (hasTrack && model.track) {
      paintPureVectorRoute(
        ctx,
        model.track,
        { x: frameRect.x + 80, y: frameRect.y + 80, w: frameRect.w - 160, h: frameRect.h - 160 },
        {
          strokeColor: "#FFFFFF",
          glowColor: "rgba(214, 54, 38, 0.25)",
          lineWidth: 6.5,
          showEndpoints: true,
          endpointAccent: accent,
          endpointBg: "#111216",
        },
      );
    } else {
      paintTelemetryWaveform(
        ctx,
        model.samples,
        { x: frameRect.x + 64, y: frameRect.y + 110, w: frameRect.w - 128, h: frameRect.h - 220 },
        {
          stroke: "#FFFFFF",
          fillTop: "rgba(255, 255, 255, 0.14)",
          fillBottom: "rgba(255, 255, 255, 0)",
          gridColor: "rgba(255, 255, 255, 0.08)",
          labelColor: "rgba(255, 255, 255, 0.50)",
        },
      );
    }
  }
  ctx.restore();

  // 极细相框内沿线
  ctx.strokeStyle = "rgba(0, 0, 0, 0.08)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(frameRect.x, frameRect.y, frameRect.w, frameRect.h);

  // 下部博物馆展签区
  const plateTop = frameRect.y + frameRect.h + (isTall ? 72 : 52);
  const { heroVal, heroUnit, cells } = buildActivityMetrics(model);

  // 左侧：主数字 + 活动标题 + 一句注记
  const leftW = Math.round(frameW * 0.5);
  const unitReserve = heroUnit ? 86 : 0;
  const heroSize = fitFontSize(ctx, heroVal, leftW - unitReserve, isTall ? 160 : 138, 86, 700, -3.5, DISPLAY);
  const heroY = plateTop + (isTall ? 132 : 112);

  drawText(ctx, heroVal, pad - 4, heroY, {
    size: heroSize,
    weight: 700,
    color: ink,
    tracking: -3.5,
    family: DISPLAY,
  });
  if (heroUnit) {
    const vw = measureText(ctx, heroVal, heroSize, 700, -3.5, DISPLAY);
    drawText(ctx, heroUnit, pad + vw + 10, heroY - 10, {
      size: 32,
      weight: 700,
      color: accent,
      tracking: 2,
      family: SANS,
    });
  }

  drawText(ctx, model.activity.name.slice(0, 16), pad, heroY + 52, {
    size: 28,
    weight: 600,
    color: ink,
    family: SERIF,
  });
  const note = opts.customNote?.trim() || model.ordinal;
  drawText(ctx, note.slice(0, 26), pad, heroY + 92, {
    size: 20,
    weight: 500,
    color: muted,
    family: SANS,
  });

  // 中央细竖线
  const divX = pad + leftW + 14;
  drawHairline(ctx, divX, plateTop + 12, divX, heroY + 96, line, 1.4);

  // 右侧：2×2 精密摄影参数风数据表（类似 Leica F/1.4 35mm ISO100 排版）
  const rightX = divX + 36;
  const rightW = W - pad - rightX;
  const specCells = cells.slice(0, 4);
  const specColW = rightW / 2;
  const specRowH = isTall ? 112 : 98;

  specCells.forEach((cell, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const sx = rightX + col * specColW;
    const sy = plateTop + 26 + row * specRowH;

    drawText(ctx, cell.label, sx, sy, {
      size: 16,
      weight: 600,
      color: muted,
      tracking: 2,
      family: MONO,
    });
    const valStr = cell.unit ? `${cell.value} ${cell.unit}` : cell.value;
    const valSize = fitFontSize(ctx, valStr, specColW - 14, 34, 22, 700, -0.5, DISPLAY);
    drawText(ctx, cell.value, sx, sy + 44, {
      size: valSize,
      weight: 700,
      color: ink,
      tracking: -0.5,
      family: DISPLAY,
    });
    if (cell.unit) {
      const vw = measureText(ctx, cell.value, valSize, 700, -0.5, DISPLAY);
      drawText(ctx, cell.unit, sx + vw + 5, sy + 42, {
        size: 16,
        weight: 500,
        color: muted,
        family: SANS,
      });
    }
  });

  // 底部徕卡式印签条
  const footY = H - 56;
  drawHairline(ctx, pad, footY - 40, W - pad, footY - 40, line, 1.2);
  paintMinimalBrandMark(ctx, pad, footY, ink, accent, "left");

  const coord = formatCoordStamp(model.track);
  const stamp = coord
    ? `${dotDate(model.activity.date)}  ·  ${coord}`
    : `${sessionKicker(model.activity.started_at, model.sportEn)}  ·  ${dotDate(model.activity.date)}`;
  drawText(ctx, stamp, W - pad, footY, {
    size: 18,
    weight: 500,
    color: muted,
    align: "right",
    tracking: 1.4,
    family: MONO,
  });
}
