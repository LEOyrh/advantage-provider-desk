// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { Suspense } from "react";
import { Notice } from "@/components/notice";
import { Shell } from "@/components/shell";
import { dayIn, longDate } from "@/domain/dates";
import { countUnread, loadTray } from "@/server/notices";
import { Guide } from "@/guide/guide";
import { getSession } from "@/server/session";

export default async function DeskLayout({ children }: LayoutProps<"/">) {
  const session = await getSession();
  const { db, workspaceId, person, people, now, owned } = session;
  const [latest, unread] = await Promise.all([loadTray(session, 5), countUnread(db, workspaceId)]);
  return (
    <>
      <Shell person={person} people={people} today={longDate(dayIn(now))} owned={owned} latest={latest} unread={unread} />
      <main className="mx-auto max-w-[84rem] px-5 pt-8">{children}</main>
      <Notice width="max-w-[84rem]" real={owned} />
      {!owned && (
        <Suspense>
          <Guide person={person} people={people} />
        </Suspense>
      )}
    </>
  );
}
