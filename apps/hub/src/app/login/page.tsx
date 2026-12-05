import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { LOCK_MINUTES, MAX_FAILED_LOGINS, signIn } from "@/auth";
import { Logo } from "@/components/brand/Logo";

async function passwordSignIn(formData: FormData) {
  "use server";
  try {
    await signIn("password", {
      username: formData.get("username"),
      password: formData.get("password"),
      redirectTo: "/",
    });
  } catch (e) {
    if (e instanceof AuthError) redirect("/login?error=1");
    throw e;
  }
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main>
      <div className="card login-card" style={{ maxWidth: 480, margin: "48px auto" }}>
        <div className="login-brand">
          <Logo height={30} />
        </div>
        <h1>Demo Hub</h1>
        <p className="muted">For BC Platforms presenters. Sign in with your username and password.</p>
        <form action={passwordSignIn} className="stack">
          <label>
            Username
            <input name="username" autoComplete="username" required autoFocus />
          </label>
          <label>
            Password
            <input name="password" type="password" autoComplete="current-password" required />
          </label>
          {error && (
            <p className="issue-error" data-testid="login-error">
              Wrong username or password. After {MAX_FAILED_LOGINS} failed attempts the account is locked for{" "}
              {LOCK_MINUTES} minutes.
            </p>
          )}
          <button type="submit">Sign in</button>
        </form>
        <p className="muted small">No account? Ask a Demo Hub admin.</p>
      </div>
    </main>
  );
}
