// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { spawn } from "node:child_process";
import { SAMPLE_DOCTORS, SAMPLE_ORGANIZATIONS } from "../src/domain/application";
import { openBrowser, wait, type Browser } from "./browser";

/**
 * Uses the finished site the way people do, in a real browser, on a screen and on a phone. The other tests ask whether
 * the rules are right. This one asks whether somebody can get there: every page opens, nothing sticks out at the side,
 * the browser has nothing to complain about, and the long ways can be walked to their end.
 *
 *   npm run walk                          starts the built site itself
 *   npm run walk -- http://localhost:3000 uses one that is running
 */

const PORT = 3210;
const SIZES = [
  { name: "screen", width: 1360 },
  { name: "phone", width: 390 },
];

const STAFF_PAGES = ["/queue", "/problems", "/scans", "/network", "/network/calloway", "/network/cottonwood", "/network/cottonwood/roster", "/monitoring", "/feed", "/rules", "/log", "/alerts", "/notices", "/cases/fenwick", "/cases/persimmon"];
const OPEN_PAGES = ["/", "/docs", "/docs/coverage", "/docs/architecture/feed", "/docs/reference/proof", "/sign-in", "/sign-up", "/apply"];

interface Walk {
  b: Browser;
  base: string;
}

const fits = async ({ b }: Walk) => {
  const over = await b.run<number>("document.documentElement.scrollWidth - document.documentElement.clientWidth");
  if (over > 0) throw new Error(`${await b.run("location.pathname")} is ${over} pixels wider than the screen.`);
};

const actAs = async ({ b }: Walk, name: string) => {
  await b.click("Acting as", "summary");
  await b.click(name, "header button");
  await b.until(`[...document.querySelectorAll("header summary")].some((s) => s.innerText.includes(${JSON.stringify(name)}))`, `${name} at the top`);
};

/** Reads, settles and signs for every line that waits for a coordinator, until none does. */
async function finish(walk: Walk, file: string, lines: number) {
  const { b, base } = walk;
  for (let i = 0; i < lines; i++) {
    await b.go(`${base}/cases/${file}`);
    await b.until("!!document.querySelector('#ways-out, #decision')", "the file");
    // A way out that is not the first one to try is folded up. A person opens it, and so does this.
    const button = await b.run<string | null>(`(() => {
      const button = [...document.querySelectorAll("main button")].find((e) => ["Settle and sign", "Mark as reviewed"].includes(e.textContent.trim()));
      const form = button?.closest("form");
      if (!form) return null;
      for (let fold = form.closest("details"); fold; fold = fold.parentElement.closest("details")) fold.open = true;
      form.dataset.now = "yes";
      return button.textContent.trim();
    })()`);
    if (!button) return;
    if (await b.run<boolean>(`[...document.querySelectorAll("main button")].some((e) => e.innerText === "Open the result")`)) {
      await b.click("Open the result", "main button");
      await b.until(`![...document.querySelectorAll("main button")].some((e) => /^Open/.test(e.innerText))`, "what the Data Bank says");
    }
    if (button === "Settle and sign") {
      await b.run(`(document.querySelector("[data-now] input[value=for_committee]") ?? document.querySelector("[data-now] input[name=outcome]")).click()`);
      await b.type("reason", "Read both papers, and the committee should weigh this.", "[data-now]");
    }
    const before = await b.run<string>("document.querySelector('main').innerText");
    await b.click(button, "[data-now] button");
    await b.until(`document.querySelector("main").innerText !== ${JSON.stringify(before)} && ![...document.querySelectorAll("main button")].some((e) => e.innerText === "Signing")`, `something to change after “${button}”`);
    await wait(300);
  }
  throw new Error(`${file} still has something open after ${lines} steps.`);
}

/** From the start page to the signature, with the made-up answers. */
async function sign(walk: Walk, madeUp: string, signer: string) {
  const { b, base } = walk;
  await b.go(`${base}/apply`);
  await b.click("Look around without an account");
  await b.click(madeUp);
  await b.sees("Check your answers");
  await fits(walk);
  await b.click("Everything is right");
  await b.sees("Type your full name to sign");
  await b.type("typedName", signer);
  await b.run(`document.querySelector("main [name=agreed]").click()`);
  await fits(walk);
  await b.click("Sign and send");
  await b.sees("Your application is in");
  await fits(walk);
}

