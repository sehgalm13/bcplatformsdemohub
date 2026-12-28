import type { Metadata } from "next";
import { LOCK_MINUTES, MAX_FAILED_LOGINS } from "@/auth";
import { AuthScene } from "@/components/auth/AuthScene";
import { SignInForm } from "./SignInForm";

export const metadata: Metadata = { title: "Sign in · BC Platforms Demo Hub" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const { error, next } = await searchParams;
  return (
    <AuthScene>
      <h1>Demo Hub</h1>
      <p className="auth-intro">Sign in with your username and password.</p>
      <SignInForm failed={!error ? "" : error === "Configuration" ? "down" : "wrong"} lockedAfter={MAX_FAILED_LOGINS} lockMinutes={LOCK_MINUTES} next={next} />
      <p className="auth-foot">No account? Ask a Demo Hub admin.</p>
    </AuthScene>
  );
}
