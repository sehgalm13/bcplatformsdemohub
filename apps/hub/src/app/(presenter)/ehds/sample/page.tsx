import { redirect } from "next/navigation";
import { ensureDemoEngagement } from "@/lib/readiness";
import { requirePresenter } from "@/lib/session";

export const dynamic = "force-dynamic";

/** One stable link to the sample engagement (its id differs per database and after a reset). */
export default async function SampleEngagement() {
  await requirePresenter();
  redirect(`/ehds/engagements/${await ensureDemoEngagement()}`);
}
