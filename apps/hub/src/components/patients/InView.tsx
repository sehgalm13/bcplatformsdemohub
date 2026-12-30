"use client";

import { useEffect, useRef } from "react";

/** Brings the chosen entry of a scrolling list into view, without moving the page. */
export function InView() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const box = ref.current?.parentElement;
    const on = box?.querySelector<HTMLElement>("[aria-current]");
    if (box && on && (on.offsetTop < box.scrollTop || on.offsetTop + on.offsetHeight > box.scrollTop + box.clientHeight)) box.scrollTop = on.offsetTop - box.clientHeight / 2;
  });
  return <span ref={ref} hidden />;
}
