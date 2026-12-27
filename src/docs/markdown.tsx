// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "next/link";
import type { CSSProperties, ComponentProps } from "react";
import ReactMarkdown, { type Components, type ExtraProps } from "react-markdown";
import remarkGfm from "remark-gfm";
import { codeToHtml } from "shiki";
import { CopyButton } from "./copy-button";
import { drawDiagram } from "./diagram";
import { headingsOf, siteLink } from "./read";

/**
 * Renders a Markdown page. Diagrams and code colors are produced on the server, so they add no script to the browser.
 */
export function Markdown({ page, source }: { page: string; source: string }) {
  const ids = new Map(headingsOf(source).map((h) => [h.line, h.id]));
  const heading = (Tag: "h2" | "h3" | "h4") =>
    function DocHeading({ node, children }: ComponentProps<"h2"> & ExtraProps) {
      const id = ids.get(node!.position!.start.line)!;
      return (
        <Tag id={id}>
          <a href={`#${id}`}>{children}</a>
        </Tag>
      );
    };

  const components: Components = {
    h2: heading("h2"),
    h3: heading("h3"),
    h4: heading("h4"),
    a: ({ href = "", children }) => {
      const to = siteLink(page, href);
      return to.startsWith("/") ? <Link href={to}>{children}</Link> : <a href={to}>{children}</a>;
    },
    table: ({ children }) => (
      <div className="doc-table" tabIndex={0} role="group" aria-label="Table">
        <table>{children}</table>
      </div>
    ),
    pre: ({ node }) => {
      const code = node!.children[0] as { properties?: { className?: string[] }; children: { value: string }[] };
      const text = code.children[0].value.trimEnd();
      const language = code.properties?.className?.[0].replace("language-", "") ?? "text";
      return language === "mermaid" ? <Diagram text={text} /> : <Code text={text} language={language} />;
    },
  };
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
      {source}
    </ReactMarkdown>
  );
}

async function Code({ text, language }: { text: string; language: string }) {
  const html = await codeToHtml(text, { lang: language, theme: "github-light-high-contrast" });
  return (
    <div className="doc-code">
      <CopyButton text={text} />
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}

/**
 * The first line of a diagram is a comment that describes it. GitHub ignores the comment, and here it becomes the text
 * for screen readers.
 */
function Diagram({ text }: { text: string }) {
  const says = /^\s*%%\s*(.+)$/m.exec(text)?.[1];
  const svg = drawDiagram(text);
  const width = /width="([\d.]+)"/.exec(svg)![1];
  return (
    <figure className="doc-diagram" role="img" aria-label={says} tabIndex={0} style={{ "--drawn": `${width}px` } as CSSProperties} dangerouslySetInnerHTML={{ __html: svg }} />
  );
}
