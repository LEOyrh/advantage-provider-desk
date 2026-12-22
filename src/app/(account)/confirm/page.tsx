// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "next/link";
import { AccountForm } from "@/components/account-form";
import { emailIn } from "@/server/accounts";
import { confirm } from "../actions";

export const metadata: Metadata = { title: "Confirm your email" };

export default async function Confirm({ searchParams }: PageProps<"/confirm">) {
  const { token } = await searchParams;
  const email = typeof token === "string" ? emailIn(token) : null;
  if (!email) {
    return (
      <>
        <h1>This link does not work</h1>
        <p className="mt-3">
          Part of it may be missing. Open it from the email again, or <Link href="/sign-in">sign in</Link> to get a new one.
        </p>
      </>
    );
  }
  return (
    <>
      <h1>Confirm your email</h1>
      <p className="mt-2 mb-6 break-words">
        Enter the password you chose for <strong>{email}</strong>.
      </p>
      <AccountForm
        action={confirm}
        submit="Confirm and sign in"
        busy="Confirming"
        hidden={{ token: token as string }}
        fields={[{ name: "password", label: "Password", fill: "current-password", hint: "The link shows the inbox is yours. The password shows you are the one who signed up." }]}
      />
      <p className="mt-6 border-t border-line pt-5 text-soft">Did not sign up? Close this page. The account stays unconfirmed and cannot be used.</p>
    </>
  );
}
