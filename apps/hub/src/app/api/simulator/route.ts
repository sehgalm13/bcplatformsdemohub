import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { presenterOrNull } from "@/lib/session";
import { SimulatorError, runFeasibility } from "@/lib/simulator";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!(await presenterOrNull())) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }
  try {
    return NextResponse.json(await runFeasibility(await req.json()));
  } catch (e) {
    if (e instanceof SimulatorError) return NextResponse.json({ error: e.message }, { status: e.status });
    if (e instanceof ZodError || e instanceof SyntaxError)
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    throw e;
  }
}
