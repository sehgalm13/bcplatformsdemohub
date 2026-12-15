"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/** Links that download a file (CSV exports, the report PDFs open in a tab) never change the page. */
const DOWNLOAD = /\/export$|^\/sites\/export|^\/decks\//;

/**
 * A thin bar along the top of the window from the moment a link inside the hub is clicked or a search
 * form is sent until the next page arrives. Next.js shows a route's loading screen only when the path
 * changes, not when only the query does (every search), so without this a slow answer looks like a click
 * that did nothing. It listens in the capture phase because Next's own Link handler cancels the browser's
 * navigation. Forms that call a server action (POST) show their own button state instead. A safety
 * timeout clears it if no page change follows (e.g. a link back to the same page).
 */
export function NavProgress() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const [busy, setBusy] = useState(false);

  useEffect(() => setBusy(false), [pathname, search]);

  useEffect(() => {
    if (!busy) return;
    const t = window.setTimeout(() => setBusy(false), 120_000);
    return () => window.clearTimeout(t);
  }, [busy]);

  useEffect(() => {
    const leaves = (url: URL) =>
      url.origin === location.origin && !DOWNLOAD.test(url.pathname) && !(url.pathname === location.pathname && url.search === location.search);
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      if (leaves(new URL(a.href, location.href))) setBusy(true);
    };
    const onSubmit = (e: SubmitEvent) => {
      const f = e.target as HTMLFormElement;
      if ((f.method || "get").toLowerCase() !== "get" || (f.target && f.target !== "_self")) return;
      const url = new URL(f.action || location.href, location.href);
      if (url.origin === location.origin && !DOWNLOAD.test(url.pathname)) setBusy(true);
    };
    const clear = () => setBusy(false);
    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    window.addEventListener("pageshow", clear);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
      window.removeEventListener("pageshow", clear);
    };
  }, []);

  useEffect(() => {
    document.documentElement.toggleAttribute("data-navigating", busy);
  }, [busy]);

  return busy ? <div className="nav-progress" role="progressbar" aria-label="Loading the page" data-testid="nav-progress" /> : null;
}
