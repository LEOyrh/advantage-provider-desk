// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { LIMITS, sentInLastDaySql } from "@/server/accounts";
import { LEAKED, OTHER, PASSWORD, no, ok, openSite, token } from "./support/accounts";

/** How many tries and how many emails someone gets, and that the limits cannot be turned against the owner. */

let site: Awaited<ReturnType<typeof openSite>>;
beforeAll(async () => {
  site = await openSite();
});
beforeEach(() => {
  site.inbox.length = 0;
});
const last = () => token(site.inbox.at(-1)!);

it("has the numbers the documentation promises", () => {
  expect(LIMITS).toEqual({
    triesPerAccount: 10,
    triesPerAddress: 50,
    windowMinutes: 15,
    wrongInARow: 100,
    mailPerPerson: 3,
    mailPerAddress: 10,
    mailADay: 75,
    signUpMailADay: 60,
    noticeMailADay: 15,
    leakCheckSeconds: 5,
    unconfirmedDays: 7,
    signaturesADay: 20,
    trialsPerAddress: 30,
    trialsADay: 300,
  });
});

describe("guessing", () => {
  it("stops after ten wrong guesses, even from many places, and a new password helps at once", async () => {
    await site.member("guess@example.com");
    await site.past("sign_in_tried", { email: "guess@example.com", minutes: 5, times: 9 });
    no(await site.visitor().signIn("guess@example.com", OTHER), "do not match");
    no(await site.visitor().signIn("guess@example.com"), "Too many attempts");
    ok(await site.visitor().askReset("guess@example.com"));
    ok(await site.visitor().reset(last(), OTHER));
    ok(await site.visitor().signIn("guess@example.com", OTHER));
  });

  it("lets up after 15 minutes, whatever was refused in between", async () => {
    await site.member("rest@example.com");
    await site.past("sign_in_tried", { email: "rest@example.com", minutes: 16, times: 10 });
    await site.past("sign_in_tried", { email: "rest@example.com", minutes: 14, times: 1, refused: true });
    ok(await site.visitor().signIn("rest@example.com"));
  });

  it("gives no extra guesses for refusals that outlive the tries they refused", async () => {
    await site.member("extra@example.com");
    // Refused half a second before the window opened, and written down half a second after.
    await site.db.query(
      `with old as (insert into credentialing.account_event (at, what, email_mark) select now() - interval '20 minutes', 'sign_in_tried', email_mark
         from (select email_mark from credentialing.account_event where what = 'confirmed' order by id desc limit 1) m, generate_series(1, 30) returning id, email_mark)
       insert into credentialing.account_event (what, email_mark, about) select 'refused', email_mark, id from old`,
    );
    await site.past("sign_in_tried", { email: "extra@example.com", minutes: 5, times: 10 });
    no(await site.visitor().signIn("extra@example.com"), "Too many attempts");
  });

  it("counts guesses that arrive together", async () => {
    await site.member("burst@example.com");
    const answers = await Promise.all(Array.from({ length: 25 }, (_, i) => site.visitor().signIn("burst@example.com", `wrong guess number ${i}`)));
    expect(answers.filter((a) => !a.ok && a.error.includes("do not match")).length).toBeLessThanOrEqual(10);
  });

  it("stops one address that tries many accounts", async () => {
    await site.past("sign_in_tried", { address: "one-address", minutes: 5, times: 49 });
    const stranger = site.visitor("one-address");
    no(await stranger.signIn("person@example.com", OTHER), "do not match");
    no(await stranger.signIn("person-next@example.com", OTHER), "Too many attempts");
    no(await site.visitor("another-address").signIn("person-next@example.com", OTHER), "do not match");
  });

  it("stops for good after a hundred wrong in a row, and says what helps", async () => {
    await site.member("long@example.com");
    await site.past("sign_in_tried", { email: "long@example.com", minutes: 3000, times: 99 });
    no(await site.visitor().signIn("long@example.com", OTHER), "do not match");
    no(await site.visitor().signIn("long@example.com"), "Reset your password to sign in");
  });

  it("does not let refused tries lock an account for good", async () => {
    await site.member("flood@example.com");
    await site.past("sign_in_tried", { email: "flood@example.com", minutes: 3000, times: 500, refused: true });
    ok(await site.visitor().signIn("flood@example.com"));
  });

  it("counts for the link in the email and for deleting too", async () => {
    const dana = await site.member("every-door@example.com");
    await site.past("sign_in_tried", { email: "every-door@example.com", minutes: 5, times: 10 });
    no(await dana.remove(), "Too many attempts");
    // A wrong one gets the same answer. Any other would tell a right guess from a wrong one, and guessing could go on.
    no(await dana.remove(OTHER), "Too many attempts");
    await site.visitor().signUp("link-door@example.com");
    await site.past("sign_in_tried", { email: "link-door@example.com", minutes: 5, times: 10 });
    no(await site.visitor().confirm(), "Too many attempts");
  });

  it("writes nothing more down for someone who is already over", async () => {
    const all = async () => (await site.db.query("select id from credentialing.account_event")).length;
    await site.member("knocked@example.com");
    await site.past("sign_in_tried", { email: "knocked@example.com", minutes: 5, times: 10 });
    await site.past("sign_in_tried", { address: "a-flood", minutes: 5, times: 50 });
    await site.past("sign_in_tried", { email: "given-up@example.com", minutes: 3000, times: 100 });
    await site.past("reset_asked", { address: "a-flood", minutes: 5, times: 10 });
    await site.past("reset_asked", { email: "knocked@example.com", minutes: 5, times: 3 });
    const knock = async () => {
      no(await site.visitor().signIn("knocked@example.com", OTHER), "Too many attempts");
      no(await site.visitor("a-flood").signIn("anyone@example.com", OTHER), "Too many attempts");
      no(await site.visitor().signIn("given-up@example.com", OTHER), "Reset your password");
      no(await site.visitor("a-flood").askReset("anyone@example.com"), "Too many emails");
      ok(await site.visitor().askReset("knocked@example.com"));
    };
    await knock(); // the first one over leaves a line, so the log shows that it happened
    const before = await all();
    for (let i = 0; i < 5; i++) await knock();
    expect(await all()).toBe(before);
  });
});

