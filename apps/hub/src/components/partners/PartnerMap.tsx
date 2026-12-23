"use client";

import { geoArea, geoBounds, geoCentroid, geoGraticule10, geoNaturalEarth1, geoPath } from "d3-geo";
import type { Feature, FeatureCollection, Geometry, MultiPolygon, Polygon } from "geojson";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import { SERIES, TableView, TipRow, useTooltip, useWidth } from "@/components/charts/common";
import { byMapCountry, COUNTRY_POINT_FIX, featureKey, networkOrder, regionOf, relax, sunflower, type MapItem, type Region } from "@/lib/partner-map-model";

type View = { k: number; x: number; y: number };
const STORE = "bc-partner-map-hidden-v1";
const LAYER_STORE = "bc-partner-map-layers-v1";
const LAYERS: { kind: MapItem["kind"]; label: string; title: string }[] = [
  { kind: "direct", label: "Direct partners", title: "Direct data partners" },
  { kind: "network", label: "Networks", title: "Data networks whose members are not published (one mark per network)" },
  { kind: "member", label: "Network members", title: "Named members of our data networks" },
];
const DIRECT = "var(--bc-color-brand)";
const DOTS_FROM = 2; // zoom level from which each partner is its own dot
const PRESETS: { id: Region | "world"; label: string; box: [[number, number], [number, number]] | null }[] = [
  { id: "world", label: "World", box: null },
  { id: "europe", label: "Europe", box: [[-11, 35], [32, 70]] },
  { id: "americas", label: "Americas", box: [[-128, -40], [-32, 58]] },
  { id: "apac", label: "Asia-Pacific", box: [[66, -44], [178, 48]] },
];
const REGION_NAME: Record<string, string> = { europe: "in Europe", americas: "in the Americas", apac: "in Asia-Pacific" };
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clampK = (k: number) => Math.min(48, Math.max(1, k));

/** The polygon a country is drawn around (its largest), so France is not placed between Paris and Guiana. */
function mainland(f: Feature<Geometry>): Feature<Polygon> | Feature<Geometry> {
  if (f.geometry?.type !== "MultiPolygon") return f;
  const polys = (f.geometry as MultiPolygon).coordinates.map((c) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: c } }) as Feature<Polygon>);
  return polys.reduce((a, b) => (geoArea(b) > geoArea(a) ? b : a));
}

/**
 * BC Platforms' data partners on a world map, placed by country only. Each partner can be shown or hidden (kept in this
 * browser). Zoomed out, one bubble per country; zoomed in, one dot per partner. Internal: real partner data.
 */
