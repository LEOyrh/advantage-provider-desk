// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "next/link";
import type { ReactNode } from "react";
import { OnThisPage } from "./contents";
import { DOC_PAGES, REPOSITORY, docHref, type DocPage } from "./nav";
import type { Heading } from "./read";

/** One page of the docs: the text, the sections on it, and the way to the next page. */
export function DocFrame({ page, headings, children }: { page: DocPage; headings: Heading[]; children: ReactNode }) {
  const at = DOC_PAGES.indexOf(page);
  const steps = [
    { name: "Previous", page: DOC_PAGES[at - 1] },
    { name: "Next", page: DOC_PAGES[at + 1] },
  ];
  return (
    <div className="grid gap-x-10 xl:grid-cols-[minmax(0,1fr)_14rem]">
      <main id="page" className="min-w-0">
        <article className="doc sheet px-5 py-7 sm:px-10 sm:py-9">{children}</article>
        <nav aria-label="Next and previous page" className="mt-5 grid gap-4 sm:grid-cols-2">
          {steps.map(
            (step) =>
              step.page && (
                <Link
                  key={step.name}
                  href={docHref(step.page.path)}
                  className={`sheet block px-5 py-3 text-ink no-underline hover:border-ink ${step.name === "Next" ? "sm:col-start-2 sm:text-right" : ""}`}
                >
                  <span className="block text-sm text-soft">{step.name}</span>
                  <span className="font-semibold text-pen">{step.page.title}</span>
                </Link>
              ),
          )}
        </nav>
        {!page.live && (
          <p className="mt-5 text-sm">
            <a href={`${REPOSITORY}/blob/main/docs/${page.path}.md`}>View this page in the repository</a>
          </p>
        )}
      </main>
      <aside className="hidden xl:block">
        {headings.length > 1 && (
          <div className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto pb-8">
            <OnThisPage headings={headings} />
          </div>
        )}
      </aside>
    </div>
  );
}
