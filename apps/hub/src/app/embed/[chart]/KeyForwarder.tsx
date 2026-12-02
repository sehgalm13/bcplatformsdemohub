"use client";

import { useEffect } from "react";

const NAV_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "PageUp", "PageDown", " ", "Home", "End", "Escape"]);

/**
 * When a chart is framed in a slide deck, clicking it moves keyboard focus into the frame,
 * and the deck stops responding to arrow keys. Hand navigation keys back to the deck and
 * return focus to it after each click. Same-origin only (decks and embeds share the hub).
 */
export function KeyForwarder() {
  useEffect(() => {
    if (window.parent === window) return;
    let parent: Window;
    try {
      parent = window.parent;
      void parent.document; // throws if not same-origin
    } catch {
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (!NAV_KEYS.has(e.key)) return;
      e.preventDefault();
      parent.focus();
      parent.document.dispatchEvent(
        new KeyboardEvent("keydown", { key: e.key, code: e.code, shiftKey: e.shiftKey, bubbles: true }),
      );
    };
    const onPointerUp = () => setTimeout(() => parent.focus(), 0);
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, []);
  return null;
}
