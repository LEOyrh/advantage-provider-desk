// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "next/link";
import { AccountForm } from "@/components/account-form";
import { RULES } from "@/server/auth";
import { reset } from "../actions";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function Reset({ searchParams }: PageProps<"/reset">) {
  const { token } = await searchParams;
  if (typeof token !== "string" || !token) {
    return (
      <>
        <h1>This link does not work</h1>
        <p className="mt-3">
          Part of it may be missing. Open it from the email again, or <Link href="/forgot">ask for a new one</Link>.
        </p>
      </>
    );
  }
  return (
    <>
      <h1>Choose a new password</h1>
      <p className="mt-2 mb-6 text-soft">This signs you out everywhere else.</p>
      <AccountForm
        action={reset}
        submit="Change password"
        busy="Changing it"
        hidden={{ token }}
        fields={[{ name: "password", label: "New password", fill: "new-password", hint: `At least ${RULES.passwordMin} characters. A few words in a row work well.` }]}
        next={
          <p>
            <Link href="/sign-in">Sign in</Link>
          </p>
        }
      />
    </>
  );
}
