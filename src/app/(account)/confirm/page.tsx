// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "next/link";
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
        fields={[{ name: "password", label: "Password", fill: "current-password", hint: "The link shows the inbox is yours. The password shows you are the one who signed up." }]}
      />
      <div className="mt-6 space-y-3 border-t border-line pt-5 text-soft">
        <p>
          Link too old? <Link href="/sign-in">Sign in</Link> with the same password, and we will send a new one.
        </p>
        <p>
          Did not sign up? Close this page, and nobody can use the account. To take your email back, <Link href="/sign-up">sign up</Link> yourself.
        </p>
      </div>
    </>
  );
}
