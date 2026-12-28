// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { globSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { connectedTo } from "@/motion/diagram-view";
import { curves, type Place } from "@/motion/path";
import { playInView } from "@/motion/play";

const css = readFileSync("src/app/globals.css", "utf8");
/** Every line of the pages and components that has class names. */
const classes = globSync("src/**/*.tsx").flatMap((file) => readFileSync(file, "utf8").split("\n")).filter((line) => /className=|^\s*[?:"`].*\b(bg|text|top)-/.test(line));
/** One rule of the style sheet, up to the bracket that has the same indentation as its first line. */
const block = (start: string) => {
  const from = css.indexOf(`\n${start} {`);
  if (from < 0) throw new Error(`The style sheet has no rule for ${start}.`);
  return css.slice(from, css.indexOf(`\n${/^ */.exec(start)![0]}}`, from));
};

type Color = [red: number, green: number, blue: number, alpha: number];
const parse = (value: string): Color => {
  const hex = /^#(..)(..)(..)$/.exec(value);
  if (hex) return [parseInt(hex[1], 16), parseInt(hex[2], 16), parseInt(hex[3], 16), 1];
  const [red, green, blue, alpha] = value.match(/[\d.]+/g)!.map(Number);
  return [red, green, blue, alpha ?? 1];
};
/** What a color looks like on top of another one. */
const over = (top: Color, below: Color): Color => [0, 1, 2].map((i) => top[i] * top[3] + below[i] * (1 - top[3])).concat(1) as Color;
const light = (color: Color) => {
  const [red, green, blue] = color.slice(0, 3).map((part) => (part / 255 <= 0.04045 ? part / 255 / 12.92 : ((part / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};
/** The contrast ratio of WCAG 2.2, from 1 to 21. Normal text needs at least 4.5. */
const contrast = (a: Color, b: Color) => {
  const [dark, bright] = [light(a), light(b)].sort((x, y) => x - y);
  return (bright + 0.05) / (dark + 0.05);
};
const colors = (start: string) => Object.fromEntries([...block(start).matchAll(/--color-(\w+): ([^;]+);/g)].map(([, name, value]) => [name, parse(value)]));
const WORDS = ["ink", "soft", "link", "pencil", "stamp", "pen", "flag", "wait"];

describe("the colors", () => {
  const day = colors("@theme");
  const night = colors(".night");

  it.each(WORDS)("makes %s easy to read on every light surface", (word) => {
    for (const surface of ["paper", "ground", "marker"]) expect(contrast(day[word], day[surface]), surface).toBeGreaterThanOrEqual(4.5);
  });

  it.each(WORDS)("makes %s easy to read on every dark surface", (word) => {
    const glass = Object.entries(block("  .glass").match(/rgb\(255 255 255[^)]+\)/g)!.map(parse));
    expect(glass).toHaveLength(3);
    for (const [name, surface] of [...glass, ["paper", night.paper], ["ground", night.ground], ["marker", night.marker]] as [string, Color][]) {
      expect(contrast(night[word], over(surface, day.night)), name).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("keeps the words of the top bar and the home page easy to read where the glow behind them is strongest", () => {
    const glows = ["  .hero", "  .bar::before"].flatMap((rule) => block(rule).match(/rgb\([^)]+\)(?=, transparent)/g)!).map((glow) => over(parse(glow), day.night));
    expect(glows).toHaveLength(4);
    for (const glow of glows) {
      for (const word of ["ink", "soft", "link"]) expect(contrast(night[word], glow), word).toBeGreaterThanOrEqual(4.5);
      expect(contrast(night.ink, over(night.paper, glow)), "a button").toBeGreaterThanOrEqual(4.5);
    }
  });

  it("writes in the dark color on bright teal, because white is hard to read there", () => {
    expect(contrast(day.ink, day.teal)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(day.paper, day.teal)).toBeLessThan(4.5);
    expect(css).not.toMatch(/background: var\(--color-teal\);\s+color: (#ffffff|var\(--color-paper\))/);
    expect(classes.filter((names) => /\bbg-teal\b/.test(names) && /\btext-(white|paper)\b/.test(names))).toEqual([]);
  });

  it("gives both kinds of surface the same names", () => {
    expect(Object.keys(day).filter((name) => !(name in night))).toEqual(["teal", "night"]);
    expect(Object.keys(night).filter((name) => !(name in day))).toEqual([]);
  });
});

describe("the bar at the top", () => {
  it("does not cover what stays in view below it", () => {
    const staying = classes.filter((names) => /\bsticky\b/.test(names));
    expect(staying).toHaveLength(5);
    for (const names of staying) expect(names).toMatch(/\btop-(\[calc\(var\(--bar\)\+1rem\)\]|20\b)/);
  });
});

describe("the line that connects the steps", () => {
  const at = (left: number, top: number): Place => ({ left, top, right: left + 40, bottom: top + 20 });

  it("goes from the side of one step to the side of the next", () => {
    expect(curves([at(0, 0), at(100, 0), at(200, 40)])).toEqual([
      { to: 1, path: "M 48 10 C 70 10, 70 10, 92 10" },
      { to: 2, path: "M 148 10 C 170 10, 170 50, 192 50" },
    ]);
  });

  it("is left out between steps below each other, where it would cross the text", () => {
    expect(curves([at(0, 0), at(0, 100), at(100, 100)])).toEqual([{ to: 2, path: "M 48 110 C 70 110, 70 110, 92 110" }]);
    expect(curves([at(0, 0), at(50, 0)])).toEqual([]);
  });
});

describe("a diagram", () => {
  const lines = [
    { from: "a", to: "b" },
    { from: "b", to: "c" },
    { from: "c", to: "d" },
  ];

  it("highlights a box together with the boxes it is connected to, in both directions", () => {
    expect([...connectedTo("b", lines)].sort()).toEqual(["a", "b", "c"]);
    expect([...connectedTo("x", lines)]).toEqual(["x"]);
  });
});

describe("motion", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("hides nothing but the light of the scanner for someone who asked for less of it", () => {
    const rules = block("@media (prefers-reduced-motion: reduce)").split("}");
    const hiding = rules.filter((rule) => /display: none|visibility: hidden|opacity: 0/.test(rule));
    expect(hiding.map((rule) => rule.slice(0, rule.lastIndexOf("{")).trim())).toEqual([".scan-light"]);
  });

  /** A page where the element is on the screen right away. */
  const page = (lessMotion: boolean) => {
    let show = async () => {};
    const watching = vi.fn();
    vi.stubGlobal("matchMedia", () => ({ matches: lessMotion }));
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(react: (entries: { isIntersecting: boolean }[]) => Promise<void>) {
          show = () => react([{ isIntersecting: true }]);
        }
        observe = watching;
        disconnect = vi.fn();
      },
    );
    return { watching, show: () => show() };
  };

  it("does not start for someone who asked for less of it", async () => {
    const { watching, show } = page(true);
    const play = vi.fn();
    playInView({} as Element, play);
    await show();
    expect(watching).not.toHaveBeenCalled();
    expect(play).not.toHaveBeenCalled();
  });

  it("plays once the element is on the screen, and puts everything back at the end", async () => {
    const { watching, show } = page(false);
    const putBack = vi.fn();
    const play = vi.fn(() => putBack);
    const stop = playInView({} as Element, play);
    expect(watching).toHaveBeenCalledOnce();
    expect(play).not.toHaveBeenCalled();
    await show();
    expect(play).toHaveBeenCalledOnce();
    expect(putBack).not.toHaveBeenCalled();
    stop();
    expect(putBack).toHaveBeenCalledOnce();
  });

  it("does not start when the page is left while the library loads", async () => {
    const { show } = page(false);
    const play = vi.fn();
    const stop = playInView({} as Element, play);
    const shown = show();
    stop();
    await shown;
    expect(play).not.toHaveBeenCalled();
  });
});
