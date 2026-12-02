import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { devLoginEnabled, signIn } from "@/auth";

async function devSignIn(formData: FormData) {
  "use server";
  try {
    await signIn("dev", { email: formData.get("email"), redirectTo: "/" });
  } catch (e) {
    if (e instanceof AuthError) redirect("/login?error=1");
    throw e;
  }
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  return (
    <main>
      <div className="card">
        <h1>BC Platforms Demo Hub</h1>
        <p className="muted">Sign in with company SSO.</p>
        {devLoginEnabled ? (
          <form action={devSignIn} className="stack">
            <p className="small issue-warning">
              Development sign-in. Not available in production. SSO provider not configured yet.
            </p>
            <label>
              Work email
              <input name="email" type="email" required placeholder="name@example.com" />
            </label>
            {error && <p className="issue-error">Enter a valid email address.</p>}
            <button type="submit">Sign in</button>
          </form>
        ) : (
          <p className="issue-error">No sign-in provider is configured. See src/auth.ts.</p>
        )}
      </div>
    </main>
  );
}
