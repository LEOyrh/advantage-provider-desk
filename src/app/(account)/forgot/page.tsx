// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "@/components/link";
import { AccountForm } from "@/components/account-form";
import { askReset } from "../actions";

export const metadata: Metadata = { title: "Forgot your password" };

export default function Forgot() {
  return (
    <>
      <h1>Forgot your password?</h1>
      <p className="mt-2 mb-6 text-soft">We will email you a link to choose a new one.</p>
      <AccountForm action={askReset} submit="Send the link" busy="Sending" fields={[{ name: "email", label: "Email", fill: "username" }]} />
      <p className="mt-6 border-t border-line pt-5">
        <Link href="/sign-in">Back to sign in</Link>
      </p>
    </>
  );
}
