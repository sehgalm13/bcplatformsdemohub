import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { findRepoRoot } from "@demo-hub/content";
import { NextResponse, type NextRequest } from "next/server";
import { presenterOrNull } from "@/lib/session";

export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".wasm": "application/wasm",
  ".txt": "text/plain; charset=utf-8",
};

function deckDir(id: string) {
  return path.join(/*turbopackIgnore: true*/ findRepoRoot(), "apps/hub/deck-builds", id);
}

/** Relative redirect: behind a proxy, req.url can carry the internal bind address (0.0.0.0). */
function redirectTo(location: string) {
  return new NextResponse(null, { status: 307, headers: { Location: location } });
}

/**
 * Serves built Slidev decks (pnpm decks:build) to signed-in presenters only.
 * Unknown paths fall back to index.html so slide URLs like /decks/flagship/3 work.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string; path?: string[] }> }) {
  if (!(await presenterOrNull())) {
    return redirectTo("/login");
  }

  const { id, path: parts = [] } = await ctx.params;
  if (!/^[a-z0-9-]+$/.test(id)) return new NextResponse("Not found", { status: 404 });
  const dir = deckDir(id);
  if (!existsSync(dir)) {
    return new NextResponse(`Deck "${id}" is not built. Run: pnpm decks:build`, { status: 404 });
  }

  // Slidev is built with base /decks/<id>/; the trailing slash keeps relative asset URLs right.
  if (parts.length === 0 && !req.nextUrl.pathname.endsWith("/")) {
    return redirectTo(`/decks/${id}/`);
  }

  const requested = path.normalize(path.join(dir, ...parts));
  if (requested !== dir && !requested.startsWith(dir + path.sep)) {
    return new NextResponse("Not found", { status: 404 });
  }
  const isFile = existsSync(requested) && statSync(requested).isFile();
  const file = isFile ? requested : path.join(dir, "index.html");
  const ext = path.extname(file).toLowerCase();

  return new NextResponse(new Uint8Array(readFileSync(file)), {
    headers: {
      "Content-Type": TYPES[ext] ?? "application/octet-stream",
      // Hashed assets never change; HTML must be re-checked so new deploys show up.
      "Cache-Control": isFile && parts[0] === "assets" ? "private, max-age=31536000, immutable" : "private, no-cache",
    },
  });
}
