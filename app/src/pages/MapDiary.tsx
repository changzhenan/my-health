import type { City } from "../contract";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, LocateFixed } from "../icons";
import { mapIconMarkup } from "../icons/map";
import { healthFetch, mapsEnabled } from "../transport";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Activity } from "../types";
import { wgs84ToGcj02 } from "../lib/geo";
import {
  DIARY_PALETTES,
  getDiaryPalette,
  loadDiaryPaletteId,
  saveDiaryPaletteId,
  type DiaryPaletteId,
} from "../lib/route-colors";
import { num } from "../lib/format";
import { isRun } from "../lib/stats";
import { ActivityRow } from "./Activities";
import { Empty } from "../components/ui";
import "./MapDiary.css";

type Props = {
  activities: Activity[];
  onOpenActivity: (activity: Activity, sequence: Activity[]) => void;
};

const BAND_COUNT = 6;
const level = (count: number) => Math.min(BAND_COUNT - 1, Math.floor(Math.log2(count)));


// Short links can be less than a pixel long. Keep subpixel positions for both
// the Canvas paths and their hit tests instead of rounding every node.
class DiaryLeafletMap extends L.Map {
  override latLngToLayerPoint(point: L.LatLngExpression) {
    return this.project(point).subtract(this.getPixelOrigin());
  }
}

function prepare(city: City) {
  const points = city.nodes.map(([x, y]) => {
    const { lat, lon } = wgs84ToGcj02({ lon: x / 1e5, lat: y / 1e5 });
    return L.latLng(lat, lon);
  });
  const lines = Array.from({ length: BAND_COUNT }, () => [] as L.LatLng[][]);
  const bounds = L.latLngBounds([]);
  for (const edge of city.edges) {
    const a = points[edge[0]],
      b = points[edge[1]];
    bounds.extend(a).extend(b);
    lines[level(edge.length - 2)].push([a, b]);
  }
  return { ...city, points, bounds, lines };
}

type Prepared = ReturnType<typeof prepare>;

