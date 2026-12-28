// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { spawn } from "node:child_process";
import { SAMPLE_DOCTORS, SAMPLE_ORGANIZATIONS } from "../src/domain/application";
import { STOPS } from "../src/guide/stops";
import { openBrowser, wait, type Browser } from "./browser";
import { startStandIn } from "./stand-in";

/**
 * Uses the finished site the way people do, in a real browser, on a screen and on a phone. The other tests ask whether
 * the rules are right. This one asks whether somebody can get there: every page opens, nothing sticks out at the side,
 * the browser has nothing to complain about, and the long ways can be walked to their end.
 *
 *   npm run walk                          starts the built site itself
 *   npm run walk -- http://localhost:3000 uses one that is running
 *   npm run walk -- http://localhost:3000 hospital   only the walks with that word
 */

const PORT = 3210;
/** Where the stand-in for the AI listens. A site that is running already needs the two settings it prints. */
const AI_PORT = 3211;
const SIZES = [
  { name: "screen", width: 1360 },
  { name: "phone", width: 390 },
];

const STAFF_PAGES = ["/overview", "/queue", "/problems", "/scans", "/network", "/network/calloway", "/network/cottonwood", "/network/cottonwood/roster", "/monitoring", "/feed", "/feed/prc", "/rules", "/log", "/alerts", "/notices", "/cases/fenwick", "/cases/persimmon"];
const OPEN_PAGES = ["/", "/docs", "/docs/coverage", "/docs/architecture/feed", "/docs/architecture/prc", "/docs/reference/proof", "/docs/reference/glossary", "/sign-in", "/sign-up", "/apply"];

interface Walk {
  b: Browser;
  base: string;
}

const fits = async ({ b }: Walk) => {
  const over = await b.run<number>("document.documentElement.scrollWidth - document.documentElement.clientWidth");
  if (over > 0) throw new Error(`${await b.run("location.pathname")} is ${over} pixels wider than the screen.`);
};

const actAs = async ({ b }: Walk, name: string) => {
  await b.click("Viewing as", "summary");
  await b.click(name, "header button");
  await b.until(`[...document.querySelectorAll("header summary")].some((s) => s.innerText.includes(${JSON.stringify(name)}))`, `${name} at the top`);
};

/** The sample files, with a new browser each time. So the welcome is there first, and has to go away when asked. */
const openDemo = async ({ b, base }: Walk) => {
  await b.go(base);
  await b.click("Open the demo");
  await b.until("location.pathname === '/overview'", "the overview", 60);
  await b.click("Skip the tour", ".driver-popover button");
  await b.until("!document.querySelector('.driver-popover, .driver-overlay')", "a page without the welcome");
};

/** Waits for something to be there and clicks on it. */
const press = async ({ b }: Walk, selector: string) => {
  await b.until(`!!document.querySelector(${JSON.stringify(selector)})`, selector);
  await b.run(`document.querySelector(${JSON.stringify(selector)}).click()`);
};
const choose = (walk: Walk, name: string, value: string) => press(walk, `main [name="${name}"][value="${value}"]`);
const agree = (walk: Walk) => press(walk, 'main input[name="agreed"]');

/** The committee chair signs. What the form asks besides the outcome comes with it. A decline takes a second signature. */
async function decide(walk: Walk, file: string, outcome: "approved" | "declined", answers: Record<string, string>) {
  const { b, base } = walk;
  await actAs(walk, "Dr. Marcus Osei");
  await b.go(`${base}/cases/${file}`);
  await press(walk, `#decision [name="outcome"][value="${outcome}"]`);
  for (const [name, value] of Object.entries(answers)) await b.type(name, value);
  await press(walk, '#decision input[name="noConflicts"]');
  await b.click("Sign as", "#decision button");
  if (outcome === "approved") await b.sees("Approved");
  else {
    await b.sees("waiting for the second review");
    await fits(walk);
    await actAs(walk, "Dr. Ingrid Lund");
    await b.go(`${base}/cases/${file}`);
    await press(walk, '#decision input[name="reviewed"]');
    await b.click("Confirm as", "#decision button");
    await b.sees("Reviewed for discrimination and confirmed by");
  }
  await fits(walk);
}

