// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import vectors from "./vectors.json";

/**
 * Measures how similar two pages are. An open model turns the words of a page into 1,024 numbers, and pages with
 * similar words get similar numbers. The sample pages never change, so this ran once, and `npm run vectors` repeats it.
 * An uploaded page would go through the same model when it arrives.
 */
export const VECTOR_MODEL = "alibaba/qwen3-embedding-8b";
export const VECTOR_SIZE = 1024;

/** The vector in the format Postgres expects. */
export const pageVector = (scan: string): string => JSON.stringify((vectors.pages as Record<string, number[]>)[scan]);

