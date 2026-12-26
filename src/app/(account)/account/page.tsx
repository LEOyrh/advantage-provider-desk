// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "@/components/link";
import { redirect } from "next/navigation";
import { AccountForm } from "@/components/account-form";
import { recentActivity, trialPassword, type Activity } from "@/server/accounts";
import { RULES } from "@/server/auth";
import { currentAccount, getDesk } from "@/server/desk";
import { deleteAccount, signOut } from "../actions";

export const metadata: Metadata = { title: "Your account" };

const HAPPENED: Record<Activity, string> = {
  sign_up_asked: "Someone signed up with this email",
  link_asked: "Asked for a new confirmation link",
  confirmed: "Confirmed your email",
  signed_in: "Signed in",
  wrong_password: "Someone entered a wrong password",
  signed_out: "Signed out",
  timed_out: "Signed out after inactivity",
  reset_asked: "Someone asked to reset the password",
  password_changed: "Changed the password",
  password_confirmed: "Entered your password to sign",
  refused: "Refused after too many attempts",
};

const time = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Chicago" });

export default async function AccountPage() {
  const account = await currentAccount();
  if (!account) redirect("/sign-in");
  const desk = await getDesk();
  const activity = await recentActivity(desk, account);
  const trial = trialPassword(desk.secret, account);
  return (
    <>
      <h1 className="break-words">{trial ? "You are using a guest account" : account.name}</h1>
      <p className="mt-1 break-words text-soft">{trial ? "This account has no email address. After it closes or you sign out, you cannot sign in to it again." : account.email}</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/apply" className="btn text-white no-underline">
          Go to your application
        </Link>
        <form action={signOut}>
          <button className="btn btn-quiet">Sign out</button>
        </form>
      </div>
      <p className="mt-3 text-soft">
        {trial ? "It closes" : "You are signed out"} after {RULES.idleMinutes} minutes of inactivity, or after {RULES.sessionHours} hours at most.
      </p>

      <h2 className="mt-8 border-t border-line pt-6">Recent activity</h2>
      <p className="mt-1 text-soft">
        {!trial && (
          <>
            Do you see activity that was not yours? <Link href="/forgot">Reset your password</Link>.{" "}
          </>
        )}
        Times are US Central.
      </p>
      <ul className="mt-4 space-y-2">
        {activity.map((event) => (
          <li key={event.id} className="sm:flex sm:justify-between sm:gap-x-6">
            <span>{HAPPENED[event.what]}</span>
            <time dateTime={event.at.toISOString()} className="block shrink-0 text-soft">
              {time.format(event.at)}
            </time>
          </li>
        ))}
      </ul>

      <details className="mt-8 border-t border-line pt-6">
        <summary className="font-bold">Delete your account</summary>
        <p className="mt-3 mb-5">
          Your name, email, password and application are removed immediately. The log keeps a record that an account existed and when it was used, without identifying you.
        </p>
        <AccountForm action={deleteAccount} submit="Delete my account" busy="Deleting" fields={[{ name: "password", label: "Your password", fill: "current-password", value: trial ?? undefined, hint: trial ? "Filled in automatically for guest accounts." : undefined }]} />
      </details>
    </>
  );
}
