"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { ComponentProps } from "react";

/** A link to another search of Site Intelligence from a place that is drawn in the browser: the feasibility study of this page goes along. */
export function SiteLink({ query, ...rest }: { query: string } & Omit<ComponentProps<typeof Link>, "href">) {
  const study = useSearchParams().get("study");
  return <Link {...rest} href={`/sites?${study ? `study=${encodeURIComponent(study)}&` : ""}${query}`} />;
}
