"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Refreshes the page every `seconds` while it is open (used while the EMA catalogue is still being read). */
export function AutoRefresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}
