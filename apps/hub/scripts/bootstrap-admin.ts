/**
 * Creates the first admin account when the Presenter table is empty.
 * Reads ADMIN_USERNAME and ADMIN_INITIAL_PASSWORD. Does nothing once any user exists,
 * so it is safe to run on every start. The admin must change the password at first sign-in.
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { hashPassword, normaliseUsername, passwordProblem, usernameProblem } from "../src/lib/passwords";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

try {
  if ((await db.presenter.count()) > 0) {
    console.log("bootstrap-admin: users exist, nothing to do");
  } else {
    const username = normaliseUsername(process.env.ADMIN_USERNAME ?? "");
    const password = process.env.ADMIN_INITIAL_PASSWORD ?? "";
    const problem = usernameProblem(username) ?? passwordProblem(password);
    if (!username || !password || problem) {
      console.warn(
        `bootstrap-admin: no users yet and ADMIN_USERNAME / ADMIN_INITIAL_PASSWORD are missing or invalid${problem ? ` (${problem})` : ""}`,
      );
    } else {
      await db.presenter.create({
        data: {
          username,
          passwordHash: await hashPassword(password),
          isAdmin: true,
          mustChangePassword: true,
          createdBy: "bootstrap",
        },
      });
      console.log(`bootstrap-admin: created admin "${username}"`);
    }
  }
} finally {
  await db.$disconnect();
}
