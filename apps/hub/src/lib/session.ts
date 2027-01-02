import { cache } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { db } from "./db";

export interface CurrentPresenter {
  id: string;
  username: string;
  isAdmin: boolean;
  mustChangePassword: boolean;
}

/** The signed-in presenter, re-checked against the database for every request (disabled accounts are rejected), once however many parts of a page ask. */
export const currentPresenter = cache(async (): Promise<CurrentPresenter | null> => {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  const p = await db.presenter.findUnique({ where: { id } });
  if (!p || p.disabledAt) return null;
  return { id: p.id, username: p.username, isAdmin: p.isAdmin, mustChangePassword: p.mustChangePassword };
});

/** Signed in, but may still need to change a temporary password. Used by /password only. */
export async function requireSignedIn(): Promise<CurrentPresenter> {
  const p = await currentPresenter();
  if (!p) redirect("/login");
  return p;
}

/**
 * Every presenter page, server action and internal API must call this.
 * Returns the username, which is recorded as createdBy/author.
 */
export async function requirePresenter(): Promise<string> {
  const p = await requireSignedIn();
  if (p.mustChangePassword) redirect("/password");
  return p.username;
}

export async function requireAdmin(): Promise<CurrentPresenter> {
  const p = await requireSignedIn();
  if (p.mustChangePassword) redirect("/password");
  if (!p.isAdmin) redirect("/");
  return p;
}

/** For API routes: null instead of a redirect. */
export async function presenterOrNull(): Promise<string | null> {
  const p = await currentPresenter();
  return p && !p.mustChangePassword ? p.username : null;
}
