"use server";

import { redirect } from "next/navigation";
import { submitPreAssessment } from "@/lib/preassessment";

export type SubmitState = { error?: string };

/** Public: the token in the form is the only credential. Answers arrive as q_<questionId>. */
export async function submitPre(_prev: SubmitState, f: FormData): Promise<SubmitState> {
  const token = String(f.get("token") ?? "");
  const answers: Record<string, unknown> = {};
  for (const [k, v] of f.entries()) if (k.startsWith("q_") && v !== "") answers[k.slice(2)] = v;
  const r = await submitPreAssessment(token, { role: f.get("role"), answers, comment: f.get("comment") });
  if (r.ok) redirect(`/q/${token}?done=1`);
  return { error: r.error };
}
