"use client";

import { geoNaturalEarth1, geoPath } from "d3-geo";
import type { FeatureCollection, Geometry } from "geojson";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import { Info } from "@/components/sites/Info";
import { SERIES, TipRow, useHeight, useTooltip, useWidth } from "@/components/charts/common";
import { relax } from "@/lib/partner-map-model";
import { countryKey } from "@/lib/partner-match-model";
import {
  categoryCounts,
  categoryOf,
  clusterCity,
  clusterPoints,
  COLOUR_BY,
  countryTotals,
  fitLabels,
  pointRegion,
  radiusFor,
  spreadShared,
  type AtlasItem,
  type ColourBy,
  type Region,
} from "@/lib/site-map-model";

type View = { k: number; x: number; y: number };
type Preset = "world" | Region;
type Show = "institutions" | "countries";
const LENS_STORE = "bc-site-map-lens-v1";
const PRESETS: { id: Preset; label: string; box: [[number, number], [number, number]] | null }[] = [
  { id: "world", label: "World", box: null },
  { id: "europe", label: "Europe", box: [[-11, 35], [32, 70]] },
  { id: "americas", label: "Americas", box: [[-128, -40], [-32, 58]] },
  { id: "apac", label: "Asia-Pacific", box: [[66, -44], [178, 48]] },
];
const WHERE: Record<Preset, string> = { world: "on the map", europe: "in Europe", americas: "in the Americas", apac: "in Asia-Pacific" };
const MUTED = "var(--bc-chart-axis)";
const PARTNER_COLOUR: Record<string, string> = {
  direct: "var(--bc-color-brand)",
  network: "var(--bc-chart-series-7)",
  member: "var(--bc-chart-series-3)",
  hint: "var(--bc-chart-series-4)",
};
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clampK = (k: number) => Math.min(64, Math.max(1, k));
const onOurLists = (p: AtlasItem) => p.partner === "direct" || p.partner === "network" || p.partner === "member";
const nf = (n: number) => n.toLocaleString("en-GB");
/** Institutions closer together than this (in pixels) share one numbered bubble. */
const GAP = 36;
const LABELS = 16;
/** A lens that asks one question ("recruiting now?"): a bubble is filled when any of its institutions says yes. */
const yesOf = (by: ColourBy): string | null => {
  const yes = COLOUR_BY[by].cats.filter((c) => !c.muted);
  return by !== "none" && yes.length === 1 ? yes[0].id : null;
};

/** The colour of a category under a lens: grey for "nothing found", the brand teal for direct partners, else a series colour. */
export function colourFor(by: ColourBy, id: string): string {
  const cats = COLOUR_BY[by].cats;
  const cat = cats.find((c) => c.id === id);
  if (!cat || cat.muted) return MUTED;
  if (by === "partners") return PARTNER_COLOUR[id] ?? MUTED;
  if (cats.filter((c) => !c.muted).length === 1) return "var(--bc-color-brand)";
  return SERIES[cats.filter((c) => !c.muted).findIndex((c) => c.id === id) % SERIES.length];
}

/** Kept free around the results when they are framed (pixels). */
const EDGE = 18;

/** The countries' outlines, read once per window: coming back to the map draws it at once. */
let countries: FeatureCollection<Geometry> | null = null;

/**
 * The institutions of a search on a map. Those close together share a bubble with their number; a click on it zooms in, or
 * spreads them out when they share one place, and the page lists them beside the map. Lenses: colour by partner lists,
 * recruiting, study design, recent activity, registries or institution type; dots sized by their studies; as institutions
 * or country totals; four regions. The table, the chosen institution and the filters are the page's (`SiteAtlas`): the map
 * shows what the table shows. Partner marks are internal.
 */
