// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Paper } from "@/seed/papers";
import { checkReadings } from "./extract";

/** Compares the model's readings with the known values of each sample document. */

export interface Miss {
  paper: string;
  field: string;
  expected: string;
  got: string | null;
  grounded: boolean;
}

export interface Score {
  documents: number;
  values: number;
  correct: number;
  /** Values in the document that the model left out. */
  missed: Miss[];
  /** Wrong values that the quote check stopped. A person is asked to read these. */
  caught: Miss[];
  /** Wrong values that passed the quote check. Only the person reviewing the item can catch these. */
  slipped: Miss[];
  /** Correct values that the quote check rejected, so a person has to read them. */
  refused: Miss[];
}

const same = (a: string, b: string) => a.toLowerCase().replace(/[^a-z0-9]+/g, "") === b.toLowerCase().replace(/[^a-z0-9]+/g, "");

export function score(papers: Paper[], recorded: Record<string, unknown[]>): Score {
  const result: Score = { documents: 0, values: 0, correct: 0, missed: [], caught: [], slipped: [], refused: [] };
  for (const paper of papers) {
    if (!recorded[paper.key]) continue;
    result.documents += 1;
    const readings = checkReadings(paper.kind, paper.body, { readings: recorded[paper.key] });
    for (const [field, truth] of Object.entries(paper.truth)) {
      const expected = Array.isArray(truth) ? truth : [truth];
      const got = readings.filter((reading) => reading.field === field);
      result.values += expected.length;
      expected.forEach((value, i) => {
        const reading = got.find((r) => same(r.value, value)) ?? got[i];
        const miss = { paper: paper.key, field, expected: value, got: reading?.value ?? null, grounded: reading?.grounded ?? false };
        if (!reading) result.missed.push(miss);
        else if (same(reading.value, value)) {
          if (reading.grounded) result.correct += 1;
          else result.refused.push(miss);
        } else if (reading.grounded) result.slipped.push(miss);
        else result.caught.push(miss);
      });
    }
  }
  return result;
}
