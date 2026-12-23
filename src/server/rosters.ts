// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Db } from "@/db/client";
import { loadFiles, loadMemberships, loadPeople, loadRoster, loadSubjects, type Membership } from "@/db/load";
import * as rows from "@/db/rows";
import { insert } from "@/db/rows";
import { dayIn } from "@/domain/dates";
import { evaluate } from "@/domain/evaluate";
import { staffQuestions } from "@/domain/monitor";
import { HOSPITAL } from "@/domain/policy";
import { colleagues, compareRoster, markOf, needsOwnReview, readRoster, sumUp, type Colleague, type Comparison, type Held, type Known, type RosterLine } from "@/domain/roster";
import type { CaseFile, Organization, Role, Subject } from "@/domain/types";
import { noteLook } from "./access";
import { COORDINATOR, must, onDesk, takeIn, type Context, type Result } from "./commands";
import { mayInvite } from "./invitations";
import { tell } from "./notices";

/**
 * The list of people who work at a hospital or a medical group. It is sent by the organization, read as a whole,
 * compared with what the plan has, and taken over only after somebody has seen what that would change.
 */

export const mayUpdateRoster = (role: Role) => COORDINATOR.includes(role);

/** What the plan knows about people from their own files, by their number. */
function knownBy(subjects: Iterable<Subject>, memberships: Membership[], files: CaseFile[]): Map<string, Known> {
  return new Map(
    [...subjects]
      .filter((subject) => subject.kind === "practitioner")
      .map((subject): [string, Known] => {
        const member = memberships.find((m) => m.providerId === subject.id);
        const theirs = files.filter((f) => f.record.subject.id === subject.id);
        const declined = theirs.filter((f) => f.decision?.outcome === "declined").map((f) => f.decision!.decidedOn);
        return [
          subject.npi,
          {
            providerId: subject.id,
            name: subject.name,
            formerNames: subject.formerNames,
            since: member?.status === "active" ? member.since : null,
            openCase: theirs.find((f) => !f.decision)?.record.id ?? null,
            outSince: member?.status === "ended" ? member.endedOn : (declined.sort().at(-1) ?? null),
          },
        ];
      }),
  );
}

const invitedOn = async (db: Db, ws: string) =>
  new Map((await db.query<{ npi: string; on: string }>(`select npi, invited_on::text as "on" from credentialing.invitation where workspace_id = $1`, [ws])).map(({ npi, on }) => [npi, on]));

/** Whose name on the exclusion list is still open, or confirmed, on the file of any organization. */
const heldBy = (files: CaseFile[], today: string) =>
  new Map(
    files
      .filter((f) => !f.decision && f.record.subject.kind === "organization")
      .flatMap((file) =>
        evaluate(file, today)
          .lines.filter((line) => line.requirement.per === "staff" && !line.gone)
          .flatMap((line) => line.findings.filter((f) => f.kind === "possible_match" && f.resolution?.outcome !== "not_the_same_person").map((f): [string, Held] => [line.target!, { caseId: file.record.id, confirmed: f.resolution?.outcome === "same_person" }])),
      ),
  );

