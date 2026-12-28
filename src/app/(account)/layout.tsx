// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "@/components/link";
import { connection } from "next/server";
import { BrandMark } from "@/components/brand";
import { Closed } from "@/components/closed";
import { Notice } from "@/components/notice";
import { accountsOpen } from "@/server/desk";

export default async function AccountLayout({ children }: LayoutProps<"/">) {
  await connection(); // render on each request, because whether accounts are open must not be decided at build time
  return (
    <>
      <header className="bar night">
        <div className="mx-auto max-w-5xl px-5 py-3">
          <Link href="/" className="flex w-fit items-center gap-2.5 font-head text-lg font-bold tracking-tight text-ink no-underline">
            <BrandMark />
            Advantage Provider Desk
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-lg px-5 pt-8 sm:pt-14">
        <div className="sheet p-6 sm:p-8">
          {accountsOpen() ? (
            children
          ) : (
            <Closed />
          )}
        </div>
      </main>
      <Notice width="max-w-lg" real />
    </>
  );
}
