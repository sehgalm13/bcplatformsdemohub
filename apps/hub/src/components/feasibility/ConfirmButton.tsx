"use client";

import type { ReactNode } from "react";

/** A submit button for something that cannot be undone: the browser asks once before the form is sent. */
export function ConfirmButton({
  confirm,
  children,
  className,
  name,
  value,
  testid,
  formNoValidate,
  formAction,
}: {
  confirm: string;
  children: ReactNode;
  className?: string;
  name?: string;
  value?: string;
  testid?: string;
  formNoValidate?: boolean;
  /** Another action than the form's own. */
  formAction?: (f: FormData) => Promise<void>;
}) {
  return (
    <button
      type="submit"
      className={className}
      name={name}
      value={value}
      data-testid={testid}
      formNoValidate={formNoValidate}
      formAction={formAction}
      onClick={(e) => {
        if (!window.confirm(confirm)) e.preventDefault();
      }}
    >
      {children}
    </button>
  );
}
