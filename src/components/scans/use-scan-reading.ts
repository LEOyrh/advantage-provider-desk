// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useState } from "react";
import { askSecondReader, readWithFirstModel, putInFile, confirmValue, type PageAnswer } from "@/app/actions";
import type { Step } from "@/extraction/readers";
import type { Lesson } from "@/server/lessons";
import type { PageState } from "@/server/scans";
import type { Run } from "../lessons";

const LOST = "That did not work. Check your connection, reload the page and try again.";

/** What a person says about one value: which reader is right, or what they typed. With neither, they could not find or read it. */
export type Say = { field: string; right?: Step; written?: string };

interface Start {
  firstPage: string;
  pages: Record<string, PageState>;
  lessons: Lesson[];
  mayRead: boolean;
  /** Called when the first reader starts on a page. */
  onStart: () => void;
}

/** Which page is chosen, what is known about each page, and every step that reads one or settles a value on it. */
export function useScanReading({ firstPage, pages: before, lessons: known, mayRead, onStart }: Start) {
  const [chosen, setChosen] = useState(firstPage);
  const [pages, setPages] = useState(before);
  const [lessons, setLessons] = useState(known);
  const [work, setWork] = useState<{ id: string; step: Step } | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The value that is highlighted on the picture, because the pointer or the keyboard is on it in the list. */
  const [pointed, setPointed] = useState<string | null>(null);

  const busy = work?.id === chosen ? work.step : null;
  /** While a page is read again, what was known about it is out of sight. If that fails, it is still there. */
  const page = busy === "first" ? undefined : pages[chosen];
  /** The values that still need a person, or the second reader. */
  const open = page?.values.filter((v) => v.standing !== "seen" && !v.person) ?? [];

  const choose = (id: string) => {
    setChosen(id);
    setError(null);
    setPointed(null);
  };

  const keep = (answer: PageAnswer): PageState | null => {
    const { page } = answer;
    if (page) setPages((all) => ({ ...all, [page.scan]: page }));
    if (!answer.ok) {
      setError(answer.error);
      return null;
    }
    setLessons(answer.lessons);
    return answer.page;
  };

  async function readBySecond(id: string, readId: string) {
    setWork({ id, step: "second" });
    keep(await askSecondReader(id, readId));
  }

  /** The first reader, and right after it the second one if anything is still open. */
  async function read(id: string) {
    if (work || !mayRead) return;
    choose(id);
    setWork({ id, step: "first" });
    onStart();
    try {
      const first = keep(await readWithFirstModel(id));
      if (first?.next === "second") await readBySecond(id, first.readId);
    } catch {
      setError(LOST);
    } finally {
      setWork(null);
    }
  }

  /** Any other step on the chosen page. If the connection is lost, the page says so. */
  async function step(work: () => Promise<unknown>) {
    setError(null);
    try {
      await work();
    } catch {
      setError(LOST);
    } finally {
      setWork(null);
    }
  }

  const learn: Run = async (work) => {
    setError(null);
    try {
      const answer = await work();
      if (answer.ok) setLessons(answer.lessons);
      else setError(answer.error);
      return answer.ok;
    } catch {
      setError(LOST);
      return false;
    }
  };

  return {
    chosen, pages, page, open, busy, lessons, error, pointed,
    working: work !== null,
    choose,
    point: setPointed,
    read,
    readSecond: () => step(() => readBySecond(chosen, page!.readId)),
    say: (form: Say) => step(async () => keep(await confirmValue({ scan: chosen, readId: page!.readId, ...form }))),
    addToFile: () => step(async () => keep(await putInFile(chosen, page!.readId, page!.upTo))),
    learn,
  };
}
