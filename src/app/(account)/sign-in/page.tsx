// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountForm } from "@/components/account-form";
import { currentAccount } from "@/server/desk";
import { signIn } from "../actions";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignIn() {
  if (await currentAccount()) redirect("/account");
  return (
    <>
      <h1 className="mb-6">Sign in</h1>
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
          New here? <Link href="/sign-up">Sign up</Link>
        </span>
      </p>
    </>
  );
}
