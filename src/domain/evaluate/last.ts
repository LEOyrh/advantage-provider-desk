// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.

/** The last one, or null when there is none. */
export const last = <T>(items: T[]): T | null => items[items.length - 1] ?? null;
