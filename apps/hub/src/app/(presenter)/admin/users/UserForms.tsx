"use client";

import { useActionState } from "react";
import { createUser, resetPassword, type UserActionState } from "./actions";

function OneTimePassword({ state }: { state: UserActionState }) {
  if (state.error) return <p className="issue-error">{state.error}</p>;
  if (!state.tempPassword) return null;
  return (
    <div data-testid="temp-password">
      <p className="ok">{state.message}</p>
      <p className="small">
        Temporary password for <strong>{state.username}</strong>. It is shown once; share it privately. They must
        choose their own password at first sign-in.
      </p>
      <div className="link-box">{state.tempPassword}</div>
    </div>
  );
}

export function CreateUserForm() {
  const [state, action, pending] = useActionState<UserActionState, FormData>(createUser, {});
  return (
    <form action={action} className="stack">
      <div className="inline" style={{ display: "flex", gap: 12, alignItems: "end", flexWrap: "wrap" }}>
        <label>
          Username
          <input name="username" required placeholder="firstname.lastname" />
        </label>
        <label style={{ display: "flex", gap: 6, alignItems: "center", fontWeight: 400 }}>
          <input type="checkbox" name="isAdmin" /> Admin
        </label>
        <button type="submit" disabled={pending}>
          Add user
        </button>
      </div>
      <OneTimePassword state={state} />
    </form>
  );
}

export function ResetPasswordButton({ id }: { id: string }) {
  const [state, action, pending] = useActionState<UserActionState, FormData>(resetPassword, {});
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <button className="secondary" type="submit" disabled={pending}>
        Reset password
      </button>
      <OneTimePassword state={state} />
    </form>
  );
}
