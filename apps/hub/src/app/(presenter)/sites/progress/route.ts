import { answer, runOf, type Track } from "@/lib/progress";
import { expertsTrack } from "@/lib/experts";
import { publicationsTrack } from "@/lib/publications";
import { chosenNames } from "@/lib/publications-model";
import { presenterOrNull } from "@/lib/session";
import { parseSiteQuery } from "@/lib/site-intel-model";

export const dynamic = "force-dynamic";

/** How often a running search is looked at for something new; until it has begun, more often. */
const LOOK_MS = 200;
const BEGIN_MS = 40;
/** A search that does not begin in this time: the browser asks again. */
const PATIENCE_MS = 20_000;
/** The same search of a moment ago is still known, all done: a new one is given this long to begin before the old one is told. */
const NEW_RUN_MS = 2_000;

/**
 * How far a running search is (its address, as the page has it), told as it happens: one line of JSON per change until it is
 * done. `part=papers` for the papers read behind it, `part=kols` for the KOLs. One open answer instead of a question twice a second, because on the live
 * server each question had to wait its turn behind the search it asked about, up to two seconds.
 */
export async function GET(req: Request) {
  if (!(await presenterOrNull())) return Response.json({ error: "Sign in required" }, { status: 401 });
  const params = new URL(req.url).searchParams;
  let find: () => Track | undefined = () => runOf(params);
  const part = params.get("part");
  if (part === "papers" || part === "kols") {
    const sp: Record<string, string[]> = {};
    for (const [k, v] of params) (sp[k] ??= []).push(v);
    try {
      const q = parseSiteQuery(sp);
      find = () => (q ? (part === "kols" ? expertsTrack : publicationsTrack)(q, chosenNames(sp.names)) : undefined);
    } catch {
      return Response.json({ error: "Unknown search" }, { status: 400 });
    }
  }
  const text = new TextEncoder();
  const asked = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const body = new ReadableStream<Uint8Array>({
    start(out) {
      let last = "";
      const look = () => {
        const track = find();
        const waited = Date.now() - asked;
        const old = !!track?.ended && track.ended <= asked && waited < NEW_RUN_MS;
        const now = track && !old ? answer(track) : null;
        if (now?.stages.length) {
          const line = JSON.stringify(now);
          if (line !== last) out.enqueue(text.encode(`${line}\n`));
          last = line;
          if (now.finished) return out.close();
        } else if (waited > PATIENCE_MS) return out.close();
        timer = setTimeout(look, last ? LOOK_MS : BEGIN_MS);
      };
      look();
    },
    cancel() {
      clearTimeout(timer);
    },
  });
  // "no-transform": a compressed answer would be held back until enough of it is there.
  return new Response(body, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "private, no-store, no-transform", "X-Accel-Buffering": "no" } });
}
