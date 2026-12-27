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
  ["call", "Follow up first", "No progress for a week or more."],
  ["going", "In progress", "No action needed yet."],
  ["arrived", "Submitted", "Credentialing is reviewing these."],
];

export default async function Invitations() {
  const session = await getRecruitingSession();
  // Invitations use the real date, because the invited person acts in real time. The rest of the demo has its own date.
  const today = dayIn(new Date());
  const [invitations, uninvited] = await Promise.all([loadInvitations(session), loadUninvited(session)]);
  const all = invitations.map((invitation) => ({ invitation, state: standing(invitation, today) }));
  return (
    <>
      <h1>Invitations</h1>
      <p className="mt-2 max-w-[66ch] text-soft">Find a provider, send them a link and see who needs a follow-up call.</p>
      <div className="mt-6 grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="space-y-10">
          <section className="sheet p-6">
            <h2 className="mb-4">Find a provider</h2>
            <FindForm />
            <div className="mt-6 border-t border-line pt-5">
              <p className="mb-3 max-w-[62ch] text-soft">This searches the national registry, which lists real people. To try the demo, invite a sample doctor instead.</p>
              <InviteButton label="Invite a sample doctor" />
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
            <h2>What to tell providers</h2>
            <ul className="mt-2 list-disc space-y-2 pl-5">
              <li>The form should take about ten minutes, and they can save it and return later.</li>
              <li>They need their work history for the last five years, with months. Documents are requested later.</li>
              <li>We ask everyone about discipline, felonies and health limits. Answering yes does not automatically lead to a decline.</li>
            </ul>
          </div>
          <div>
            <h2>What you can see</h2>
            <p className="mt-2 text-soft">
              You can see each provider&rsquo;s progress but not their answers. Files and decisions are also hidden, because recruiting should stay separate from credentialing decisions.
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
            {i.part === null ? "Invited" : i.sentOn ? "Submitted" : "Last activity"} {ago(state.since, today)}.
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
