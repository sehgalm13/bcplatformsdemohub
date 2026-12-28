"use server";

import { AuthError, CredentialsSignin } from "next-auth";
import { signIn } from "@/auth";

export interface SignInState {
  /** "wrong": the username or password; "down": the hub could not check them (its database did not answer). */
  failed: "" | "wrong" | "down";
  /** Typed before, so only the password has to be typed again. */
  username: string;
}

/** Where signing in may lead besides the home page: a shared search. Never an address from outside. */
const after = (next: unknown) => (typeof next === "string" && /^\/s\/[A-Za-z0-9_-]{43}$/.test(next) ? next : "/");

export async function passwordSignIn(_: SignInState, formData: FormData): Promise<SignInState> {
  const username = String(formData.get("username") ?? "");
  try {
    await signIn("password", { username, password: formData.get("password"), redirectTo: after(formData.get("next")) });
  } catch (e) {
    if (e instanceof AuthError) return { failed: e instanceof CredentialsSignin ? "wrong" : "down", username: username.slice(0, 200) };
    throw e; // the redirect into the hub
  }
  return { failed: "", username: "" };
}
