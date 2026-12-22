// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "next/link";
import { connection } from "next/server";
import { Notice } from "@/components/notice";
import { accountsOpen } from "@/server/desk";

/** One narrow column, so there is one thing to do on each page. */
export default async function AccountLayout({ children }: LayoutProps<"/">) {
  await connection(); // whether accounts are open is a question for each visit, and must not be answered while building
  return (
    <>
      <main className="mx-auto max-w-lg px-5 pt-10 sm:pt-16">
        <Link href="/" className="text-lg font-bold text-ink no-underline">
          Advantage Provider Desk
        </Link>
        <div className="sheet mt-5 p-6 sm:p-8">
          {accountsOpen() ? (
            children
          ) : (
            <>
              <h1>Accounts are not open yet</h1>
              <p className="mt-3">
                Until they are, you can <Link href="/">try the demo</Link>. It needs no account.
              </p>
            </>
          )}
        </div>
      </main>
      <Notice width="max-w-lg" real />
    </>
  );
}
