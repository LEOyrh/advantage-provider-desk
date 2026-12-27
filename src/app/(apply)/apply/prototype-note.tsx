// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { ActionForm } from "@/components/action-form";
import { RULES } from "@/server/auth";
import { tryOut } from "../../(account)/actions";
import { useMadeUp as fillIn } from "../actions";

/** Says that this is not a real plan, and offers a sample to fill in the form. `replaces` says that there are answers a sample would replace. */
export function PrototypeNote({ signedIn, replaces }: { signedIn: boolean; replaces: boolean }) {
  return (
    <div className="mt-8 bg-marker p-4">
      <p>
        <strong>This is a prototype, not a real plan,</strong> so nothing you submit is used for credentialing. Please do not enter private
        information. You can also fill in the form with a sample doctor or hospital.{replaces && " That replaces your answers."}
      </p>
      {signedIn ? (
        <form action={fillIn} className="mt-3 flex flex-wrap gap-3">
          <button name="as" value="person" className="btn btn-quiet">
            Use a sample doctor
          </button>
          <button name="as" value="organization" className="btn btn-quiet">
            Use a sample hospital
          </button>
        </form>
      ) : (
        <div className="mt-3">
          <ActionForm action={tryOut} fields={{}} submit="Look around without an account" busy="One moment" quiet />
          <p className="mt-2">
            You can fill in the application without an email address or a password. It closes after a day, or
            after {RULES.idleMinutes} minutes of inactivity.
          </p>
        </div>
      )}
    </div>
  );
}
