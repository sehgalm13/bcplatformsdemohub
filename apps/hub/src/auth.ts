import NextAuth from "next-auth";
import type { Provider } from "next-auth/providers";
import Credentials from "next-auth/providers/credentials";

/**
 * Dev-only sign-in stub. Never active in production builds, whatever DEV_LOGIN says.
 * Remove once the company SSO provider is configured below.
 */
export const devLoginEnabled =
  process.env.NODE_ENV !== "production" && process.env.DEV_LOGIN === "1";

const providers: Provider[] = [];

if (devLoginEnabled) {
  providers.push(
    Credentials({
      id: "dev",
      name: "Dev login",
      credentials: { email: { label: "Email", type: "email" } },
      authorize: async (input) => {
        const email = String(input?.email ?? "").trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return null;
        return { id: email, email, name: email.split("@")[0] };
      },
    }),
  );
}

// SSO: add the chosen provider here once decided, e.g.
//   import MicrosoftEntraID from "next-auth/providers/microsoft-entra-id";
//   providers.push(MicrosoftEntraID({ ... }));
// and restrict sign-in to the company tenant/domain in callbacks.signIn.

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers,
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
});
