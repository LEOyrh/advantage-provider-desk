// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountForm } from "@/components/account-form";
import { recentActivity } from "@/server/accounts";
import { RULES } from "@/server/auth";
import { currentAccount, getDesk } from "@/server/desk";
import { deleteAccount, signOut } from "../actions";

export const metadata: Metadata = { title: "Your account" };

const HAPPENED: Record<string, string> = {
  sign_up_asked: "Someone signed up with this email",
  link_asked: "Asked for a new confirmation link",
  confirmed: "Confirmed your email",
  signed_in: "Signed in",
  wrong_password: "Someone entered a wrong password",
  signed_out: "Signed out",
  timed_out: "Signed out after a break",
  reset_asked: "Someone asked to reset the password",
  password_changed: "Changed the password",
  try_refused: "Refused a sign-in after too many tries",
  mail_refused: "Did not send an email, because too many were asked for",
};

const time = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Chicago" });

export default async function AccountPage() {
  const account = await currentAccount();
  if (!account) redirect("/sign-in");
  const activity = await recentActivity(await getDesk(), account);
  return (
    <>
      <h1 className="break-words">{account.name}</h1>
      <p className="mt-1 break-words text-soft">{account.email}</p>
      <p className="mt-5">
        Your account is ready. The application itself is the next part being built. Until then, the <Link href="/">demo</Link> shows what happens to one after it is
        sent.
      </p>
      <form action={signOut} className="mt-6">
        <button className="btn">Sign out</button>
      </form>
      <p className="mt-3 text-soft">
        You are signed out after {RULES.idleMinutes} minutes without using the site, and after {RULES.sessionHours} hours at most.
      </p>

      <h2 className="mt-8 border-t border-line pt-6">Recent activity</h2>
      <p className="mt-1 text-soft">
        Something here that was not you? <Link href="/forgot">Reset your password</Link>. Times are US Central.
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
          Your name, email and password are removed at once. The log keeps that an account existed and when it was used, without saying whose it was.
        </p>
        <AccountForm action={deleteAccount} submit="Delete my account" busy="Deleting it" fields={[{ name: "password", label: "Your password", fill: "current-password" }]} />
      </details>
    </>
  );
}
