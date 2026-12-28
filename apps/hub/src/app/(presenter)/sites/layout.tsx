import type { ReactNode } from "react";
import { SearchProgress } from "@/components/sites/SearchProgress";

/** Every Site Intelligence page, with what shows the steps of a search while its page is awaited. */
export default function SitesLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SearchProgress />
      {children}
    </>
  );
}
