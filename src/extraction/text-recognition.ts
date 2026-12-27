// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import path from "node:path";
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

/** How long each of its two steps, starting and reading, may take. */
const PATIENCE_MS = 10_000;

/** What Tesseract needs to know about English. It comes with the app, so nothing is downloaded. */
const ENGLISH = path.join(process.cwd(), "node_modules", "@tesseract.js-data", "eng", "4.0.0_best_int");

export const recognizeText: TextRecognition = async (jpeg, size) => {
  // Loaded only when a page is read, because every other page of the app works without them.
  const [{ default: sharp }, { createWorker }] = await Promise.all([import("sharp"), import("tesseract.js")]);
  // Evening out light and shadow first is what makes half of the phone photo readable.
  const even = await sharp(jpeg).greyscale().clahe({ width: 90, height: 90, maxSlope: 4 }).png().toBuffer();
  // Without a handler of our own, an error in the worker would stop the whole server.
  const starting = createWorker("eng", 1, { langPath: ENGLISH, cacheMethod: "none", gzip: true, errorHandler: () => {} });
  try {
    const worker = await inTime(starting);
    const { data } = await inTime(worker.recognize(even, { rotateAuto: true }, { blocks: true }));
    const place = turnedBack(size, data.rotateRadians ?? 0);
    return (data.blocks ?? []).flatMap((block) => block.paragraphs.flatMap((p) => p.lines.map((line) => line.words.map(place))));
  } finally {
    void starting.then((worker) => worker.terminate()).catch(() => {});
  }
};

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

async function inTime<T>(work: Promise<T>): Promise<T> {
  let clock: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, refuse) => {
    clock = setTimeout(() => refuse(new Error("It took too long.")), PATIENCE_MS);
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(clock);
  }
}
