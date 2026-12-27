// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Person } from "@/domain/types";
import type { Told } from "@/server/notices";
import { dayIn, longDate } from "@/domain/dates";
import { when } from "./history";

const EMAIL = { sent: "Emailed", waiting: "Email queued", failed: "The email could not be sent" } as const;

/** A list of notices with the new ones highlighted. Each notice is a submit button, so it opens without JavaScript. */
export function NoticeList({ notices, action, wide = false }: { notices: Told[]; action: (form: FormData) => Promise<void>; wide?: boolean }) {
  return (
    <form action={action}>
      <ul className="divide-y divide-line">
        {notices.map((notice) => (
          <li key={notice.id}>
            <button name="notice" value={notice.id} className={`block w-full py-3 text-left hover:bg-ground ${wide ? "px-6 sm:px-8" : "px-4"}`}>
              {notice.read ? (
                notice.says
              ) : (
                <>
                  <span className="sr-only">New: </span>
                  <span className="quoted box-decoration-clone font-semibold">{notice.says}</span>
                </>
              )}
              <span className="mt-0.5 block text-sm text-soft">
                {notice.kind === "invited" ? longDate(dayIn(new Date(notice.at))) : when(notice.at)}
                {notice.email && `. ${EMAIL[notice.email]}.`}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </form>
  );
}

/** Marks only the notices on this page as read, so a notice that was never shown stays unread. */
export function MarkAsRead({ notices, action, look }: { notices: Told[]; action: (form: FormData) => Promise<void>; look: string }) {
  const shown = notices.filter((n) => !n.read);
  if (shown.length === 0) return null;
  return (
    <form action={action}>
      <input type="hidden" name="shown" value={shown.map((n) => n.id).join(",")} />
      <button className={look}>Mark these as read</button>
    </form>
  );
}

/**
 * Who was notified, when they opened the notice, and whether an email was sent. This is the record that people were
 * told.
 */
export function WhoWasTold({ told, people }: { told: (Told & { to: string; readAt: string | null })[]; people: Person[] }) {
  return (
    <ol className="mt-3 max-w-5xl border-t border-line">
      {told.map((notice) => (
        <li key={notice.id} className="grid gap-x-5 border-b border-line py-2 sm:grid-cols-[9.5rem_11rem_1fr]">
          <time dateTime={notice.at} className="text-soft">
            {when(notice.at)}
          </time>
          <span className="font-semibold">{people.find((p) => p.id === notice.to)?.name}</span>
          <span>
            {notice.says}
            <span className="block text-sm text-soft">
              {notice.readAt ? `Opened ${when(notice.readAt)}.` : "Not opened yet."}
              {notice.email && ` ${EMAIL[notice.email]}.`}
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}
