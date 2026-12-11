import { redirect } from "next/navigation";
import { ensureSampleRoadmap } from "@/lib/primary-use";
import { requirePresenter } from "@/lib/session";

export const dynamic = "force-dynamic";

/** One stable link to the sample integration roadmap. */
export default async function SampleRoadmap({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requirePresenter();
  const { tab } = await searchParams;
  const id = await ensureSampleRoadmap();
  redirect(`/ehds/primary-use/roadmaps/${id}${tab && /^[a-z]+$/.test(tab) ? `?tab=${tab}` : ""}`);
}
