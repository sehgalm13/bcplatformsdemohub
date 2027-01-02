"use client";

import Link from "next/link";

/** A page that failed: said in plain words, with a way on. The header stays. The reason is in the server's log under the reference. */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <section className="card page-error" role="alert" data-testid="page-error">
      <h1>This page could not be shown</h1>
      <p>Something went wrong on our side. Nothing you saved is lost. Try again; if it happens again, tell the hub&apos;s admin what you were doing{error.digest ? " and give them the reference below" : ""}.</p>
      <p className="page-error-ways">
        <button type="button" onClick={() => reset()}>
          Try again
        </button>
        <Link href="/">Home</Link>
      </p>
      {error.digest && <p className="small muted">Reference: {error.digest}</p>}
    </section>
  );
}
