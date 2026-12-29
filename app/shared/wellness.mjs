export const WELLNESS_TAGS = [
  { id: "tired", label: "累", cap: null },
  { id: "sore", label: "酸痛", cap: null },
  { id: "heavy_legs", label: "腿沉", cap: null },
  { id: "stress", label: "压力大", cap: null },
  { id: "alcohol", label: "喝酒", cap: null },
  { id: "discomfort", label: "轻微不适", cap: 67 },
  { id: "tight_joint", label: "膝 / 踝发紧", cap: 67 },
  { id: "sore_throat", label: "嗓子疼", cap: 67 },
  { id: "sprain", label: "崴脚", cap: 49 },
  { id: "strain", label: "拉伤", cap: 49 },
  { id: "acute_pain", label: "急性疼痛", cap: 49 },
  { id: "illness", label: "生病 / 发烧", cap: 49 },
];

export function readinessRestriction(checkin, conditions, date) {
  const dailyTags = checkin?.date === date ? checkin.tags.filter((tag) =>
    !conditions.some((condition) => WELLNESS_TAGS.some((item) => item.id === tag && item.cap === 49) &&
      condition.tag === tag && condition.startedOn <= date &&
      condition.recoveredOn && condition.recoveredOn <= date)) : [];
  const active = conditions.filter((condition) =>
    condition.startedOn <= date && (!condition.recoveredOn || condition.recoveredOn > date));
  const tags = [...new Set([...dailyTags, ...active.map((condition) => condition.tag)])];
  const restrictions = WELLNESS_TAGS.filter((tag) => tags.includes(tag.id) && tag.cap !== null);
  return {
    cap: restrictions.length ? Math.min(...restrictions.map((tag) => tag.cap)) : null,
    labels: restrictions.map((tag) => tag.label),
  };
}
