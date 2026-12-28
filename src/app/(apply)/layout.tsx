// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "@/components/link";
import { connection } from "next/server";
import { BrandMark } from "@/components/brand";
import { Closed } from "@/components/closed";
import { Notice } from "@/components/notice";
import { accountsOpen, currentAccount } from "@/server/desk";

export default async function ApplyLayout({ children }: LayoutProps<"/">) {
  await connection();
  const account = await currentAccount();
  return (
    <>
      <header className="bar night">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-3">
          <Link href="/" className="flex items-center gap-2.5 font-head text-lg font-bold tracking-tight text-ink no-underline">
            <BrandMark />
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
