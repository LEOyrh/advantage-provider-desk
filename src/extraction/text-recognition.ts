// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import path from "node:path";
import { Worker } from "node:worker_threads";
import type { Page } from "tesseract.js";
import type { PageText, Word } from "@/domain/page";

/**
 * Text recognition with Tesseract, an open-source program that runs on our own server. It lists every word it can
 * recognize on a picture and where the word is, and it doesn't know which values are needed.
 */

interface Size {
  width: number;
  height: number;
}

export type TextRecognition = (jpeg: Buffer, size: Size) => Promise<PageText>;

/** The name of the program in the database. */
export const TEXT_TOOL = "tesseract";

/** How long it may take for a page. */
const PATIENCE_MS = 20_000;

/** How many pages one server reads at the same time. Each one needs about 100 MB of memory. */
export const PAGES_AT_ONCE = 3;

const PACKAGES = path.join(process.cwd(), "node_modules");
const PROGRAM = path.join(PACKAGES, "tesseract.js", "src", "worker-script", "node", "index.js");
/** What Tesseract needs to know about English. It comes with the app, so nothing is downloaded. */
const ENGLISH = path.join(PACKAGES, "@tesseract.js-data", "eng", "4.0.0_best_int");

let running = 0;

export const recognizeText: TextRecognition = async (jpeg, size) => {
  if (running >= PAGES_AT_ONCE) throw new Error("It is reading other pages at the moment.");
  running++;
  try {
    // Loaded only when a page is read, because every other page of the app works without it.
    const { default: sharp } = await import("sharp");
    // Evening out light and shadow first is what makes half of the phone photo readable.
    const even = await sharp(jpeg).greyscale().clahe({ width: 90, height: 90, maxSlope: 4 }).png().toBuffer();
    const { blocks, rotateRadians } = await runTesseract(new Uint8Array(even));
    const place = turnedBack(size, rotateRadians ?? 0);
    return (blocks ?? []).flatMap((block) => block.paragraphs.flatMap((p) => p.lines.map((line) => line.words.map(place))));
  } finally {
    running--;
  }
};

interface Message {
  action: string;
  status: "resolve" | "reject" | "progress";
  data: unknown;
}

/**
 * Starts Tesseract in a thread of its own and stops it afterwards, whatever happens. The package has a function for
 * this, createWorker, but with that one a crash of the thread stops the whole server.
 */
async function runTesseract(image: Uint8Array): Promise<Page> {
  const thread = new Worker(/* turbopackIgnore: true */ PROGRAM);
  let clock: NodeJS.Timeout | undefined;
  const broken = new Promise<never>((_, refuse) => {
    thread.on("error", refuse);
    thread.on("exit", () => refuse(new Error("It stopped before it was done.")));
    clock = setTimeout(() => refuse(new Error("It took too long.")), PATIENCE_MS);
  });
  const ask = (action: string, payload: object) =>
    new Promise<unknown>((done, refuse) => {
      thread.on("message", (message: Message) => {
        if (message.action !== action) return;
        if (message.status === "resolve") done(message.data);
        if (message.status === "reject") refuse(new Error(String(message.data)));
      });
      thread.postMessage({ workerId: TEXT_TOOL, jobId: action, action, payload });
    });
  const read = async () => {
    await ask("load", { options: { lstmOnly: true } });
    await ask("loadLanguage", { langs: "eng", options: { langPath: ENGLISH, cacheMethod: "none", gzip: true, lstmOnly: true } });
    await ask("initialize", { langs: "eng", oem: 1, config: {} });
    return (await ask("recognize", { image, options: { rotateAuto: true }, output: { blocks: true } })) as Page;
  };
  try {
    return await Promise.race([read(), broken]);
  } finally {
    clearTimeout(clock);
    void thread.terminate();
  }
}

/** Tesseract straightens a slanted page before it reads. This turns each position back, so it fits the original picture. */
function turnedBack({ width, height }: Size, straightened: number) {
  const [sin, cos] = [Math.sin(-straightened), Math.cos(-straightened)];
  const [cx, cy] = [width / 2, height / 2];
  return ({ text, bbox: b }: { text: string; bbox: { x0: number; y0: number; x1: number; y1: number } }): Word => {
    const [dx, dy] = [(b.x0 + b.x1) / 2 - cx, (b.y0 + b.y1) / 2 - cy];
    const [x, y] = [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
    const [w, h] = [(b.x1 - b.x0) / 2, (b.y1 - b.y0) / 2];
    return [text, Math.round(x - w), Math.round(y - h), Math.round(x + w), Math.round(y + h)];
  };
}
