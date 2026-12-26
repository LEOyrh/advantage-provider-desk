// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/** The installed Chrome, without a window, steered over its debugging port. Just enough for `walk.ts`. */

const PLACES = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"];

export const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

interface Message {
  id?: number;
  method?: string;
  result?: { result?: { value?: unknown }; exceptionDetails?: { text: string; exception?: { description?: string } } };
  error?: { message: string };
  params?: {
    type?: string;
    args?: { value?: unknown; description?: string }[];
    exceptionDetails?: { text: string; exception?: { description?: string } };
    entry?: { level: string; text: string; url?: string };
  };
}

export type Browser = Awaited<ReturnType<typeof openBrowser>>;

export async function openBrowser(width: number, height = 1000) {
  const program = PLACES.find((place) => existsSync(place));
  if (!program) throw new Error("Google Chrome is not installed where this script looks for it.");
  const port = 9300 + Math.floor(Math.random() * 600);
  const profile = mkdtempSync(path.join(tmpdir(), "desk-walk-"));
  const chrome = spawn(program, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--no-first-run", "about:blank"], { stdio: "ignore" });

  let address: string | undefined;
  for (let i = 0; i < 100 && !address; i++) {
    await wait(200);
    const pages = await fetch(`http://127.0.0.1:${port}/json`).then((answer) => answer.json() as Promise<{ type: string; webSocketDebuggerUrl: string }[]>, () => []);
    address = pages.find((page) => page.type === "page")?.webSocketDebuggerUrl;
  }
  if (!address) throw new Error("Chrome did not start.");
  const socket = new WebSocket(address);
  await new Promise((done) => (socket.onopen = done));

  let last = 0;
  const waiting = new Map<number, (message: Message) => void>();
  /** Whatever the page complained about. A good walk leaves this empty. */
  const errors: string[] = [];
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(String(data)) as Message;
    if (message.id) waiting.get(message.id)?.(message);
    const { type, args, exceptionDetails, entry } = message.params ?? {};
    if (message.method === "Runtime.exceptionThrown") errors.push(exceptionDetails?.exception?.description ?? exceptionDetails?.text ?? "an error");
    if (message.method === "Runtime.consoleAPICalled" && (type === "error" || type === "warning")) errors.push((args ?? []).map((a) => a.value ?? a.description).join(" "));
    if (message.method === "Log.entryAdded" && entry?.level === "error") errors.push(`${entry.text} ${entry.url ?? ""}`);
  };
  const send = (method: string, params: object = {}) =>
    new Promise<Message>((done) => {
      waiting.set(++last, done);
      socket.send(JSON.stringify({ id: last, method, params }));
    });

  async function run<T = unknown>(expression: string): Promise<T> {
    const { result, error } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (error || result?.exceptionDetails) throw new Error(result?.exceptionDetails?.exception?.description?.split("\n")[0] ?? error?.message);
    return result?.result?.value as T;
  }

  /** Waits until something is true on the page, and says what the page showed if it never is. */
  async function until(test: string, what: string, seconds = 20) {
    for (let i = 0; i < seconds * 10; i++) {
      // While a page changes there is nothing to ask.
      if (await run(test).catch(() => false)) return;
      await wait(100);
    }
    throw new Error(`Never saw ${what}. ${await run("location.pathname")} shows: ${(await run<string>("document.querySelector('main')?.innerText ?? document.body.innerText")).slice(0, 1500)}`);
  }

  await Promise.all(["Page.enable", "Runtime.enable", "Log.enable"].map((method) => send(method)));
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 600 });

  return {
    errors,
    run,
    until,
    sees: (words: string, seconds?: number) => until(`document.body.innerText.includes(${JSON.stringify(words)})`, `“${words}”`, seconds),
    async go(url: string) {
      await run("window.walkedFrom = true");
      await send("Page.navigate", { url });
      await until("!window.walkedFrom && document.readyState === 'complete'", url);
      await wait(200); // React takes over the page.
    },
    /** Clicks what starts with these words, the way a person finds it. */
    async click(words: string, kinds = "button, a, label, summary") {
      const find = `[...document.querySelectorAll(${JSON.stringify(kinds)})].find((e) => e.innerText.trim().startsWith(${JSON.stringify(words)}) && !e.disabled && e.getClientRects().length > 0)`;
      await until(`!!${find}`, `“${words}” to click on`);
      await run(`${find}.click()`);
    },
    /** Moves the pointer there, without a click. */
    point: (x: number, y: number) => send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }),
    /** Puts a value in a box so that React hears about it. */
    async type(name: string, value: string, inside = "main") {
      const box = `document.querySelector('${inside} [name="${name}"]:not([type=hidden])')`;
      await until(`!!${box}`, `a box called ${name}`);
      await run(`(() => {
        const box = ${box};
        const kind = { SELECT: HTMLSelectElement, TEXTAREA: HTMLTextAreaElement }[box.tagName] ?? HTMLInputElement;
        Object.getOwnPropertyDescriptor(kind.prototype, "value").set.call(box, ${JSON.stringify(value)});
        for (const type of ["input", "change"]) box.dispatchEvent(new Event(type, { bubbles: true }));
      })()`);
    },
    close() {
      socket.close();
      chrome.kill();
    },
  };
}
