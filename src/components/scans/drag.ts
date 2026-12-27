// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { DragEvent } from "react";

/** A custom type, so that files or text dragged from elsewhere aren't mistaken for a sample page. */
export const DRAGGED = "text/x-page";

/** The props that make a sample page draggable to the reading area. */
export const dragPage = (id: string, draggable: boolean) => ({
  draggable,
  onDragStart: (event: DragEvent) => {
    event.dataTransfer.effectAllowed = "copy";
    event.dataTransfer.setData(DRAGGED, id);
  },
});
