// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { DragEvent } from "react";

/** Our own type, so that a file or a text from somewhere else is not taken for one of the pages. */
export const DRAGGED = "text/x-page";

/** For a picture that can be dragged to the place where pages are read. */
export const dragPage = (id: string, draggable: boolean) => ({
  draggable,
  onDragStart: (event: DragEvent) => {
    event.dataTransfer.effectAllowed = "copy";
    event.dataTransfer.setData(DRAGGED, id);
  },
});
