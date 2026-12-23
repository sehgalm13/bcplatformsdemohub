"use client";

import { geoGraticule10, geoNaturalEarth1, geoPath } from "d3-geo";
import type { FeatureCollection, Geometry } from "geojson";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import { SERIES, TableView, TipRow, useTooltip, useWidth } from "@/components/charts/common";
import { relax } from "@/lib/partner-map-model";
import { countryKey } from "@/lib/partner-match-model";
import {
  categoryCounts,
  categoryOf,
  COLOUR_BY,
  countryTotals,
  pointRegion,
  radiusFor,
  SIZE_BY,
  sizeOf,
  spreadShared,
  type ColourBy,
  type Region,
  type SiteMapPoint,
  type SizeBy,
} from "@/lib/site-map-model";

type View = { k: number; x: number; y: number };
type Preset = "results" | "world" | Region;
type Show = "institutions" | "countries";
const LENS_STORE = "bc-site-map-lens-v1";
const PRESETS: { id: Preset; label: string; box: [[number, number], [number, number]] | null }[] = [
  { id: "results", label: "Results", box: null },
  { id: "world", label: "World", box: null },
  { id: "europe", label: "Europe", box: [[-11, 35], [32, 70]] },
  { id: "americas", label: "Americas", box: [[-128, -40], [-32, 58]] },
  { id: "apac", label: "Asia-Pacific", box: [[66, -44], [178, 48]] },
];
const WHERE: Record<Preset, string> = { results: "on the map", world: "on the map", europe: "in Europe", americas: "in the Americas", apac: "in Asia-Pacific" };
const MUTED = "var(--bc-chart-axis)";
const PARTNER_COLOUR: Record<string, string> = {
  direct: "var(--bc-color-brand)",
  network: "var(--bc-chart-series-7)",
  member: "var(--bc-chart-series-3)",
  hint: "var(--bc-chart-series-4)",
};
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clampK = (k: number) => Math.min(64, Math.max(1, k));
const nf = (n: number) => n.toLocaleString("en-GB");
const REGISTRY_NAME: Record<string, string> = { ctgov: "ClinicalTrials.gov", ctis: "EU CTIS", isrctn: "ISRCTN", drks: "DRKS" };

/** The colour of a category under a lens: grey for "nothing found", the brand teal for direct partners, else a series colour. */
export function colourFor(by: ColourBy, id: string): string {
  const cats = COLOUR_BY[by].cats;
  const cat = cats.find((c) => c.id === id);
  if (!cat || cat.muted) return MUTED;
  if (by === "partners") return PARTNER_COLOUR[id] ?? MUTED;
  return SERIES[cats.filter((c) => !c.muted).findIndex((c) => c.id === id) % SERIES.length];
}

/**
 * Candidate institutions from public registries on a world map that can be looked at through several lenses: colour by
 * partner lists, recruiting, study design, recent activity, registries, institution type or real-world data; size by
 * studies, recruiting, observational studies, recent starts or real-world papers; as institutions or as country totals.
 * Regions, zoom, a list to show or hide institutions, and a card per institution. Real public data, not synthetic and
 * not the BC Platforms partner network; partner marks are internal.
 */
