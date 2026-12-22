// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "next/link";
import { Notice } from "@/components/notice";
import { Sidebar, SidebarFold } from "@/docs/contents";
import { REPOSITORY } from "@/docs/nav";
import { Search } from "@/docs/search";

export const metadata: Metadata = { title: { default: "Docs", template: "%s | Advantage Provider Desk docs" } };

export default function DocsLayout({ children }: LayoutProps<"/docs">) {
  return (
    <>
      <a href="#page" className="skip">
        Skip to the page
      </a>
      <header className="border-b border-line bg-paper lg:sticky lg:top-0 lg:z-10">
        <div className="mx-auto flex max-w-[88rem] flex-wrap items-center gap-x-7 gap-y-3 px-5 py-3">
          <Link href="/docs" className="text-lg text-ink no-underline">
            <strong>Advantage Provider Desk</strong> docs
          </Link>
          <div className="order-last w-full sm:order-none sm:w-auto">
            <Search />
          </div>
          <nav aria-label="Site" className="ml-auto flex gap-5">
            <Link href="/">Demo</Link>
            <Link href="/docs/changelog">Changelog</Link>
            <a href={REPOSITORY}>Code</a>
          </nav>
        </div>
      </header>
      <div className="mx-auto grid max-w-[88rem] gap-x-10 px-5 pt-8 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className="hidden lg:block">
          <div className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto pb-8">
            <Sidebar />
          </div>
        </aside>
        <div className="min-w-0">
          <SidebarFold />
          {children}
        </div>
      </div>
      <Notice width="max-w-[88rem]" />
    </>
  );
}
