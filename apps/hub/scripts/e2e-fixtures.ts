/**
 * Creates e2e fixtures: one account page with valid, expired and revoked links,
 * an internal meeting note with a sentinel string, and a second account.
 * Raw tokens are written to tests/e2e/.fixtures/tokens.json (gitignored).
 */
import "dotenv/config";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { newLinkToken } from "../src/lib/tokens";

if (process.env.NODE_ENV === "production") throw new Error("Refusing to create fixtures in production");

export const SENTINEL = "INTERNAL-NOTE-SENTINEL";
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

await db.account.deleteMany({ where: { name: { startsWith: "E2E " } } });

const account = await db.account.create({
  data: {
    name: "E2E Fictional Pharma",
    createdBy: "e2e@example.com",
    notes: {
      create: {
        meetingDate: new Date(),
        author: "e2e@example.com",
        body: `${SENTINEL}: budget discussion and competitor comparison`,
      },
    },
    pages: {
      create: {
        storylineId: "flagship",
        createdBy: "e2e@example.com",
        headline: "E2E headline",
        summary: "E2E summary text.",
        nextSteps: [{ action: "E2E next step", owner: "E2E owner", date: "TBD" }],
      },
    },
  },
  include: { pages: true },
});
await db.account.create({ data: { name: "E2E Other Prospect", createdBy: "e2e@example.com" } });

const pageId = account.pages[0].id;
const day = 24 * 60 * 60 * 1000;
const make = async (expiresAt: Date, revokedAt: Date | null = null) => {
  const t = newLinkToken();
  await db.accessToken.create({
    data: { pageId, tokenHash: t.hash, expiresAt, revokedAt, createdBy: "e2e@example.com" },
  });
  return t.raw;
};

const tokens = {
  accountId: account.id,
  valid: await make(new Date(Date.now() + day)),
  expired: await make(new Date(Date.now() - day)),
  revoked: await make(new Date(Date.now() + day), new Date()),
  sentinel: SENTINEL,
};

const out = path.resolve(import.meta.dirname, "../../../tests/e2e/.fixtures/tokens.json");
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(tokens, null, 2));
console.log(`e2e fixtures written to ${path.relative(process.cwd(), out)}`);
await db.$disconnect();