function DiaryMap({
  cities,
  selected,
  shades,
  choose,
  pick,
}: {
  cities: Prepared[];
  selected: Prepared | null;
  shades: readonly string[];
  choose: (city: Prepared | null) => void;
  pick: (ids: string[]) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const [reset, setReset] = useState(0);
  const visible = useMemo(() => (selected ? [selected] : cities), [cities, selected]);
  useEffect(() => {
    const node = host.current!;
    const map = new DiaryLeafletMap(node, { zoomControl: false, preferCanvas: true, maxZoom: 18, minZoom: 2, zoomSnap: 0.1 });
    map.attributionControl.setPrefix(false);
    if (mapsEnabled) L.tileLayer("https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=2&style=8&x={x}&y={y}&z={z}", {
      subdomains: "1234",
      attribution: "高德地图",
      maxZoom: 18,
    }).addTo(map);
    mapRef.current = map;
    const observer = new ResizeObserver(() => {
      if (node.clientWidth && node.clientHeight) map.invalidateSize({ pan: true, debounceMoveend: true });
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current!;
    const bounds = L.latLngBounds([]);
    for (const city of visible) bounds.extend(city.bounds);
    if (!bounds.isValid()) return;
    const options = { padding: L.point(30, 30), maxZoom: 16, duration: 0.55 };
    if (map.getZoom() && !matchMedia("(prefers-reduced-motion: reduce)").matches) map.flyToBounds(bounds, options);
    else map.fitBounds(bounds, options);
  }, [visible, reset]);

  useEffect(() => {
    const map = mapRef.current!;
    const group = L.layerGroup().addTo(map);
    shades.forEach((color, band) => {
      const paths = visible.flatMap((city) => city.lines[band]);
      if (paths.length)
        L.polyline(paths, {
          color,
          weight: 3 + band * 0.45,
          opacity: 0.96,
          interactive: false,
          smoothFactor: 0,
        }).addTo(group);
    });
    // Short routes can collapse to a single pixel at country scale.
    const dots = L.layerGroup().addTo(group);
    function refreshDots() {
      dots.clearLayers();
      for (const city of visible) {
        const size = map
          .latLngToLayerPoint(city.bounds.getNorthEast())
          .distanceTo(map.latLngToLayerPoint(city.bounds.getSouthWest()));
        if (size < 14)
          L.marker(city.bounds.getCenter(), {
            icon: L.divIcon({
              html: mapIconMarkup("city", 24),
              className: "",
              iconSize: [24, 24],
              iconAnchor: [12, 12],
            }),
            interactive: false,
            keyboard: false,
          }).addTo(dots);
      }
    }
    refreshDots();
    map.on("zoomend", refreshDots);
    return () => {
      map.off("zoomend", refreshDots);
      group.remove();
    };
  }, [visible, shades]);

  useEffect(() => {
    const map = mapRef.current!;
    function hit(event: L.LeafletMouseEvent) {
      let nearest = 14;
      let found: { city: Prepared; ids: string[] } | undefined;
      for (const city of visible) {
        const coords = city.points.map((point) => map.latLngToLayerPoint(point));
        for (const [a, b, ...idx] of city.edges) {
          const d = L.LineUtil.pointToSegmentDistance(event.layerPoint, coords[a], coords[b]);
          if (d < nearest) {
            nearest = d;
            found = { city, ids: idx.map((i) => city.ids[i]) };
          }
        }
      }
      if (!found) return;
      if (!selected && map.getZoom() < 11) choose(found.city);
      else pick(found.ids);
    }
    map.on("click", hit);
    return () => {
      map.off("click", hit);
    };
  }, [visible, selected, choose, pick]);

  return (
    <div className="diary-view">
      <div className="diary-map" ref={host} aria-label="历史跑步轨迹地图" />
      <button
        className="diary-reset icon-btn"
        aria-label="查看全部轨迹"
        onClick={() => {
          choose(null);
          setReset((n) => n + 1);
        }}
      >
        <LocateFixed size={18} />
      </button>
    </div>
  );
}

const indexes = new WeakMap<Activity[], Promise<Prepared[]>>();
function loadDiary(activities: Activity[]) {
  const cached = indexes.get(activities);
  if (cached) return cached;
  const pending = healthFetch("/data/dashboard/map-diary.json", { cache: "no-cache" })
    .then(async (response) => {
      if (!response.ok) throw Error("地图索引不可用");
      const data: { cities: City[] } = await response.json();
      const runs = new Map(activities.filter(isRun).map((item) => [item.id, item]));
      return data.cities.flatMap((city) => {
        const edges = city.edges.flatMap(([start, end, ...indexes]): City["edges"] => {
          const running = indexes.filter((index) => runs.has(city.ids[index]));
          return running.length ? [[start, end, ...running]] : [];
        });
        const indexes = new Set(edges.flatMap((edge) => edge.slice(2)));
        const rows = city.ids.flatMap((id, index) => indexes.has(index) ? runs.get(id) ?? [] : []);
        if (!rows.length) return [];
        const positions = new Map(rows.map((row, index) => [row.id, index]));
        return [prepare({
          ...city,
          edges: edges.map(([start, end, ...indexes]) => [start, end, ...indexes.map((index) => positions.get(city.ids[index])!)]),
          first: rows.map((row) => row.date).sort()[0].slice(0, 7),
          km: rows.reduce((total, row) => total + (row.distance_meters ?? 0) / 1000, 0),
          ids: rows.map((row) => row.id),
        })];
      });
    })
    .catch((error) => {
      indexes.delete(activities);
      throw error;
    });
  indexes.set(activities, pending);
  return pending;
}

export default function MapDiary({ activities, onOpenActivity }: Props) {
  const [cities, setCities] = useState<Prepared[]>();
  const [error, setError] = useState(false);
  const [selected, setCity] = useState<Prepared | null>(null);
  const [matches, setMatches] = useState<string[] | null>(null);
  const [height, setHeight] = useState(56);
  const [paletteId, setPaletteId] = useState<DiaryPaletteId>(() => loadDiaryPaletteId());
  const palette = getDiaryPalette(paletteId);
  const drawer = useRef<HTMLDivElement>(null);
  const drag = useRef(0);
  const lookup = useMemo(() => new Map(activities.filter(isRun).map((item) => [item.id, item])), [activities]);
  useEffect(() => {
    if (error) return;
    let active = true;
    loadDiary(activities)
      .then((result) => {
        if (active) setCities(result);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [activities, error]);

  if (error)
    return (
      <button className="btn" onClick={() => setError(false)}>
        地图暂时无法加载，点击重试
      </button>
    );
  if (!cities) return <Empty text="读取历史轨迹…" />;
  if (!cities.length) return <Empty text="暂无跑步 GPS 轨迹" />;

  function choose(city: Prepared | null) {
    setMatches(null);
    setCity(city);
    drawer.current?.scrollTo(0, 0);
  }
  const resolve = (ids: string[]) => ids.flatMap((id) => lookup.get(id) ?? []);
  const rows = resolve(matches ?? selected?.ids ?? []);
  function pick(ids: string[]) {
    const candidates = resolve(ids);
    if (candidates.length === 1) onOpenActivity(candidates[0], resolve(selected?.ids ?? ids));
    else {
      setMatches(ids);
      drawer.current?.scrollTo(0, 0);
    }
  }

  return (
    <section className="diary" style={{ gridTemplateRows: height + "% auto minmax(0, 1fr)" }}>
      <DiaryMap cities={cities} selected={selected} shades={palette.shades} choose={choose} pick={pick} />
      <div
        role="slider"
        aria-label="地图高度"
        tabIndex={0}
        aria-valuemin={24}
        aria-valuemax={74}
        aria-valuenow={Math.round(height)}
        className="diary-grip"
        onPointerDown={(e) => {
          drag.current = e.clientY;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const delta = (100 * (e.clientY - drag.current)) / e.currentTarget.parentElement!.clientHeight;
          drag.current = e.clientY;
          setHeight((h) => Math.min(74, Math.max(24, h + delta)));
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            setHeight((h) => Math.min(74, Math.max(24, h + (e.key === "ArrowUp" ? -5 : 5))));
          }
        }}
      />
      <div className="diary-sheet" ref={drawer}>
        {selected || matches ? (
          <>
            <button className="diary-back" onClick={() => choose(matches ? selected : null)}>
              <ChevronLeft size={16} />
              {matches ? "经过此路段" : selected?.name} · {rows.length} 次跑步
            </button>
            {!rows.length && <Empty text="活动列表尚未同步" />}
            {rows.map((item) => (
              <ActivityRow item={item} key={item.id} onOpen={() => onOpenActivity(item, rows)} />
            ))}
          </>
        ) : (
          <>
            <strong>
              点亮 {cities.filter((city) => city.name !== "待归类").length} 座城市 ·{" "}
              {cities.reduce((n, c) => n + c.ids.length, 0)} 次跑步 ·{" "}
              {num(
                cities.reduce((n, c) => n + c.km, 0),
                1,
              )}{" "}
              km
            </strong>
            <div className="diary-key-row">
              <div className="diary-key">
                经过次数{" "}
                {palette.shades.map((color, i) => (
                  <i key={color} style={{ background: color }} title={2 ** i + " 次以上"} />
                ))}{" "}
                越深越多
              </div>
              <div className="diary-palettes" role="group" aria-label="轨迹色系">
                {DIARY_PALETTES.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`diary-swatch${p.id === paletteId ? " is-active" : ""}`}
                    aria-label={`轨迹色系：${p.label}`}
                    aria-pressed={p.id === paletteId}
                    title={p.label}
                    onClick={() => {
                      setPaletteId(p.id);
                      saveDiaryPaletteId(p.id);
                    }}
                  >
                    <i style={{ background: p.swatch }} />
                  </button>
                ))}
              </div>
            </div>
            <div className="city-grid">
              {cities.map((city) => (
                <button className="card" key={city.name} onClick={() => choose(city)}>
                  <strong>{city.name}</strong>
                  <small>首次足迹 · {city.first.replace("-", ".")}</small>
                  <span>
                    {city.ids.length} 次跑步 · {num(city.km, 1)} km
                  </span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
