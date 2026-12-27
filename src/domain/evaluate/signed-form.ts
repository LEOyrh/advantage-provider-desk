// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { readOwner, usable } from "../fields";
import { plain, same } from "../names";
import { DECLARED, DECLARED_BY_ORGANIZATION, REQUIREMENTS } from "../policy";
import type { CaseDocument, CaseFile, Owner, Reading } from "../types";
import { last } from "./last";
import { latestReadings } from "./readings";

/** What the applicant says on the signed form, and who owns the facility according to it. */

const formFor = (file: CaseFile) => REQUIREMENTS.find((r) => r.track === file.record.subject.kind && r.shape === "statement")!;
/** Every form that was signed on this file, oldest first. When the plan is slow, a review is signed more than once. */
export const formsOn = (file: CaseFile): CaseDocument[] => file.documents.filter((doc) => formFor(file).documents.includes(doc.kind)).sort((a, b) => a.receivedOn.localeCompare(b.receivedOn));
const newestForm = (file: CaseFile) => formsOn(file).slice(-1);

/** What the signed form says for one field. Nothing counts unless the words are on the page and can be used. */
export const onForm = (file: CaseFile, field: string, forms = newestForm(file)): Reading[] =>
  forms.flatMap((doc) => latestReadings(file, doc, formFor(file))).filter((r) => r.field === field && usable(r));

/** Values that most forms do not have. So nobody is asked to read them. */
export const alsoSaid = (file: CaseFile, documents: CaseDocument[], field: string) => file.readings.filter((r) => r.field === field && usable(r) && documents.some((doc) => doc.id === r.documentId));

const FACILITY_FORM = REQUIREMENTS.find((r) => r.track === "organization" && r.shape === "statement")!;
/** Whoever the form says does not own a part any more. */
export const formerOwners = (file: CaseFile) => alsoSaid(file, newestForm(file), "owner_gone").map((r) => r.value);
export const listedOwners = (file: CaseFile) => onForm(file, "owner").flatMap((r) => readOwner(r.value) ?? []);

/**
 * Each sale is a question of its own, so the database can tell whose it was and which form has it. Somebody can sell, buy
 * back and sell again before a review is over, and the proof of the first sale says nothing about the second. See saw_sale in 016.
 */
export const saleOf = (file: CaseFile, ownerId: string) => `${FACILITY_FORM.id}/${ownerId}/owner_gone/${newestForm(file)[0]?.id}`;
/** Somebody has seen proof that this owner has sold their part, since the newest form was signed. */
export const sawSale = (file: CaseFile, ownerId: string) => last(file.resolutions.filter((r) => r.findingId === saleOf(file, ownerId)))?.outcome === "explained";

/** The owners in the profile, and anyone else the signed form names, also whoever it says has sold. */
export function everyOwner(file: CaseFile): Owner[] {
  const { subject } = file.record;
  if (subject.kind !== "organization") return [];
  const named = [...formerOwners(file).map((name) => ({ name, share: 0 })), ...listedOwners(file)];
  const added = named.filter((o) => !subject.owners.some((known) => same(known.name, o.name))).map((o) => ({ id: plain(o.name).replace(/ /g, "-"), ...o }));
  return [...subject.owners, ...new Map(added.map((o) => [o.id, o])).values()];
}

/** All of them are checked. Somebody who has sold their part is too, until a person has seen proof of it. */
export function ownersOf(file: CaseFile): Owner[] {
  const former = formerOwners(file);
  return everyOwner(file).filter(({ id, name }) => !(former.some((one) => same(one, name)) && sawSale(file, id)));
}

/** With the share that the signed form gives them. It is 0 for somebody who says that they have sold theirs. */
function sharesOn(file: CaseFile, owners: Owner[]): Owner[] {
  const former = formerOwners(file);
  const listed = listedOwners(file);
  return owners.map((o) => ({ ...o, share: former.some((name) => same(name, o.name)) ? 0 : (listed.find((one) => same(one.name, o.name))?.share ?? o.share) }));
}
/** An approval takes these over into the profile. Whoever has sold without proof stays there with nothing, so the monthly check goes on. */
export const ownership = (file: CaseFile) => sharesOn(file, ownersOf(file));
/** The next form starts from these. Somebody saw proof of a sale on this file only, so the next one has to ask about it again. */
export const ownersSaid = (file: CaseFile) => sharesOn(file, everyOwner(file));

/**
 * What the applicant has answered with yes, of the questions that a committee reads, on any form of this file. A no on the
 * second one does not take back what is on the first. Whoever approved the file has read all of them, and the last one is
 * what they said yes to.
 */
export function saidYes(file: CaseFile): string[] {
  const forms = file.decision?.outcome === "approved" ? newestForm(file) : formsOn(file);
  return Object.keys({ ...DECLARED, ...DECLARED_BY_ORGANIZATION }).filter((field) => onForm(file, field, forms).some((r) => r.value.toLowerCase() === "yes"));
}
/** Everything they wrote about what has changed. A new form has what was on the one before it. */
export const saidChanged = (file: CaseFile): string[] => alsoSaid(file, newestForm(file), "changes").map((r) => r.value);