export function PartnerMap({ items }: { items: MapItem[] }) {
  const tip = useTooltip();
  const wrap = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const W = useWidth(wrap, 1000, 320);
  const H = Math.round(Math.min(720, Math.max(380, W * 0.5)));
  const [world, setWorld] = useState<FeatureCollection<Geometry> | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [loaded, setLoaded] = useState(false);
  const [view, setView] = useState<View>({ k: 1, x: 0, y: 0 });
  const [pinned, setPinned] = useState<MapItem | null>(null);
  const [hint, setHint] = useState(false);
  const [preset, setPreset] = useState<Region | "world">("world");
  const [off, setOff] = useState<Set<MapItem["kind"]>>(new Set());
  const anim = useRef<number | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;

  useEffect(() => {
    let live = true;
    import("world-atlas/countries-50m.json").then((m) => {
      const topo = (m.default ?? m) as unknown as Topology<{ countries: GeometryCollection }>;
      const fc = feature(topo, topo.objects.countries) as FeatureCollection<Geometry>;
      if (live) setWorld({ ...fc, features: fc.features.filter((f) => (f.properties as { name?: string })?.name !== "Antarctica") });
    });
    return () => {
      live = false;
    };
  }, []);

  useLayoutEffect(() => {
    try {
      const raw = localStorage.getItem(STORE);
      if (raw) setHidden(new Set(JSON.parse(raw) as string[]));
      const layers = localStorage.getItem(LAYER_STORE);
      if (layers) setOff(new Set(JSON.parse(layers) as MapItem["kind"][]));
    } catch {
      /* nothing kept yet */
    }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (loaded) localStorage.setItem(STORE, JSON.stringify([...hidden]));
  }, [hidden, loaded]);
  useEffect(() => {
    if (loaded) localStorage.setItem(LAYER_STORE, JSON.stringify([...off]));
  }, [off, loaded]);

  const projection = useMemo(() => geoNaturalEarth1().fitExtent([[6, 6], [W - 6, H - 6]], { type: "Sphere" }), [W, H]);
  const path = useMemo(() => geoPath(projection), [projection]);

  const countries = useMemo(() => {
    const m = new Map<string, { f: Feature<Geometry>; main: Feature<Geometry> }>();
    for (const f of world?.features ?? []) {
      const key = featureKey((f.properties as { name?: string })?.name ?? "");
      if (key && !m.has(key)) m.set(key, { f, main: mainland(f) });
    }
    return m;
  }, [world]);

  const networks = useMemo(() => networkOrder(items), [items]);
  const colorOf = useCallback((it: MapItem) => (it.kind === "direct" ? DIRECT : SERIES[Math.max(0, networks.indexOf(it.network)) % SERIES.length]), [networks]);
  /** Each country's centre (lon, lat): its largest land area, or a fixed point for very small countries. */
  const lonlats = useMemo(() => {
    const out = new Map<string, [number, number]>();
    for (const ckey of new Set(items.map((i) => i.ckey).filter(Boolean))) {
      const c = countries.get(ckey);
      const lonlat = COUNTRY_POINT_FIX[ckey] ?? (c ? (geoCentroid(c.main) as [number, number]) : null);
      if (lonlat) out.set(ckey, lonlat);
    }
    return out;
  }, [items, countries]);
  /** Each country's anchor in base (unzoomed) screen coordinates. */
  const anchors = useMemo(() => {
    const out = new Map<string, [number, number]>();
    for (const [ckey, lonlat] of lonlats) {
      const p = projection(lonlat);
      if (p) out.set(ckey, p as [number, number]);
    }
    return out;
  }, [lonlats, projection]);
  const inRegion = useCallback((ckey: string) => preset === "world" || (lonlats.has(ckey) && regionOf(lonlats.get(ckey)!) === preset), [preset, lonlats]);
  // A region button shows that region's partners only; the world view shows all of them.
  const shownHere = useMemo(() => items.filter((i) => !hidden.has(i.id) && inRegion(i.ckey)), [items, hidden, inRegion]);
  // The layer buttons switch a whole kind on or off, on top of the ticks per partner.
  const visible = useMemo(() => shownHere.filter((i) => !off.has(i.kind)), [shownHere, off]);
  const layerCount = (k: MapItem["kind"]) => shownHere.filter((i) => i.kind === k && i.ckey && anchors.has(i.ckey)).length;
  const toggleLayer = (k: MapItem["kind"]) =>
    setOff((o) => {
      const n = new Set(o);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  const groups = useMemo(() => byMapCountry(visible), [visible]);

  const unplaced = items.filter((i) => !i.ckey || (world && !anchors.has(i.ckey)));
  const maxCount = Math.max(1, ...[...groups.values()].map((g) => g.length));

  // ---- view changes -------------------------------------------------------------------------------------------------
  const animateTo = useCallback((to: View) => {
    if (anim.current) cancelAnimationFrame(anim.current);
    const from = viewRef.current;
    const t0 = performance.now();
    const step = (t: number) => {
      const u = ease(Math.min(1, (t - t0) / 650));
      const k = Math.exp(Math.log(from.k) + (Math.log(to.k) - Math.log(from.k)) * u);
      // Interpolate the centre in map coordinates so the zoom does not swing sideways.
      const c0 = [(W / 2 - from.x) / from.k, (H / 2 - from.y) / from.k];
      const c1 = [(W / 2 - to.x) / to.k, (H / 2 - to.y) / to.k];
      const cx = c0[0] + (c1[0] - c0[0]) * u;
      const cy = c0[1] + (c1[1] - c0[1]) * u;
      setView({ k, x: W / 2 - cx * k, y: H / 2 - cy * k });
      if (u < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  }, [W, H]);

  const fitBox = useCallback(
    (b: [[number, number], [number, number]], maxK = 16): View => {
      const w = Math.max(1, b[1][0] - b[0][0]);
      const h = Math.max(1, b[1][1] - b[0][1]);
      const k = clampK(Math.min(maxK, 0.82 * Math.min(W / w, H / h)));
      const cx = (b[0][0] + b[1][0]) / 2;
      const cy = (b[0][1] + b[1][1]) / 2;
      return { k, x: W / 2 - cx * k, y: H / 2 - cy * k };
    },
    [W, H],
  );

  const goPreset = (id: Region | "world") => {
    setPreset(id);
    setPinned(null);
    const p = PRESETS.find((x) => x.id === id)!;
    if (!p.box) return animateTo({ k: 1, x: 0, y: 0 });
    const corners = [p.box[0], [p.box[1][0], p.box[0][1]], p.box[1], [p.box[0][0], p.box[1][1]]].map((c) => projection(c as [number, number])!);
    const xs = corners.map((c) => c[0]);
    const ys = corners.map((c) => c[1]);
    animateTo(fitBox([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], 12));
  };

  const goCountry = useCallback(
    (ckey: string) => {
      if (!inRegion(ckey)) setPreset("world");
      const c = countries.get(ckey);
      const a = anchors.get(ckey);
      if (c && !COUNTRY_POINT_FIX[ckey]) {
        const [[x0, y0], [x1, y1]] = path.bounds(c.main);
        animateTo(fitBox([[x0, y0], [x1, y1]], 14));
      } else if (a) animateTo(fitBox([[a[0] - 8, a[1] - 6], [a[0] + 8, a[1] + 6]], 18));
    },
    [countries, anchors, path, animateTo, fitBox, inRegion],
  );

  const zoomBy = (f: number, at?: [number, number]) => {
    const v = viewRef.current;
    const [mx, my] = at ?? [W / 2, H / 2];
    const k = clampK(v.k * f);
    animateTo({ k, x: mx - ((mx - v.x) * k) / v.k, y: my - ((my - v.y) * k) / v.k });
  };

  // Ctrl/⌘ + wheel (and trackpad pinch) zooms; a plain wheel scrolls the page and shows a hint.
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) {
        setHint(true);
        clearTimeout(timer);
        timer = setTimeout(() => setHint(false), 1400);
        return;
      }
      e.preventDefault();
      if (anim.current) cancelAnimationFrame(anim.current);
      const r = el.getBoundingClientRect();
      const mx = ((e.clientX - r.left) / r.width) * W;
      const my = ((e.clientY - r.top) / r.height) * H;
      const v = viewRef.current;
      const k = clampK(v.k * Math.exp(-e.deltaY * 0.004));
      setView({ k, x: mx - ((mx - v.x) * k) / v.k, y: my - ((my - v.y) * k) / v.k });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      clearTimeout(timer);
    };
  }, [W, H]);

  const drag = useRef<{ x: number; y: number; v: View; moved: boolean } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, v: viewRef.current, moved: false };
    const move = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const r = svgRef.current!.getBoundingClientRect();
      const sx = W / r.width;
      const dx = (ev.clientX - d.x) * sx;
      const dy = (ev.clientY - d.y) * sx;
      if (!d.moved && Math.hypot(dx, dy) < 4) return;
      if (!d.moved && anim.current) cancelAnimationFrame(anim.current);
      d.moved = true;
      setView({ k: d.v.k, x: d.v.x + dx, y: d.v.y + dy });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setTimeout(() => (drag.current = null), 0);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const wasDrag = () => !!drag.current?.moved;

  // ---- drawing ------------------------------------------------------------------------------------------------------
  const { k, x, y } = view;
  const dots = k >= DOTS_FROM;
  const screen = (p: [number, number]): [number, number] => [p[0] * k + x, p[1] * k + y];

  const land = useMemo(
    () =>
      (world?.features ?? []).map((f, i) => {
        const key = featureKey((f.properties as { name?: string })?.name ?? "");
        return { i, key, d: path(f) ?? "", name: (f.properties as { name?: string })?.name ?? "" };
      }),
    [world, path],
  );
  const sphere = useMemo(() => path({ type: "Sphere" }) ?? "", [path]);
  const graticule = useMemo(() => path(geoGraticule10()) ?? "", [path]);

  const counts = (list: MapItem[]) => ({
    direct: list.filter((i) => i.kind === "direct").length,
    member: list.filter((i) => i.kind === "member").length,
    network: list.filter((i) => i.kind === "network").length,
  });

  const dotR = Math.min(6.5, Math.max(3.2, 2.4 + k * 0.22));
  const bubble = (n: number) => Math.min(24, 6 + Math.sqrt(n) * 1.9);
  const gap = dotR * 2.7;
  const raw = [...groups].flatMap(([ckey, list]) => {
    const a = anchors.get(ckey);
    if (!a) return [];
    const offs = sunflower(list.length, gap);
    const spread = Math.max(...offs.map(([u, v]) => Math.hypot(u, v))) + dotR;
    return [{ ckey, list, anchor: screen(a), offs, r: dots ? spread : bubble(list.length) }];
  });
  const moved = relax(raw.map((c) => ({ x: c.anchor[0], y: c.anchor[1], r: c.r })), dots ? 6 : 2.5);
  const clusters = raw.map((c, i) => ({ ...c, at: moved[i] }));
  // Country labels in dot view: largest first, left out where they would cover a label already placed.
  const labelled = new Set<string>();
  if (dots) {
    const boxes: [number, number, number, number][] = [];
    for (const cl of [...clusters].sort((a, b) => b.list.length - a.list.length)) {
      const w = (cl.list[0].country.length + String(cl.list.length).length + 3) * 6.4;
      const yTop = cl.at[1] - cl.r - 19;
      const box: [number, number, number, number] = [cl.at[0] - w / 2, yTop, cl.at[0] + w / 2, yTop + 14];
      if (boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
      boxes.push(box);
      labelled.add(cl.ckey);
    }
  }
  const nVisible = visible.filter((i) => i.ckey && anchors.has(i.ckey)).length;

  const pinCard = pinned && !hidden.has(pinned.id) ? pinned : null;
  const pinAt = (() => {
    if (!pinCard || !dots) return null;
    const c = clusters.find((cl) => cl.ckey === pinCard.ckey);
    if (!c) return null;
    const idx = c.list.findIndex((i) => i.id === pinCard.id);
    const off = c.offs[idx];
    return off ? [c.at[0] + off[0], c.at[1] + off[1]] : null;
  })();

  const kindLabel = (it: MapItem) => (it.kind === "direct" ? "Direct data partner" : it.kind === "member" ? `Member of ${it.network}` : "Data network, members not published");

  return (
    <div className="pm" data-testid="pm">
      <div className="pm-stage" ref={wrap}>
        <div className="pm-toolbar">
          <div className="pm-presets" role="group" aria-label="Region">
            {PRESETS.map((p) => (
              <button key={p.id} type="button" className={preset === p.id ? "on" : ""} aria-pressed={preset === p.id} onClick={() => goPreset(p.id)} data-testid={`pm-preset-${p.id}`}>
                {p.label}
              </button>
            ))}
          </div>
          <div className="pm-layers" role="group" aria-label="Show on the map">
            {LAYERS.filter((l) => items.some((i) => i.kind === l.kind)).map((l) => (
              <button
                key={l.kind}
                type="button"
                className={`pm-layer pm-layer-${l.kind}${off.has(l.kind) ? "" : " on"}`}
                aria-pressed={!off.has(l.kind)}
                title={l.title}
                onClick={() => toggleLayer(l.kind)}
                data-testid={`pm-layer-${l.kind}`}
              >
                <i aria-hidden />
                {l.label} <span>{layerCount(l.kind)}</span>
              </button>
            ))}
          </div>
          <span className="pm-count" data-testid="pm-count">
            <strong>{nVisible}</strong> {REGION_NAME[preset] ?? "on the map"}
          </span>
        </div>
        <div className="pm-canvas" ref={tip.ref}>
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${H}`}
            className={`pm-svg${drag.current?.moved ? " dragging" : ""}`}
            role="img"
            aria-label="World map of BC Platforms data partners, placed by country"
            onPointerDown={onPointerDown}
            onDoubleClick={(e) => {
              const r = svgRef.current!.getBoundingClientRect();
              zoomBy(2, [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H]);
            }}
            onClick={() => !wasDrag() && setPinned(null)}
          >
            <defs>
              <radialGradient id="pm-ocean" cx="50%" cy="45%" r="70%">
                <stop offset="0%" stopColor="var(--bc-color-surface, #fff)" />
                <stop offset="100%" stopColor="var(--bc-color-brand-50)" />
              </radialGradient>
              <filter id="pm-shadow" x="-50%" y="-50%" width="200%" height="200%">
                <feDropShadow dx="0" dy="1.5" stdDeviation="1.8" floodColor="#0b2a33" floodOpacity="0.28" />
              </filter>
            </defs>
            <g transform={`translate(${x},${y}) scale(${k})`}>
              <path d={sphere} fill="url(#pm-ocean)" stroke="var(--bc-color-brand-100)" className="pm-edge" />
              <path d={graticule} fill="none" stroke="var(--bc-color-brand-100)" strokeOpacity={0.7} className="pm-edge" />
              {land.map((c) => {
                const n = groups.get(c.key)?.length ?? 0;
                const pct = n ? Math.round(10 + 26 * Math.sqrt(n / maxCount)) : 0;
                return (
                  <path
                    key={c.i}
                    d={c.d}
                    className={`pm-edge pm-land${n ? " has" : ""}`}
                    fill={n ? `color-mix(in srgb, var(--bc-color-brand) ${pct}%, var(--bc-chart-land))` : "var(--bc-chart-land)"}
                    stroke="var(--bc-chart-surface)"
                    strokeWidth={0.7}
                    onClick={(e) => {
                      if (!n || wasDrag()) return;
                      e.stopPropagation();
                      goCountry(c.key);
                    }}
                  />
                );
              })}
            </g>

            {!world && <text x={W / 2} y={H / 2} textAnchor="middle" className="pm-loading">Loading the map…</text>}

            {world && !dots && (
              <g>
                {[...clusters]
                  .sort((a, b) => b.list.length - a.list.length)
                  .map((cl) => {
                    const c = counts(cl.list);
                    const r = bubble(cl.list.length);
                    const share = c.direct / cl.list.length;
                    const circ = 2 * Math.PI * (r - 1.5);
                    const off = Math.hypot(cl.at[0] - cl.anchor[0], cl.at[1] - cl.anchor[1]) > r * 0.6;
                    return (
                      <g key={cl.ckey}>
                      {off && <Leader from={cl.anchor} to={cl.at} />}
                      <g
                        key={cl.ckey}
                        className="pm-bubble"
                        transform={`translate(${cl.at[0]},${cl.at[1]})`}
                        data-testid="pm-bubble"
                        data-country={cl.list[0].country}
                        onClick={(e) => {
                          e.stopPropagation();
                          tip.hide();
                          goCountry(cl.ckey);
                        }}
                        {...tip.handlers(
                          <>
                            <div className="pm-tip-title">{cl.list[0].country}</div>
                            {c.direct > 0 && <TipRow value={c.direct} label="direct data partners" color={DIRECT} />}
                            {c.member > 0 && <TipRow value={c.member} label="network members" color={SERIES[0]} />}
                            {c.network > 0 && <TipRow value={c.network} label="networks, members not published" />}
                            <div className="pm-tip-hint">Click to zoom in</div>
                          </>,
                        )}
                      >
                        <circle r={r} fill="var(--bc-color-brand-900, #06363f)" fillOpacity={0.92} filter="url(#pm-shadow)" />
                        {share < 1 && (
                          <circle
                            r={r - 1.5}
                            fill="none"
                            stroke="var(--bc-color-brand-highlight)"
                            strokeWidth={3}
                            strokeDasharray={`${circ * (1 - share)} ${circ}`}
                            transform="rotate(-90)"
                          />
                        )}
                        {r >= 9 && (
                          <text dy="0.35em" textAnchor="middle" className="pm-bubble-n">
                            {cl.list.length}
                          </text>
                        )}
                      </g>
                      </g>
                    );
                  })}
              </g>
            )}

            {world && dots && (
              <g>
                {clusters.map((cl) => {
                  const offs = cl.offs;
                  const spread = cl.r;
                  const off = Math.hypot(cl.at[0] - cl.anchor[0], cl.at[1] - cl.anchor[1]) > Math.max(6, spread * 0.5);
                  return (
                    <g key={cl.ckey} data-testid="pm-cluster" data-country={cl.list[0].country}>
                      {off && <Leader from={cl.anchor} to={cl.at} />}
                      {labelled.has(cl.ckey) && (
                        <text x={cl.at[0]} y={cl.at[1] - spread - 7} textAnchor="middle" className="pm-label">
                          {cl.list[0].country} · {cl.list.length}
                        </text>
                      )}
                      {cl.list.map((it, i) => {
                        const [ox, oy] = offs[i];
                        const color = colorOf(it);
                        const ring = it.kind === "network";
                        return (
                          <circle
                            key={it.id}
                            className={`pm-dot${pinCard?.id === it.id ? " on" : ""}`}
                            data-testid="pm-dot"
                            data-name={it.name}
                            cx={cl.at[0] + ox}
                            cy={cl.at[1] + oy}
                            r={ring ? dotR + 0.6 : dotR}
                            fill={ring ? "var(--bc-chart-surface)" : color}
                            stroke={ring ? color : "var(--bc-chart-surface)"}
                            strokeWidth={ring ? 2 : 1.2}
                            strokeDasharray={ring ? "2 1.5" : undefined}
                            filter="url(#pm-shadow)"
                            onClick={(e) => {
                              e.stopPropagation();
                              tip.hide();
                              setPinned(it);
                            }}
                            {...tip.handlers(
                              <>
                                <div className="pm-tip-title">{it.name}</div>
                                <div className="pm-tip-line">
                                  <i style={{ background: color }} /> {kindLabel(it)}
                                </div>
                                <div className="pm-tip-line muted">{[it.town, it.country].filter(Boolean).join(", ")}</div>
                              </>,
                            )}
                          />
                        );
                      })}
                    </g>
                  );
                })}
              </g>
            )}
          </svg>

          <div className="pm-zoom" role="group" aria-label="Zoom">
            <button type="button" onClick={() => zoomBy(1.8)} aria-label="Zoom in" data-testid="pm-zoom-in">
              +
            </button>
            <button type="button" onClick={() => zoomBy(1 / 1.8)} aria-label="Zoom out">
              −
            </button>
            <button type="button" onClick={() => goPreset("world")} aria-label="Whole world" title="Whole world">
              ⌂
            </button>
          </div>

          <div className={`pm-hint${hint ? " show" : ""}`} aria-hidden={!hint}>
            Hold Ctrl (⌘ on a Mac) and scroll to zoom
          </div>

          {pinCard && (
            <div className="pm-card" data-testid="pm-card" style={pinAt ? { left: Math.min(W - 270, Math.max(8, pinAt[0] + 14)), top: Math.max(8, Math.min(H - 150, pinAt[1] - 20)) } : { right: 14, top: 60 }}>
              <button type="button" className="pm-card-x" aria-label="Close" onClick={() => setPinned(null)}>
                ×
              </button>
              <span className="pm-card-kind" style={{ color: colorOf(pinCard) }}>
                ● {kindLabel(pinCard)}
              </span>
              <strong>{pinCard.name}</strong>
              <span className="muted">{[pinCard.town, pinCard.country].filter(Boolean).join(", ")}</span>
              {pinCard.detail && <span className="muted">{pinCard.detail}</span>}
              <button
                type="button"
                className="pm-card-hide"
                onClick={() => {
                  setHidden((h) => new Set(h).add(pinCard.id));
                  setPinned(null);
                }}
              >
                Hide from the map
              </button>
            </div>
          )}

          <div className="pm-legend">
            {dots ? (
              <>
                {!off.has("direct") && (
                  <span>
                    <i style={{ background: DIRECT }} /> Direct data partner
                  </span>
                )}
                {networks.filter((n) => visible.some((i) => i.network === n)).map((n) => (
                  <span key={n}>
                    <i style={{ background: SERIES[networks.indexOf(n) % SERIES.length] }} /> {n}
                  </span>
                ))}
              </>
            ) : (
              <>
                <span>
                  <i className="pm-key-bubble" /> Partners in the country
                </span>
                {!off.has("member") && (
                  <span>
                    <i className="pm-key-ring" /> Share that are network members
                  </span>
                )}
              </>
            )}
          </div>
          {tip.node}
        </div>
        <p className="pm-foot small muted">
          Placed by country only, not by address. Drag to move; click a country, double-click or Ctrl + scroll to zoom. Internal.
          {unplaced.length > 0 && ` ${unplaced.length} without a recognised country are not shown.`}
        </p>
      </div>

      <MapPanel items={items} hidden={hidden} setHidden={setHidden} colorOf={colorOf} networks={networks} placed={new Set(anchors.keys())} onFocus={(it) => (goCountry(it.ckey), setPinned(it))} />

      <TableView
        caption="Data partners on the map by country"
        head={["Country", "Direct data partners", "Network members", "Networks, members not published"]}
        rows={[...groups].map(([, list]) => {
          const c = counts(list);
          return [list[0].country, c.direct, c.member, c.network];
        })}
      />
    </div>
  );
}

/** The list beside the map: tick partners, countries or whole networks to show or hide them. */
function MapPanel({
  items,
  hidden,
  setHidden,
  colorOf,
  networks,
  placed,
  onFocus,
}: {
  items: MapItem[];
  hidden: Set<string>;
  setHidden: (f: (h: Set<string>) => Set<string>) => void;
  colorOf: (it: MapItem) => string;
  networks: string[];
  placed: Set<string>;
  onFocus: (it: MapItem) => void;
}) {
  const [q, setQ] = useState("");
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hit = (it: MapItem) => words.every((w) => `${it.name} ${it.country} ${it.town} ${it.network}`.toLowerCase().includes(w));
  const direct = items.filter((i) => i.kind === "direct");
  const byCountry = new Map<string, MapItem[]>();
  for (const it of direct) byCountry.set(it.country || "No country given", [...(byCountry.get(it.country || "No country given") ?? []), it]);
  const groups: { id: string; title: string; color?: string; list: MapItem[] }[] = [
    ...[...byCountry].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).map(([c, list]) => ({ id: `c:${c}`, title: c, list: list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })) })),
  ];
  const netGroups = networks.map((n) => {
    const list = items.filter((i) => i.kind !== "direct" && i.network === n).sort((a, b) => a.country.localeCompare(b.country) || a.name.localeCompare(b.name, undefined, { numeric: true }));
    return { id: `n:${n}`, title: n, color: colorOf(list[0]), list };
  });

  const setMany = (list: MapItem[], show: boolean) =>
    setHidden((h) => {
      const next = new Set(h);
      for (const it of list) (show ? next.delete(it.id) : next.add(it.id));
      return next;
    });
  const shown = items.length - items.filter((i) => hidden.has(i.id)).length;

  const group = (g: { id: string; title: string; color?: string; list: MapItem[] }) => {
    const list = words.length ? g.list.filter(hit) : g.list;
    if (!list.length) return null;
    const on = list.filter((i) => !hidden.has(i.id)).length;
    return (
      <details key={g.id} className="pm-group" open={words.length > 0 || undefined} data-testid="pm-group">
        <summary>
          <input
            type="checkbox"
            checked={on === list.length}
            ref={(el) => {
              if (el) el.indeterminate = on > 0 && on < list.length;
            }}
            onChange={(e) => setMany(list, e.target.checked)}
            onClick={(e) => e.stopPropagation()}
            aria-label={`Show ${g.title} on the map`}
            data-testid="pm-group-box"
          />
          {g.color && <i className="pm-swatch" style={{ background: g.color }} />}
          <span className="pm-group-title">{g.title}</span>
          {g.list.every((i) => !placed.has(i.ckey)) && <span className="pm-group-n">not on the map</span>}
          <span className="pm-group-n">
            {on === list.length ? list.length : `${on}/${list.length}`}
          </span>
        </summary>
        <ul>
          {list.map((it) => (
            <li key={it.id}>
              <label>
                <input type="checkbox" checked={!hidden.has(it.id)} onChange={(e) => setMany([it], e.target.checked)} data-testid="pm-item-box" />
                <span>{it.name || "(no name)"}</span>
              </label>
              {it.kind !== "direct" && it.country && <span className="pm-where">{[it.town, it.country].filter(Boolean).join(", ")}</span>}
              {!hidden.has(it.id) && placed.has(it.ckey) && (
                <button type="button" className="pm-locate" onClick={() => onFocus(it)} aria-label={`Zoom to ${it.name}`} title="Zoom to it on the map">
                  ⌖
                </button>
              )}
            </li>
          ))}
        </ul>
      </details>
    );
  };

  return (
    <aside className="pm-panel" data-testid="pm-panel">
      <div className="pm-panel-head">
        <input type="search" placeholder="Find a partner, country or network" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a partner, country or network" data-testid="pm-search" />
        <div className="pm-panel-actions">
          <span>
            <strong>{shown}</strong> of {items.length} shown
          </span>
          <button type="button" onClick={() => setMany(words.length ? items.filter(hit) : items, true)} data-testid="pm-show-all">
            Show all
          </button>
          <button type="button" onClick={() => setMany(words.length ? items.filter(hit) : items, false)} data-testid="pm-hide-all">
            Hide all
          </button>
        </div>
      </div>
      <div className="pm-panel-body">
        <h4>
          <i className="pm-swatch" style={{ background: DIRECT }} /> Direct data partners <span>{direct.length}</span>
        </h4>
        {groups.map(group)}
        <h4>Data networks</h4>
        {netGroups.map(group)}
      </div>
    </aside>
  );
}

/** A thin line from a country's centre to its bubble or cluster when they had to move apart. */
function Leader({ from, to }: { from: [number, number]; to: [number, number] }) {
  return (
    <g className="pm-leader" aria-hidden>
      <line x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} />
      <circle cx={from[0]} cy={from[1]} r={2.2} />
    </g>
  );
}
