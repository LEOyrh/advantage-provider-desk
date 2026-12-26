// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "@/components/link";
import { AccountForm } from "@/components/account-form";
import { RULES } from "@/server/auth";
import { reset } from "../actions";

export const metadata: Metadata = { title: "Choose a new password" };

export default function Reset() {
  return (
    <>
      <h1>Choose a new password</h1>
      <p className="mt-2 mb-6 text-soft">This signs you out everywhere else.</p>
      <AccountForm
        action={reset}
        submit="Change password"
        busy="Changing"
        fromLink
        fields={[{ name: "password", label: "New password", fill: "new-password", hint: `At least ${RULES.passwordMin} characters. A phrase of several words works well.` }]}
        next={
          <p>
            <Link href="/sign-in">Sign in</Link>
          </p>
        }
      />
      <p className="mt-6 border-t border-line pt-5 text-soft">
        Has the link expired? <Link href="/forgot">Ask for a new one</Link>
      </p>
    </>
  );
}
