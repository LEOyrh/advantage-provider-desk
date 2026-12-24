// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useActionState, useId, useRef, useState } from "react";
import { findProvider, inviteProvider, newLink, type LinkState } from "@/app/actions";
import { messageFor, withLetters } from "@/domain/invitation";
import type { Uninvited } from "@/server/rosters";

/** Finding someone, inviting them, and the message to send. The answers come back in place, so the list never jumps away. */

const HERE = { invited: "Already invited", file: "Already has a file" } as const;

export function FindForm() {
  const [state, run, pending] = useActionState(findProvider, null);
  const id = useId();
  return (
    <>
      <form action={run} onReset={(event) => event.preventDefault()}>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
          {(
            [
              ["last", "Last name or NPI number", true],
              ["first", "First name", false],
              ["city", "City in Oklahoma", false],
            ] as const
          ).map(([name, label, required]) => (
            <div key={name}>
              <label className="label" htmlFor={`${id}${name}`}>
                {label}
                {!required && <span className="font-normal text-soft">, if you know it</span>}
              </label>
              <input id={`${id}${name}`} name={name} required={required} autoComplete="off" spellCheck={false} aria-describedby={`${id}answer`} className="field" />
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="submit" disabled={pending} className="btn">
            {pending ? "Searching" : "Search"}
          </button>
          <p id={`${id}answer`} role="status" className={state?.ok === false ? "font-semibold text-flag" : "text-soft"}>
            {pending || !state ? "" : !state.ok ? state.error : howMany(state.people.length, state.more)}
          </p>
        </div>
      </form>
      {!pending && state?.ok && state.people.length > 0 && (
        <ul className="mt-5 divide-y divide-line border-t border-line">
          {state.people.map((p) => (
            <li key={p.npi} className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
                <span>
                  <strong>{withLetters(p)}</strong>
                  {p.alsoKnownAs && <span className="text-soft">, registered as {p.alsoKnownAs} before</span>}
                  <span className="block text-soft">
                    {[p.specialty, p.city].filter(Boolean).join(", ")}
                    <span className="block sm:ml-3 sm:inline">NPI {p.npi}</span>
                  </span>
                </span>
                {p.here || !p.fits ? <span className="text-soft">{p.here ? HERE[p.here] : "This profession is not supported yet"}</span> : <InviteButton npi={p.npi} label="Invite" name={p.name} />}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function howMany(found: number, more: boolean): string {
  if (found === 0) return "No provider in Oklahoma has this name in the registry. Check the spelling, or search without the first name and city.";
  if (more) return `There are more than ${found} results. Add a first name or a city to narrow the search.`;
  return found === 1 ? "One result." : `${found} people.`;
}

/** They work at a hospital or group we have a contract with, and they never applied. */
export function FromRosters({ people }: { people: Uninvited[] }) {
  // Somebody just invited is not in the list any more, and their link is shown only once. So they stay until the page is opened again.
  const [seen, setSeen] = useState(people);
  const fresh = people.filter((p) => !seen.some((s) => s.npi === p.npi));
  if (fresh.length > 0) setSeen([...seen, ...fresh]);
  if (seen.length === 0) return null;
  return (
    <section>
      <h2>On a roster but not invited</h2>
      <p className="text-soft">These providers work at one of our organizations. They cannot see members until they apply and are approved.</p>
      <ul className="sheet mt-3 divide-y divide-line">
        {seen.map((p) => (
          <li key={p.npi} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 p-4 sm:px-6">
            <span>
              <strong>{withLetters(p)}</strong>
              <span className="block text-soft">{p.at.join(", ")}</span>
            </span>
            <InviteButton npi={p.npi} label="Invite" name={p.name} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Without a number it invites a made-up doctor. */
export function InviteButton({ npi = "", label, name }: { npi?: string; label: string; name?: string }) {
  const [state, run, pending] = useActionState(inviteProvider, null);
  if (state?.ok) return <Letter made={state} />;
  return (
    <form action={run} className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <input type="hidden" name="npi" value={npi} />
      <button type="submit" disabled={pending} className="btn btn-quiet">
        {pending ? "Creating the link" : label}
        {name && <span className="sr-only"> {name}</span>}
      </button>
      <p role="status" className="font-semibold text-flag empty:hidden">
        {!pending && state && !state.ok ? state.error : ""}
      </p>
    </form>
  );
}

export function NewLink({ invitation, name }: { invitation: string; name: string }) {
  const [state, run, pending] = useActionState(newLink, null);
  if (state?.ok) return <Letter made={state} />;
  return (
    <form action={run}>
      <input type="hidden" name="invitation" value={invitation} />
      <button type="submit" disabled={pending} className="text-pen underline underline-offset-[0.18em]">
        {pending ? "Creating the link" : "Create a new link"}
        <span className="sr-only"> for {name}</span>
      </button>
      <p role="status" className="font-semibold text-flag empty:hidden">
        {!pending && state && !state.ok ? state.error : ""}
      </p>
    </form>
  );
}

/** What to send. The link is in this message and nowhere else, so it says so. */
function Letter({ made }: { made: Extract<NonNullable<LinkState>, { ok: true }> }) {
  const message = messageFor(made.name, made.from, made.link);
  const text = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState("");
  const copy = async (what: string, words: string) => {
    try {
      await navigator.clipboard.writeText(words);
      setCopied(`${what} copied.`);
    } catch {
      text.current?.select();
      setCopied("Press Ctrl+C to copy it.");
    }
  };
  const id = useId();
  return (
    <div className="mt-2 w-full bg-marker p-4">
      <label className="label" htmlFor={id}>
        Send this to {made.name}
      </label>
      <textarea ref={text} id={id} readOnly value={message} rows={9} className="field field-sizing-content wrap-anywhere" />
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" className="btn" onClick={() => copy("Message", message)}>
          Copy the message
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => copy("Link", made.link)}>
          Copy only the link
        </button>
        <a href={made.link} target="_blank" rel="noreferrer">
          Preview the invitation
        </a>
        <span role="status" className="font-semibold text-stamp">
          {copied}
        </span>
      </div>
      <p className="mt-3">The app does not send this message for you. The link is shown only once, and you can create a new one at any time.</p>
    </div>
  );
}