/** Reads, settles and signs for every line that waits for a coordinator, until none does. */
async function finish(walk: Walk, file: string, lines: number) {
  const { b, base } = walk;
  for (let i = 0; i < lines; i++) {
    await b.go(`${base}/cases/${file}`);
    await b.until("!!document.querySelector('#ways-out, #decision')", "the file");
    // A way out that is not the first one to try is folded up. A person opens it, and so does this.
    const button = await b.run<string | null>(`(() => {
      const button = [...document.querySelectorAll("main button")].find((e) => ["Resolve and sign", "Mark as reviewed"].includes(e.textContent.trim()));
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
    if (button === "Resolve and sign") {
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
  await b.click("Everything is correct");
  await b.sees("Type your full name to sign");
  await b.type("typedName", signer);
  await agree(walk);
  await fits(walk);
  await b.click("Sign and send");
  await b.sees("Your application was submitted");
  await fits(walk);
}

/** Sends a paper with a mistake and good copies of the rest, then goes over to the plan and asks everyone. Says which file it is. */
async function papers(walk: Walk, button: string, coordinator: string) {
  const { b } = walk;
  await b.click(button);
  await b.sees("documents to send");
  await fits(walk);
  const count = () => b.run<number>(`Number.parseInt(document.querySelector("#papers")?.innerText ?? "0", 10) || document.querySelectorAll("#papers").length`);
  const all = await count();
  await b.click("Send one with an error");
  await b.until(`!document.querySelector("#papers")?.innerText.startsWith("${all} ")`, "one paper less", 60);
  await b.click("Send good copies of all");
  await b.until(`!document.querySelector("#papers")`, "an empty list", 90);
  await b.sees("No action needed right now");
  const file = await b.run<string>("location.href");
  await actAs(walk, coordinator);
  await b.go(file);
  await b.click("Check all");
  await b.until(`![...document.querySelectorAll("main button")].some((e) => /^(Check all|Checking)/.test(e.innerText))`, "every result", 60);
  await fits(walk);
  return new URL(file).pathname.split("/").at(-1)!;
}

const WALKS: Record<string, (walk: Walk) => Promise<void>> = {
  async "every page"(walk) {
    const { b, base } = walk;
    for (const page of OPEN_PAGES) {
      await b.go(base + page);
      await fits(walk);
    }
    await openDemo(walk);
    for (const page of STAFF_PAGES) {
      await b.go(base + page);
      await b.until("!!document.querySelector('main h1')", `a title on ${page}`);
      await fits(walk);
      // Links that load their page early once sent more than thirty requests whenever a page loaded, and Vercel took a busy visitor for an attack.
      await wait(400);
      const early = await b.run<number>("performance.getEntriesByType('resource').filter((e) => e.name.includes('_rsc=')).length");
      if (early > 0) throw new Error(`${page} asked for ${early} other pages that nobody opened.`);
    }
  },

  async "a doctor applies and sends papers"(walk) {
    await sign(walk, "Use a sample doctor", SAMPLE_DOCTORS[0].name);
    await papers(walk, "Send your documents", "Nora Pell");
  },

  async "a hospital applies and sends papers"(walk) {
    await sign(walk, "Use a sample hospital", SAMPLE_ORGANIZATIONS[0].officer!);
    await papers(walk, "Send its documents", "Ike Sandoval");
  },

  async "a no, and applying again"(walk) {
    const { b } = walk;
    await openDemo(walk);
    await finish(walk, "kessler", 12);
    await decide(walk, "kessler", "declined", { votesFor: "1", votesAgainst: "4", grounds: "conduct", fairnessReviewer: "lund", reason: "The answer about discipline was wrong, and the committee does not accept the explanation." });
    await actAs(walk, "Dr. Renata Kessler-Boyd");
    await b.sees("Your application was declined");
    await choose(walk, "stillRight", "no");
    await b.type("changed", "I have finished the course that the board asked for in the reprimand.");
    await choose(walk, "discipline", "yes");
    await b.type("disciplineNote", "The Oklahoma board reprimanded me over late records. I should have named it the first time.");
    for (const question of ["boardCertified", "controlledDrugs"]) await choose(walk, question, "yes");
    for (const question of ["privileges", "felony", "limits", "drugs"]) await choose(walk, question, "no");
    await b.sees("All questions are answered.");
    await b.type("typedName", "Renata Kessler-Boyd");
    await agree(walk);
    await fits(walk);
    await b.click("Sign and send");
    await b.until("location.pathname.startsWith('/cases/') && location.pathname !== '/cases/kessler'", "the new application");
    await b.sees("received");
    await fits(walk);
    await actAs(walk, "Nora Pell");
    await b.click("Renata Kessler-Boyd", "main a");
    await b.sees("Other files for this provider");
    await fits(walk);
  },

  async "a hospital applies again with a new owner"(walk) {
    const { b, base } = walk;
    await sign(walk, "Use a sample hospital", "Marian Oakes");
    const file = await papers(walk, "Send its documents", "Ike Sandoval");
    await finish(walk, file, 20);
    await decide(walk, file, "declined", { votesFor: "2", votesAgainst: "3", grounds: "standards", fairnessReviewer: "lund", reason: "The committee wants to know first who runs the hospital from May on." });
    await actAs(walk, "Marian Oakes");
    await b.sees("was declined");
    await choose(walk, "stillRight", "no");
    await b.type("changed", "Anders Quist has bought a part of the hospital. The papers were signed on December 1, 2026.");
    await b.type("newOwner1", "Anders Quist");
    await b.type("newShare1", "20");
    await b.type("officer", "Marian Oakes");
    await b.type("officerTitle", "Chief Executive Officer");
    await choose(walk, "agencyAction", "yes");
    await b.type("agencyActionNote", "The State Department of Health fined us $1,500 in March 2024 for late fire drills. We have passed since.");
    await choose(walk, "barred", "no");
    await b.sees("All questions are answered.");
    await b.type("typedName", "Marian Oakes");
    await agree(walk);
    await fits(walk);
    await b.click("Sign and send");
    await b.until(`location.pathname.startsWith("/cases/") && location.pathname !== ${JSON.stringify(`/cases/${file}`)}`, "the new application");
    const next = await b.run<string>("location.pathname.split('/').at(-1)");
    await fits(walk);
    await actAs(walk, "Ike Sandoval");
    await b.go(`${base}/cases/${next}`);
    await b.sees("Anders Quist");
    await b.sees("Other files for this provider");
    await fits(walk);
  },
};

/** Rests the pointer on the first thing on the screen that has an explanation, in the part the tour points at or outside it. False if there is none. */
const explains = async ({ b }: Walk, part: "lit" | "grey") => {
  const spot = `(() => {
    const words = document.querySelector(".driver-popover").getBoundingClientRect();
    const free = (one) => (({ left, right, top, bottom }) => ({ x: (left + right) / 2, y: (top + bottom) / 2 }))(one.getClientRects()[0] ?? new DOMRect(-9, -9));
    const seen = ({ x, y }) => x > 0 && y > 0 && x < innerWidth && y < innerHeight && !(x > words.left - 9 && x < words.right + 9 && y > words.top - 9 && y < words.bottom + 9);
    const isLit = (node) => !!node.closest(".driver-active-element");
    const marked = [...document.querySelectorAll("[data-help]")].filter((one) => one.checkVisibility() && !one.querySelector("[data-help]")).map((one) => ({ lit: isLit(one), says: one.dataset.help, ...free(one) }));
    const terms = [...(CSS.highlights.get("term") ?? [])].filter((one) => one.startContainer.parentElement.checkVisibility() && !one.startContainer.parentElement.closest("[data-help]")).map((one) => ({ lit: isLit(one.startContainer.parentElement), says: "", ...free(one) }));
    return [...terms.slice(0, 1), ...marked, ...terms].find((one) => one.lit === ${part === "lit"} && seen(one)) ?? null;
  })()`;
  for (let i = 0; i < 20; i++) {
    const found = await b.run<{ x: number; y: number; says: string } | null>(spot);
    if (!found) return false;
    // The page can still be on its way to this stop, so the pointer moves again each time.
    await b.point(found.x + (i % 2), found.y);
    await wait(450);
    const shown = await b.run<string | null>("(() => { const help = document.querySelector('#help'), box = help?.getBoundingClientRect(); return box && help.contains(document.elementFromPoint(box.left + 20, box.top + 12)) ? help.innerText : null; })()");
    if (shown?.includes(found.says)) return true;
  }
  throw new Error(`No explanation in the ${part} part at “${await b.run("document.querySelector('.driver-popover-title').innerText")}”.`);
};

WALKS["the tour, to its last stop"] = async (walk) => {
  const { b, base } = walk;
  await b.go(base);
  await b.click("Open the demo");
  await b.until("location.pathname === '/overview'", "the overview", 60);
  await b.click("Take the tour", ".driver-popover button");
  const last = STOPS.length - 1;
  const explained = { lit: 0, grey: 0 };
  for (let i = 1; i <= last; i++) {
    const { title, at } = STOPS[i];
    await b.until(`document.querySelector(".driver-popover-title")?.innerText === ${JSON.stringify(title)}`, `the stop “${title}”`, 60);
    await b.until(`!!document.querySelector('[data-guide="${at}"].driver-active-element')`, `what “${title}” points at`);
    await b.until("(() => { const { top, bottom, left, right } = document.querySelector('.driver-popover').getBoundingClientRect(); return top >= 0 && left >= 0 && bottom <= innerHeight && right <= innerWidth; })()", "all of the text on the screen");
    await fits(walk);
    for (const part of ["lit", "grey"] as const) if (await explains(walk, part)) explained[part]++;
    await b.click(i === last ? "Finish" : "Next", ".driver-popover button");
  }
  if (explained.lit < 3 || explained.grey < 3) throw new Error(`Only ${explained.lit} and ${explained.grey} stops had an explanation to look at.`);
  await b.until("!document.querySelector('.driver-popover, .driver-overlay')", "a page without the tour");
  await b.click("Take the tour", "header button");
  await b.until(`document.querySelector(".driver-popover-title")?.innerText === ${JSON.stringify(STOPS[1].title)}`, "the first stop again", 60);
};

WALKS["leaving the tour"] = async (walk) => {
  const { b, base } = walk;
  const stopIs = (i: number) => b.until(`document.querySelector(".driver-popover-title")?.innerText === ${JSON.stringify(STOPS[i].title)}`, `the stop “${STOPS[i].title}”`, 60);
  const viewingAs = (name: string) => b.until(`location.pathname === '/overview' && [...document.querySelectorAll("header summary")].some((s) => s.innerText.includes(${JSON.stringify(name)}))`, `${name} on the overview`, 60);
  const over = () => b.until("!document.querySelector('.driver-popover, .driver-overlay, [aria-label=\"Tour\"]')", "a page without the tour");
  const close = async () => {
    await press(walk, ".driver-popover-close-btn");
    await b.sees("End tour");
  };
  await openDemo(walk);

  // It ends as the applicant, who has no menu. The medical director took it, so they are the medical director again.
  await actAs(walk, "Dr. Helen Brandt");
  await b.click("Take the tour", "header button");
  const applicant = STOPS.findIndex(({ page }) => page.startsWith("/cases/marsh"));
  for (let i = 1; i < applicant; i++) {
    await stopIs(i);
    await b.click("Next", ".driver-popover button");
  }
  await stopIs(applicant);
  await close();
  await b.click("End tour");
  await viewingAs("Dr. Helen Brandt");
  await over();

  // Somebody who switches by hand in the middle, and takes it again, stays who they chose to be.
  await b.click("Take the tour", "header button");
  await stopIs(1);
  await close();
  await actAs(walk, "Nora Pell");
  await b.click("Take the tour", "header button");
  await stopIs(1);
  await close();
  await b.click("End tour");
  await viewingAs("Nora Pell");
  await over();

  // Another page closes it, and it does not open again by itself.
  await b.click("Take the tour", "header button");
  await stopIs(1);
  await b.click("Rules", "nav a");
  await b.until("location.pathname === '/rules' && !document.querySelector('.driver-popover') && !!document.querySelector('[aria-label=\"Tour\"]')", "the rules, with the tour waiting");
  // It takes a moment to note that they left, because between two of its own stops the page changes as well.
  await b.until("JSON.parse(sessionStorage.getItem('desk-tour')).open === false", "a note that the tour is closed");
  await b.go(`${base}/overview`);
  await wait(1000);
  if (await b.run("!!document.querySelector('.driver-popover')")) throw new Error("The tour opened again by itself.");
  await b.click("Viewing as", "summary");
  await b.click("Reset the demo", "header button");
  await viewingAs("Nora Pell");
  await over();
};

WALKS["a long page, down and back up"] = async (walk) => {
  const { b, base } = walk;
  await openDemo(walk);
  const large = await b.run<boolean>("matchMedia('(min-width: 64rem)').matches");
  const place = (what: string) => b.run<{ top: number; bottom: number }>(`(() => { const { top, bottom } = document.querySelector(${JSON.stringify(what)}).getBoundingClientRect(); return { top, bottom }; })()`);

  // The bar stays on a large screen. On a phone it would take too much room.
  await b.go(`${base}/rules`);
  await b.run("window.scrollTo({ top: 2500, behavior: 'instant' })");
  await b.until("!!document.querySelector('.to-top')", "the button back to the top");
  const bar = await place("header");
  if (large ? bar.top !== 0 : bar.bottom > 0) throw new Error(`The bar is at ${bar.top} after scrolling down.`);
  await press(walk, ".to-top");
  await b.until("window.scrollY === 0 && !document.querySelector('.to-top')", "the top of the page");

  // The last entry of the menu can be reached, also when the menu is longer than the window.
  await b.click("Viewing as", "summary");
  await b.run("[...document.querySelectorAll('header button')].at(-1).scrollIntoView({ block: 'nearest', behavior: 'instant' })");
  await b.until("(() => { const last = [...document.querySelectorAll('header button')].at(-1); const { left, top, bottom } = last.getBoundingClientRect(); return bottom <= innerHeight && document.elementFromPoint(left + 10, (top + bottom) / 2) === last; })()", "the last entry of the menu");

  // A section that a link opens is not under the bar.
  await b.go(`${base}/docs/decisions#5-all-requirements-are-in-one-list-with-their-sources`);
  const heading = "document.getElementById('5-all-requirements-are-in-one-list-with-their-sources').getBoundingClientRect().top";
  await b.until(`${heading} >= (${large} ? document.querySelector('header').offsetHeight : 0) && ${heading} < innerHeight / 2`, "the section below the bar");
};

WALKS["signing an item, which stays open"] = async (walk) => {
  const { b, base } = walk;
  const isOpen = (item: string, words: string) => b.until(`(() => { const panel = document.querySelector("#line-title")?.closest("section"); return panel?.querySelector("h2").innerText.startsWith(${JSON.stringify(item)}) && panel.innerText.includes(${JSON.stringify(words)}); })()`, `“${item}” with “${words}”`);
  const typeIn = (reference: string) =>
    b.run(`(() => {
      const form = document.querySelector("main [name=reference]").form;
      const answers = { name: "Owen Tillery", number: "DO-DEMO-5512", status: "Active", expires: "2027-06-30", reference: ${JSON.stringify(reference)} };
      for (const [name, value] of Object.entries(answers)) form.elements[name].value = value;
      form.requestSubmit();
    })()`);
  await openDemo(walk);

  // Two people check a license by hand. Each switch opens the file without the item in the address.
  await b.click("Issues", "nav a");
  await b.click("Owen Tillery", "main a");
  await isOpen("State license", "How to resolve this");
  await actAs(walk, "Ike Sandoval");
  await isOpen("State license", "How to resolve this");
  await b.click("Try again", "main button");
  await b.sees("and got no response");
  await typeIn("Called the board");
  await b.until("!document.querySelector('main [name=reference]')", "the first signature");
  await isOpen("State license", "");
  await fits(walk);
  await actAs(walk, "Nora Pell");
  await isOpen("State license", "How to resolve this");
  await typeIn("Called the board");
  await b.click("Mark as reviewed", "main button");
  await isOpen("State license", "Reviewed by Nora Pell");
  await fits(walk);

  // The work queue opens a file without an item, and the next item that needs somebody is only a link.
  await b.click("Work queue", "nav a");
  await b.click("Joel Marsh", "main a");
  await isOpen("Signed application", "Mark as reviewed");
  await b.click("Mark as reviewed", "main button");
  await isOpen("Signed application", "Reviewed by Nora Pell");
  await isOpen("Signed application", "Next:");
  await fits(walk);

  // A file that is opened in a new tab or from a bookmark. The review has to be the first click there.
  await b.click("Viewing as", "summary");
  await b.click("Reset the demo", "header button");
  await b.until("location.pathname === '/overview'", "the overview", 60);
  await b.go(`${base}/cases/marsh`);
  await isOpen("Signed application", "Mark as reviewed");
  await b.click("Mark as reviewed", "main button");
  await isOpen("Signed application", "Reviewed by Nora Pell");

  // And the back button there, after another item.
  await b.go(`${base}/cases/tillery`);
  await isOpen("State license", "How to resolve this");
  await b.click("Medicare opt-out", "main a");
  await isOpen("Medicare opt-out", "");
  await b.run("history.back()");
  await isOpen("State license", "How to resolve this");
};

/** Waits for the page after a click that opens another one. */
const lands = ({ b }: Walk, file: string) => b.until(`location.pathname.startsWith(${JSON.stringify(file)})`, file);

WALKS["a full review, from the monthly check to three more years"] = async (walk) => {
  const { b, base } = walk;
  await openDemo(walk);
  await b.go(`${base}/monitoring`);
  await b.click("Run now");
  await b.sees("Opened recredentialing for", 60);
  await fits(walk);
  await actAs(walk, "Grace Lindqvist");
  await lands(walk, "/cases/lindqvist-review-");
  const file = await b.run<string>("location.pathname.split('/').at(-1)");
  await choose(walk, "stillRight", "no");
  await b.type("changed", "I see patients in Okmulgee on Fridays too since May 2026.");
  for (const question of ["boardCertified", "controlledDrugs"]) await choose(walk, question, "yes");
  for (const question of ["discipline", "privileges", "felony", "limits"]) await choose(walk, question, "no");
  await b.type("typedName", "Grace Lindqvist");
  await agree(walk);
  // One question is still open. The button takes them there and sends nothing.
  await b.click("Sign and send");
  await b.until("document.activeElement?.name === 'drugs'", "the question that is still open");
  await fits(walk);
  await choose(walk, "drugs", "no");
  await b.sees("All questions are answered.");
  await b.click("Sign and send");
  await b.sees("documents to send");
  await fits(walk);
  await b.click("Send good copies of all");
  await b.until(`!document.querySelector("#papers")`, "an empty list", 90);
  await actAs(walk, "Nora Pell");
  await b.go(`${base}/cases/${file}`);
  await b.click("Check all");
  await b.until(`![...document.querySelectorAll("main button")].some((e) => /^(Check all|Checking)/.test(e.innerText))`, "every result", 60);
  await finish(walk, file, 16);
  await decide(walk, file, "approved", { votesFor: "5", votesAgainst: "0", reason: "The second place is noted, and everything on the file is in order again." });
  await actAs(walk, "Grace Lindqvist");
  await b.sees("Your recredentialing is complete");
  await fits(walk);
};

async function startSite(ai: Record<string, string>): Promise<{ base: string; stop: () => void }> {
  const base = `http://localhost:${PORT}`;
  // Whatever this terminal knows about a hosted database stays here. The walk makes things up.
  const here = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(DATABASE|POSTGRES|PG)/.test(name))) as NodeJS.ProcessEnv;
  const site = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { env: { ...here, ...ai, SITE_URL: base }, stdio: ["ignore", "ignore", "inherit"] });
  for (let i = 0; i < 100; i++) {
    if (await fetch(base).then((answer) => answer.ok, () => false)) return { base, stop: () => site.kill() };
    await wait(300);
  }
  site.kill();
  throw new Error("The site did not start. Build it first.");
}

async function main() {
  const [, , given, only = ""] = process.argv;
  const walks = Object.entries(WALKS).filter(([name]) => name.includes(only));
  const ai = await startStandIn(AI_PORT);
  if (given) console.log(`Papers are read when the site runs with ${Object.entries(ai.env).map(([name, value]) => `${name}=${value}`).join(" ")}`);
  const { base, stop } = given ? { base: given, stop: () => {} } : await startSite(ai.env);
  let failed = 0;
  try {
    for (const { name: size, width } of SIZES) {
      for (const [name, walk] of walks) {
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
    ai.stop();
  }
  if (failed) throw new Error(`${failed} of ${SIZES.length * walks.length} walks did not get to the end.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
