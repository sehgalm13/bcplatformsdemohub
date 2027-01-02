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
import { hashPassword } from "../src/lib/passwords";
import { newLinkToken } from "../src/lib/tokens";

if (process.env.NODE_ENV === "production") throw new Error("Refusing to create fixtures in production");

export const SENTINEL = "INTERNAL-NOTE-SENTINEL";
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

await db.registrySnapshot.deleteMany({ where: { source: { startsWith: "synthea" } } });
await db.siteShortlist.deleteMany({ where: { name: { startsWith: "E2E " } } });
await db.searchRun.deleteMany({ where: { username: { startsWith: "e2e-" } } });
await db.savedSearch.deleteMany({ where: { customer: { startsWith: "E2E " } } });
await db.account.deleteMany({ where: { name: { startsWith: "E2E " } } });
await db.dataPartner.deleteMany({ where: { name: { startsWith: "E2E " } } });
await db.presenter.deleteMany({ where: { username: { startsWith: "e2e-" } } });

// Test users. Passwords are random per run and only written to the gitignored fixtures file.
const presenterPassword = `e2e-${Math.random().toString(36).slice(2)}-pw`;
const adminPassword = `e2e-${Math.random().toString(36).slice(2)}-admin`;
await db.presenter.create({
  data: { username: "e2e-presenter", passwordHash: await hashPassword(presenterPassword), mustChangePassword: false, createdBy: "e2e" },
});
await db.presenter.create({
  data: { username: "e2e-admin", passwordHash: await hashPassword(adminPassword), isAdmin: true, mustChangePassword: false, createdBy: "e2e" },
});

// Saved searches have a user of their own: a search under way is known by its person, disease and countries.
await db.presenter.create({
  data: { username: "e2e-searcher", passwordHash: await hashPassword(presenterPassword), mustChangePassword: false, createdBy: "e2e" },
});
// The study's test searches the same disease and countries as another test at the same time: one person's searches are one.
await db.presenter.create({
  data: { username: "e2e-planner", passwordHash: await hashPassword(presenterPassword), mustChangePassword: false, createdBy: "e2e" },
});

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

// A saved search of 45 days ago: registries have changed since, so it is better run again before a study rests on it.
const old = new Date(Date.now() - 45 * day);
const SEARCH = "condition=lung+cancer&countries=Germany&countries=France";
const oldSearch = await db.savedSearch.create({
  data: {
    title: "Lung cancer",
    customer: "E2E Fictional Pharma",
    createdBy: "e2e-searcher",
    createdAt: old,
    updatedAt: old,
    updatedBy: "e2e-searcher",
    members: { create: { username: "e2e-searcher", seenAt: old } },
    comments: { create: { version: 1, author: "e2e-searcher", body: "E2E: asked 45 days ago.", createdAt: old } },
    versions: { create: { number: 1, query: SEARCH, status: "done", startedAt: old, createdAt: old, createdBy: "e2e-searcher", snapshot: { v: 1, where: "Studies and sites", title: "Lung cancer", at: old.toISOString(), settings: [{ label: "Countries", value: "Germany, France" }], figures: [{ label: "Institutions", value: "3" }], gaps: [], tables: [], notes: [], sources: [] } } },
  },
});
// One source alone, saved before searches went through every page; its results were not finished.
const oldSource = await db.savedSearch.create({
  data: {
    title: "Lung cancer",
    customer: "E2E Biobank Customer",
    createdBy: "e2e-searcher",
    updatedBy: "e2e-searcher",
    members: { create: { username: "e2e-searcher", seenAt: new Date() } },
    versions: { create: { number: 1, query: "mode=rwd&cat=bbmri&go=1&condition=lung+cancer", status: "failed", error: "E2E: interrupted.", createdBy: "e2e-searcher" } },
  },
});
// Studies from before they started with a saved search: one that searched in Site Intelligence and kept a hospital, one that never searched.
const study = (title: string, more: object) =>
  db.feasibilityStudy.create({
    data: {
      accountId: account.id,
      title,
      lead: "E2E lead",
      studyTypes: ["descriptive"],
      protocolText: "Adults with lung cancer and an EGFR mutation.",
      protocolSource: "paste",
      condition: "lung cancer",
      countries: ["Germany", "France"],
      createdBy: "e2e-searcher",
      items: { create: [{ order: 1, kind: "inclusion", wording: "Lung cancer with an EGFR mutation", domain: "condition", quote: "Adults with lung cancer and an EGFR mutation.", confirmedBy: "e2e-presenter" }, { order: 2, kind: "index", wording: "First diagnosis of lung cancer", domain: "condition", quote: "", confirmedBy: "e2e-presenter" }] },
      ...more,
    },
  });
const keptHospital = { kind: "institution", title: "E2E Hospital kept before (fictional)", holder: "Lyon, France", url: "", size: "", sourceLabel: "CT.gov", matchLabel: "Trial experience", meta: null, evidence: ["2 studies in the condition (1 observational)"], sourceLine: "" };
const oldStudy = await study("E2E study from before", { search: SEARCH, candidates: { create: { key: "inst:e2e-kept", name: keptHospital.title, source: "Trial registries", country: "France", data: keptHospital, addedBy: "e2e-presenter" } } });
const unsearched = await study("E2E study never searched", {});

const tokens = {
  oldSearch: oldSearch.id,
  oldSource: oldSource.id,
  oldStudy: oldStudy.id,
  unsearched: unsearched.id,
  accountId: account.id,
  valid: await make(new Date(Date.now() + day)),
  expired: await make(new Date(Date.now() - day)),
  revoked: await make(new Date(Date.now() + day), new Date()),
  sentinel: SENTINEL,
  presenterPassword,
  adminPassword,
};

const out = path.resolve(import.meta.dirname, "../../../tests/e2e/.fixtures/tokens.json");
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(tokens, null, 2));
console.log(`e2e fixtures written to ${path.relative(process.cwd(), out)}`);
await db.$disconnect();
