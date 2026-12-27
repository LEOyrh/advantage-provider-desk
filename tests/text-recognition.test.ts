// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { readFile } from "node:fs/promises";
import { Worker } from "node:worker_threads";
import { afterEach, describe, expect, it, vi } from "vitest";
import { standing, type Said } from "@/domain/page";
import { pageText } from "@/extraction/page-text";
import recorded from "@/extraction/scans.json";
import { PAGES_AT_ONCE, recognizeText } from "@/extraction/text-recognition";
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

  it("reads a few pages at the same time, and refuses one more until those are done", { timeout: 40_000 }, async () => {
    const [picture, photo] = [await jpeg("photo"), SCANS.find((scan) => scan.id === "photo")!];
    const all = await Promise.allSettled(Array.from({ length: PAGES_AT_ONCE + 1 }, () => recognizeText(picture, photo)));
    expect(all.map((one) => one.status)).toEqual([...Array(PAGES_AT_ONCE).fill("fulfilled"), "rejected"]);
    expect((await recognizeText(picture, photo)).length).toBeGreaterThan(0);
  });
});

describe("text recognition that goes wrong", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.doUnmock("node:worker_threads");
  });

  /** The same code, but its thread runs this in place of Tesseract. */
  async function inPlace(program: string) {
    const stopped = vi.fn();
    vi.resetModules();
    vi.doMock("node:worker_threads", () => ({
      Worker: class extends Worker {
        constructor() {
          super(`const { parentPort } = require("node:worker_threads"); parentPort.on("message", (asked) => { ${program} });`, { eval: true });
          this.on("exit", stopped);
        }
      },
    }));
    const { recognizeText: changed } = await import("@/extraction/text-recognition");
    return { read: async () => changed(await jpeg("photo"), { width: 10, height: 10 }), stopped };
  }

  it.each([
    ["crashes", 'setTimeout(() => { throw new Error("out of memory"); });', "out of memory"],
    ["ends too early", "process.exit(1);", "It stopped before it was done."],
    ["says that it cannot start", 'parentPort.postMessage({ action: asked.action, status: "reject", data: "no language" });', "no language"],
  ])("only refuses the page when the program %s, and leaves nothing running", async (_, program, message) => {
    const { read, stopped } = await inPlace(program);
    await expect(read()).rejects.toThrow(message);
    await vi.waitFor(() => expect(stopped).toHaveBeenCalledOnce());
  });

  it("gives up when the program does not answer, and stops it", async () => {
    const { read, stopped } = await inPlace("");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const reading = expect(read()).rejects.toThrow("It took too long.");
    while (vi.getTimerCount() === 0) await new Promise((next) => setImmediate(next));
    expect(stopped).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60_000);
    await reading;
    vi.useRealTimers();
    await vi.waitFor(() => expect(stopped).toHaveBeenCalledOnce());
  });
});
