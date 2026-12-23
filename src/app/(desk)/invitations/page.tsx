// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import { FindForm, FromRosters, InviteButton, NewLink } from "@/components/invite";
import { dayIn } from "@/domain/dates";
import { PARTS, ago, standing, withLetters, type Invitation, type Part, type Standing } from "@/domain/invitation";
import { loadInvitations } from "@/server/invitations";
import { loadUninvited } from "@/server/rosters";
import { getRecruitingSession } from "@/server/session";

export const metadata: Metadata = { title: "Invitations" };

const GROUPS: [Standing["group"], string, string][] = [
  ["call", "Call these first", "Nothing has moved for a week or more."],
  ["going", "On their way", "No need to do anything yet."],
  ["arrived", "Sent", "These are with credentialing now."],
];

export default async function Invitations() {
  const session = await getRecruitingSession();
  // People act in real time, on the made-up days of the demo too.
  const today = dayIn(new Date());
  const [invitations, uninvited] = await Promise.all([loadInvitations(session), loadUninvited(session)]);
  const all = invitations.map((invitation) => ({ invitation, state: standing(invitation, today) }));
  return (
    <>
      <h1>Invitations</h1>
      <p className="mt-2 max-w-[66ch] text-soft">Find a provider, send them a link, and see who could use a call.</p>
      <div className="mt-6 grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="space-y-10">
          <section className="sheet p-6">
            <h2 className="mb-4">Find a provider</h2>
            <FindForm />
            <div className="mt-6 border-t border-line pt-5">
              <p className="mb-3 max-w-[62ch] text-soft">This looks in the national registry, and the people in it are real. To try things out, invite someone who does not exist.</p>
              <InviteButton label="Invite a made-up doctor" />
            </div>
          </section>
          <FromRosters people={uninvited} />
          <div data-guide="invited" className="space-y-10">
          {GROUPS.map(([group, title, about]) => {
            const people = all.filter((one) => one.state.group === group);
            if (people.length === 0) return null;
            return (
              <section key={group}>
                <h2>{title}</h2>
                <p className="text-soft">{about}</p>
                <ul className="sheet mt-3 divide-y divide-line">
                  {people.map(({ invitation, state }) => (
                    <Row key={invitation.id} invitation={invitation} state={state} today={today} />
                  ))}
                </ul>
              </section>
            );
          })}
          </div>
        </div>
        <aside className="space-y-6">
          <div>
            <h2>What you can tell them</h2>
            <ul className="mt-2 list-disc space-y-2 pl-5">
              <li>It takes about ten minutes. They can stop and come back.</li>
              <li>They need the last five years of jobs, with the months. Papers come later.</li>
              <li>We ask everyone about discipline, felonies and health limits. A yes does not decide anything by itself.</li>
            </ul>
          </div>
          <div>
            <h2>What you see</h2>
            <p className="mt-2 text-soft">
              How far someone is, and never what they answered. Files and decisions are not here either: whoever brings a provider in should not be the one to judge them.
            </p>
          </div>
        </aside>
      </div>
    </>
  );
}

const ORDER = Object.keys(PARTS) as Part[];

function Row({ invitation: i, state, today }: { invitation: Invitation; state: Standing; today: string }) {
  const reached = i.sentOn ? ORDER.length : i.part ? ORDER.indexOf(i.part) : 0;
  return (
    <li className="grid grid-cols-1 gap-x-6 gap-y-2 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] sm:px-6">
      <div>
        <strong>{withLetters(i)}</strong>
        <span className="block text-soft">{[i.specialty, i.city].filter(Boolean).join(", ")}</span>
      </div>
      <div>
        <span aria-hidden className="mb-2 flex gap-1">
          {ORDER.map((part, at) => (
            <span key={part} className={`h-1.5 grow rounded-full ${at < reached ? (i.sentOn ? "bg-stamp" : "bg-ink") : "bg-line"}`} />
          ))}
        </span>
        <p>
          <span className="font-semibold">{state.says}.</span>{" "}
          <span className="text-soft">
            {i.part === null ? "Invited" : i.sentOn ? "Sent" : "Last step"} {ago(state.since, today)}.
          </span>
        </p>
        {state.help && <p className="mt-1 border-l-4 border-wait pl-3">{state.help}</p>}
        {!i.sentOn && (
          <div className="mt-2">
            <NewLink invitation={i.id} name={i.name} />
          </div>
        )}
      </div>
    </li>
  );
}
