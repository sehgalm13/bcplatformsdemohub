import { REF_RE } from "./lint";
import type { Capability, Claim } from "./schemas";

export interface RenderOptions {
  claims: Claim[];
  capabilities: Capability[];
  /** Emit HTML (Roadmap tag as a span) instead of plain text. */
  html?: boolean;
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Replace [[claim:id]] and [[cap:id]] with approved text. Roadmap capabilities get a visible tag. */
export function renderRefs(text: string, opts: RenderOptions): string {
  const claims = new Map(opts.claims.map((c) => [c.id, c]));
  const caps = new Map(opts.capabilities.map((c) => [c.id, c]));
  const esc = opts.html ? escapeHtml : (s: string) => s;

  return text.replace(REF_RE, (_m, kind: string, id: string) => {
    if (kind === "claim") {
      const c = claims.get(id);
      return c ? esc(c.display ?? c.statement) : `[[unknown claim: ${id}]]`;
    }
    const cap = caps.get(id);
    if (!cap) return `[[unknown capability: ${id}]]`;
    if (cap.status === "roadmap") {
      return opts.html
        ? `${esc(cap.name)} <span class="roadmap-tag">Roadmap</span>`
        : `${cap.name} (Roadmap)`;
    }
    return esc(cap.name);
  });
}
