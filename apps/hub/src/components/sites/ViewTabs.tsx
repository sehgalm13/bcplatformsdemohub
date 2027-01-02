"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { addTransitionType, useEffect, useLayoutEffect, useOptimistic, useRef, useState, useTransition } from "react";

export type ViewTab = { id: string; label: string; href: string };

/** The mouse rests this long on a tab before its view is asked for, so passing over the tabs asks for nothing. */
const INTENT_MS = 90;
/** The view opened last from its tab: the page that arrives has new tabs, and whoever works with the keyboard goes on from there. */
let opened = "";

/**
 * The views of one search (Hospitals, Studies, Publications, Sponsors). A click is answered at once: the highlight glides to
 * the tab and the old view steps back while the new one is fetched; then the two change places in one movement (React's
 * ViewTransition: the search card and the tabs travel, `sx-card`, `sx-tabs`; the content slides the way the tabs run, `sx-body`).
 * A view already opened is kept by the browser (`unstable_dynamicStaleTime` of the page), one pointed at is fetched ahead.
 */
export function ViewTabs({ tabs, current }: { tabs: ViewTab[]; current: string }) {
  const router = useRouter();
  const [switching, start] = useTransition();
  const [shown, setShown] = useOptimistic(current);
  const [ahead, setAhead] = useState<Set<string>>(new Set());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const nav = useRef<HTMLElement>(null);
  const pill = useRef<HTMLSpanElement>(null);

  // The highlight stands behind the chosen tab, wherever the tabs wrap or how wide they are.
  useLayoutEffect(() => {
    const box = nav.current;
    if (!box) return;
    const place = () => {
      const a = box.querySelector<HTMLElement>(`[data-view="${shown}"]`);
      if (!a || !pill.current) return;
      Object.assign(pill.current.style, { width: `${a.offsetWidth}px`, height: `${a.offsetHeight}px`, transform: `translate(${a.offsetLeft}px, ${a.offsetTop}px)` });
    };
    place();
    void pill.current?.offsetWidth; // its place is known before it may glide
    const ro = new ResizeObserver(place);
    ro.observe(box);
    // It moves only after it has a place: no glide from the corner when the page opens.
    const f = requestAnimationFrame(() => box.setAttribute("data-ready", ""));
    return () => {
      ro.disconnect();
      cancelAnimationFrame(f);
    };
  }, [shown]);

  useEffect(() => {
    const page = nav.current?.closest(".si-atlas");
    page?.toggleAttribute("data-switching", switching);
    return () => void page?.removeAttribute("data-switching");
  }, [switching]);

  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    if (opened !== current) return;
    opened = "";
    if (!document.activeElement || document.activeElement === document.body) nav.current?.querySelector<HTMLElement>(`[data-view="${current}"]`)?.focus({ preventScroll: true });
  }, [current]);

  const point = (id: string, wait: number) => {
    clearTimeout(timer.current);
    if (id !== current && !ahead.has(id)) timer.current = setTimeout(() => setAhead((s) => new Set(s).add(id)), wait);
  };
  const at = (id: string) => tabs.findIndex((t) => t.id === id);

  return (
    <nav className="sx-views no-print" aria-label="Views" data-testid="si-views" ref={nav}>
      <span className="sx-pill" ref={pill} aria-hidden="true" />
      {tabs.map((t) => (
        <Link
          key={t.id}
          href={t.href}
          data-view={t.id}
          aria-current={shown === t.id ? "page" : undefined}
          prefetch={ahead.has(t.id)}
          onMouseEnter={() => point(t.id, INTENT_MS)}
          onMouseLeave={() => clearTimeout(timer.current)}
          onFocus={() => point(t.id, INTENT_MS)}
          onNavigate={(e) => {
            e.preventDefault();
            clearTimeout(timer.current);
            if (t.id === current && !switching) return;
            opened = t.id;
            start(() => {
              addTransitionType(at(t.id) > at(current) ? "sx-forward" : "sx-back");
              setShown(t.id);
              router.push(t.href);
            });
          }}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