/** Everybody at each organization, and where they stand. */
export async function loadColleagues(db: Db, ws: string, today: string, { subjects, memberships, files }: { subjects: Map<string, Subject>; memberships: Membership[]; files: CaseFile[] }): Promise<Map<string, Colleague[]>> {
  const [lines, invited] = await Promise.all([loadRoster(db, ws), invitedOn(db, ws)]);
  const [known, held] = [knownBy(subjects.values(), memberships, files), heldBy(files, today)];
  return new Map([...Map.groupBy(lines, (l) => l.organizationId)].map(([id, theirs]) => [id, colleagues(theirs, known, invited, held)]));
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

async function compareOn(db: Db, ws: string, organizationId: string, text: string, whole: boolean): Promise<Compared> {
  const [subjects, memberships, files, roster] = await Promise.all([loadSubjects(db, ws), loadMemberships(db, ws), loadFiles(db, ws), loadRoster(db, ws, organizationId)]);
  const organization = subjects.get(organizationId);
  if (organization?.kind !== "organization") return { ok: false, problems: ["This organization is not here."] };
  const { rows: list, problems } = readRoster(text, { hospital: organization.facilityType === HOSPITAL, places: organization.locations });
  if (problems.length > 0) return { ok: false, problems };
  const comparison = compareRoster(roster, list, whole, knownBy(subjects.values(), memberships, files));
  return { ok: true, organization, comparison, mark: markOf(organizationId, roster, comparison) };
}

/** Changes nothing. The same role may ask as may say yes. */
export async function compareList(ctx: Context, organizationId: string, text: string, whole: boolean): Promise<Compared> {
  if (mayUpdateRoster(ctx.person.role)) return compareOn(ctx.db, ctx.workspaceId, organizationId, text, whole);
  await noteLook(ctx, "refused", null, "Tried to compare a roster. Their role cannot.");
  return { ok: false, problems: ["Your role cannot do this."] };
}

/** The first ten. A list can have hundreds. */
const some = (names: string[]) => (names.length > 10 ? `${names.slice(0, 10).join(", ")} and ${names.length - 10} more` : names.join(", "));

/**
 * Takes the list over. Whoever is new and has no file of their own is checked against the exclusion list in the same
 * step: a plan may not work with a place that employs an excluded person, and the monthly check can be weeks away.
 */
export const updateRoster = (ctx: Context, organizationId: string, input: { text: string; whole: boolean; mark: string; looked: boolean }): Promise<Result> =>
  onDesk(ctx, "update a roster", COORDINATOR, (change) =>
    change(async ({ tx, log }) => {
      const ws = ctx.workspaceId;
      const today = dayIn(ctx.now);
      await tx.query("select id from credentialing.credential_case where workspace_id = $1 order by id for no key update", [ws]);
      const compared = await compareOn(tx, ws, organizationId, input.text, input.whole);
      must(compared.ok, compared.ok ? "" : compared.problems[0]);
      const { organization, comparison, mark } = compared;
      must(mark === input.mark, "The roster has changed since you compared. Compare again.");
      must(comparison.added.length + comparison.left.length + comparison.changed.length > 0, "The list says the same as the roster.");
      must(comparison.look.length === 0 || input.looked, "Look at the notes first, and tick that you did.");

      const ended = [...comparison.left.map((line) => ({ line, why: "left" })), ...comparison.changed.map(({ was }) => ({ line: was, why: "changed" }))];
      for (const why of ["left", "changed"])
        await tx.query("update credentialing.roster_line set ended_on = greatest($2::date, started_on), ended_why = $3 where workspace_id = $1 and id = any($4::uuid[])", [ws, today, why, ended.filter((e) => e.why === why).map((e) => e.line.id)]);
      await insert(tx, "roster_line", [
        ...comparison.added.map((row) => rows.rosterRow(ws, organizationId, ctx.person.id, { ...row, startedOn: row.startedOn ?? today })),
        ...comparison.changed.map(({ was, now }) => rows.rosterRow(ws, organizationId, ctx.person.id, { ...now, profession: now.profession || was.profession, startedOn: now.startedOn ?? was.startedOn })),
      ]);

      const place = (id: string) => organization.locations.find((l) => l.id === id)!.name;
      const names = (list: { name: string; locationId: string }[]) => some(list.map((one) => `${one.name} (${place(one.locationId)})`));
      const said = [
        comparison.added.length > 0 && `New: ${names(comparison.added)}.`,
        comparison.left.length > 0 && `Left: ${names(comparison.left)}.`,
        comparison.changed.length > 0 && `Changed: ${names(comparison.changed.map((c) => c.now))}.`,
      ].filter(Boolean);
      await log("roster", `Updated the roster of ${organization.name}: ${sumUp(comparison)}. ${said.join(" ")}`, { organization: organizationId, left: comparison.left.map((l) => l.id), changed: comparison.changed.map((c) => c.was.id) });

      const found = await screen(tx, ctx, organizationId, new Set(comparison.added.map((row) => row.npi)));
      await tellRecruiters(tx, ctx, organization, comparison);
      return [`The roster of ${organization.name} is up to date: ${sumUp(comparison)}.`, found].filter(Boolean).join(" ");
    }),
  );

/** Asks the exclusion list about the new ones. An organization whose file is open has them as lines there already. */
async function screen(tx: Db, ctx: Context, organizationId: string, added: Set<string>): Promise<string | null> {
  const ws = ctx.workspaceId;
  const [subjects, files, memberships, people] = await Promise.all([loadSubjects(tx, ws), loadFiles(tx, ws), loadMemberships(tx, ws), loadPeople(tx, ws)]);
  const organization = subjects.get(organizationId) as Organization;
  const theirs = files.filter((f) => f.record.subject.id === organizationId);
  if (!memberships.some((m) => m.providerId === organizationId && m.status === "active")) return null;
  const questions = staffQuestions(organization, (npi) => added.has(npi));
  if (questions.length === 0) return null;
  const { hits } = await takeIn(tx, ctx, { subject: organization, theirs, questions, people, because: "a new roster" });
  return hits.length === 0 ? `${questions.length === 1 ? "The new person is" : `All ${questions.length} new people without a file are`} not on the exclusion list.` : `Look at this now: ${hits.join(" ")}`;
}

async function tellRecruiters(tx: Db, ctx: Context, organization: Organization, { added, changed }: Comparison) {
  const wanted = await loadUninvited({ ...ctx, db: tx, person: { ...ctx.person, role: "recruiter" } });
  const fresh = wanted.filter((one) => [...added, ...changed.map((c) => c.now)].some((row) => row.npi === one.npi));
  if (fresh.length === 0) return;
  const recruiters = (await loadPeople(tx, ctx.workspaceId)).filter((p) => p.role === "recruiter");
  const says = `${organization.name} has ${fresh.length === 1 ? "someone" : `${fresh.length} people`} new who ${fresh.length === 1 ? "has" : "have"} to apply: ${some(fresh.map((one) => one.name))}.`;
  await tell(tx, ctx.workspaceId, recruiters.map((p) => ({ to: p.id, kind: "roster", caseId: null, about: `${organization.id} ${fresh.map((one) => one.npi).join(" ")}`, says })), ctx.now);
}
