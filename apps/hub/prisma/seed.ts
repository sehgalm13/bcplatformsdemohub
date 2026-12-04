/** Seeds one fictional account with a leave-behind page. No links are created. */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

if (process.env.NODE_ENV === "production") throw new Error("Refusing to seed in production");

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

const account = await db.account.upsert({
  where: { name: "Example Biotech (fictional)" },
  update: {},
  create: { name: "Example Biotech (fictional)", createdBy: "seed@example.com" },
});

if ((await db.accountPage.count({ where: { accountId: account.id } })) === 0) {
  await db.accountPage.create({
    data: {
      accountId: account.id,
      storylineId: "flagship",
      createdBy: "seed@example.com",
      headline: "From study question to feasible cohort",
      summary:
        "You are planning a real-world external comparator for an EGFR-mutated NSCLC programme and need a " +
        "feasibility answer by country, without copying patient-level data out of partner environments.\n\n" +
        "We showed how a cohort is defined from a plain-language question, and the audit logging and " +
        "lineage in BC Mosaic trusted research environment.\n\nPartners keep ownership; data is accessed, never physically shared.",
      nextSteps: [
        { action: "Scoped feasibility study proposal", owner: "BC Platforms solutions lead", date: "TBD" },
        { action: "Share protocol synopsis", owner: "Example Biotech RWE lead", date: "TBD" },
      ],
    },
  });
}

console.log(`seed: account "${account.name}" ready`);
await db.$disconnect();
