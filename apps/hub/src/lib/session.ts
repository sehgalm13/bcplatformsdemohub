import { redirect } from "next/navigation";
import { auth } from "@/auth";

/** Every presenter page, server action and internal API must call this. */
export async function requirePresenter(): Promise<string> {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) redirect("/login");
  return email;
}

export async function presenterOrNull(): Promise<string | null> {
  const session = await auth();
  return session?.user?.email ?? null;
}
