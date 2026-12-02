"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import {
  hashPassword,
  normaliseUsername,
  temporaryPassword,
  usernameProblem,
} from "@/lib/passwords";
import { requireAdmin } from "@/lib/session";

export interface UserActionState {
  message?: string;
  error?: string;
  /** Shown once to the admin; never stored in plain text. */
  tempPassword?: string;
  username?: string;
}

export async function createUser(_prev: UserActionState, formData: FormData): Promise<UserActionState> {
  const admin = await requireAdmin();
  const username = normaliseUsername(String(formData.get("username") ?? ""));
  const problem = usernameProblem(username);
  if (problem) return { error: problem };
  if (await db.presenter.findUnique({ where: { username } })) return { error: `"${username}" already exists` };

  const tempPassword = temporaryPassword();
  await db.presenter.create({
    data: {
      username,
      passwordHash: await hashPassword(tempPassword),
      isAdmin: formData.get("isAdmin") === "on",
      mustChangePassword: true,
      createdBy: admin.username,
    },
  });
  revalidatePath("/admin/users");
  return { message: `Created ${username}.`, tempPassword, username };
}

export async function resetPassword(_prev: UserActionState, formData: FormData): Promise<UserActionState> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const tempPassword = temporaryPassword();
  const p = await db.presenter.update({
    where: { id },
    data: {
      passwordHash: await hashPassword(tempPassword),
      mustChangePassword: true,
      failedLogins: 0,
      lockedUntil: null,
    },
  });
  revalidatePath("/admin/users");
  return { message: `Password reset for ${p.username}.`, tempPassword, username: p.username };
}

export async function setDisabled(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (id === admin.id) return;
  const disable = formData.get("disable") === "1";
  await db.presenter.update({ where: { id }, data: { disabledAt: disable ? new Date() : null } });
  revalidatePath("/admin/users");
}
