import { storageKey } from "../transport";

// Light → dark, shared by the frequency bands and the continuous pace scale.
export const routeGreens = ["#a3eb6f", "#73db5b", "#3ec95e", "#1eb059", "#109451", "#0b7a46"] as const;

export type DiaryPaletteId = "flame" | "magenta" | "cobalt" | "forest";

export interface DiaryPalette {
  id: DiaryPaletteId;
  label: string;
  swatch: string;
  shades: readonly [string, string, string, string, string, string];
}

export const DIARY_PALETTES: readonly DiaryPalette[] = [
  {
    id: "flame",
    label: "烈焰橙",
    swatch: "#ff6b38",
    shades: ["#ffc180", "#ff9e57", "#ff7b3d", "#f25829", "#dc3c1e", "#bf2a18"],
  },
  {
    id: "magenta",
    label: "品红紫",
    swatch: "#d648b2",
    shades: ["#f7b3e4", "#ec86d0", "#dc5cbc", "#c63ba3", "#a82689", "#8c1d73"],
  },
  {
    id: "cobalt",
    label: "钴蓝",
    swatch: "#2985f0",
    shades: ["#93d1ff", "#66b6ff", "#3d98fa", "#217ce8", "#1563cc", "#124eab"],
  },
  {
    id: "forest",
    label: "森林绿",
    swatch: "#2ec25d",
    shades: routeGreens,
  },
] as const;

const DIARY_PALETTE_KEY = storageKey("palette");

export function loadDiaryPaletteId(): DiaryPalette["id"] {
  try {
    const saved = window.localStorage.getItem(DIARY_PALETTE_KEY);
    if (DIARY_PALETTES.some((p) => p.id === saved)) return saved as DiaryPalette["id"];
  } catch {
    // ignore storage errors
  }
  return "flame";
}

export function saveDiaryPaletteId(id: DiaryPalette["id"]): void {
  try {
    window.localStorage.setItem(DIARY_PALETTE_KEY, id);
  } catch {
    // ignore storage errors
  }
}

export function getDiaryPalette(id: DiaryPalette["id"]): DiaryPalette {
  return DIARY_PALETTES.find((p) => p.id === id) ?? DIARY_PALETTES[0];
}

const stops = routeGreens.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));

// A lower time per kilometre is faster, so it uses the darker end.
export function paceColorAt(ratio: number): string {
  const position = (1 - Math.min(1, Math.max(0, ratio))) * (stops.length - 1);
  const left = Math.floor(position);
  const right = Math.ceil(position);
  const rgb = stops[left].map((value, i) => Math.round(value + (stops[right][i] - value) * (position - left)));
  return "#" + rgb.map((v) => v.toString(16).padStart(2, "0")).join("");
}
