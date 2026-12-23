// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Db } from "@/db/client";
import { loadFiles, loadMemberships, loadPeople, loadRoster, loadStaffAnswers, loadSubjects, type Membership } from "@/db/load";
import * as rows from "@/db/rows";
import { insert } from "@/db/rows";
import { dayIn } from "@/domain/dates";
import { evaluate } from "@/domain/evaluate";
import { sha256 } from "@/domain/hash";
import { HOSPITAL } from "@/domain/policy";
import { colleagues, needsOwnReview, type Colleague, type Held, type Known, type RosterLine } from "@/domain/roster";
import { compareRoster, contradictions, markOf, readRoster, sumUp, type Comparison } from "@/domain/roster-list";
import type { CaseFile, Organization, Practitioner, Role, Subject } from "@/domain/types";
import { noteLook } from "./access";
import { COORDINATOR, must, onDesk, type Context, type Result } from "./commands";
import { mayInvite } from "./invitations";
import { tell } from "./notices";
import { holdFiles } from "./outbox";
import { screenNew } from "./screening";

/**
 * The list of people who work at a hospital or a medical group. It is sent by the organization, read as a whole,
 * compared with what the plan has, and taken over only after somebody has seen what that would change.
 */

export const mayUpdateRoster = (role: Role) => COORDINATOR.includes(role);

const isPerson = (subject: Subject): subject is Practitioner => subject.kind === "practitioner";

/** What the plan knows about people from their own files, by their number. */
function knownBy(subjects: Subject[], memberships: Membership[], files: CaseFile[], today: string): Map<string, Known> {
  return new Map(
    subjects.filter(isPerson).map((subject): [string, Known] => {
      const member = memberships.find((m) => m.providerId === subject.id);
      const theirs = files.filter((f) => f.record.subject.id === subject.id);
      const declined = theirs.filter((f) => f.decision?.outcome === "declined").map((f) => f.decision!.decidedOn);
      const review = theirs.filter((f) => f.decision?.outcome === "approved" && f.record.reason !== "monitoring").at(-1);
      return [
        subject.npi,
        {
          providerId: subject.id,
          name: subject.name,
          formerNames: subject.formerNames,
          profession: subject.profession,
          since: member?.status === "active" ? member.since : null,
          openCase: theirs.find((f) => !f.decision)?.record.id ?? null,
          outSince: member?.status === "ended" ? member.endedOn : (declined.sort().at(-1) ?? null),
          places: subject.locations.map((l) => l.id),
          licensedIn: review ? licensesOn(review, today) : [...new Set(subject.locations.map((l) => l.state))],
        },
      ];
    }),
  );
}

/** The states on the licenses that were checked in a review. Someone from the old records has a license where they work. */
const licensesOn = (review: CaseFile, today: string) => [
  ...new Set(
    evaluate(review, today)
      .lines.filter((line) => line.requirement.id === "license")
      .flatMap((line) => line.readings.filter((r) => r.field === "license_state").map((r) => r.value)),
  ),
];

const invitedOn = async (db: Db, ws: string) =>
  new Map((await db.query<{ npi: string; on: string }>(`select npi, invited_on::text as "on" from credentialing.invitation where workspace_id = $1`, [ws])).map(({ npi, on }) => [npi, on]));

/**
 * Whose name on the exclusion list is still open, or confirmed, on the file of any organization or on their own. A file
 * that was declined counts as well while the person is not back.
 */
function heldBy(subjects: Subject[], files: CaseFile[], today: string): Map<string, Held> {
  const excluded = new Set(subjects.flatMap((s) => (s.kind === "organization" ? s.staff.filter((one) => one.excluded).map((one) => one.id) : [])));
  const held = new Map<string, Held>();
  for (const file of files) {
    const { subject } = file.record;
    if (file.decision && !(isPerson(subject) && excluded.has(subject.npi))) continue;
    for (const line of evaluate(file, today).lines) {
      const who = isPerson(subject) ? line.requirement.id === "exclusion" && subject.npi : line.requirement.per === "staff" && !line.gone && line.target;
      const matches = who ? line.findings.filter((f) => f.kind === "possible_match" && f.resolution?.outcome !== "not_the_same_person") : [];
      if (!who || matches.length === 0 || held.get(who)?.confirmed) continue;
      held.set(who, { caseId: file.record.id, line: line.id, confirmed: matches.some((f) => f.resolution?.outcome === "same_person") });
    }
  }
  return held;
}

