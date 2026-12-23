// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Person } from "@/domain/types";
import { LOOKS, type Wanted } from "@/server/access";

/** What the address asks for. Anything that is not on a list counts as not asked. */
export function wantedFrom(query: Record<string, string | string[] | undefined>, people: Person[], files: Map<string, string>): Wanted {
  const { who, file, kind } = query;
  return {
    who: typeof who === "string" && (who === "system" || people.some((p) => p.id === who)) ? who : null,
    file: typeof file === "string" && files.has(file) ? file : null,
    kind: typeof kind === "string" && (kind === "changes" || Object.hasOwn(LOOKS, kind)) ? (kind as Wanted["kind"]) : null,
  };
}
