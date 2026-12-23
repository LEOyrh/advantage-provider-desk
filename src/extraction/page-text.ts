// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { PageText } from "@/domain/page";
import words from "./words.json";

/** What the text reader made out on a page. `npm run words` lists it anew. */
export const pageText = (scan: string): PageText => (words as unknown as Record<string, PageText>)[scan] ?? [];
