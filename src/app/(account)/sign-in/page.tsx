// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "@/components/link";
import { redirect } from "next/navigation";
import { AccountForm } from "@/components/account-form";
import { currentAccount } from "@/server/desk";
import { signIn } from "../actions";

export const metadata: Metadata = { title: "Sign in" };

const NOTES: Record<string, string> = {
  deleted: "Your account is deleted.",
  ended: "You were signed out. Sign in to continue. If you were using a guest account, please start again.",
};

export default async function SignIn({ searchParams }: PageProps<"/sign-in">) {
  if (await currentAccount()) redirect("/apply");
  const { note } = await searchParams;
  return (
    <>
      <h1>Sign in</h1>
      <p className="mt-2 mb-6 text-soft">Continue your application or view its status.</p>
      {typeof note === "string" && Object.hasOwn(NOTES, note) && (
        <p role="status" className="mb-6 font-semibold text-stamp">
          {NOTES[note]}
        </p>
      )}
      <AccountForm
        action={signIn}
        submit="Sign in"
        busy="Signing you in"
        fields={[
          { name: "email", label: "Email", fill: "username" },
          { name: "password", label: "Password", fill: "current-password" },
        ]}
      />
      <p className="mt-6 flex flex-wrap justify-between gap-x-6 gap-y-2 border-t border-line pt-5">
        <Link href="/forgot">Forgot your password?</Link>
        <span>
          New here? <Link href="/apply">See how to apply</Link>
        </span>
      </p>
    </>
  );
}