/** Sends a paper with a mistake and good copies of the rest, then goes over to the plan and asks everyone. */
async function papers(walk: Walk, button: string, coordinator: string) {
  const { b } = walk;
  await b.click(button);
  await b.sees("papers to send");
  await fits(walk);
  const count = () => b.run<number>(`Number.parseInt(document.querySelector("#papers")?.innerText ?? "0", 10) || document.querySelectorAll("#papers").length`);
  const all = await count();
  await b.click("Send one with a mistake");
  await b.until(`!document.querySelector("#papers")?.innerText.startsWith("${all} ")`, "one paper less", 60);
  await b.click("Send good copies of all");
  await b.until(`!document.querySelector("#papers")`, "an empty list", 90);
  await b.sees("Nothing to do right now");
  const file = await b.run<string>("location.href");
  await actAs(walk, coordinator);
  await b.go(file);
  await b.click("Ask all");
  await b.until(`![...document.querySelectorAll("main button")].some((e) => /^(Ask all|Asking)/.test(e.innerText))`, "every answer", 60);
  await fits(walk);
}

const WALKS: Record<string, (walk: Walk) => Promise<void>> = {
  async "every page"(walk) {
    const { b, base } = walk;
    for (const page of OPEN_PAGES) {
      await b.go(base + page);
      await fits(walk);
    }
    await b.go(base);
    await b.click("Open the demo");
    await b.until("location.pathname === '/queue'", "the work queue", 60);
    for (const page of STAFF_PAGES) {
      await b.go(base + page);
      await b.until("!!document.querySelector('main h1')", `a title on ${page}`);
      await fits(walk);
    }
  },

  async "a doctor applies and sends papers"(walk) {
    await sign(walk, "Use a made-up doctor", SAMPLE_DOCTORS[0].name);
    await papers(walk, "Send your papers", "Nora Pell");
  },

  async "a hospital applies and sends papers"(walk) {
    await sign(walk, "Use a made-up hospital", SAMPLE_ORGANIZATIONS[0].officer!);
    await papers(walk, "Send its papers", "Ike Sandoval");
  },

  async "a no, and applying again"(walk) {
    const { b, base } = walk;
    await b.go(base);
    await b.click("Open the demo");
    await b.until("location.pathname === '/queue'", "the work queue", 60);
    await finish(walk, "kessler", 12);
    await actAs(walk, "Dr. Marcus Osei");
    await b.go(`${base}/cases/kessler`);
    await b.run(`document.querySelector("#decision [name=outcome][value=declined]").click()`);
    await b.type("votesFor", "1");
    await b.type("votesAgainst", "4");
    await b.type("grounds", "conduct");
    await b.type("fairnessReviewer", "lund");
    await b.type("reason", "The answer about discipline was wrong, and the committee does not accept the explanation.");
    await b.run(`document.querySelector("#decision [name=noConflicts]").click()`);
    await b.click("Sign as", "#decision button");
    await b.sees("Declined");
    await fits(walk);
    await actAs(walk, "Dr. Renata Kessler-Boyd");
    await b.sees("Your application was declined");
    await b.type("changed", "I should have named the reprimand. The course is done, and the certificate is on its way.");
    await b.type("typedName", "Renata Kessler-Boyd");
    await b.run(`document.querySelector("main [name=agreed]").click()`);
    await fits(walk);
    await b.click("Sign and send");
    await b.until("location.pathname.startsWith('/cases/') && location.pathname !== '/cases/kessler'", "the new application");
    await b.sees("received");
    await fits(walk);
    await actAs(walk, "Nora Pell");
    await b.click("Renata Kessler-Boyd", "main a");
    await b.sees("Also about them");
    await fits(walk);
  },
};

/** Waits for the page after a click that opens another one. */
const lands = ({ b }: Walk, file: string) => b.until(`location.pathname.startsWith(${JSON.stringify(file)})`, file);

