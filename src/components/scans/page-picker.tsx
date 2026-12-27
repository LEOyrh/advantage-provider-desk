// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Image from "next/image";
import type { PageState } from "@/server/scans";
import { dragPage } from "./drag";
import type { Sample } from "./sample";

interface Props {
  samples: Sample[];
  pages: Record<string, PageState>;
  chosen: string;
  /** A page is being read, so no other page can be selected. */
  working: boolean;
  mayRead: boolean;
  choose: (id: string) => void;
}

/** The row of sample pages. Each one can be selected or dragged to the reading area. */
export function PagePicker({ samples, pages, chosen, working, mayRead, choose }: Props) {
  return (
    <fieldset disabled={working} className="mt-6 min-w-0">
      <legend className="font-bold">Choose a page</legend>
      <div className="mt-2 flex gap-3 overflow-x-auto pb-3">
        {samples.map((s) => (
          <label
            key={s.id}
            {...dragPage(s.id, mayRead && !working)}
            className={`sheet relative flex w-44 shrink-0 cursor-grab flex-col p-2 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-pen ${s.id === chosen ? "border-ink ring-1 ring-ink" : "hover:border-ink"}`}
          >
            <input type="radio" name="page" className="sr-only" checked={s.id === chosen} onChange={() => choose(s.id)} />
            <span className="grid h-32 place-items-center overflow-hidden bg-ground">
              <Image
                src={`/scans/${s.id}-small.jpg`}
                alt=""
                width={s.width}
                height={s.height}
                unoptimized
                draggable={false}
                className="max-h-32 w-auto"
              />
            </span>
            <span className="mt-2 font-semibold leading-snug">{s.title}</span>
            <span className="text-sm text-soft">{s.hard}</span>
            {pages[s.id] && (
              <span className="mt-auto pt-1 text-sm font-semibold text-pencil">{pages[s.id].filed ? "In the file" : "Read"}</span>
            )}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
