// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useState, type DragEvent, type Ref } from "react";
import type { Step } from "@/extraction/readers";
import type { PageState } from "@/server/scans";
import { ScanPicture, type Spot } from "../scan-picture";
import { DRAGGED } from "./drag";
import type { Sample } from "./sample";

interface Props {
  ref: Ref<HTMLDivElement>;
  sample: Sample;
  page: PageState | undefined;
  busy: Step | null;
  /** The value that is highlighted. */
  pointed: string | null;
  mayRead: boolean;
  coordinator: string;
  /** Someone dropped something here that says it is one of the pages. */
  onDrop: (id: string) => void;
}

/** The page with a mark around each value. Before it has been read, this is the place to drop one. */
export function PageViewer({ ref, sample, page, busy, pointed, mayRead, coordinator, onDrop }: Props) {
  const [over, setOver] = useState(false);
  const shown = Boolean(page || busy);

  const hold = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes(DRAGGED)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setOver(true);
  };
  const drop = {
    onDragEnter: hold,
    onDragOver: hold,
    onDragLeave: () => setOver(false),
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      setOver(false);
      onDrop(event.dataTransfer.getData(DRAGGED));
    },
  };

  const spots = page?.values.flatMap((v): Spot[] => {
    if (!v.place) return [];
    return [{ field: v.field, box: v.place, look: v.person ? "person" : v.standing === "seen" ? "found" : "open", strong: pointed === v.field }];
  });

  return (
    <div
      ref={ref}
      {...(mayRead ? drop : {})}
      className={`scroll-mt-4 rounded-[3px] lg:sticky lg:top-4 lg:min-h-96 ${shown ? "" : "hidden lg:grid"} ${shown ? "" : `place-items-center border-2 border-dashed p-8 text-center ${over ? "border-pen bg-paper" : "border-[#8592a1]"}`}`}
    >
      {shown ? (
        <ScanPicture scan={sample} spots={spots ?? []} reading={busy !== null} />
      ) : mayRead ? (
        <p className="pointer-events-none max-w-[32ch] text-lg">
          <strong className="block">{over ? "Release to read it" : "Drag a sample page here"}</strong>
          {!over && "Two AI models and a text recognition tool will read it."}
        </p>
      ) : (
        <p className="max-w-[32ch] text-soft">
          Only a coordinator can read pages. Switch to {coordinator} at the top of the page to try it.
        </p>
      )}
    </div>
  );
}
