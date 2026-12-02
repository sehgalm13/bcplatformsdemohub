import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { db } from "@/lib/db";
import { normaliseUsername, verifyPassword } from "@/lib/passwords";

export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;

/**
 * Username and password sign-in. Accounts live in the Presenter table and are
 * managed by admins at /admin/users. Repeated failures lock the account briefly.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Credentials({
      id: "password",
      name: "Username and password",
      credentials: { username: { label: "Username" }, password: { label: "Password", type: "password" } },
      authorize: async (input) => {
        const username = normaliseUsername(String(input?.username ?? ""));
        const password = String(input?.password ?? "");
        if (!username || !password) return null;

        const presenter = await db.presenter.findUnique({ where: { username } });
        if (!presenter || presenter.disabledAt) return null;
        if (presenter.lockedUntil && presenter.lockedUntil > new Date()) return null;

        if (!(await verifyPassword(password, presenter.passwordHash))) {
          const failed = presenter.failedLogins + 1;
          await db.presenter.update({
            where: { id: presenter.id },
            data:
              failed >= MAX_FAILED_LOGINS
                ? { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) }
                : { failedLogins: failed },
          });
          return null;
        }

        await db.presenter.update({
          where: { id: presenter.id },
          data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() },
        });
        return { id: presenter.id, name: presenter.username };
      },
    }),
  ],
  session: { strategy: "jwt", maxAge: 12 * 60 * 60 },
  pages: { signIn: "/login" },
  callbacks: {
    session: ({ session, token }) => {
      if (session.user && token.sub) session.user.id = token.sub;
      return session;
    },
  },
});
