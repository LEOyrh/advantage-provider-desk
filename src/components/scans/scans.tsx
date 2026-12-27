// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import Image from "next/image";
import { useRef } from "react";
import type { Lesson } from "@/server/lessons";
import type { PageState } from "@/server/scans";
import { Lessons } from "../lessons";
import { Source } from "./about-sample";
import { Answers } from "./answers";
import { dragPage } from "./drag";
import { PagePicker } from "./page-picker";
import { PageViewer } from "./page-viewer";
import type { Sample } from "./sample";
import { useScanReading } from "./use-scan-reading";

interface Props {
  samples: Sample[];
  pages: Record<string, PageState>;
  lessons: Lesson[];
  /** Only a coordinator can start a reading. */
  mayRead: boolean;
  coordinator: string;
  /** The viewer's name if they are a coordinator, and the names of the other coordinators. */
  me: string | null;
  others: string[];
}

/** The "Read a scan" page: select a sample page, have it read, and settle the values that couldn't be confirmed. */
export function Scans({ samples, pages, lessons, mayRead, coordinator, me, others }: Props) {
  const viewer = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const reading = useScanReading({
    firstPage: samples[0].id,
    pages,
    lessons,
    mayRead,
    onStart: () => {
      // The clicked button disappears, so the keyboard focus moves to the heading.
      title.current?.focus({ preventScroll: true });
      viewer.current?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    },
  });
  const { chosen, page, open, busy, working } = reading;
  const sample = samples.find((s) => s.id === chosen)!;

  return (
    <>
      <PagePicker samples={samples} pages={reading.pages} chosen={chosen} working={working} mayRead={mayRead} choose={reading.choose} />

      <div data-guide="reader" className="mt-4 grid items-start gap-6 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
        <PageViewer
          ref={viewer}
          sample={sample}
          page={page}
          busy={busy}
          pointed={reading.pointed}
          mayRead={mayRead}
          coordinator={coordinator}
          onDrop={(id) => {
            if (samples.some((s) => s.id === id)) void reading.read(id);
          }}
        />

        <section aria-labelledby="page-title" className="sheet p-5 sm:p-6">
          <h2 id="page-title" ref={title} tabIndex={-1} className="outline-none">
            {sample.title}
          </h2>
          <p role="status" className="sr-only">
            {spokenStatus(page, busy, open.length)}
          </p>
          {page || busy ? (
            <Answers
              sample={sample}
              key={chosen}
              page={page}
              open={open}
              busy={busy}
              mayRead={mayRead && !working}
              point={reading.point}
              lessons={reading.lessons.filter((l) => l.scan === chosen && !l.stoppedBy)}
              learn={reading.learn}
              onRead={() => reading.read(chosen)}
              onSecond={reading.readSecond}
              onSay={reading.say}
              onFile={reading.addToFile}
            />
          ) : (
            <>
              <p className="mt-1 text-soft">{sample.hard}.</p>
              <Image
                {...dragPage(sample.id, mayRead && !working)}
                src={`/scans/${sample.id}.jpg`}
                alt={`The page: ${sample.title}`}
                width={sample.width}
                height={sample.height}
                unoptimized
                loading="eager"
                className={`mt-4 max-h-[30rem] w-auto border border-line ${mayRead ? "cursor-grab" : ""}`}
              />
              <Source of={sample} />
              {mayRead && (
                <button type="button" className="btn mt-4" disabled={working} onClick={() => reading.read(sample.id)}>
                  Read this page
                </button>
              )}
            </>
          )}
          <p role="status" className="font-semibold text-flag [&:not(:empty)]:mt-4">
            {reading.error}
          </p>
        </section>
      </div>
      <Lessons lessons={reading.lessons} me={me} others={others} run={reading.learn} />
    </>
  );
}

/** The status text for screen readers. `open` is the number of values that still need to be confirmed. */
function spokenStatus(page: PageState | undefined, busy: "first" | "second" | null, open: number): string {
  if (busy === "first") return "The first AI is reading the page.";
  if (busy === "second") return "A second AI is reading the remaining values.";
  if (!page) return "";
  if (page.filed) return "This page is in the file.";
  return open ? `${open} of ${page.values.length} values still need to be confirmed.` : "All values are confirmed.";
}
