// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { sendAgain, switchClaims } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import type { Change } from "@/db/load";

interface Props {
  /** Whether the claims system is responding now. */
  answers: boolean;
  waiting: Change[];
  refused: Change[];
  /** Rejected changes that are missing a street address. Sending them again without the address would fail again. */
  forAddress: Change[];
  may: boolean;
}

/** The state of the claims system and the changes it hasn't received. */
export function ClaimsCard({ answers, waiting, refused, forAddress, may }: Props) {
  return (
    <section className="sheet p-5">
      <h2>Claims system</h2>
      <p className="mt-2">
        {!answers ? <strong className="text-flag">The claims system is not responding.</strong> : waiting.length + refused.length === 0 ? "All changes have been received." : "The claims system is online."}
        {waiting.length > 0 && ` ${waiting.length === 1 ? "One change has" : `${waiting.length} changes have`} not been received yet.`}
      </p>
      {refused.map((change) => (
        <p key={change.id} className="mt-2">
          The claims system rejected the change for {change.entry.name} at {change.entry.place.name}. {change.answer}
          {may && forAddress.includes(change) && (
            <>
              {" "}
              Add the street under <a href="#correct">Needs correction</a>, and the app sends the change again.
            </>
          )}
        </p>
      ))}
      <div className="mt-3 space-y-4">
        {may && waiting.length + refused.length > forAddress.length && (
          <ActionForm action={sendAgain} fields={{}} submit="Send again" busy="Sending" />
        )}
        {may && (
          <details>
            <summary>This is a simulated claims system. You can turn it off to see how the app handles an outage.</summary>
            <div className="mt-3">
              <ActionForm
                action={switchClaims}
                fields={{ on: answers ? "no" : "yes" }}
                submit={answers ? "Turn it off" : "Turn it on again"}
                quiet
              />
            </div>
          </details>
        )}
      </div>
    </section>
  );
}