export function SiteMap({
  points,
  withoutPlace,
  findHref,
  partnersKnown,
}: {
  points: SiteMapPoint[];
  withoutPlace: number;
  /** The page's address up to "find=", so a card can open the institution in the table. */
  findHref: string;
  /** Whether partner lists are uploaded (else the partner lens says so). */
  partnersKnown: boolean;
}) {
  const tip = useTooltip();
  const wrap = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const W = useWidth(wrap, 1000, 320);
  const H = Math.round(Math.min(680, Math.max(380, W * 0.52)));
  const [world, setWorld] = useState<FeatureCollection<Geometry> | null>(null);
  const [view, setView] = useState<View>({ k: 1, x: 0, y: 0 });
  const [preset, setPreset] = useState<Preset>("results");
  const [colour, setColour] = useState<ColourBy>(points.some((p) => p.partner && p.partner !== "hint") ? "partners" : "recruiting");
  const [size, setSize] = useState<SizeBy>("studies");
  const [show, setShow] = useState<Show>("institutions");
  const [off, setOff] = useState<Set<string>>(new Set());
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [pinned, setPinned] = useState<SiteMapPoint | null>(null);
  const [hint, setHint] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const touched = useRef(false);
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

  // The lens is kept in this browser, so the map opens as it was left.
  useLayoutEffect(() => {
    try {
      const raw = localStorage.getItem(LENS_STORE);
      if (raw) {
        const s = JSON.parse(raw) as { colour?: ColourBy; size?: SizeBy; show?: Show };
        if (s.colour && COLOUR_BY[s.colour]) setColour(s.colour);
        if (s.size && SIZE_BY[s.size]) setSize(s.size);
        if (s.show === "countries" || s.show === "institutions") setShow(s.show);
      }
    } catch {
      /* nothing kept yet */
    }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (loaded) localStorage.setItem(LENS_STORE, JSON.stringify({ colour, size, show }));
  }, [colour, size, show, loaded]);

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
  const inRegion = useCallback((p: SiteMapPoint) => preset === "results" || preset === "world" || pointRegion(p) === preset, [preset]);
  const listed = useMemo(() => points.filter((p) => !hidden.has(p.key) && inRegion(p)), [points, hidden, inRegion]);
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
      const w = Math.max(1, b[1][0] - b[0][0]);
      const h = Math.max(1, b[1][1] - b[0][1]);
      const k = clampK(Math.min(maxK, 0.8 * Math.min(W / w, H / h)));
      const cx = (b[0][0] + b[1][0]) / 2;
      const cy = (b[0][1] + b[1][1]) / 2;
      return { k, x: W / 2 - cx * k, y: H / 2 - cy * k };
    },
    [W, H],
  );
  /** The view that frames these points (a little room around them; one city zooms in, but not endlessly). */
  const fitPoints = useCallback(
    (list: SiteMapPoint[], maxK = 24): View => {
      const xy = list.map((p) => base.get(p.key)).filter((v): v is [number, number] => !!v);
      if (!xy.length) return { k: 1, x: 0, y: 0 };
      // The outermost 2% on each side do not decide the frame, so one odd coordinate does not shrink the map.
      const q = (v: number[], f: number) => [...v].sort((a, b) => a - b)[Math.round((v.length - 1) * f)];
      const cut = xy.length >= 20 ? 0.02 : 0;
      const xs = [q(xy.map((v) => v[0]), cut), q(xy.map((v) => v[0]), 1 - cut)];
      const ys = [q(xy.map((v) => v[1]), cut), q(xy.map((v) => v[1]), 1 - cut)];
      // Room around the institutions in proportion to their spread (a fixed margin would grow with the zoom).
      const pad = Math.max(0.3, 0.08 * Math.max(xs[1] - xs[0], ys[1] - ys[0]));
      return fitBox([[Math.min(...xs) - pad, Math.min(...ys) - pad], [Math.max(...xs) + pad, Math.max(...ys) + pad]], maxK);
    },
    [base, fitBox],
  );
  // Until the user moves the map, it frames the results (also once the width is known).
  useLayoutEffect(() => {
    if (!touched.current) setView(fitPoints(points, 40));
  }, [fitPoints, points]);

  const goPreset = (id: Preset) => {
    touched.current = true;
    setPreset(id);
    setPinned(null);
    if (id === "results") return animateTo(fitPoints(points, 40));
    const p = PRESETS.find((x) => x.id === id)!;
    if (!p.box) return animateTo({ k: 1, x: 0, y: 0 });
    const corners = [p.box[0], [p.box[1][0], p.box[0][1]], p.box[1], [p.box[0][0], p.box[1][1]]].map((c) => projection(c as [number, number])!);
    const xs = corners.map((c) => c[0]);
    const ys = corners.map((c) => c[1]);
    animateTo(fitBox([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], 12));
  };
  const goCountry = (country: string) => {
    touched.current = true;
    const list = points.filter((p) => p.country === country && !hidden.has(p.key));
    if (list.some((p) => !inRegion(p))) setPreset("results");
    animateTo(fitPoints(list, 48));
  };
  const goPoint = (p: SiteMapPoint) => {
    touched.current = true;
    if (!inRegion(p)) setPreset("results");
    if (off.has(`${colour}:${categoryOf(p, colour)}`)) toggleCat(categoryOf(p, colour));
    setShow("institutions");
    const a = base.get(p.key);
    if (a) animateTo(fitBox([[a[0] - 3, a[1] - 2], [a[0] + 3, a[1] + 2]], 40));
    setPinned(p);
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
  const graticule = useMemo(() => path(geoGraticule10()) ?? "", [path]);
  const perCountry = useMemo(() => {
    const m = new Map<string, { n: number; name: string }>();
    for (const p of visible) {
      const key = countryKey(p.country);
      m.set(key, { n: (m.get(key)?.n ?? 0) + 1, name: p.country });
    }
    return m;
  }, [visible]);
  const maxPer = Math.max(1, ...[...perCountry.values()].map((v) => v.n));
  const land = useMemo(
    () => (world?.features ?? []).map((f, i) => ({ i, key: countryKey((f.properties as { name?: string })?.name ?? ""), d: path(f) ?? "" })),
    [world, path],
  );

  const sizeMax = Math.max(1, ...visible.map((p) => sizeOf(p, size)));
  const grow = Math.min(1.5, 1 + Math.log2(k) * 0.08);
  const radii = visible.map((p) => (size === "equal" ? 4.5 : radiusFor(sizeOf(p, size), sizeMax, 2.6, 15)) * grow);
  const spreadK = Math.min(1, Math.max(0.15, k / 32));
  const spread = spreadShared(visible, radii).map(([u, v]) => [u * spreadK, v * spreadK] as [number, number]);
  const dots = visible
    .map((p, i) => {
      const a = base.get(p.key);
      if (!a) return null;
      const s = screen(a);
      return { p, r: radii[i], cx: s[0] + spread[i][0], cy: s[1] + spread[i][1] };
    })
    .filter((d): d is { p: SiteMapPoint; r: number; cx: number; cy: number } => !!d)
    .sort((a, b) => b.r - a.r);

  const totals = show === "countries" ? countryTotals(visible, size, colour) : [];
  const totalMax = Math.max(1, ...totals.map((t) => t.value));
  const rawBubbles = totals.map((t) => {
    const a = projection([t.lon, t.lat]);
    const at = a ? screen(a as [number, number]) : [0, 0];
    return { t, x: at[0], y: at[1], r: radiusFor(t.value, totalMax, 9, 32) };
  });
  const moved = relax(rawBubbles, 8);
  const bubbles = rawBubbles.map((b, i) => ({ ...b, at: moved[i] }));

  const pinCard = pinned && visible.some((p) => p.key === pinned.key) ? pinned : null;
  const pinDot = pinCard && show === "institutions" ? dots.find((d) => d.p.key === pinCard.key) : null;
  const catLabel = (p: SiteMapPoint) => COLOUR_BY[colour].cats.find((c) => c.id === categoryOf(p, colour))?.label ?? "";
  const sizeWords = (n: number) => `${nf(n)} ${n === 1 ? SIZE_BY[size].one : SIZE_BY[size].many}`;
  const legendSizes = size === "equal" ? [] : [...new Set([Math.max(1, Math.round(sizeMax / 4)), sizeMax])].filter((v) => v >= 1);

  return (
    <div className="pm sm" data-testid="si-map">
      <div className="pm-stage" ref={wrap}>
        <div className="pm-toolbar">
          <div className="pm-presets" role="group" aria-label="Region">
            {PRESETS.map((p) => (
              <button key={p.id} type="button" className={preset === p.id ? "on" : ""} aria-pressed={preset === p.id} onClick={() => goPreset(p.id)} data-testid={`sm-preset-${p.id}`}>
                {p.label}
              </button>
            ))}
          </div>
          <span className="pm-count" data-testid="sm-count">
            <strong>{nf(visible.length)}</strong> {visible.length === 1 ? "institution" : "institutions"} {WHERE[preset]}
            {visible.length < points.length ? ` (of ${nf(points.length)})` : ""}
          </span>
        </div>

        <div className="sm-lenses" role="group" aria-label="Lens">
          <label>
            Colour by
            <select value={colour} onChange={(e) => setColour(e.target.value as ColourBy)} data-testid="sm-colour">
              {(Object.keys(COLOUR_BY) as ColourBy[]).map((c) => (
                <option key={c} value={c}>
                  {COLOUR_BY[c].label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Size by
            <select value={size} onChange={(e) => setSize(e.target.value as SizeBy)} data-testid="sm-size">
              {(Object.keys(SIZE_BY) as SizeBy[]).map((s) => (
                <option key={s} value={s}>
                  {SIZE_BY[s].label}
                </option>
              ))}
            </select>
          </label>
          <div className="pm-presets sm-show" role="group" aria-label="Show as">
            {(
              [
                ["institutions", "Institutions"],
                ["countries", "Country totals"],
              ] as const
            ).map(([id, label]) => (
              <button key={id} type="button" className={show === id ? "on" : ""} aria-pressed={show === id} onClick={() => (setShow(id), setPinned(null))} data-testid={`sm-show-${id}`}>
                {label}
              </button>
            ))}
          </div>
        </div>

        {colour !== "none" && (
          <div className="pm-layers sm-cats" role="group" aria-label={`Show by ${COLOUR_BY[colour].label.toLowerCase()}`}>
            {cats.map((c) => {
              const on = !off.has(`${colour}:${c.id}`);
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`pm-layer${on ? " on" : ""}`}
                  aria-pressed={on}
                  title={on ? `Hide: ${c.label} (double-click to show only these)` : `Show: ${c.label}`}
                  onClick={() => toggleCat(c.id)}
                  onDoubleClick={() => onlyCat(c.id)}
                  data-testid={`sm-cat-${c.id}`}
                >
                  <i style={on ? { background: colourFor(colour, c.id), borderColor: colourFor(colour, c.id) } : undefined} aria-hidden />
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
            onClick={() => !wasDrag() && setPinned(null)}
          >
            <defs>
              <radialGradient id="sm-ocean" cx="50%" cy="45%" r="70%">
                <stop offset="0%" stopColor="var(--bc-color-surface, #fff)" />
                <stop offset="100%" stopColor="var(--bc-color-brand-50)" />
              </radialGradient>
              <filter id="sm-shadow" x="-50%" y="-50%" width="200%" height="200%">
                <feDropShadow dx="0" dy="1.2" stdDeviation="1.4" floodColor="#0b2a33" floodOpacity="0.25" />
              </filter>
            </defs>
            <g transform={`translate(${x},${y}) scale(${k})`}>
              <path d={sphere} fill="url(#sm-ocean)" stroke="var(--bc-color-brand-100)" className="pm-edge" />
              <path d={graticule} fill="none" stroke="var(--bc-color-brand-100)" strokeOpacity={0.7} className="pm-edge" />
              {land.map((c) => {
                const hit = perCountry.get(c.key);
                const pct = hit ? Math.round(8 + 22 * Math.sqrt(hit.n / maxPer)) : 0;
                return (
                  <path
                    key={c.i}
                    d={c.d}
                    className={`pm-edge pm-land${hit ? " has" : ""}`}
                    fill={hit ? `color-mix(in srgb, var(--bc-color-brand) ${pct}%, var(--bc-chart-land))` : "var(--bc-chart-land)"}
                    stroke="var(--bc-chart-surface)"
                    strokeWidth={0.7}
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
                {dots.map(({ p, r, cx, cy }) => {
                  const fill = colourFor(colour, categoryOf(p, colour));
                  const listedPartner = p.partner === "direct" || p.partner === "network" || p.partner === "member";
                  return (
                    <g
                      key={p.key}
                      className={`sm-dot${pinCard?.key === p.key ? " on" : ""}`}
                      data-testid="si-map-point"
                      data-name={p.name}
                      data-cat={categoryOf(p, colour)}
                      onClick={(e) => {
                        e.stopPropagation();
                        tip.hide();
                        setPinned(p);
                      }}
                      {...tip.handlers(
                        <>
                          <div className="pm-tip-title">{p.name}</div>
                          <div className="pm-tip-line muted">{[p.city, p.country].filter(Boolean).join(", ")}</div>
                          {size !== "equal" && <TipRow value={nf(sizeOf(p, size))} label={sizeOf(p, size) === 1 ? SIZE_BY[size].one : SIZE_BY[size].many} />}
                          {colour !== "none" && (
                            <div className="pm-tip-line">
                              <i style={{ background: fill }} /> {catLabel(p)}
                            </div>
                          )}
                          {p.partnerText && colour !== "partners" && <div className="pm-tip-line">{p.partnerText} (internal)</div>}
                          <div className="pm-tip-hint">Click for details</div>
                        </>,
                      )}
                    >
                      <circle cx={cx} cy={cy} r={Math.max(r, 7)} fill="transparent" />
                      {listedPartner && <circle cx={cx} cy={cy} r={r + 2.6} fill="none" stroke="var(--bc-color-brand)" strokeWidth={2.2} data-testid="si-map-partner" />}
                      <circle
                        cx={cx}
                        cy={cy}
                        r={r}
                        fill={fill}
                        fillOpacity={0.82}
                        stroke="var(--bc-chart-surface)"
                        strokeWidth={1}
                        strokeDasharray={p.precision === "city" ? "2 1.5" : undefined}
                        filter={r > 5 ? "url(#sm-shadow)" : undefined}
                      />
                    </g>
                  );
                })}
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
                            {size !== "equal" && <TipRow value={nf(t.value)} label={`${SIZE_BY[size].many}, added up`} />}
                            {colour !== "none" &&
                              t.cats.map((c) => (
                                <TipRow key={c.id} value={nf(c.n)} label={COLOUR_BY[colour].cats.find((x) => x.id === c.id)?.label ?? c.id} color={colourFor(colour, c.id)} />
                              ))}
                            <div className="pm-tip-hint">Click to see its institutions</div>
                          </>,
                        )}
                      >
                        <circle r={r} fill="var(--bc-color-brand-900, #06363f)" fillOpacity={0.9} filter="url(#sm-shadow)" />
                        {colour !== "none" &&
                          t.cats.map((c) => {
                            const len = (circ * c.n) / t.institutions;
                            const el = (
                              <circle
                                key={c.id}
                                r={ring}
                                fill="none"
                                stroke={colourFor(colour, c.id)}
                                strokeWidth={4}
                                strokeDasharray={`${len} ${circ}`}
                                strokeDashoffset={-done}
                                transform="rotate(-90)"
                              />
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
                          {t.country}
                        </text>
                      </g>
                    );
                  })}
              </g>
            )}
          </svg>

          <div className="pm-zoom" role="group" aria-label="Zoom">
            <button type="button" onClick={() => zoomBy(1.8)} aria-label="Zoom in" data-testid="sm-zoom-in">
              +
            </button>
            <button type="button" onClick={() => zoomBy(1 / 1.8)} aria-label="Zoom out">
              −
            </button>
            <button type="button" onClick={() => goPreset("results")} aria-label="Frame the results" title="Frame the results">
              ⌂
            </button>
          </div>
          <div className={`pm-hint${hint ? " show" : ""}`} aria-hidden={!hint}>
            Hold Ctrl (⌘ on a Mac) and scroll to zoom
          </div>

          {pinCard && (
            <div
              className="pm-card sm-card"
              data-testid="sm-card"
              style={pinDot ? { left: pinDot.cx + 316 > W - 56 ? Math.max(8, pinDot.cx - 306) : pinDot.cx + 16, top: Math.max(8, Math.min(H - 300, pinDot.cy - 24)) } : { right: 60, top: 14 }}
            >
              <button type="button" className="pm-card-x" aria-label="Close" onClick={() => setPinned(null)}>
                ×
              </button>
              {colour !== "none" && (
                <span className="pm-card-kind" style={{ color: colourFor(colour, categoryOf(pinCard, colour)) === MUTED ? "var(--bc-color-brand-700)" : colourFor(colour, categoryOf(pinCard, colour)) }}>
                  ● {catLabel(pinCard)}
                </span>
              )}
              <strong>
                <span className="muted">#{pinCard.rank}</span> {pinCard.name}
              </strong>
              <span className="muted">
                {[pinCard.city, pinCard.country].filter(Boolean).join(", ")}
                {pinCard.types.length ? ` · ${pinCard.types.slice(0, 2).join(", ")}` : ""}
              </span>
              <dl className="sm-card-stats">
                <div>
                  <dt>Studies</dt>
                  <dd>{nf(pinCard.studies)}</dd>
                </div>
                <div>
                  <dt>Recruiting</dt>
                  <dd>{nf(pinCard.recruiting)}</dd>
                </div>
                <div>
                  <dt>Observational</dt>
                  <dd>{nf(pinCard.observational)}</dd>
                </div>
                <div>
                  <dt>Recent</dt>
                  <dd>{nf(pinCard.recent)}</dd>
                </div>
                <div>
                  <dt>RW papers</dt>
                  <dd>{pinCard.papers === null ? "–" : nf(pinCard.papers)}</dd>
                </div>
              </dl>
              <span className="small">In {pinCard.registries.map((r) => REGISTRY_NAME[r] ?? r).join(" · ")}</span>
              {pinCard.partnerText && <span className="small sm-card-partner">{pinCard.partnerText} (internal)</span>}
              {pinCard.rwd.length > 0 && <span className="small muted">Real-world data: {pinCard.rwd.join(", ")}</span>}
              <div className="sm-card-actions">
                <a href={`${findHref}${encodeURIComponent(pinCard.name)}#si-sites-h`} data-testid="sm-card-find">
                  Open in the table
                </a>
                <button
                  type="button"
                  className="pm-card-hide"
                  onClick={() => {
                    setHidden((h) => new Set(h).add(pinCard.key));
                    setPinned(null);
                  }}
                >
                  Hide from the map
                </button>
              </div>
            </div>
          )}

          {show === "institutions" && legendSizes.length > 0 && (
            <div className="pm-legend sm-legend">
              {legendSizes.map((v) => {
                const r = radiusFor(v, sizeMax, 2.6, 15) * grow;
                return (
                  <span key={v}>
                    <svg width={r * 2 + 4} height={r * 2 + 4} aria-hidden="true">
                      <circle cx={r + 2} cy={r + 2} r={r} fill="none" stroke="var(--bc-color-brand-700)" strokeWidth={1.2} />
                    </svg>
                    {sizeWords(v)}
                  </span>
                );
              })}
              {points.some((p) => p.partner && p.partner !== "hint") && (
                <span>
                  <svg width={16} height={16} aria-hidden="true">
                    <circle cx={8} cy={8} r={4.5} fill="var(--bc-chart-axis)" stroke="var(--bc-color-brand)" strokeWidth={2.2} />
                  </svg>
                  Ring: on our partner lists (internal)
                </span>
              )}
            </div>
          )}
          {tip.node}
        </div>
        <p className="pm-foot small muted">
          Real public registry data, not synthetic and not the BC Platforms partner network. Placed by the registry&apos;s coordinates (often the city&apos;s), or at the
          city of the ROR organisation (dashed outline); institutions sharing a place are spread around it. Drag to move; click a country, double-click or Ctrl + scroll to
          zoom; double-click a colour button to show only that group.
          {withoutPlace > 0 ? ` ${nf(withoutPlace)} of these rows have no place and are not on the map.` : ""}
        </p>
      </div>

      <SitePanel ready={loaded} points={points} hidden={hidden} setHidden={setHidden} colourOf={(p) => colourFor(colour, categoryOf(p, colour))} onFocus={goPoint} size={size} />

      {loaded && (
      <TableView
        caption="Institutions on the map"
        head={["#", "Institution", "City", "Country", "Studies", "Recruiting now", "Observational", "Recent starts", "Real-world papers", `Colour: ${COLOUR_BY[colour].label}`]}
        rows={visible.map((p) => [p.rank, p.name, p.city, p.country, p.studies, p.recruiting, p.observational, p.recent, p.papers ?? "–", catLabel(p)])}
      />
      )}
    </div>
  );
}

/** The list beside the map: find institutions, show or hide them one by one or a country at a time, and zoom to one. */
function SitePanel({
  ready,
  points,
  hidden,
  setHidden,
  colourOf,
  onFocus,
  size,
}: {
  ready: boolean;
  points: SiteMapPoint[];
  hidden: Set<string>;
  setHidden: (f: (h: Set<string>) => Set<string>) => void;
  colourOf: (p: SiteMapPoint) => string;
  onFocus: (p: SiteMapPoint) => void;
  size: SizeBy;
}) {
  const [q, setQ] = useState("");
  const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const words = fold(q).split(/\s+/).filter(Boolean);
  const hit = (p: SiteMapPoint) => words.every((w) => fold(`${p.name} ${p.city} ${p.country}`).includes(w));
  const byCountry = new Map<string, SiteMapPoint[]>();
  for (const p of points) byCountry.set(p.country || "No country given", [...(byCountry.get(p.country || "No country given") ?? []), p]);
  const groups = [...byCountry].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const setMany = (list: SiteMapPoint[], showIt: boolean) =>
    setHidden((h) => {
      const next = new Set(h);
      for (const p of list) (showIt ? next.delete(p.key) : next.add(p.key));
      return next;
    });
  const shown = points.length - points.filter((p) => hidden.has(p.key)).length;
  const scope = words.length ? points.filter(hit) : points;

  return (
    <aside className="pm-panel" data-testid="sm-panel">
      <div className="pm-panel-head">
        <input type="search" placeholder="Find an institution, city or country" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find an institution, city or country" data-testid="sm-search" />
        <div className="pm-panel-actions">
          <span>
            <strong>{nf(shown)}</strong> of {nf(points.length)} shown
          </span>
          <button type="button" onClick={() => setMany(scope, true)} data-testid="sm-show-all">
            Show all
          </button>
          <button type="button" onClick={() => setMany(scope, false)} data-testid="sm-hide-all">
            Hide all
          </button>
        </div>
      </div>
      <div className="pm-panel-body">
        {ready && groups.map(([country, all]) => {
          const list = words.length ? all.filter(hit) : all;
          if (!list.length) return null;
          const on = list.filter((p) => !hidden.has(p.key)).length;
          return (
            <details key={country} className="pm-group" open={words.length > 0 || groups.length === 1 || undefined} data-testid="sm-group">
              <summary>
                <input
                  type="checkbox"
                  checked={on === list.length}
                  ref={(el) => {
                    if (el) el.indeterminate = on > 0 && on < list.length;
                  }}
                  onChange={(e) => setMany(list, e.target.checked)}
                  onClick={(e) => e.stopPropagation()}
                  aria-label={`Show ${country} on the map`}
                  data-testid="sm-group-box"
                />
                <span className="pm-group-title">{country}</span>
                <span className="pm-group-n">{on === list.length ? nf(list.length) : `${nf(on)}/${nf(list.length)}`}</span>
              </summary>
              <ul>
                {list.slice(0, 400).map((p) => (
                  <li key={p.key}>
                    <label>
                      <input type="checkbox" checked={!hidden.has(p.key)} onChange={(e) => setMany([p], e.target.checked)} data-testid="sm-item-box" />
                      <i className="pm-swatch" style={{ background: colourOf(p) }} />
                      <span title={p.name}>{p.name}</span>
                    </label>
                    <span className="pm-where">{size === "equal" ? p.city : nf(sizeOf(p, size))}</span>
                    {!hidden.has(p.key) && (
                      <button type="button" className="pm-locate" onClick={() => onFocus(p)} aria-label={`Zoom to ${p.name}`} title="Zoom to it on the map">
                        ⌖
                      </button>
                    )}
                  </li>
                ))}
                {list.length > 400 && <li className="muted">and {nf(list.length - 400)} more: use Find</li>}
              </ul>
            </details>
          );
        })}
      </div>
    </aside>
  );
}
