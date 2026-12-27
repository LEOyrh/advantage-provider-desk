// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { renderMermaidSVG } from "beautiful-mermaid";
import { describe, expect, it } from "vitest";
import pkg from "../package.json";
import { openEmbedded, migrate } from "@/db/client";
import { listDeployments, recordDeployment } from "@/db/deployments";
import { SMALL_STEP, drawDiagram, readDrawing, tidyLines, trouble } from "@/docs/diagram";
import { DOC_PAGES, REPOSITORY, docHref } from "@/docs/nav";
import { rank } from "@/docs/rank";
import { headingsOf, readDoc, searchIndex, siteLink } from "@/docs/read";
import { REQUIREMENTS } from "@/domain/policy";
import { COMMANDS } from "./support/commands";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8").replace(/\r\n/g, "\n");
const filesIn = (folder: string, ending: RegExp) =>
  readdirSync(path.join(ROOT, folder), { recursive: true, encoding: "utf8" })
    .map((file) => `${folder}/${file.replaceAll("\\", "/")}`)
    .filter((file) => ending.test(file));

const written = DOC_PAGES.filter((page) => !page.live).map((page) => ({ ...page, source: readDoc(page.path) }));
const withoutCode = (source: string) => source.replace(/^```[\s\S]*?^```/gm, "").replace(/`[^`\n]*`/g, "");

describe("the pages", () => {
  it("are all in the menu, and the menu has no page that is not there", () => {
    const files = filesIn("docs", /\.md$/).map((file) => file.slice("docs/".length, -".md".length));
    expect(written.map((page) => page.path).sort()).toEqual(files.sort());
  });

  it.each(written)("$path starts with its title and never skips a level", ({ source, title }) => {
    const levels = headingsOf(source).map((h) => h.level);
    expect(headingsOf(source)[0]).toMatchObject({ level: 1, text: title, line: 1 });
    expect(levels.filter((level) => level === 1)).toHaveLength(1);
    levels.forEach((level, i) => expect(level - (levels[i - 1] ?? 0), `heading ${i + 1}`).toBeLessThanOrEqual(1));
  });

  it.each(written)("$path has only links that lead somewhere", ({ path: page, source }) => {
    const wrong = [...withoutCode(source).matchAll(/\]\(([^)\s]+)\)/g)].map(([, href]) => href).filter((href) => {
      const link = siteLink(page, href);
      if (link.startsWith(`${REPOSITORY}/blob/main/`)) return !existsSync(path.join(ROOT, link.slice(`${REPOSITORY}/blob/main/`.length)));
      if (link.startsWith("http")) return false;
      const [to, id] = link.startsWith("#") ? [docHref(page), link.slice(1)] : link.split("#");
      const target = DOC_PAGES.find((p) => docHref(p.path) === to);
      return !target || (id !== undefined && !headingsOf(readDoc(target.path)).some((h) => h.id === id));
    });
    expect(wrong).toEqual([]);
  });

  const diagrams = written.flatMap(({ path: page, source }) => [...source.matchAll(/^```mermaid\n([\s\S]*?)^```/gm)].map(([, text]) => ({ page, text })));

  it("have diagrams that can be drawn, each with a sentence for people who cannot see it", () => {
    expect(diagrams.length).toBeGreaterThan(10);
    for (const { page, text } of diagrams) {
      expect(text, page).toMatch(/^%% \w.{40,}\n/);
      expect(drawDiagram(text), page).toMatch(/^<svg[\s\S]*<text/);
    }
  });

  it("have diagrams that show the name of every box", () => {
    for (const { page, text } of diagrams.filter((one) => /^flowchart/m.test(one.text))) {
      const drawn = [...drawDiagram(text).matchAll(/<g class="node"[^>]* data-label="([^"]*)"/g)].map(([, label]) => label.replaceAll("&#39;", "'").replaceAll("&amp;", "&").replace(/\s+/g, " "));
      const names = [...text.matchAll(/(?:^|\s)\w+(?:\[\(|\[|\{|\()([^\])}]+?)(?:\)\]|\]|\}|\))/gm)].map(([, name]) => name.replace(/<br\/>/g, " "));
      expect(names.length, page).toBeGreaterThan(1);
      expect(names.filter((name) => !drawn.includes(name)), page).toEqual([]);
    }
  });

  it("have flowcharts that start with their first step", () => {
    for (const { page, text } of diagrams.filter((one) => /^flowchart/m.test(one.text))) {
      const [, direction, first] = /^flowchart (\w+)\n(?:\s*subgraph .*\n)?\s*(\w+)/m.exec(text)!;
      const axis = direction === "LR" ? 0 : 1;
      const { nodes } = readDrawing(drawDiagram(text));
      const start = nodes.find((node) => node.id === first)!;
      expect(nodes.every((node) => Number.isFinite(node.from[axis])), page).toBe(true);
      expect(nodes.filter((node) => node.from[axis] < start.from[axis] - 1).map((node) => node.id), `${page}: drawn before ${first}`).toEqual([]);
    }
  });

  it.each(diagrams.map((one, i) => ({ ...one, i })))("$page has a diagram ($i) without stray lines", ({ text }) => {
    const drawn = renderMermaidSVG(text.replace(/^%%.*\n/, ""), { padding: 8 });
    const before = readDrawing(drawn);
    const after = readDrawing(drawDiagram(text));
    expect([after.lines.length, after.labels.length], "the lines and labels that were read").toEqual(['class="edge"', 'class="edge-label"'].map((name) => drawn.split(name).length - 1));
    if (!/^(flowchart|stateDiagram)/m.test(text)) {
      expect(tidyLines(drawn), "a drawing without such lines").toBe(drawn);
      return;
    }
    expect(after.lines.length).toBeGreaterThan(0);
    expect(after.lines.map((line) => line.of)).toEqual(before.lines.map((line) => line.of));
    expect(trouble(after)).toBeLessThanOrEqual(trouble(before));
    const covered = after.labels.filter((label, i) => after.labels.slice(i + 1).some((other) => [0, 1].every((axis) => label.from[axis] < other.to[axis] - 1 && other.from[axis] < label.to[axis] - 1)));
    expect(covered.map((label) => label.of), "labels that overlap").toEqual([]);
    for (const { of, ends, points } of after.lines) {
      const legs = points.slice(1).map((point, i) => [point[0] - points[i][0], point[1] - points[i][1]]);
      expect(legs.every(([x, y]) => (Math.abs(x) < 0.01) !== (Math.abs(y) < 0.01)), `${of} has a slanted or empty piece`).toBe(true);
      expect(legs.slice(1).every(([x], i) => (Math.abs(x) < 0.01) !== (Math.abs(legs[i][0]) < 0.01)), `${of} goes on or back in the same direction`).toBe(true);
      const along = after.nodes.filter((node) => points.slice(1).some((point, i) => Math.abs(point[1] - points[i][1]) < 0.01 && Math.abs(point[1] - node.from[1]) < 1
        && Math.min(point[0], points[i][0]) < node.to[0] - 1 && Math.max(point[0], points[i][0]) > node.from[0] + 1));
      expect(along.map((node) => node.id), `${of} runs along the top of a box`).toEqual([]);
      const behind = after.nodes.filter((node) => !ends.includes(node.id) && points.slice(1).some((point, i) => [0, 1].every((axis) =>
        Math.min(point[axis], points[i][axis]) < node.to[axis] - 1 && Math.max(point[axis], points[i][axis]) > node.from[axis] + 1)));
      expect(behind.map((node) => node.id), `${of} runs behind a box`).toEqual([]);
      expect(ends.every((id) => after.nodes.some((node) => node.id === id && [points[0], points.at(-1)!].some((end) =>
        [0, 1].every((axis) => end[axis] >= node.from[axis] - 3 && end[axis] <= node.to[axis] + 3)))), `${of} does not reach its box`).toBe(true);
      const label = after.labels.find((one) => one.of === of);
      if (label) expect(points.slice(1).some((point, i) => [0, 1].every((axis) => {
        const middle = (label.from[axis] + label.to[axis]) / 2;
        return middle >= Math.min(point[axis], points[i][axis]) - 1.5 && middle <= Math.max(point[axis], points[i][axis]) + 1.5;
      })), `${of} has its label next to the line`).toBe(true);
    }
  });

  it("have a straight line where the library drew a small step", () => {
    const { text } = diagrams.find(({ text }) => text.includes("B1[Request what is missing"))!;
    const pointsOf = (svg: string) => readDrawing(svg).lines.find((line) => line.of === "B1|B|")!.points;
    const steps = pointsOf(renderMermaidSVG(text.replace(/^%%.*\n/, ""), { padding: 8 }));
    expect(steps.length).toBeGreaterThan(2);
    expect(Math.abs(steps[0][0] - steps.at(-1)![0])).toBeLessThan(SMALL_STEP);
    expect(pointsOf(drawDiagram(text))).toHaveLength(2);
  });

  const line = (points: string) => `<polyline class="edge" data-from="A" data-to="B" points="${points}"/>`;

  it("have no loose piece of line, however long it is", () => {
    expect(tidyLines(line("0,0 0,60 0,20 80,20 80,90"))).toBe(line("0,0 0,20 80,20 80,90"));
  });

  it("leave a drawing as it is when the library could not place it", () => {
    const drawn = line("0,0 0,60 0,20 80,20 80,90") + line("0,0 Infinity,40");
    expect(tidyLines(drawn)).toBe(drawn);
  });
});

describe("what the pages have to mention", () => {
  const page = (name: string) => written.find((p) => p.path === name)!.source;

  it("is every command, by name", () => {
    const headings = headingsOf(page("reference/commands")).filter((h) => h.level === 3).map((h) => h.text);
    expect(headings.sort()).toEqual(COMMANDS);
  });

  it("is every table", () => {
    const tables = filesIn("db/migrations", /\.sql$/).flatMap((file) => [...read(file).matchAll(/^create table (\w+)/gm)].map(([, name]) => name));
    expect(tables.length).toBeGreaterThan(15);
    expect(tables.filter((name) => !new RegExp(`\\b${name}\\b`).test(page("architecture/data-model")))).toEqual([]);
  });

  it("is every npm script and every setting", () => {
    const scripts = Object.keys(pkg.scripts).filter((name) => !["build", "start"].includes(name));
    expect(scripts.filter((name) => !new RegExp(`npm (run )?${name}\\b`).test(page("setup")))).toEqual([]);

    const code = [...filesIn("src", /\.tsx?$/), ...filesIn("scripts", /\.ts$/)].map(read).join("\n");
    const settings = new Set([...code.matchAll(/process\.env\.([A-Z_]+)/g)].map(([, name]) => name).filter((name) => name !== "NODE_ENV" && !name.startsWith("VERCEL")));
    expect(settings.size).toBeGreaterThan(0);
    expect([...settings].filter((name) => !page("setup").includes(name))).toEqual([]);
  });

  it("is the right number of requirements", () => expect(page("architecture/rules-engine")).toContain(`Each of the ${REQUIREMENTS.length} requirements`));

  it("is a real safeguard on every row of the proof page", () => {
    const proof = page("reference/proof").split("\n## Not done yet")[0];
    const rows = proof.split("\n").filter((line) => /^\| (?!Rule |-)/.test(line) && !line.startsWith("|---"));
    const lists = filesIn("scripts/safeguards", /\.ts$/).map(read).join("\n");
    const broken = new Set([...lists.matchAll(/\["([^"]+)", /g)].map(([, name]) => name));
    expect(rows.length).toBeGreaterThan(30);
    for (const row of rows) {
      const named = [...row.split("|").at(-2)!.matchAll(/`([^`]+)`/g)].map(([, name]) => name);
      expect(named.length, row).toBeGreaterThan(0);
      expect(named.filter((name) => !broken.has(name)), row).toEqual([]);
    }
  });

  it("is the version being released, at the top of the changelog", () => {
    expect(headingsOf(page("changelog")).find((h) => h.level === 2)!.text).toBe(pkg.version);
  });
});

