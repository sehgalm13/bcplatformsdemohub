"use client";

import { useId, useState, type InputHTMLAttributes } from "react";

/** A password field that can show what was typed, and says when Caps Lock is on. */
export function PasswordField({ label, ...input }: { label: string } & Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "id">) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const [caps, setCaps] = useState(false);
  return (
    <div className="auth-field">
      <label htmlFor={id}>{label}</label>
      <div className="auth-password">
        <input
          {...input}
          id={id}
          type={shown ? "text" : "password"}
          spellCheck={false}
          autoCapitalize="none"
          aria-describedby={caps ? `${id}-caps` : undefined}
          onKeyUp={(e) => setCaps(e.getModifierState("CapsLock"))}
          onBlur={() => setCaps(false)}
        />
        <button type="button" aria-pressed={shown} aria-controls={id} onClick={() => setShown(!shown)}>
          {shown ? "Hide" : "Show"}
          <span className="sr-only"> what is typed</span>
        </button>
      </div>
      {caps && (
        <p id={`${id}-caps`} className="auth-caps" role="status">
          Caps Lock is on.
        </p>
      )}
    </div>
  );
}
