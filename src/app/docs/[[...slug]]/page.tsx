// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DocFrame } from "@/docs/frame";
import { Markdown } from "@/docs/markdown";
import { DOC_PAGES } from "@/docs/nav";
import { headingsOf, readDoc } from "@/docs/read";

export const dynamicParams = false;

const written = DOC_PAGES.filter((page) => !page.live);

export const generateStaticParams = () => written.map(({ path }) => ({ slug: path === "index" ? [] : path.split("/") }));

const find = (slug: string[] | undefined) => written.find((page) => page.path === (slug?.join("/") || "index"));

export async function generateMetadata({ params }: PageProps<"/docs/[[...slug]]">): Promise<Metadata> {
  const page = find((await params).slug);
  return page ? { title: page.title, description: page.about } : {};
}

export default async function DocPage({ params }: PageProps<"/docs/[[...slug]]">) {
  const page = find((await params).slug) ?? notFound();
  const source = readDoc(page.path);
  const headings = headingsOf(source).filter((h) => h.level === 2 || h.level === 3);
  return (
    <DocFrame page={page} headings={headings}>
      <Markdown page={page.path} source={source} />
    </DocFrame>
  );
}
