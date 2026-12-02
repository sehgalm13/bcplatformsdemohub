import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { MIN_PASSWORD_LENGTH, hashPassword, passwordProblem, verifyPassword } from "@/lib/passwords";
import { requireSignedIn } from "@/lib/session";

async function changePassword(formData: FormData) {
  "use server";
  const me = await requireSignedIn();
  const current = String(formData.get("current") ?? "");
  const next = String(formData.get("next") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  const presenter = await db.presenter.findUniqueOrThrow({ where: { id: me.id } });
  if (!(await verifyPassword(current, presenter.passwordHash))) redirect("/password?error=current");
  if (next !== confirm) redirect("/password?error=match");
  if (passwordProblem(next)) redirect("/password?error=length");
  if (next === current) redirect("/password?error=same");

  await db.presenter.update({
    where: { id: me.id },
    data: { passwordHash: await hashPassword(next), mustChangePassword: false },
  });
  redirect("/?password=changed");
}

const ERRORS: Record<string, string> = {
  current: "Your current password is not correct.",
  match: "The new passwords do not match.",
  length: `Use at least ${MIN_PASSWORD_LENGTH} characters.`,
  same: "Choose a password different from the current one.",
};

export default async function PasswordPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const me = await requireSignedIn();
  const { error } = await searchParams;
  return (
    <main>
      <div className="card" style={{ maxWidth: 480, margin: "48px auto" }}>
        <h1>Change password</h1>
        <p className="muted">
          Signed in as <strong>{me.username}</strong>.
          {me.mustChangePassword && " Choose your own password before continuing."}
        </p>
        <form action={changePassword} className="stack">
          <label>
            Current password
            <input name="current" type="password" autoComplete="current-password" required />
          </label>
          <label>
            New password (at least {MIN_PASSWORD_LENGTH} characters)
            <input name="next" type="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required />
          </label>
          <label>
            Repeat new password
            <input name="confirm" type="password" autoComplete="new-password" required />
          </label>
          {error && ERRORS[error] && <p className="issue-error">{ERRORS[error]}</p>}
          <button type="submit">Save password</button>
        </form>
        {!me.mustChangePassword && (
          <p className="small">
            <Link href="/">Back to the hub</Link>
          </p>
        )}
      </div>
    </main>
  );
}