export function SiteMap({
  points,
  withoutPlace,
  total,
  more,
  partnersKnown,
  selected,
  onSelect,
  onGroup,
}: {
  /** The placed institutions of the table. */
  points: AtlasItem[];
  withoutPlace: number;
  /** All rows of the table, and how many of them are beyond what the map holds. */
  total: number;
  more: number;
  /** Whether partner lists are uploaded (else the partner lens says so). */
  partnersKnown: boolean;
  selected: string | null;
  onSelect: (key: string) => void;
  onGroup: (keys: string[], name: string) => void;
}) {
  const tip = useTooltip();
  const wrap = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const W = useWidth(wrap, 1000, 320);
  const H = useHeight(wrap, 420, 240);
  const [world, setWorld] = useState(countries);
  const [view, setView] = useState<View>({ k: 1, x: 0, y: 0 });
  // No region chosen (null): every institution, framed where they are; a region button zooms to it.
  const [preset, setPreset] = useState<Preset | null>(null);
  const [colour, setColour] = useState<ColourBy>(points.some((p) => p.partner && p.partner !== "hint") ? "partners" : "recruiting");
  const [show, setShow] = useState<Show>("institutions");
  const [off, setOff] = useState<Set<string>>(new Set());
  /** The bubble whose institutions, all at one place, are spread out (its first institution's key). */
  const [open, setOpen] = useState<string | null>(null);
  const [hint, setHint] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const touched = useRef(false);
  const anim = useRef<number | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;

  useEffect(() => {
    if (countries) return;
    let live = true;
    import("world-atlas/countries-50m.json").then((m) => {
      const topo = (m.default ?? m) as unknown as Topology<{ countries: GeometryCollection }>;
      const fc = feature(topo, topo.objects.countries) as FeatureCollection<Geometry>;
      countries = { ...fc, features: fc.features.filter((f) => (f.properties as { name?: string })?.name !== "Antarctica") };
      if (live) setWorld(countries);
    });
    return () => {
      live = false;
    };
  }, []);

  // The lens is kept in this browser, so the map opens as it was left.
  useLayoutEffect(() => {
    try {
      const raw = localStorage.getItem(LENS_STORE);
      if (raw) {
        const s = JSON.parse(raw) as { colour?: ColourBy; show?: Show };
        if (s.colour && COLOUR_BY[s.colour]) setColour(s.colour);
        if (s.show === "countries" || s.show === "institutions") setShow(s.show);
      }
    } catch {
      /* nothing kept yet */
    }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (loaded) localStorage.setItem(LENS_STORE, JSON.stringify({ colour, show }));
  }, [colour, show, loaded]);

  const projection = useMemo(() => geoNaturalEarth1().fitExtent([[6, 6], [W - 6, H - 6]], { type: "Sphere" }), [W, H]);
  const path = useMemo(() => geoPath(projection), [projection]);
  const base = useMemo(() => {
    const m = new Map<string, [number, number]>();
    for (const p of points) {
      const xy = projection([p.lon, p.lat]);
      if (xy) m.set(p.key, xy as [number, number]);
    }
    return m;
  }, [points, projection]);

  // ---- what is shown ------------------------------------------------------------------------------------------------
  const inRegion = useCallback((p: AtlasItem) => preset === null || preset === "world" || pointRegion(p) === preset, [preset]);
  const listed = useMemo(() => points.filter(inRegion), [points, inRegion]);
  const cats = useMemo(() => categoryCounts(listed, colour), [listed, colour]);
  const visible = useMemo(() => listed.filter((p) => !off.has(`${colour}:${categoryOf(p, colour)}`)), [listed, off, colour]);
  const toggleCat = (id: string) =>
    setOff((o) => {
      const n = new Set(o);
      const k = `${colour}:${id}`;
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  const onlyCat = (id: string) => setOff(new Set(COLOUR_BY[colour].cats.filter((c) => c.id !== id).map((c) => `${colour}:${c.id}`)));

  // ---- view changes -------------------------------------------------------------------------------------------------
  const animateTo = useCallback(
    (to: View) => {
      if (anim.current) cancelAnimationFrame(anim.current);
      const from = viewRef.current;
      const t0 = performance.now();
      const step = (t: number) => {
        const u = ease(Math.min(1, (t - t0) / 650));
        const k = Math.exp(Math.log(from.k) + (Math.log(to.k) - Math.log(from.k)) * u);
        const c0 = [(W / 2 - from.x) / from.k, (H / 2 - from.y) / from.k];
        const c1 = [(W / 2 - to.x) / to.k, (H / 2 - to.y) / to.k];
        const cx = c0[0] + (c1[0] - c0[0]) * u;
        const cy = c0[1] + (c1[1] - c0[1]) * u;
        setView({ k, x: W / 2 - cx * k, y: H / 2 - cy * k });
        if (u < 1) anim.current = requestAnimationFrame(step);
      };
      anim.current = requestAnimationFrame(step);
    },
    [W, H],
  );
  const fitBox = useCallback(
    (b: [[number, number], [number, number]], maxK = 24): View => {
      const w = Math.max(0.5, b[1][0] - b[0][0]);
      const h = Math.max(0.5, b[1][1] - b[0][1]);
      const free = [Math.max(160, W - 2 * EDGE), Math.max(160, H - 2 * EDGE)];
      const k = clampK(Math.min(maxK, 0.86 * Math.min(free[0] / w, free[1] / h)));
      const cx = (b[0][0] + b[1][0]) / 2;
      const cy = (b[0][1] + b[1][1]) / 2;
      return { k, x: W / 2 - cx * k, y: H / 2 - cy * k };
    },
    [W, H],
  );
  /** The view that frames these points (a little room around them; one city zooms in, but not endlessly). */
  const fitPoints = useCallback(
    (list: AtlasItem[], maxK = 24): View => {
      const xy = list.map((p) => base.get(p.key)).filter((v): v is [number, number] => !!v);
      if (!xy.length) return { k: 1, x: 0, y: 0 };
      // The outermost 2% on each side do not decide the frame, so one odd coordinate does not shrink the map.
      const q = (v: number[], f: number) => [...v].sort((a, b) => a - b)[Math.round((v.length - 1) * f)];
      const cut = xy.length >= 20 ? 0.02 : 0;
      const xs = [q(xy.map((v) => v[0]), cut), q(xy.map((v) => v[0]), 1 - cut)];
      const ys = [q(xy.map((v) => v[1]), cut), q(xy.map((v) => v[1]), 1 - cut)];
      // Room around the institutions in proportion to their spread (a fixed margin would grow with the zoom).
      const spread = Math.max(xs[1] - xs[0], ys[1] - ys[0]);
      // One town alone still shows the country around it.
      const pad = spread < 0.5 && maxK <= 40 ? 20 : Math.max(0.3, 0.08 * spread);
      return fitBox([[Math.min(...xs) - pad, Math.min(...ys) - pad], [Math.max(...xs) + pad, Math.max(...ys) + pad]], maxK);
    },
    [base, fitBox],
  );
  // Another filter shows other institutions: the map frames them anew. A page turn or another order does not move it.
  const shownKeys = useMemo(() => points.map((p) => p.key).sort().join("|"), [points]);
  const framed = useRef(shownKeys);
  if (framed.current !== shownKeys) {
    framed.current = shownKeys;
    touched.current = false;
  }
  // Until the user moves the map, it frames the results (also once the width is known).
  useLayoutEffect(() => {
    if (!touched.current) setView(fitPoints(points, 40));
  }, [fitPoints, points]);

  const goPreset = (id: Preset) => {
    touched.current = true;
    setPreset(id);
    setOpen(null);
    const p = PRESETS.find((x) => x.id === id)!;
    if (!p.box) return animateTo({ k: 1, x: 0, y: 0 });
    const corners = [p.box[0], [p.box[1][0], p.box[0][1]], p.box[1], [p.box[0][0], p.box[1][1]]].map((c) => projection(c as [number, number])!);
    const xs = corners.map((c) => c[0]);
    const ys = corners.map((c) => c[1]);
    animateTo(fitBox([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], 12));
  };
  const goCountry = (country: string) => {
    touched.current = true;
    const list = points.filter((p) => p.country === country);
    if (list.some((p) => !inRegion(p))) setPreset(null);
    animateTo(fitPoints(list, 48));
  };
  const zoomBy = (f: number, at?: [number, number]) => {
    touched.current = true;
    const v = viewRef.current;
    const [mx, my] = at ?? [W / 2, H / 2];
    const k = clampK(v.k * f);
    animateTo({ k, x: mx - ((mx - v.x) * k) / v.k, y: my - ((my - v.y) * k) / v.k });
  };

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
      touched.current = true;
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
      touched.current = true;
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
  const screen = (p: [number, number]): [number, number] => [p[0] * k + x, p[1] * k + y];
  const sphere = useMemo(() => path({ type: "Sphere" }) ?? "", [path]);
  const perCountry = useMemo(() => {
    const m = new Map<string, { n: number; name: string }>();
    for (const p of visible) {
      const key = countryKey(p.country);
      m.set(key, { n: (m.get(key)?.n ?? 0) + 1, name: p.country });
    }
    return m;
  }, [visible]);
  const land = useMemo(
    () => (world?.features ?? []).map((f, i) => ({ i, key: countryKey((f.properties as { name?: string })?.name ?? ""), d: path(f) ?? "" })),
    [world, path],
  );

  const sizeMax = Math.max(1, ...points.map((p) => p.studies));
  const radius = (n: number) => radiusFor(n, sizeMax, 4, 13);
  // Grouped at steps of the zoom, not at every frame, and never when the map is only moved.
  const step = Math.round(Math.log2(k) * 3) / 3;
  const placedAt = useMemo(() => visible.map((p) => base.get(p.key) ?? ([-1e6, -1e6] as [number, number])), [visible, base]);
  const groups = useMemo(() => clusterPoints(placedAt, visible.map((p) => p.studies), GAP / 2 ** step), [placedAt, visible, step]);
  type Dot = { p: AtlasItem; r: number; cx: number; cy: number };
  const dots: Dot[] = [];
  const marks: { key: string; list: AtlasItem[]; x: number; y: number; r: number; city: string }[] = [];
  for (const c of groups) {
    const list = c.members.map((i) => visible[i]);
    const [cx, cy] = screen([c.x, c.y]);
    if (cx < -60 || cy < -60 || cx > W + 60 || cy > H + 60) continue;
    if (list.length === 1) dots.push({ p: list[0], r: radius(list[0].studies), cx, cy });
    else if (open === list[0].key) {
      const radii = list.map((p) => radius(p.studies));
      const off = spreadShared(list.map(() => ({ lat: 0, lon: 0 })), radii);
      list.forEach((p, i) => dots.push({ p, r: radii[i], cx: cx + off[i][0], cy: cy + off[i][1] }));
    } else marks.push({ key: list[0].key, list, x: cx, y: cy, r: Math.min(19, 9 + 1.5 * Math.sqrt(list.length)), city: clusterCity(list.map((p) => p.city)) });
  }
  const spots = [
    ...marks.map((m) => ({ x: m.x, y: m.y, r: m.r, text: m.city, n: m.list.length })),
    ...dots.map((d) => ({ x: d.cx, y: d.cy, r: d.r, text: open ? "" : d.p.city, n: 1 })),
  ].sort((a, b) => b.n - a.n || b.r - a.r);
  const labels = fitLabels(spots, LABELS).map(({ i, side }) => ({ ...spots[i], side }));
  const yes = yesOf(colour);
  /** A bubble that can be taken apart by zooming in, or only by spreading its institutions out. */
  const openGroup = (list: AtlasItem[], city: string) => {
    touched.current = true;
    const at = list.map((p) => base.get(p.key)!);
    const wide = Math.max(...at.map((a) => a[0])) - Math.min(...at.map((a) => a[0]));
    const high = Math.max(...at.map((a) => a[1])) - Math.min(...at.map((a) => a[1]));
    if (Math.max(wide, high) * 64 > GAP && k < 60) animateTo(fitPoints(list, 64));
    else setOpen(list[0].key);
    onGroup(list.map((p) => p.key), city);
  };
  const ringAt = (() => {
    if (!selected || show !== "institutions") return null;
    const d = dots.find((x) => x.p.key === selected);
    if (d) return { x: d.cx, y: d.cy, r: d.r };
    const m = marks.find((x) => x.list.some((p) => p.key === selected));
    return m ? { x: m.x, y: m.y, r: m.r } : null;
  })();
  // An institution chosen in the table that lies outside the map is brought into view.
  const chosen = useRef<string | null>(null);
  useEffect(() => {
    if (!selected || chosen.current === selected) return;
    const first = chosen.current === null;
    chosen.current = selected;
    const a = base.get(selected);
    if (!a || first) return;
    const v = viewRef.current;
    const at = [a[0] * v.k + v.x, a[1] * v.k + v.y];
    if (at[0] > 30 && at[0] < W - 30 && at[1] > 24 && at[1] < H - 24) return;
    touched.current = true;
    animateTo({ k: v.k, x: W / 2 - a[0] * v.k, y: H / 2 - a[1] * v.k });
  }, [selected, base, W, H, animateTo]);

  /** A label stands clear of the ring around the chosen institution. */
  const gapOf = (l: { x: number; y: number }) => (ringAt && ringAt.x === l.x && ringAt.y === l.y ? 12 : 5);

  const totals = show === "countries" ? countryTotals(visible, colour) : [];
  const totalMax = Math.max(1, ...totals.map((t) => t.institutions));
  const rawBubbles = totals.map((t) => {
    const a = projection([t.lon, t.lat]);
    const at = a ? screen(a as [number, number]) : [0, 0];
    return { t, x: at[0], y: at[1], r: radiusFor(t.institutions, totalMax, 9, 32) };
  });
  const moved = relax(rawBubbles, 8);
  const bubbles = rawBubbles.map((b, i) => ({ ...b, at: moved[i] }));

  const catLabel = (p: AtlasItem) => COLOUR_BY[colour].cats.find((c) => c.id === categoryOf(p, colour))?.label ?? "";
  const sizeWords = (n: number) => `${nf(n)} ${n === 1 ? "study" : "studies"}`;
  const legendSizes = [...new Set([Math.max(1, Math.round(sizeMax / 4)), sizeMax])].filter((v) => v >= 1);

  const outline = (id: string) => (colourFor(colour, id) === MUTED ? "var(--bc-chart-axis)" : colourFor(colour, id));

  return (
    <div className="pm sm sx-mapbox" data-testid="si-map">
      <div className="sx-mapview" ref={wrap}>
      <div className="pm-canvas" ref={tip.ref}>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="pm-svg"
          role="img"
          aria-label="Map of candidate institutions from public registries"
          onPointerDown={onPointerDown}
          onDoubleClick={(e) => {
            const r = svgRef.current!.getBoundingClientRect();
            zoomBy(2, [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H]);
          }}
          onClick={() => !wasDrag() && setOpen(null)}
        >
          <g transform={`translate(${x},${y}) scale(${k})`}>
            <path d={sphere} fill="var(--sx-sea)" />
            {land.map((c) => {
              const hit = perCountry.get(c.key);
              return (
                <path
                  key={c.i}
                  d={c.d}
                  className={`pm-edge pm-land${hit ? " has" : ""}`}
                  onClick={(e) => {
                    if (!hit || wasDrag()) return;
                    e.stopPropagation();
                    goCountry(hit.name);
                  }}
                />
              );
            })}
          </g>
          {!world && (
            <text x={W / 2} y={H / 2} textAnchor="middle" className="pm-loading">
              Loading the map…
            </text>
          )}

          {loaded && show === "institutions" && (
            <g>
              {marks.map((m) => {
                const n = m.list.length;
                const on = yes ? m.list.filter((p) => categoryOf(p, colour) === yes).length : 0;
                const filled = colour === "none" || on > 0;
                const parts = yes || colour === "none" ? [] : categoryCounts(m.list, colour).filter((c) => c.n > 0);
                const circ = 2 * Math.PI * (m.r - 2);
                let done = 0;
                return (
                  <g
                    key={m.key}
                    className="sx-bubble"
                    transform={`translate(${m.x},${m.y})`}
                    data-testid="si-map-bubble"
                    data-n={n}
                    data-city={m.city}
                    role="button"
                    aria-label={`${n} institutions, ${m.city}`}
                    onClick={(e) => {
                      if (wasDrag()) return;
                      e.stopPropagation();
                      tip.hide();
                      openGroup(m.list, m.city);
                    }}
                    onKeyDown={(e) => e.key === "Enter" && openGroup(m.list, m.city)}
                    {...tip.handlers(
                      <>
                        <div className="pm-tip-title">
                          {m.city || m.list[0].country}
                          {m.list.some((p) => p.city !== m.city) ? " and nearby" : ""}
                        </div>
                        <TipRow value={nf(n)} label="institutions" />
                        {colour !== "none" &&
                          categoryCounts(m.list, colour)
                            .filter((c) => c.n > 0)
                            .map((c) => <TipRow key={c.id} value={nf(c.n)} label={c.label} color={colourFor(colour, c.id)} />)}
                        <div className="pm-tip-hint">Click to see them</div>
                      </>,
                    )}
                  >
                    {m.list.some(onOurLists) && <circle r={m.r + 3} className="sx-partner-ring" data-testid="si-map-partner" />}
                    <circle r={m.r} className={filled ? "sx-bubble-on" : "sx-bubble-off"} />
                    {parts.map((c) => {
                      const len = (circ * c.n) / n;
                      const el = <circle key={c.id} r={m.r - 2} fill="none" stroke={outline(c.id)} strokeWidth={4} strokeDasharray={`${len} ${circ}`} strokeDashoffset={-done} transform="rotate(-90)" />;
                      done += len;
                      return el;
                    })}
                    <text dy="0.35em" textAnchor="middle" className={filled ? "sx-n-on" : "sx-n-off"}>
                      {nf(n)}
                    </text>
                  </g>
                );
              })}
              {dots
                .sort((a, b) => b.r - a.r)
                .map(({ p, r, cx, cy }) => {
                  const cat = categoryOf(p, colour);
                  const muted = colourFor(colour, cat) === MUTED;
                  return (
                    <g
                      key={p.key}
                      className={`sm-dot${selected === p.key ? " on" : ""}`}
                      data-testid="si-map-point"
                      data-name={p.name}
                      data-cat={cat}
                      onClick={(e) => {
                        if (wasDrag()) return;
                        e.stopPropagation();
                        tip.hide();
                        onSelect(p.key);
                      }}
                      onKeyDown={(e) => e.key === "Enter" && onSelect(p.key)}
                      {...tip.handlers(
                        <>
                          <div className="pm-tip-title">{p.name}</div>
                          <div className="pm-tip-line muted">{[p.city, p.country].filter(Boolean).join(", ")}</div>
                          <TipRow value={nf(p.studies)} label={p.studies === 1 ? "study" : "studies"} />
                          {colour !== "none" && (
                            <div className="pm-tip-line">
                              <i style={{ background: colourFor(colour, cat) }} /> {catLabel(p)}
                            </div>
                          )}
                          {p.partnerText && colour !== "partners" && <div className="pm-tip-line">{p.partnerText} (internal)</div>}
                          <div className="pm-tip-hint">Click for details</div>
                        </>,
                      )}
                    >
                      <circle cx={cx} cy={cy} r={Math.max(r, 9)} fill="transparent" />
                      {onOurLists(p) && <circle cx={cx} cy={cy} r={r + 3} className="sx-partner-ring" data-testid="si-map-partner" />}
                      <circle
                        cx={cx}
                        cy={cy}
                        r={r}
                        className={muted ? "sx-dot-off" : "sx-dot-on"}
                        style={muted ? undefined : { fill: colourFor(colour, cat) }}
                        strokeDasharray={p.precision === "city" ? "2 1.5" : undefined}
                      />
                    </g>
                  );
                })}
              {ringAt && <circle cx={ringAt.x} cy={ringAt.y} r={ringAt.r + 6} className="sx-chosen" data-testid="sm-chosen" />}
              {labels.map((l) => (
                <text key={`${l.text}${Math.round(l.x)}`} x={l.side === "right" ? l.x + l.r + gapOf(l) : l.x - l.r - gapOf(l)} y={l.y + 4} textAnchor={l.side === "right" ? "start" : "end"} className="sx-label">
                  {l.text}
                </text>
              ))}
            </g>
          )}

          {loaded && show === "countries" && (
            <g>
              {[...bubbles]
                .sort((a, b) => b.r - a.r)
                .map(({ t, r, at }) => {
                  const ring = r - 2;
                  const circ = 2 * Math.PI * ring;
                  let done = 0;
                  return (
                    <g
                      key={t.country}
                      className="pm-bubble"
                      transform={`translate(${at[0]},${at[1]})`}
                      data-testid="sm-country"
                      data-country={t.country}
                      onClick={(e) => {
                        e.stopPropagation();
                        tip.hide();
                        setShow("institutions");
                        goCountry(t.country);
                      }}
                      {...tip.handlers(
                        <>
                          <div className="pm-tip-title">{t.country}</div>
                          <TipRow value={nf(t.institutions)} label={t.institutions === 1 ? "institution" : "institutions"} />
                          {colour !== "none" &&
                            t.cats.map((c) => (
                              <TipRow key={c.id} value={`${nf(c.n)} of ${nf(t.institutions)}`} label={COLOUR_BY[colour].cats.find((x) => x.id === c.id)?.label ?? c.id} color={colourFor(colour, c.id)} />
                            ))}
                          <div className="pm-tip-hint">Click to see its institutions</div>
                        </>,
                      )}
                    >
                      <circle r={r} fill="var(--bc-color-brand-900, #06363f)" fillOpacity={0.9} />
                      {colour !== "none" &&
                        t.cats.map((c) => {
                          const len = (circ * c.n) / t.institutions;
                          const el = (
                            <circle key={c.id} r={ring} fill="none" stroke={colourFor(colour, c.id)} strokeWidth={4} strokeDasharray={`${len} ${circ}`} strokeDashoffset={-done} transform="rotate(-90)" />
                          );
                          done += len;
                          return el;
                        })}
                      {r >= 12 && (
                        <text dy="0.35em" textAnchor="middle" className="pm-bubble-n">
                          {nf(t.institutions)}
                        </text>
                      )}
                      <text y={r + 13} textAnchor="middle" className="pm-label">
                        {r >= 12 ? t.country : `${t.country} ${nf(t.institutions)}`}
                      </text>
                    </g>
                  );
                })}
            </g>
          )}
        </svg>
        <div className={`pm-hint${hint ? " show" : ""}`} aria-hidden={!hint}>
          Hold Ctrl (⌘ on a Mac) and scroll to zoom
        </div>
        {tip.node}
      </div>
          <div className="pm-zoom" role="group" aria-label="Zoom">
            <button type="button" onClick={() => zoomBy(1.8)} aria-label="Zoom in" data-testid="sm-zoom-in">
              +
            </button>
            <button type="button" onClick={() => zoomBy(1 / 1.8)} aria-label="Zoom out">
              −
            </button>
          </div>
      </div>

      <div className="sx-mapbar">
        <div className="sx-mapbar-row">
          <label className="sm-lenses">
            Colour by
            <select value={colour} onChange={(e) => setColour(e.target.value as ColourBy)} data-testid="sm-colour">
              {(Object.keys(COLOUR_BY) as ColourBy[]).map((c) => (
                <option key={c} value={c}>
                  {COLOUR_BY[c].label}
                </option>
              ))}
            </select>
          </label>
        {colour !== "none" && (
          <div className="pm-layers sm-cats" role="group" aria-label={`Show by ${COLOUR_BY[colour].label.toLowerCase()}`}>
            {cats.map((c) => {
              // A group with no institution is shown with 0 and cannot be switched (nothing to show or hide).
              const on = !off.has(`${colour}:${c.id}`) && c.n > 0;
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`pm-layer${on ? " on" : ""}${c.n === 0 ? " zero" : ""}`}
                  aria-pressed={on}
                  disabled={c.n === 0}
                  title={c.n === 0 ? `${c.label}: none in these results` : on ? `Hide: ${c.label} (double-click to show only these)` : `Show: ${c.label}`}
                  onClick={() => toggleCat(c.id)}
                  onDoubleClick={() => onlyCat(c.id)}
                  data-testid={`sm-cat-${c.id}`}
                >
                  <i style={on ? { background: colourFor(colour, c.id) === MUTED ? "var(--bc-color-paper)" : colourFor(colour, c.id), borderColor: outline(c.id) } : undefined} aria-hidden />
                  {c.label} <span>{nf(c.n)}</span>
                </button>
              );
            })}
            {off.size > 0 && cats.some((c) => off.has(`${colour}:${c.id}`)) && (
              <button type="button" className="sm-reset" onClick={() => setOff(new Set())} data-testid="sm-cats-all">
                Show all
              </button>
            )}
            {colour === "partners" && !partnersKnown && <span className="small muted">No partner lists uploaded on the Data partners page.</span>}
          </div>
        )}
        </div>
        <div className="sx-mapbar-row">
          <div className="pm-presets" role="group" aria-label="Region">
            {PRESETS.map((p) => (
              <button key={p.id} type="button" className={preset === p.id ? "on" : ""} aria-pressed={preset === p.id} onClick={() => goPreset(p.id)} data-testid={`sm-preset-${p.id}`}>
                {p.label}
              </button>
            ))}
          </div>
          <div className="pm-presets sm-show" role="group" aria-label="Show as">
            {(
              [
                ["institutions", "Institutions"],
                ["countries", "Country totals"],
              ] as const
            ).map(([id, label]) => (
              <button key={id} type="button" className={show === id ? "on" : ""} aria-pressed={show === id} onClick={() => (setShow(id), setOpen(null))} data-testid={`sm-show-${id}`}>
                {label}
              </button>
            ))}
          </div>
        <span className="sx-mapabout small" data-testid="si-map-about">
          <span data-testid="sm-count">
            <strong>{nf(visible.length)}</strong> {visible.length === 1 ? "institution" : "institutions"} {preset ? WHERE[preset] : "on the map"}
            {visible.length < total ? ` (of ${nf(total)})` : ""}
          </span>
          <Info title="About the map" testid="sm-info">
            {withoutPlace > 0 && (
              <p>
                {nf(withoutPlace)} {withoutPlace === 1 ? "row has" : "rows have"} no place and {withoutPlace === 1 ? "is" : "are"} not on it.
              </p>
            )}
            {more > 0 && <p>The map holds the first {nf(points.length + withoutPlace)} rows of the table, in its order; {nf(more)} more are only in the table.</p>}
          <div className="sx-legend">
            <span>
              <svg width={22} height={22} aria-hidden="true">
                <circle cx={11} cy={11} r={9} className="sx-bubble-on" />
                <text x={11} y={11} dy="0.35em" textAnchor="middle" className="sx-n-on">
                  5
                </text>
              </svg>
              5 institutions close together
            </span>
            {show === "institutions" &&
              legendSizes.map((v) => (
                <span key={v}>
                  <svg width={radius(v) * 2 + 4} height={radius(v) * 2 + 4} aria-hidden="true">
                    <circle cx={radius(v) + 2} cy={radius(v) + 2} r={radius(v)} fill="none" stroke="var(--bc-color-brand-700)" strokeWidth={1.2} />
                  </svg>
                  {sizeWords(v)}
                </span>
              ))}
            {points.some(onOurLists) && (
              <span>
                <svg width={18} height={18} aria-hidden="true">
                  <circle cx={9} cy={9} r={6.5} className="sx-partner-ring" />
                </svg>
                Ring: on our partner lists (internal)
              </span>
            )}
          </div>
          <p>
            The institutions of the table below, with its filter. Placed by the registry&apos;s coordinates (often the city&apos;s), or at the city of the ROR organisation
            (dashed outline). A numbered bubble holds institutions close together: click it to zoom in, or to spread out those that share a place. Drag to move; click a country, double-click or Ctrl + scroll to zoom; double-click
            a colour button to show only that group.
          </p>
          </Info>
        </span>
        </div>
      </div>
    </div>
  );
}
