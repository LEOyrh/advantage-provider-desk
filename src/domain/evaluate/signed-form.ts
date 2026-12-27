// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { readOwner, usable } from "../fields";
import { plain, same } from "../names";
import { DECLARED, DECLARED_BY_ORGANIZATION, REQUIREMENTS } from "../policy";
import type { CaseDocument, CaseFile, Owner, Reading } from "../types";
import { last } from "./last";
import { latestReadings } from "./readings";

/** What the applicant says on the signed form, including who owns the organization. */

const formFor = (file: CaseFile) => REQUIREMENTS.find((r) => r.track === file.record.subject.kind && r.shape === "statement")!;
/** Every signed form on this file, oldest first. A provider may have to sign again if the plan takes too long. */
export const formsOn = (file: CaseFile): CaseDocument[] => file.documents.filter((doc) => formFor(file).documents.includes(doc.kind)).sort((a, b) => a.receivedOn.localeCompare(b.receivedOn));
const newestForm = (file: CaseFile) => formsOn(file).slice(-1);

/** The usable readings of one field on the signed form. */
export const onForm = (file: CaseFile, field: string, forms = newestForm(file)): Reading[] =>
  forms.flatMap((doc) => latestReadings(file, doc, formFor(file))).filter((r) => r.field === field && usable(r));

/** Values that most forms don't have, so nobody is asked to read them when they are missing. */
export const alsoSaid = (file: CaseFile, documents: CaseDocument[], field: string) => file.readings.filter((r) => r.field === field && usable(r) && documents.some((doc) => doc.id === r.documentId));

const FACILITY_FORM = REQUIREMENTS.find((r) => r.track === "organization" && r.shape === "statement")!;
/** Owners who, according to the form, have sold their share. */
export const formerOwners = (file: CaseFile) => alsoSaid(file, newestForm(file), "owner_gone").map((r) => r.value);
export const listedOwners = (file: CaseFile) => onForm(file, "owner").flatMap((r) => readOwner(r.value) ?? []);

/**
 * The ID of a sale, which contains the owner and the form. An owner can sell, buy back and sell again during one
 * review, and proof of the first sale doesn't cover the second. The database checks the same ID, see saw_sale in
 * migration 016.
 */
export const saleOf = (file: CaseFile, ownerId: string) => `${FACILITY_FORM.id}/${ownerId}/owner_gone/${newestForm(file)[0]?.id}`;
/** True if a person has reviewed proof of this owner's sale since the newest form was signed. */
export const sawSale = (file: CaseFile, ownerId: string) => last(file.resolutions.filter((r) => r.findingId === saleOf(file, ownerId)))?.outcome === "explained";

/** The owners in the profile and everyone the signed form names, including owners it says have sold. */
export function everyOwner(file: CaseFile): Owner[] {
  const { subject } = file.record;
  if (subject.kind !== "organization") return [];
  const named = [...formerOwners(file).map((name) => ({ name, share: 0 })), ...listedOwners(file)];
  const added = named.filter((o) => !subject.owners.some((known) => same(known.name, o.name))).map((o) => ({ id: plain(o.name).replace(/ /g, "-"), ...o }));
  return [...subject.owners, ...new Map(added.map((o) => [o.id, o])).values()];
}

/** The owners to check. An owner who has sold is still checked until a person has reviewed proof of the sale. */
export function ownersOf(file: CaseFile): Owner[] {
  const former = formerOwners(file);
  return everyOwner(file).filter(({ id, name }) => !(former.some((one) => same(one, name)) && sawSale(file, id)));
}

/** The owners with their share on the signed form. It is 0 for an owner who has sold. */
function sharesOn(file: CaseFile, owners: Owner[]): Owner[] {
  const former = formerOwners(file);
  const listed = listedOwners(file);
  return owners.map((o) => ({ ...o, share: former.some((name) => same(name, o.name)) ? 0 : (listed.find((one) => same(one.name, o.name))?.share ?? o.share) }));
}
/**
 * An approval copies these owners into the profile. An owner without proof of sale stays with a share of 0, so monthly
 * monitoring keeps checking them.
 */
export const ownership = (file: CaseFile) => sharesOn(file, ownersOf(file));
/**
 * The next form starts with these owners. Proof of a sale only counts on this file, so the next form asks about the
 * sale again.
 */
export const ownersSaid = (file: CaseFile) => sharesOn(file, everyOwner(file));

/**
 * The committee questions that were answered yes on any form of this file. A no on a later form doesn't remove an
 * earlier yes. After an approval only the newest form counts, because the committee has seen the others.
 */
export function saidYes(file: CaseFile): string[] {
  const forms = file.decision?.outcome === "approved" ? newestForm(file) : formsOn(file);
  return Object.keys({ ...DECLARED, ...DECLARED_BY_ORGANIZATION }).filter((field) => onForm(file, field, forms).some((r) => r.value.toLowerCase() === "yes"));
}
/**
 * The changes the applicant described. Each new form repeats the ones from the form before it, so the newest is enough.
 */
export const saidChanged = (file: CaseFile): string[] => alsoSaid(file, newestForm(file), "changes").map((r) => r.value);
