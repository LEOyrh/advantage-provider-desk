// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { Notice } from "@/components/notice";
import { Shell } from "@/components/shell";
import { dayIn, longDate } from "@/domain/dates";
import { getSession } from "@/server/session";

export default async function DeskLayout({ children }: LayoutProps<"/">) {
  const { person, people, now, owned } = await getSession();
  return (
    <>
      <Shell person={person} people={people} today={longDate(dayIn(now))} owned={owned} />
      <main className="mx-auto max-w-[84rem] px-5 pt-8">{children}</main>
      <Notice width="max-w-[84rem]" real={owned} />
    </>
  );
}
