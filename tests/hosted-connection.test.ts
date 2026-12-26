// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { createServer, type AddressInfo, type Server, type Socket } from "node:net";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ErrorPage from "@/app/error";
import { openHosted, type Db } from "@/db/client";

/**
 * The hosted database is reached over a network, and the server that asks can be paused between two visitors. A
 * connection can die in that time without a word. Here a real Postgres answers over a real socket, and the test decides
 * which sockets fall silent. Only the clock is changed, as in a pause, because timers stand still then too.
 */

let lite: PGlite;
let server: Server;
let url: string;
const open = new Set<Socket>();
const silent = new Set<Socket>();
let latest: Socket;
let connections = 0;

const message = (kind: string, body: Buffer) => {
  const head = Buffer.alloc(5);
  head.write(kind, 0, "latin1");
  head.writeInt32BE(body.length + 4, 1);
  return Buffer.concat([head, body]);
};
const number = (...values: number[]) => {
  const all = Buffer.alloc(4 * values.length);
  values.forEach((value, i) => all.writeInt32BE(value, 4 * i));
  return all;
};
const HELLO = Buffer.concat([message("R", number(0)), message("S", Buffer.from("client_encoding\0UTF8\0")), message("S", Buffer.from("server_version\x0017.0\0")), message("K", number(1, 1)), message("Z", Buffer.from("I"))]);
const CANCEL = 80877102;

/** Just enough of a server: it lets everybody in, and hands every whole message on to the Postgres in this process. */
function answer(socket: Socket) {
  connections++;
  open.add(socket);
  let waiting = Buffer.alloc(0);
  let greeted = false;
  let inside = false;
  let turn = Promise.resolve();
  socket.on("error", () => {});
  socket.on("close", () => open.delete(socket));
  socket.on("data", (data) => {
    if (silent.has(socket)) return;
    waiting = Buffer.concat([waiting, data]);
    if (!greeted) {
      if (waiting.length < 8 || waiting.length < waiting.readInt32BE(0)) return;
      if (waiting.readInt32BE(4) === CANCEL) return void socket.end();
      waiting = waiting.subarray(waiting.readInt32BE(0));
      greeted = true;
      socket.write(HELLO);
    }
    let end = 0;
    while (waiting.length >= end + 5 && waiting.length >= end + 1 + waiting.readInt32BE(end + 1)) end += 1 + waiting.readInt32BE(end + 1);
    if (end === 0) return;
    const whole = new Uint8Array(waiting.subarray(0, end));
    waiting = waiting.subarray(end);
    if (whole[0] === "X".charCodeAt(0)) return void socket.end();
    latest = socket;
    turn = turn.then(async () => {
      if (Buffer.from(whole).includes("begin")) inside = true;
      const said = await lite.execProtocolRaw(whole);
      // All connections share one session here. The last byte says whether a transaction is open, which is only true for whoever began it.
      const [Z, I] = Buffer.from("ZI");
      if (said.at(-6) === Z && said.at(-1) === I) inside = false;
      else if (said.at(-6) === Z && !inside) said[said.length - 1] = I;
      if (!silent.has(socket)) socket.write(said);
    });
  });
}

const fallSilent = (except?: Socket) => open.forEach((socket) => socket !== except && silent.add(socket));
const pause = (minutes: number) => vi.setSystemTime(Date.now() + minutes * 60_000);
const took = async (work: () => Promise<unknown>) => {
  const began = performance.now();
  await work();
  return performance.now() - began;
};

beforeAll(async () => {
  lite = await PGlite.create();
  await lite.exec("create table note (id int primary key, says text not null)");
  server = createServer(answer);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  url = `postgres://desk:none@127.0.0.1:${(server.address() as AddressInfo).port}/desk`;
});

afterEach(() => {
  vi.useRealTimers();
  open.forEach((socket) => socket.destroy());
  silent.clear();
});

afterAll(async () => {
  server.close();
  await lite.close();
});

describe("the connection to the hosted database", () => {
  it("answers, counts changes, and undoes a transaction that fails", async () => {
    const db = await openHosted(url);
    expect((await db.execute("insert into note values ($1, $2)", [1, "first"])).changed).toBe(1);
    await expect(db.transaction(async (tx) => {
      await tx.query("insert into note values ($1, $2)", [2, "second"]);
      throw new Error("no");
    })).rejects.toThrow("no");
    expect(await db.query("select id, says from note order by id")).toEqual([{ id: 1, says: "first" }]);
  });

  it("uses a connection again while people are busy", async () => {
    const db = await openHosted(url);
    vi.useFakeTimers({ toFake: ["Date"] });
    await db.query("select 1");
    const before = connections;
    for (let i = 0; i < 5; i++) {
      pause(1 / 4);
      await db.query("select 1");
    }
    expect(connections).toBe(before);
  });

  it("does not wait for a connection that died while the server was paused", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const db = await openHosted(url);
    await db.query("select 1");
    fallSilent();
    pause(5);
    expect(await took(() => db.query("select 1"))).toBeLessThan(1500);
    fallSilent();
    pause(5);
    expect(await took(() => db.transaction((tx) => tx.query("select 1")))).toBeLessThan(1500);
  });

  /** A transaction that waits in the middle until `finish` is called. */
  async function startTransaction(db: Db) {
    let finish = () => {};
    const told = new Promise<void>((done) => (finish = done));
    let begun = () => {};
    const ready = new Promise<void>((done) => (begun = done));
    const answer = db.transaction(async (tx) => {
      await tx.query("select 1");
      begun();
      await told;
      return tx.query("select 2 as two");
    });
    await ready;
    return { finish, answer, its: latest };
  }

  it("leaves a transaction alone that was running during the pause", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const db = await openHosted(url);
    const { finish, answer } = await startTransaction(db);
    pause(5);
    await db.query("select 1");
    finish();
    expect(await answer).toEqual([{ two: 2 }]);
  });

  it("lets a transaction finish that still gets answers, when somebody else has given up", async () => {
    const db = await openHosted(url, 1);
    await Promise.all(Array.from({ length: 5 }, () => db.query("select 1")));
    const { finish, answer, its } = await startTransaction(db);
    fallSilent(its);
    await expect(db.query("select 1")).rejects.toMatchObject({ code: "QUERY_TIMEOUT" });
    await new Promise((done) => setTimeout(done, 1500));
    finish();
    expect(await answer).toEqual([{ two: 2 }]);
  });

  it("gives up when the database stops answering, and does not try the other dead connections one by one", async () => {
    const db = await openHosted(url, 1);
    const before = connections;
    await Promise.all(Array.from({ length: 5 }, () => db.query("select 1")));
    expect(connections - before).toBeGreaterThan(2);
    fallSilent();
    const waited = await took(() => expect(db.query("select 1")).rejects.toMatchObject({ code: "QUERY_TIMEOUT" }));
    expect(waited).toBeGreaterThan(900);
    expect(waited).toBeLessThan(5000);
    for (let i = 0; i < 5; i++) expect(await took(() => db.query("select 1"))).toBeLessThan(900);
  });
});

it("tells people to check whether their work was saved when a page fails", () => {
  const page = renderToStaticMarkup(createElement(ErrorPage, { retry: () => {} }));
  expect(page).toContain("check whether it was saved before you do it again");
  expect(page).toContain("Load the page again");
});
