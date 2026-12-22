// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { renderMermaidSVG } from "beautiful-mermaid";
import { describe, expect, it } from "vitest";
import pkg from "../package.json";
import { openEmbedded, migrate } from "@/db/client";
import { listDeployments, recordDeployment } from "@/db/deployments";
import { DOC_PAGES, REPOSITORY, docHref } from "@/docs/nav";
import { rank } from "@/docs/rank";
import { headingsOf, readDoc, searchIndex, siteLink } from "@/docs/read";
import { REQUIREMENTS } from "@/domain/policy";
import * as commands from "@/server/commands";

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

  it("have diagrams that can be drawn, each with a sentence for people who cannot see it", () => {
    const diagrams = written.flatMap(({ path: page, source }) => [...source.matchAll(/^```mermaid\n([\s\S]*?)^```/gm)].map(([, text]) => ({ page, text })));
    expect(diagrams.length).toBeGreaterThan(10);
    for (const { page, text } of diagrams) {
      expect(text, page).toMatch(/^%% \w.{40,}\n/);
      expect(renderMermaidSVG(text.replace(/^%%.*\n/, "")), page).toMatch(/^<svg[\s\S]*<text/);
    }
  });
});

describe("what the pages have to mention", () => {
  const page = (name: string) => written.find((p) => p.path === name)!.source;

  it("is every command, by name", () => {
    const names = Object.entries(commands).filter(([name, value]) => typeof value === "function" && !["canRequest", "isWaiting"].includes(name)).map(([name]) => name);
    const headings = headingsOf(page("reference/commands")).filter((h) => h.level === 3).map((h) => h.text);
    expect(headings.sort()).toEqual(names.sort());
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
    const broken = new Set([...read("scripts/break.ts").matchAll(/\["([^"]+)", /g)].map(([, name]) => name));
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
