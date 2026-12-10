import { redirect } from "next/navigation";
import { ensureSampleRoadmap } from "@/lib/primary-use";
import { requirePresenter } from "@/lib/session";

export const dynamic = "force-dynamic";

/** One stable link to the sample integration roadmap. */
export default async function SampleRoadmap() {
  await requirePresenter();
  redirect(`/ehds/primary-use/roadmaps/${await ensureSampleRoadmap()}`);
}
