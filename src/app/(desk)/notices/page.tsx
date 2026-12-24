// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import { openNotice, readNotices } from "@/app/actions";
import { MarkAsRead, NoticeList } from "@/components/notices";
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
          <MarkAsRead notices={notices} action={readNotices} look="btn btn-quiet" />
        </div>
        <p className="mt-2 text-soft">What {person.name} was notified about, newest first.</p>
        {notices.length > 0 ? (
          <div className="sheet mt-5">
            <NoticeList notices={notices} action={openNotice} />
          </div>
        ) : (
          <p className="mt-6">There are no notices yet. You will be notified here when a file needs you.</p>
        )}
      </section>
      <aside className="lg:pt-2">
        <h2>Email notifications</h2>
        <p className="mt-2">The app sends emails about signatures, questions, decisions, upcoming deadlines and new monitoring findings. They do not include any details, because emails can be forwarded. This is an example of an email to an applicant:</p>
        <div className="sheet mt-4 p-4">
          <p className="font-bold">{email.subject}</p>
          {email.text.split("\n\n").map((part) => (
            <p key={part} className="mt-2 break-words whitespace-pre-line">
              {part}
            </p>
          ))}
        </div>
        <p className="mt-3 text-soft">
          {account && !isTrial(account) ? `Yours go to ${account.email}.` : account ? "You are using a guest account without an email address, so no emails are sent to you." : `${person.name} is a sample person, so no emails are sent.`}
        </p>
      </aside>
    </div>
  );
}
