import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { presenterOrNull } from "@/lib/session";
import { SimulatorError, runFeasibility } from "@/lib/simulator";
import { fromSearchParams } from "@/lib/simulator-query";

export const dynamic = "force-dynamic";

async function respond(input: () => Promise<unknown>) {
  if (!(await presenterOrNull())) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }
  try {
    return NextResponse.json(await runFeasibility((await input()) as never));
  } catch (e) {
    if (e instanceof SimulatorError) return NextResponse.json({ error: e.message }, { status: e.status });
    if (e instanceof ZodError || e instanceof SyntaxError)
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    throw e;
  }
}

/** POST a JSON SimulatorRequest. */
export async function POST(req: Request) {
  return respond(() => req.json());
}

/** GET with the URL form used by slide embeds: ?indication=nsclc&countries=FI,JP&... */
export async function GET(req: Request) {
  return respond(async () => fromSearchParams(new URL(req.url).searchParams));
}
