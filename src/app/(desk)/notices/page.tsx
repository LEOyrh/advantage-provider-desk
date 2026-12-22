// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import { openNotice, readAllNotices } from "@/app/actions";
import { NoticeList } from "@/components/notices";
import { currentAccount, siteAddress } from "@/server/desk";
import { isTrial, letter } from "@/server/email";
import { loadTray } from "@/server/notices";
import { getSession } from "@/server/session";

export const metadata: Metadata = { title: "Notices" };

export default async function Notices() {
  const session = await getSession();
  const { person, owned } = session;
  const notices = await loadTray(session);
  const account = owned && person.role === "applicant" ? await currentAccount() : null;
  const email = letter(siteAddress, "asks");
  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <section>
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <h1>Notices</h1>
          {notices.some((n) => !n.read) && (
            <form action={readAllNotices}>
              <button className="btn btn-quiet">Mark all as read</button>
            </form>
          )}
        </div>
        <p className="mt-2 text-soft">What {person.name} was told, newest first.</p>
        {notices.length > 0 ? (
          <div className="sheet mt-5">
            <NoticeList notices={notices} action={openNotice} />
          </div>
        ) : (
          <p className="mt-6">Nothing yet. When a file needs you, you hear it here.</p>
        )}
      </section>
      <aside className="lg:pt-2">
        <h2>What goes out by email</h2>
        <p className="mt-2">Signatures, questions, decisions, close deadlines and finds of the monthly check. The email never says what it is about. This is one that an applicant gets:</p>
        <div className="sheet mt-4 p-4">
          <p className="font-bold">{email.subject}</p>
          {email.text.split("\n\n").map((part) => (
            <p key={part} className="mt-2 break-words whitespace-pre-line">
              {part}
            </p>
          ))}
        </div>
        <p className="mt-3 text-soft">
          {account && !isTrial(account) ? `Yours go to ${account.email}.` : account ? "You are looking around without an email, so none are sent to you." : `${person.name} is made up, so no email is sent to them.`}
        </p>
      </aside>
    </div>
  );
}