/** Everybody at each organization, and where they stand. */
export async function loadColleagues(db: Db, ws: string, today: string, { subjects, memberships, files }: { subjects: Map<string, Subject>; memberships: Membership[]; files: CaseFile[] }): Promise<Map<string, Colleague[]>> {
  const [lines, invited, answers] = await Promise.all([loadRoster(db, ws), invitedOn(db, ws), loadStaffAnswers(db, ws)]);
  const all = [...subjects.values()];
  const places = new Map(all.flatMap((s) => s.locations.map((l) => [l.id, l])));
  const around = { known: knownBy(all, memberships, files, today), invited, held: heldBy(all, files, today), answers, places, today };
  return new Map([...Map.groupBy(lines, (l) => l.organizationId)].map(([id, theirs]) => [id, colleagues(theirs, around)]));
}

export interface Uninvited {
  npi: string;
  name: string;
  profession: string;
  /** The organizations that list them. */
  at: string[];
}

/** Who is on a roster, needs a review and was never asked to apply. For whoever recruits, and it says nothing about anybody's file. */
export async function loadUninvited({ db, workspaceId, person }: Context): Promise<Uninvited[]> {
  if (!mayInvite(person.role)) return [];
  const lines = await db.query<Pick<RosterLine, "npi" | "name" | "profession" | "worksAs" | "listed"> & { at: string }>(
    `select r.npi, r.name, r.profession, r.works_as as "worksAs", r.listed, o.name as at
     from credentialing.roster_line r join credentialing.provider o on o.workspace_id = r.workspace_id and o.id = r.organization_id
     where r.workspace_id = $1 and r.ended_on is null
       and not exists (select from credentialing.provider p where p.workspace_id = $1 and p.npi = r.npi)
       and not exists (select from credentialing.invitation i where i.workspace_id = $1 and i.npi = r.npi)
     order by r.name, o.name`,
    [workspaceId],
  );
  return [...Map.groupBy(lines.filter(needsOwnReview), (l) => l.npi).values()].map((mine) => ({ npi: mine[0].npi, name: mine[0].name, profession: mine[0].profession, at: [...new Set(mine.map((l) => l.at))] }));
}

/** What a list would change. `mark` comes back with the yes, and shows that nothing has moved since. */
export type Compared = { ok: false; problems: string[] } | { ok: true; organization: Organization; comparison: Comparison; mark: string };

async function compareOn(db: Db, ws: string, organizationId: string, text: string, whole: boolean, today: string): Promise<Compared> {
  const [subjects, memberships, files, lines] = await Promise.all([loadSubjects(db, ws), loadMemberships(db, ws), loadFiles(db, ws), loadRoster(db, ws)]);
  const organization = subjects.get(organizationId);
  if (organization?.kind !== "organization") return { ok: false, problems: ["This organization is not here."] };
  const all = [...subjects.values()];
  const roster = lines.filter((l) => l.organizationId === organizationId);
  const others = lines.filter((l) => l.organizationId !== organizationId).map((l) => ({ ...l, of: subjects.get(l.organizationId)!.name }));
  const titles = new Map(roster.filter((l) => l.endedOn === null).map((l) => [l.npi, l.profession]));
  const { rows: list, unread, problems } = readRoster(text, { hospital: organization.facilityType === HOSPITAL, places: organization.locations, titles, today });
  const known = knownBy(all, memberships, files, today);
  const wrong = [...problems, ...contradictions(list, known, new Map(all.filter((s) => !isPerson(s)).map((s) => [s.npi, s.name])))];
  if (wrong.length > 0) return { ok: false, problems: wrong };
  const comparison = compareRoster(roster, list, whole, known, { others, unread });
  return { ok: true, organization, comparison, mark: markOf(organizationId, roster, comparison) };
}

/** Changes nothing. The same role may ask as may say yes. */
export async function compareList(ctx: Context, organizationId: string, text: string, whole: boolean): Promise<Compared> {
  if (mayUpdateRoster(ctx.person.role)) return compareOn(ctx.db, ctx.workspaceId, organizationId, text, whole, dayIn(ctx.now));
  await noteLook(ctx, "refused", null, "Tried to compare a roster. Their role cannot.");
  return { ok: false, problems: ["Your role cannot do this."] };
}

