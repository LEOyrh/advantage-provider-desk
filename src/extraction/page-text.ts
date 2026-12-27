// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { PageText } from "@/domain/page";
import words from "./words.json";

/**
 * The saved words that text recognition found on each sample page. They are used when it can't run live.
 * `npm run words` creates the list again.
 */
export const pageText = (scan: string): PageText => (words as unknown as Record<string, PageText>)[scan] ?? [];
