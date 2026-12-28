// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "@/components/link";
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
        An account lets you save your application and return to it later.{invited && ` You can continue with your invitation from ${invited.letter.from} after you sign in.`}
      </p>
      <AccountForm
        action={signUp}
        submit="Create account"
        busy="Signing you up"
        fields={[
          { name: "name", label: "Your name", fill: "name", value: invited?.letter.name },
          { name: "email", label: "Email", fill: "email" },
          { name: "password", label: "Password", fill: "new-password", hint: `At least ${RULES.passwordMin} characters. A phrase of several words works well.` },
        ]}
        next={
          <p>
            If you do not see the email, check your junk folder or <Link href="/sign-in">sign in</Link> to get a new link.
          </p>
        }
      />
      <p className="mt-6 border-t border-line pt-5 text-soft">
        We store your name, your email address and a hashed form of your password. You can delete them on your account page.
      </p>
      <p className="mt-3">
        Have an account? <Link href="/sign-in">Sign in</Link>
      </p>
      <div className="mt-6 rounded-lg bg-marker p-4">
        <p className="mb-3">
          You can also fill in the application first, without an email address or a password. It closes after a day, or after {RULES.idleMinutes} minutes of inactivity.
          {invited && " The invitation can be used again after that."}
        </p>
        <ActionForm action={tryOut} fields={{}} submit="Look around without an account" busy="One moment" quiet />
      </div>
    </>
  );
}
