// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
/**
 * One safeguard, and the mistake that would remove it. `what` names the mistake, for example "let somebody approve a file
 * they worked on". `find` is a piece of the real code that has to be in `file` exactly once, and `put` is what takes its
 * place. After that a test has to fail.
 */
export interface Safeguard {
  what: string;
  file: string;
  find: string;
  put: string;
}

export const inFile = (file: string, mistakes: [what: string, find: string, put: string][]): Safeguard[] =>
  mistakes.map(([what, find, put]) => ({ what, file, find, put }));

/** A condition that is never true and that the type checker does not see through. */
export const NEVER = "Date.now() < 0";
