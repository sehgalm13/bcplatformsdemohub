"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useContext, useRef, useState, type ReactNode } from "react";

interface Shared {
  on: Set<string>;
  pick: (key: string, on: boolean) => void;
  readonly: boolean;
}
const Ctx = createContext<Shared>({ on: new Set(), pick: () => {}, readonly: true });

/**
 * The ticks of a list that are saved one by one as they are set: the tick shows at once, and what could not be saved goes back
 * and says why. `bar`: what stands at the bottom of the window once something is ticked.
 */
export function Picks({ start, save, readonly, refresh, bar, children }: { start: string[]; save: (key: string, on: boolean) => Promise<{ error?: string }>; readonly: boolean; /** The page shows what follows from the ticks. */ refresh?: boolean; bar?: { one: string; more: string; /** Chosen elsewhere on the page. */ besides: number; href: string; label: string }; children: ReactNode }) {
  const router = useRouter();
  const [on, setOn] = useState(() => new Set(start));
  const [error, setError] = useState("");
  // One after the other, so two quick clicks on a tick end where the second one left it.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const set = (key: string, v: boolean) =>
    setOn((old) => {
      const next = new Set(old);
      if (v) next.add(key);
      else next.delete(key);
      return next;
    });
  const pick = (key: string, v: boolean) => {
    set(key, v);
    setError("");
    queue.current = queue.current
      .then(() => save(key, v))
      .then((r) => {
        if (r.error) {
          set(key, !v);
          setError(r.error);
        } else if (refresh) router.refresh();
      })
      .catch(() => {
        set(key, !v);
        setError("This could not be saved. Try again.");
      });
  };
  const n = on.size + (bar?.besides ?? 0);
  return (
    <Ctx value={{ on, pick, readonly }}>
      {children}
      {error && (
        <p className="fk-said" role="alert" data-testid="pk-error">
          {error}
        </p>
      )}
      {bar && n > 0 && (
        <div className="pk-bar" data-testid="pk-bar">
          <span role="status">
            <strong>{n}</strong> {n === 1 ? bar.one : bar.more}
          </span>
          <Link className="btn" href={bar.href} data-testid="pk-next">
            {bar.label}
          </Link>
        </div>
      )}
    </Ctx>
  );
}

export function PickBox({ k, label, locked }: { k: string; label: string; /** Why it cannot be taken back any more. */ locked?: string }) {
  const c = useContext(Ctx);
  return <input type="checkbox" className="pk-box" checked={c.on.has(k)} disabled={c.readonly || !!locked} title={locked} onChange={(e) => c.pick(k, e.currentTarget.checked)} aria-label={`Choose ${label}`} />;
}