WALKS["a full review, from the monthly check to three more years"] = async (walk) => {
  const { b, base } = walk;
  await b.go(base);
  await b.click("Open the demo");
  await b.until("location.pathname === '/queue'", "the work queue", 60);
  await b.go(`${base}/monitoring`);
  await b.click("Run it now");
  await b.sees("Opened the full reviews of", 60);
  await fits(walk);
  await actAs(walk, "Grace Lindqvist");
  await lands(walk, "/cases/lindqvist-review-");
  const file = await b.run<string>("location.pathname.split('/').at(-1)");
  const choose = (name: string, value: string) => b.run(`document.querySelector('main [name="${name}"][value="${value}"]').click()`);
  await choose("stillRight", "no");
  await b.type("changed", "I see patients in Okmulgee on Fridays too since May 2026.");
  for (const question of ["boardCertified", "controlledDrugs"]) await choose(question, "yes");
  for (const question of ["discipline", "privileges", "felony", "limits"]) await choose(question, "no");
  await b.type("typedName", "Grace Lindqvist");
  await b.run(`document.querySelector("main [name=agreed]").click()`);
  // One question is still open. The button takes them there and sends nothing.
  await b.click("Sign and send");
  await b.until("document.activeElement?.name === 'drugs'", "the question that is still open");
  await fits(walk);
  await choose("drugs", "no");
  await b.sees("Everything is answered.");
  await b.click("Sign and send");
  await b.sees("papers to send");
  await fits(walk);
  await b.click("Send good copies of all");
  await b.until(`!document.querySelector("#papers")`, "an empty list", 90);
  await actAs(walk, "Nora Pell");
  await b.go(`${base}/cases/${file}`);
  await b.click("Ask all");
  await b.until(`![...document.querySelectorAll("main button")].some((e) => /^(Ask all|Asking)/.test(e.innerText))`, "every answer", 60);
  await finish(walk, file, 16);
  await actAs(walk, "Dr. Marcus Osei");
  await b.go(`${base}/cases/${file}`);
  await b.run(`document.querySelector("#decision [name=outcome][value=approved]").click()`);
  await b.type("votesFor", "5");
  await b.type("votesAgainst", "0");
  await b.type("reason", "The second place is noted, and everything on the file is in order again.");
  await b.run(`document.querySelector("#decision [name=noConflicts]").click()`);
  await b.click("Sign as", "#decision button");
  await b.sees("Approved");
  await fits(walk);
  await actAs(walk, "Grace Lindqvist");
  await b.sees("Your full review is done");
  await fits(walk);
};

async function startSite(): Promise<{ base: string; stop: () => void }> {
  const base = `http://localhost:${PORT}`;
  const site = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { env: { ...process.env, SITE_URL: base }, stdio: ["ignore", "ignore", "inherit"] });
  for (let i = 0; i < 100; i++) {
    if (await fetch(base).then((answer) => answer.ok, () => false)) return { base, stop: () => site.kill() };
    await wait(300);
  }
  site.kill();
  throw new Error("The site did not start. Build it first.");
}

async function main() {
  const given = process.argv[2];
  const { base, stop } = given ? { base: given, stop: () => {} } : await startSite();
  let failed = 0;
  try {
    for (const { name: size, width } of SIZES) {
      for (const [name, walk] of Object.entries(WALKS)) {
        const b = await openBrowser(width);
        const began = Date.now();
        const problems: string[] = [];
        try {
          await walk({ b, base });
        } catch (error) {
          problems.push(error instanceof Error ? error.message : String(error));
        }
        problems.push(...b.errors.map((error) => `The browser says: ${error.slice(0, 500)}`));
        b.close();
        console.log(`${problems.length ? "FAILED" : "fine  "}  ${size}  ${name}  ${((Date.now() - began) / 1000).toFixed(0)} s`);
        for (const problem of problems) console.log(`        ${problem}`);
        failed += problems.length ? 1 : 0;
      }
    }
  } finally {
    stop();
  }
  if (failed) throw new Error(`${failed} of ${SIZES.length * Object.keys(WALKS).length} walks did not get to the end.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
