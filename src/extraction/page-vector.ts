// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import vectors from "./vectors.json";

/**
 * How alike are two pages? An open model turns the words of a page into 1,024 numbers, and pages with similar words get
 * similar numbers. The pages here never change, so this ran once. `npm run vectors` does it again. A page someone
 * uploads would go through the same model on its way in.
 */
export const VECTOR_MODEL = "alibaba/qwen3-embedding-8b";
export const VECTOR_SIZE = 1024;

/** In the form the database takes. */
export const pageVector = (scan: string): string => JSON.stringify((vectors.pages as Record<string, number[]>)[scan]);