describe("emails", () => {
  it("cannot be used to fill an inbox", async () => {
    await site.member("inbox@example.com");
    site.inbox.length = 0;
    const answers = [];
    for (let i = 0; i < 6; i++) answers.push(await site.visitor().askReset("inbox@example.com"));
    expect(site.inbox).toHaveLength(3);
    expect(new Set(answers.map((a) => JSON.stringify(a))).size).toBe(1);
    for (let i = 0; i < 6; i++) ok(await site.visitor().signUp("inbox@example.com"));
    expect(site.inbox).toHaveLength(5); // the first sign-up was one of the three
  });

  it("cannot be used to keep the owner out", async () => {
    await site.member("besieged@example.com");
    await site.past("sign_in_tried", { email: "besieged@example.com", minutes: 1, times: 10 });
    for (let i = 0; i < 5; i++) await site.visitor().signUp("besieged@example.com", OTHER);
    for (let i = 0; i < 5; i++) await site.visitor().askReset("besieged@example.com");
    const owner = site.visitor();
    no(await owner.signIn("besieged@example.com"), "Too many attempts");
    ok(await owner.askReset("besieged@example.com")); // no new email, but the ones already there work
    ok(await owner.reset(last(), OTHER));
    ok(await owner.signIn("besieged@example.com", OTHER));
    await site.past("sign_in_tried", { email: "besieged@example.com", minutes: 0, times: 10 });
    site.inbox.length = 0;
    ok(await owner.askReset("besieged@example.com")); // and after a new password the count starts again
    expect(site.inbox).toHaveLength(1);
  });

  it("sends only three new links an hour to someone who has not confirmed", async () => {
    await site.visitor().signUp("unsure@example.com");
    site.inbox.length = 0;
    for (let i = 0; i < 5; i++) await site.visitor().signIn("unsure@example.com");
    expect(site.inbox).toHaveLength(3);
  });

  it("does not count a refused password", async () => {
    const dana = site.visitor();
    for (let i = 0; i < 5; i++) no(await dana.signUp("picky@example.com", LEAKED), "data breach");
    ok(await dana.signUp("picky@example.com"));
    expect(await site.events("picky@example.com")).toEqual(["sign_up_asked", "mail_sent"]);
  });

  it("stops one address after ten of a kind in a day", async () => {
    const office = site.visitor("an-office");
    await site.past("reset_asked", { address: "an-office", minutes: 1400, times: 9 });
    ok(await office.askReset("many1@example.com"));
    no(await office.askReset("many2@example.com"), "from your location");
    ok(await office.signUp("many3@example.com"));
  });

  it("does not give away through the sign-ups left whether a new link went out", async () => {
    await site.member("counted@example.com");
    const left = async (address: string, email: string) => {
      const stranger = site.visitor(address);
      await site.past("sign_up_asked", { address, minutes: 5, times: 7 });
      await stranger.signUp(email, OTHER);
      await stranger.signIn(email, OTHER);
      let n = 0;
      while ((await stranger.signUp(`filler-${n}-${email}`)).ok) n++;
      return n;
    };
    expect(await left("stranger-one", "counted@example.com")).toBe(await left("stranger-two", "was-free@example.com"));
  });

  it("sends one address only ten new links in a day", async () => {
    await site.past("link_asked", { address: "link-office", minutes: 5, times: 9 });
    const office = site.visitor("link-office");
    await office.signUp("links@example.com");
    site.inbox.length = 0;
    await office.signIn("links@example.com");
    await office.signIn("links@example.com");
    expect(site.inbox).toHaveLength(1);
  });
});

describe("the daily total, which has to come last because the log cannot be emptied", () => {
  const sentToday = async () => (await site.db.query<{ n: number }>(`select ${sentInLastDaySql("mail_sent")} as n`))[0].n;

  it("does not count a link that the email service refused, and writes the reason down", async () => {
    const before = await sentToday();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    site.service.works = false;
    ok(await site.visitor().signUp("nothing-came@example.com"));
    site.service.works = true;
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
    expect(await sentToday()).toBe(before);
    ok(await site.visitor().signUp("nothing-came@example.com"));
    expect(await sentToday()).toBe(before + 1);
  });

  it("counts emails that went out, and not requests that sent nothing", async () => {
    const before = await sentToday();
    for (let i = 0; i < 5; i++) ok(await site.visitor().askReset(`no-account-${i}@example.com`));
    expect(await sentToday()).toBe(before);
  });

  it("stops sign-ups at 60, so that people with an account can still get in", async () => {
    await site.member("has-one@example.com");
    await site.past("mail_sent", { minutes: 5, times: 59 - (await sentToday()) });
    ok(await site.visitor().signUp("sixtieth@example.com"));
    no(await site.visitor().signUp("too-late@example.com"), "today");
    site.inbox.length = 0;
    ok(await site.visitor().askReset("has-one@example.com"));
    expect(site.inbox).toHaveLength(1);
  });

  it("stops every link at 75, and leaves the rest of what the email service sends in a day to notices", async () => {
    await site.past("mail_sent", { minutes: 5, times: 75 - (await sentToday()) });
    no(await site.visitor().askReset("has-one@example.com"), "today");
    ok(await site.visitor().signIn("has-one@example.com", PASSWORD));
  });
});
