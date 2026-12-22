// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountForm } from "@/components/account-form";
import { ActionForm } from "@/components/action-form";
import { RULES } from "@/server/auth";
import { currentAccount } from "@/server/desk";
import { currentInvitation } from "@/server/session";
import { signUp, tryOut } from "../actions";

export const metadata: Metadata = { title: "Sign up" };

export default async function SignUp() {
  if (await currentAccount()) redirect("/apply");
  const invited = await currentInvitation();
  return (
    <>
      <h1>Create your account</h1>
      <p className="mt-2 mb-6 text-soft">
        So you can save your application, stop, and come back to it.{invited && ` Your invitation from ${invited.letter.from} waits until you are signed in.`}
      </p>
      <AccountForm
        action={signUp}
        submit="Sign up"
        busy="Signing you up"
        fields={[
          { name: "name", label: "Your name", fill: "name", value: invited?.letter.name },
          { name: "email", label: "Email", fill: "email" },
          { name: "password", label: "Password", fill: "new-password", hint: `At least ${RULES.passwordMin} characters. A few words in a row work well.` },
        ]}
        next={
          <p>
            Nothing there? Look in your junk folder, or <Link href="/sign-in">sign in</Link> to get a new link.
          </p>
        }
      />
      <p className="mt-6 border-t border-line pt-5 text-soft">
        We keep your name, your email and a scrambled form of your password. You can delete all three from your account page.
      </p>
      <p className="mt-3">
        Have an account? <Link href="/sign-in">Sign in</Link>
      </p>
      <div className="mt-6 bg-marker p-4">
        <p className="mb-3">
          Only looking around? You need no email and no password. It closes after a day, or when you are away for {RULES.idleMinutes} minutes.
          {invited && " After that day the invitation can be used again."}
        </p>
        <ActionForm action={tryOut} fields={{}} submit="Look around without an account" busy="One moment" quiet />
      </div>
    </>
  );
}
