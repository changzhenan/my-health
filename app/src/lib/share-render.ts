import type { ActivityShareModel, PeriodShareModel } from "./share-data";
import { dotDate } from "./share-data";
import { durationClock, num, pace } from "./format";
import {
  type Ctx,
  type PosterAspect,
  type PosterRenderOptions,
  type PosterStyle,
  type PosterStyleMeta,
  type StickerInk,
  POSTER_STYLES,
  POSTER_WIDTH,
  getPosterHeight,
  getPosterMapViewport,
  kmText,
} from "./share/primitives";
import {
  renderActivityEditorial,
  renderActivityObsidian,
  renderActivitySticker,
} from "./share/activity-posters";
import {
  renderActivityCinema,
  renderActivityLeica,
} from "./share/activity-photo-posters";
import { renderPeriodPoster } from "./share/period-poster";

export {
  POSTER_STYLES,
  POSTER_WIDTH,
  getPosterHeight,
  getPosterMapViewport,
  type PosterAspect,
  type PosterRenderOptions,
  type PosterStyle,
  type PosterStyleMeta,
  type StickerInk,
};

export function drawPoster(
  ctx: Ctx,
  model: ActivityShareModel | PeriodShareModel,
  opts: PosterRenderOptions,
) {
  ctx.save();
  if (model.kind === "activity") {
    switch (opts.style) {
      case "editorial":
        renderActivityEditorial(ctx, model, opts);
        break;
      case "obsidian":
        renderActivityObsidian(ctx, model, opts);
        break;
      case "cinema":
        renderActivityCinema(ctx, model, opts);
        break;
      case "leica":
        renderActivityLeica(ctx, model, opts);
        break;
      case "sticker":
        renderActivitySticker(ctx, model, opts);
        break;
    }
  } else {
    renderPeriodPoster(ctx, model, opts);
  }
  ctx.restore();
}

export function posterFileName(model: ActivityShareModel | PeriodShareModel, style: PosterStyle): string {
  const suffix = style === "sticker" ? "-sticker" : "";
  if (model.kind === "activity") {
    return `my-health-${model.activity.date}-${model.activity.sport}${suffix}.png`;
  }
  return `my-health-${model.range.slug}${suffix}.png`;
}

export function shareCaption(model: ActivityShareModel | PeriodShareModel, customNote?: string): string {
  const note = customNote?.trim();
  if (model.kind === "activity") {
    const hasDist = Boolean(model.distanceMeters && model.distanceMeters >= 200);
    const parts = [`${model.sportLabel} · ${dotDate(model.activity.date)}`];
    if (hasDist && model.distanceMeters) parts.push(`${kmText(model.distanceMeters)} km`);
    if (model.durationSeconds) parts.push(durationClock(model.durationSeconds));
    if (hasDist && model.paceSecondsPerKm) parts.push(`${pace(model.paceSecondsPerKm)}/km`);
    if (model.avgHeartRate) parts.push(`${num(model.avgHeartRate)} bpm`);
    return note ? `${note}｜${parts.join(" · ")}` : `${model.ordinal}｜${parts.join(" · ")}`;
  }
  const { range } = model;
  const parts = [`${range.title} · ${range.subtitle}`];
  parts.push(`${model.activityCount} 次运动`, `${(model.durationSeconds / 3600).toFixed(1)} 小时`, `${model.activeDays} 天活跃`);
  if (model.runDistanceMeters > 0) {
    parts.push(`跑步 ${kmText(model.runDistanceMeters, true)} km`);
  }
  return note ? `${note}｜${parts.join("｜")}` : parts.join("｜");
}
