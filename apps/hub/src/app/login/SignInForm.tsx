"use client";

import { useActionState, useEffect, useRef } from "react";
import { AuthSubmit } from "@/components/auth/AuthSubmit";
import { PasswordField } from "@/components/auth/PasswordField";
import { passwordSignIn, type SignInState } from "./actions";

export function SignInForm({ failed, lockedAfter, lockMinutes, next }: { failed: SignInState["failed"]; lockedAfter: number; lockMinutes: number; next?: string }) {
  const [state, action] = useActionState(passwordSignIn, { failed, username: "" });
  const form = useRef<HTMLFormElement>(null);
  // Only the password has to be typed again.
  useEffect(() => {
    if (state.failed && state.username) form.current?.querySelector<HTMLInputElement>('input[name="password"]')?.focus();
  }, [state]);
  return (
    <form ref={form} action={action} className="auth-form">
      {next && <input type="hidden" name="next" value={next} />}
      <div className="auth-field">
        <label htmlFor="auth-username">Username</label>
        <input key={state.username} id="auth-username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required autoFocus={!state.username} defaultValue={state.username} />
      </div>
      <PasswordField label="Password" name="password" autoComplete="current-password" required />
      {state.failed && (
        <p className="auth-error" role="alert" data-testid="login-error">
          {state.failed === "wrong"
            ? `Wrong username or password. After ${lockedAfter} failed attempts the account is locked for ${lockMinutes} minutes.`
            : "The hub could not check your sign-in just now. This is not about your password: please try again in a minute."}
        </p>
      )}
      <AuthSubmit label="Sign in" busy="Signing in…" />
    </form>
  );
}
