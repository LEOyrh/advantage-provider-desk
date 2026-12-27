// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { PageText } from "@/domain/page";
import words from "./words.json";

/** The words that text recognition found on a page. `npm run words` creates the list again. */
export const pageText = (scan: string): PageText => (words as unknown as Record<string, PageText>)[scan] ?? [];