/** The first ten. A list can have hundreds. */
const some = (names: string[]) => (names.length > 10 ? `${names.slice(0, 10).join(", ")} and ${names.length - 10} more` : names.join(", "));

/**
 * Takes the list over. Whoever is new or changed, and not in the network, is looked up on the exclusion list in the same
 * step: a plan may not work with a place that employs an excluded person, and the monthly check can be weeks away.
 */
export const updateRoster = (ctx: Context, organizationId: string, input: { text: string; whole: boolean; mark: string; looked: boolean }): Promise<Result> =>
  onDesk(ctx, "update a roster", COORDINATOR, (change) =>
    change(async ({ tx, log }) => {
      const ws = ctx.workspaceId;
      const today = dayIn(ctx.now);
      await holdFiles(tx, ws);
      const compared = await compareOn(tx, ws, organizationId, input.text, input.whole, today);
      must(compared.ok, compared.ok ? "" : compared.problems[0]);
      const { organization, comparison, mark } = compared;
      must(mark === input.mark, "The roster has changed since you compared. Compare again.");
      must(comparison.added.length + comparison.left.length + comparison.changed.length > 0, "The list says the same as the roster.");
      must(comparison.look.length === 0 || input.looked, "Look at the notes first, and tick that you did.");

      const ended = [...comparison.left.map((line) => ({ line, why: "left" })), ...comparison.changed.map(({ was }) => ({ line: was, why: "changed" }))];
      for (const why of ["left", "changed"])
        await tx.query("update credentialing.roster_line set ended_on = $2::date, ended_why = $3 where workspace_id = $1 and id = any($4::uuid[])", [ws, today, why, ended.filter((e) => e.why === why).map((e) => e.line.id)]);
      await insert(tx, "roster_line", [
        ...comparison.added.map((row) => rows.rosterRow(ws, organizationId, ctx.person.id, { ...row, startedOn: row.startedOn ?? today })),
        ...comparison.changed.map(({ was, now }) => rows.rosterRow(ws, organizationId, ctx.person.id, { ...now, startedOn: now.startedOn ?? was.startedOn })),
      ]);

      const place = (id: string) => organization.locations.find((l) => l.id === id)!.name;
      const names = (list: { name: string; locationId: string }[]) => some(list.map((one) => `${one.name} (${place(one.locationId)})`));
      const said = [
        comparison.added.length > 0 && `New: ${names(comparison.added)}.`,
        comparison.left.length > 0 && `Left: ${names(comparison.left)}.`,
        comparison.changed.length > 0 && `Changed: ${names(comparison.changed.map((c) => c.now))}.`,
      ].filter(Boolean);
      await log("roster", `Updated the roster of ${organization.name}: ${sumUp(comparison)}. ${said.join(" ")}`, { organization: organizationId, left: comparison.left.map((l) => l.id), changed: comparison.changed.map((c) => c.was.id), lookedAt: comparison.look });

      const found = await screenNew(tx, ctx, organizationId, [...comparison.added, ...comparison.changed.map((c) => c.now)].map((row) => row.npi));
      await tellRecruiters(tx, ctx, organization, comparison);
      return [`The roster of ${organization.name} is up to date: ${sumUp(comparison)}.`, found].filter(Boolean).join(" ");
    }),
  );

async function tellRecruiters(tx: Db, ctx: Context, organization: Organization, { added, changed }: Comparison) {
  const wanted = await loadUninvited({ ...ctx, db: tx, person: { ...ctx.person, role: "recruiter" } });
  const nowNeeds = [...added, ...changed.filter(({ was, now }) => !needsOwnReview(was) && needsOwnReview(now)).map((c) => c.now)];
  const fresh = wanted.filter((one) => nowNeeds.some((row) => row.npi === one.npi));
  if (fresh.length === 0) return;
  const recruiters = (await loadPeople(tx, ctx.workspaceId)).filter((p) => p.role === "recruiter");
  const says = `${organization.name} has ${fresh.length === 1 ? "someone" : `${fresh.length} people`} new who ${fresh.length === 1 ? "has" : "have"} to apply: ${some(fresh.map((one) => one.name))}.`;
  await tell(tx, ctx.workspaceId, recruiters.map((p) => ({ to: p.id, kind: "roster", caseId: null, about: `${organization.id} ${sha256(fresh.map((one) => one.npi))}`, says })), ctx.now);
}
