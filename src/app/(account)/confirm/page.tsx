// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "@/components/link";
import { AccountForm } from "@/components/account-form";
import { confirm } from "../actions";

export const metadata: Metadata = { title: "Confirm your email" };

export default function Confirm() {
  return (
    <>
      <h1>Confirm your email</h1>
      <p className="mt-2 mb-6">Enter the password you chose when you signed up.</p>
      <AccountForm
        action={confirm}
        submit="Confirm and sign in"
        busy="Confirming"
        fromLink
        fields={[{ name: "password", label: "Password", fill: "current-password", hint: "The link confirms that the email address is yours, and the password confirms that you signed up." }]}
      />
      <div className="mt-6 space-y-3 border-t border-line pt-5 text-soft">
        <p>
          Has the link expired? <Link href="/sign-in">Sign in</Link> with the same password, and we will send a new one.
        </p>
        <p>
          If you did not sign up, you can close this page, and the account cannot be used. If you want your own account with this email address, you can <Link href="/sign-up">sign up</Link> yourself.
        </p>
      </div>
    </>
  );
}
