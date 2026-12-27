// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Row } from "@/db/client";
import { addDays, dayIn } from "@/domain/dates";
import { sha256 } from "@/domain/hash";
import type { Invited } from "./world";

/** The rows of the sample invitations. */

/** A sample invitation, counted back from now. Nobody has its link, so its code is a hash of nothing. */
const nobodysLink = (id: string) => sha256(["nobody has this link", id]);

export const invitedRow = (ws: string, id: string, i: Invited, today = dayIn(new Date())): Row => ({
  workspace_id: ws,
  id,
  npi: i.npi,
  name: i.name,
  profession: i.profession,
  specialty: i.specialty,
  city: i.city,
  invited_by: "tessa",
  invited_on: addDays(today, -i.invited),
  code_hash: nobodysLink(id),
});

/** None for someone who has not started. */
export function progressRows(ws: string, id: string, i: Invited, today = dayIn(new Date())): Row[] {
  if (i.moved === null) return [];
  const moved = addDays(today, -i.moved);
  return [{ workspace_id: ws, invitation_id: id, npi: i.npi, code_hash: nobodysLink(id), part: i.part, moved_on: moved, sent_on: i.sent ? moved : null }];
}
