import { diseaseOverview } from "@/lib/disease-overview";
import { DiseasePanel } from "./DiseasePanel";

/**
 * The overview of the searched disease, first on the results of "Studies and sites" and "Real-world data sources" (the user's
 * request, 29 December 2026). What is stored shows with the page; what is missing is asked for from the browser, so the results
 * never wait. Nothing for a search that names no single disease.
 */
export async function DiseaseOverview({ condition, countries }: { condition: string; countries: string[] }) {
  if (!condition.trim()) return null;
  const known = await diseaseOverview(condition, false, countries).catch((e: unknown) => {
    console.error("[overview] stored", e);
    return null;
  });
  return known && <DiseasePanel key={`${condition}|${countries.join()}`} condition={condition} countries={countries} first={known} />;
}
