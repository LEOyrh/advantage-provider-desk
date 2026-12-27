// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { readFile } from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";
import { standing, type Said } from "@/domain/page";
import { pageText } from "@/extraction/page-text";
import recorded from "@/extraction/scans.json";
import { recognizeText } from "@/extraction/text-recognition";
import { SCANS } from "@/seed/scans";

/** The real program, on the pages of the demo. */

const jpeg = (scan: string) => readFile(`public/scans/${scan}.jpg`);
const answers = recorded as unknown as Record<string, Record<"first" | "second", { said: Said[] }>>;

describe("text recognition", () => {
  it.each(SCANS.map((scan) => [scan.id, scan] as const))("confirms the same values on %s as the saved words do", { timeout: 40_000 }, async (id, scan) => {
    const live = await recognizeText(await jpeg(id), scan);
    expect(live.flat().length).toBeGreaterThan(0);
    const { first, second } = answers[id];
    for (const field of Object.keys(scan.fields)) {
      const [a, b] = [first, second].map(({ said }) => said.find((s) => s.field === field));
      expect(standing(live, a, b), field).toBe(standing(pageText(id), a, b));
    }
  });

  it("gives the places on the original picture, also for a page that is slanted", { timeout: 40_000 }, async () => {
    const photo = SCANS.find((scan) => scan.id === "photo")!;
    const near = (a: number, b: number) => Math.abs(a - b) <= 3;
    const live = (await recognizeText(await jpeg("photo"), photo)).flat();
    const saved = pageText("photo").flat();
    const long = saved.filter(([text]) => text.length > 5);
    expect(long.length).toBeGreaterThan(3);
    for (const [text, ...box] of long) expect(live.some(([word, ...place]) => word === text && place.every((at, i) => near(at, box[i]))), text).toBe(true);
  });

  it("refuses something that is not a picture", async () => {
    await expect(recognizeText(Buffer.from("not a picture"), { width: 10, height: 10 })).rejects.toThrow();
  });

  it("gives up when the program does not answer, and stops it", async () => {
    const terminate = vi.fn(async () => {});
    vi.resetModules();
    vi.doMock("tesseract.js", () => ({ createWorker: async () => ({ recognize: () => new Promise(() => {}), terminate }) }));
    const { recognizeText: slow } = await import("@/extraction/text-recognition");
    const picture = await jpeg("photo");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const reading = expect(slow(picture, { width: 10, height: 10 })).rejects.toThrow("It took too long.");
      while (vi.getTimerCount() === 0) await new Promise((next) => setImmediate(next));
      await vi.advanceTimersByTimeAsync(60_000);
      await vi.waitFor(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
        expect(terminate).toHaveBeenCalledOnce();
      });
      await reading;
    } finally {
      vi.useRealTimers();
      vi.doUnmock("tesseract.js");
    }
  });
});
