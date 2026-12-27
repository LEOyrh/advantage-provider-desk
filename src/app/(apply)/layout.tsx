// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "@/components/link";
import { connection } from "next/server";
import { Closed } from "@/components/closed";
import { Notice } from "@/components/notice";
import { accountsOpen, currentAccount } from "@/server/desk";

/** The layout of the guided application, wide enough to show the form beside the question. */
export default async function ApplyLayout({ children }: LayoutProps<"/">) {
  await connection();
  const account = await currentAccount();
  return (
    <>
      <header className="border-b border-line bg-paper">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-3">
          <Link href="/" className="text-lg font-bold text-ink no-underline">
            Advantage Provider Desk
          </Link>
          {account && <Link href="/account">Your account</Link>}
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 pt-8 sm:pt-12">
        {accountsOpen() ? (
          children
        ) : (
          <div className="sheet p-6 sm:p-8">
            <Closed />
          </div>
        )}
      </main>
      <Notice width="max-w-5xl" real />
    </>
  );
}