describe("search", () => {
  const sections = searchIndex();

  it("covers every section of every page", () => {
    const expected = written.reduce((sum, { source }) => sum + headingsOf(source).length, 0) + DOC_PAGES.filter((p) => p.live).length;
    expect(sections).toHaveLength(expected);
  });

  it("puts a title before a mention, and wants every word", () => {
    expect(rank(sections, "fingerprint")[0].heading).toBe("Fingerprints");
    expect(rank(sections, "changelog")[0].href).toBe("/docs/changelog");
    expect(rank(sections, "fingerprint zebra")).toEqual([]);
    expect(rank(sections, "  ")).toEqual([]);
  });
});

describe("the license", () => {
  const LINE = "Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.";

  it("is in the repository and the package", () => {
    expect(read("LICENSE")).toContain("Copyright (c) 2026 Leo Yong. All rights reserved.");
    expect(pkg.license).toBe("UNLICENSED");
  });

  it("is named at the top of every source file", () => {
    const tracked = execFileSync("git", ["ls-files", "-co", "--exclude-standard"], { cwd: ROOT, encoding: "utf8" }).split("\n");
    const listed = tracked.length > 1 ? tracked : [...filesIn("src", /./), ...filesIn("scripts", /./), ...filesIn("tests", /./), ...filesIn("db", /./)];
    const sources = listed.filter((file) => /\.(tsx?|mts|mjs|css|sql)$/.test(file) && existsSync(path.join(ROOT, file)));
    expect(sources.length).toBeGreaterThan(50);
    expect(sources.filter((file) => !read(file).split("\n", 1)[0].includes(LINE))).toEqual([]);
  });
});

describe("the deployment history", () => {
  it("has one row for each deployment, newest first, and none can be changed", async () => {
    const db = await openEmbedded();
    await migrate(db);
    const first = { id: "dpl_1", version: "0.3.0", commit: "abc1234def", message: "Docs\n\nMore words" };
    await recordDeployment(db, first);
    await recordDeployment(db, first);
    await db.query("select pg_sleep(0.01)");
    await recordDeployment(db, { id: "dpl_2", version: "0.3.1", commit: null, message: null });

    const list = await listDeployments(db);
    expect(list.map((d) => d.id)).toEqual(["dpl_2", "dpl_1"]);
    expect(list[1]).toMatchObject(first);
    expect(Date.parse(list[1].deployedAt)).not.toBeNaN();

    await expect(db.query("update credentialing.deployment set version = '9' where id = 'dpl_1'")).rejects.toThrow("cannot be changed or removed");
    await expect(db.query("delete from credentialing.deployment")).rejects.toThrow("cannot be changed or removed");
  });
});
