// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { createHash } from "node:crypto";
import { expect, vi } from "vitest";
import { migrate, openEmbedded, type Db } from "@/db/client";
import * as accounts from "@/server/accounts";
import { emailMark, type Desk } from "@/server/accounts";
import { createAuth, type Auth } from "@/server/auth";
import { linksIn, type Email } from "@/server/email";

/** Real sign-ups against a real Postgres. The inbox and the list of leaked passwords are stood in for. */

export const SECRET = "only-for-tests-0123456789-0123456789";
export const SITE = "https://desk.example";
export const PASSWORD = "correct horse battery staple";
export const OTHER = "a different long password";
export const LEAKED = "password password password";

export const ok = (result: unknown) => expect(result).toMatchObject({ ok: true });
export const no = (result: unknown, words: string) => expect(result).toMatchObject({ ok: false, error: expect.stringContaining(words) });
export const token = (email: Email) => decodeURIComponent(/#(\S+)/.exec(email.text)![1]);

export async function openSite() {
  const db: Db = await openEmbedded();
  await migrate(db);
  const inbox: Email[] = [];
  const asked: string[] = [];
  const leaks = { answer: "works" as "works" | "down" | "silent" };
  vi.stubGlobal("fetch", async (url: string | URL) => {
    asked.push(String(url));
    if (leaks.answer === "silent") return new Promise(() => {});
    if (leaks.answer === "down") return new Response("down", { status: 503 });
    const hash = createHash("sha1").update(LEAKED).digest("hex").toUpperCase();
    return new Response(String(url).endsWith(hash.slice(0, 5)) ? `${hash.slice(5)}:12` : "0000000000000000000000000000000000A:1");
  });

  const service = { works: true };
  const send = accounts.linkMail(db, SECRET, async (email) => {
    if (!service.works) throw new Error("The email service answered 500");
    inbox.push(email);
  });
  const auth = createAuth(db, linksIn(SITE, send), { secret: SECRET, baseURL: SITE, onPasswordChanged: (account) => accounts.passwordChanged(db, SECRET, account) });

  /** A visitor with a browser of their own. */
  function visitor(address: string | null = `address-${Math.random()}`) {
    const jar = new Map<string, string>();
    const jobs: Promise<unknown>[] = [];
    const desk = (): Desk => ({
      db,
      auth: keeping(auth, jar),
      secret: SECRET,
      addressMark: address,
      headers: new Headers({ cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), "user-agent": "Some Browser 1.0" }),
      later: (work) => void jobs.push(work),
    });
    const settled = async <T>(answer: Promise<T>): Promise<T> => {
      const result = await answer;
      await Promise.all(jobs.splice(0));
      return result;
    };
    return {
      jar,
      desk,
      signUp: (email: string, password = PASSWORD, name = "Dana Whitfield") => settled(accounts.signUp(desk(), { name, email, password })),
      tryOut: () => settled(accounts.tryOut(desk())),
      signIn: (email: string, password = PASSWORD) => settled(accounts.signIn(desk(), { email, password })),
      confirm: (link = token(inbox.at(-1)!), password = PASSWORD) => settled(accounts.confirm(desk(), { token: link, password })),
      askReset: (email: string) => settled(accounts.askReset(desk(), email)),
      reset: (link: string, password: string) => settled(accounts.reset(desk(), { token: link, password })),
      signOut: () => accounts.signOut(desk()),
      who: () => accounts.findAccount(desk()),
      remove: (password = PASSWORD) => accounts.deleteAccount(desk(), password),
      activity: async () => (await accounts.recentActivity(desk(), (await accounts.findAccount(desk()))!)).map((event) => event.what),
    };
  }

  async function member(email: string) {
    const them = visitor();
    ok(await them.signUp(email));
    ok(await them.confirm());
    return them;
  }

  const events = async (email: string) =>
    (await db.query<{ what: string }>("select what from credentialing.account_event where email_mark = $1 order by id", [emailMark(SECRET, email)])).map((e) => e.what);

  /** Old tries and requests, as if they had happened `minutes` ago. A refused one has a refusal that names it. */
  const past = (what: string, { email = null, address = null, minutes, times, refused = false }: { email?: string | null; address?: string | null; minutes: number; times: number; refused?: boolean }) =>
    db.query(
      `with made as (
         insert into credentialing.account_event (at, what, email_mark, address_mark)
         select now() - make_interval(mins => $2::int), $1, $3, $4 from generate_series(1, $5::int) returning id, at, email_mark, address_mark
       )
       insert into credentialing.account_event (at, what, email_mark, address_mark, about)
       select at, 'refused', email_mark, address_mark, id from made where $6::boolean`,
      [what, minutes, email && emailMark(SECRET, email), address, times, refused],
    );

  return { db, auth, inbox, service, asked, leaks, visitor, member, events, past };
}

/** Does what Next.js does in the site: puts the cookies from each answer into the browser. */
function keeping(auth: Auth, jar: Map<string, string>): Auth {
  const keep = (name: "signInEmail" | "signOut") => async (input: object) => {
    const { headers, response } = await (auth.api[name] as (input: object) => Promise<{ headers: Headers; response: unknown }>)({ ...input, returnHeaders: true });
    for (const cookie of headers.getSetCookie()) {
      const [, key, value] = /^([^=]+)=([^;]*)/.exec(cookie)!;
      if (value && !/max-age=0/i.test(cookie)) jar.set(key, value);
      else jar.delete(key);
    }
    return response;
  };
  return { ...auth, api: { ...auth.api, signInEmail: keep("signInEmail"), signOut: keep("signOut") } } as unknown as Auth;
}
