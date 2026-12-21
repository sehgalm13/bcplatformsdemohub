"use client";

import { useEffect } from "react";

/**
 * Puts the cursor in the field a placeholder chip points to ("Window: —" opens the item's form on
 * that field). `autoFocus` alone works only when the form is first drawn, not when the page is
 * re-rendered in place after a click, so the field is focused here whenever the request changes.
 */
export function FocusField({ itemId, field }: { itemId: string; field: string }) {
  useEffect(() => {
    const scope = `#item-${CSS.escape(itemId)} form`;
    const f = CSS.escape(field);
    const el = document.querySelector<HTMLElement>(`${scope} [data-focus="${f}"]`) ?? document.querySelector<HTMLElement>(`${scope} [name="${f}"]:not([type="hidden"])`);
    if (!el) return;
    el.closest("details")?.setAttribute("open", "");
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: "center" });
  }, [itemId, field]);
  return null;
}
