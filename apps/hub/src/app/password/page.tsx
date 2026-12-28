import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthScene } from "@/components/auth/AuthScene";
import { AuthSubmit } from "@/components/auth/AuthSubmit";
import { PasswordField } from "@/components/auth/PasswordField";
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
    <AuthScene>
      <h1>Change password</h1>
      <p className="auth-intro">
        Signed in as <strong>{me.username}</strong>.{me.mustChangePassword && " Choose your own password before continuing."}
      </p>
      <form action={changePassword} className="auth-form">
        <PasswordField label="Current password" name="current" autoComplete="current-password" required autoFocus />
        <PasswordField label={`New password (at least ${MIN_PASSWORD_LENGTH} characters)`} name="next" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required />
        <PasswordField label="Repeat new password" name="confirm" autoComplete="new-password" required />
        {error && ERRORS[error] && (
          <p className="auth-error" role="alert">
            {ERRORS[error]}
          </p>
        )}
        <AuthSubmit label="Save password" busy="Saving…" />
      </form>
      {!me.mustChangePassword && (
        <p className="auth-foot">
          <Link href="/">Back to the hub</Link>
        </p>
      )}
    </AuthScene>
  );
}
