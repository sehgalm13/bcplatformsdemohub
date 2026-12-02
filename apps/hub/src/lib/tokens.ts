import { createHash, randomBytes } from "node:crypto";

/** 32 random bytes, base64url (43 chars). Only the hash is stored. */
export function newLinkToken(): { raw: string; hash: string } {
  const raw = randomBytes(32).toString("base64url");
  return { raw, hash: hashToken(raw) };
}

export function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export function isWellFormedToken(raw: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(raw);
}

export function linkTtlDays(): number {
  const n = Number(process.env.ACCOUNT_LINK_TTL_DAYS ?? 90);
  return Number.isFinite(n) && n > 0 ? n : 90;
}
