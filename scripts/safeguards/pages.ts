// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { NEVER, inFile, type Safeguard } from "./safeguard";

/** Pages, components, the guided tour and the documentation site. */
export const pages: Safeguard[] = [
  ...inFile("docs/architecture/data-model.md", [
    ["forget to write down a table", "| `monitoring_run` |", "| `run` |"],
  ]),
  ...inFile("docs/architecture/overview.md", [
    ["link to a page that is not there", "(security.md#where-each-rule-is-enforced)", "(security.md#where-each-rule-lives)"],
  ]),
  ...inFile("docs/architecture/reading.md", [
    ["draw a diagram without saying what it shows", "%% The model receives one document", "%% A\nflowchart TD\n%% The model receives one document"],
  ]),
  ...inFile("docs/changelog.md", [
    ["release a version the changelog does not have", "page has the time of each release.", "page has the time of each release.\n\n## 0.2.9"],
  ]),
  ...inFile("docs/reference/commands.md", [
    ["forget to write down a command", "### checkByHand", "### byHand"],
  ]),
  ...inFile("docs/reference/proof.md", [
    ["name a safeguard that is not there", "`let a facility in without a license`", "`let a clinic in without a license`"],
  ]),
  ...inFile("docs/setup.md", [
    ["forget to write down a setting", "| `DATABASE_URL` | Only when hosted | The address of the Postgres database. `POSTGRES_URL` works too |", ""],
  ]),
  ...inFile("src/app/(account)/account/page.tsx", [
    ["call a wrong password a sign-in", "wrong_password: \"Someone entered a wrong password\"", "wrong_password: \"Signed in\""],
  ]),
  ...inFile("src/app/(account)/actions.ts", [
    ["let someone look around while accounts are closed", "Promise<FormState> {\n  if (!accountsOpen()) return CLOSED;\n", "Promise<FormState> {\n"],
    ["open a second account for someone who is signed in", "  if (await currentAccount()) redirect(\"/apply\");\n", ""],
  ]),
  ...inFile("src/app/(account)/layout.tsx", [
    ["show the forms while accounts are closed", "{accountsOpen() ? (", "{accountsOpen() || true ? ("],
  ]),
  ...inFile("src/app/(apply)/actions.ts", [
    ["send a browser wherever the form says", "isStep(to) ? `/apply/${to}`", "to ? `/apply/${to}`"],
    ["hold someone on a part they want to leave", "  if (leaving) return go(leaving);\n  return saved.ok", "  return saved.ok"],
    ["hold someone back for half a job", "    if (leaving) return go(leaving);\n    if (!added.ok)", "    if (!added.ok)"],
    ["show an old answer after the back button", "  revalidatePath(\"/(apply)\", \"layout\");\n", ""],
    ["show a stranger who was invited", `if (letter.used) return { state: "used", from };`, ""],
    ["leave the email about a signature lying around", "  deliverSoon();\n  return go(", "  return go("],
  ]),
  ...inFile("src/app/(apply)/apply/sent/[id]/copy/route.ts", [
    ["leave the form out of the copy", "[signed.document, ", "["],
  ]),
  ...inFile("src/app/(apply)/layout.tsx", [
    ["show the application while accounts are closed", "{accountsOpen() ? ", "{accountsOpen() || true ? "],
  ]),
  ...inFile("src/app/(desk)/alerts/page.tsx", [
    ["pass the mock-up of the alerts off as real", "<strong>This page is a mock-up.</strong>", ""],
    ["leave out that nothing is watching", "The alerts below are examples, and automatic alerts are not built yet. Anything you enter here is not saved.", ""],
  ]),
  ...inFile("src/app/(desk)/cases/[id]/page.tsx", [
    ["hide a question whose item has left the file", "state.leftover.length > 0 && ", "false && "],
    ["show the files to whoever recruits", 'person.role === "recruiter" || (person.role === "applicant" && person.caseId !== id)', 'person.role === "applicant" && person.caseId !== id'],
    ["show a file without writing down who saw it", '  await logAccess(session, "opened", id, "Opened the file.");\n', ""],
    ["show a file when it cannot be written down", '"Opened the file.");', '"Opened the file.").catch(() => {});'],
    ["forget who tried to open somebody else's file", '    await logAccess(session, "refused", id, "Tried to open a file they do not have access to.");\n', ""],
  ]),
  ...inFile("src/app/(desk)/feed/prc/providers.csv/route.ts", [
    ["give out the file for PRC without a line in the log", '  await logAccess(session, "downloaded", null, "Downloaded the provider file for PRC.");\n', ""],
  ]),
  ...inFile("src/app/(desk)/feed/claims-card.tsx", [
    ["offer to send a change again that claims can only reject", "waiting.length + refused.length > forAddress.length", "waiting.length + refused.length > 0"],
    ["say that everything was received while claims rejects a change", "waiting.length + refused.length === 0 ?", "waiting.length === 0 ?"],
  ]),
  ...inFile("src/app/(desk)/log/download/route.ts", [
    ["give a copy of the log to anyone", "if (!session || !mayReadLooks(session.person.role))", "if (!session)"],
    ["take a copy of the log without a line in it", '  await logAccess(session, "downloaded", wanted.file, narrowed ? "Downloaded part of the log." : "Downloaded the log.");\n', ""],
    ["give a copy of the log when it cannot be written down", ': "Downloaded the log.");', ': "Downloaded the log.").catch(() => {});'],
    ["pass a part of the log off as all of it", "some((value) => value !== null)", "some(() => false)"],
    ["forget which file the copy was about", '"downloaded", wanted.file,', '"downloaded", null,'],
    ["pass the copy of a full log off as complete", "if (await looksAreFull(session)) lines.unshift(", "if (false) lines.unshift("],
    ["cut the copy of the log short", "LIMITS.changes + LIMITS.looks", "300"],
    ["let another site start the download", '!["same-origin", "none", null].includes(request.headers.get("sec-fetch-site"))', "false"],
    ["write a line about a copy that nobody got", "new Response(null, { status: 405", "new Response(null, { status: 200"],
    ["spoil every accent in Excel", "`\\uFEFF${asCsv", "`${asCsv"],
  ]),
  ...inFile("src/app/(desk)/log/page.tsx", [
    ["say nothing when the log is full", "all && (await looksAreFull(session)) && (", "false && ("],
  ]),
  ...inFile("src/app/(desk)/network/[id]/page.tsx", [
    ["show a profile without writing down who saw it", '  await logAccess(session, "opened", files.at(-1)?.record.id ?? null, `Opened the profile of ${subject.name}, NPI ${subject.npi}.`);\n', ""],
    ["show a profile when it cannot be written down", "NPI ${subject.npi}.`);", "NPI ${subject.npi}.`).catch(() => {});"],
    ["forget which profile someone tried to open", "`open the profile of ${subject.name}, NPI ${subject.npi}`", '"open a profile"'],
    ["forget which file a profile belongs to", "files.at(-1)?.record.id ?? null", "null"],
  ]),
  ...inFile("src/app/(desk)/network/[id]/roster/page.tsx", [
    ["open the roster form to every role", "if (!mayUpdateRoster(person.role)) redirect(", "if (false) redirect("],
  ]),
  ...inFile("src/app/(desk)/network/county-counts.tsx", [
    ["name a county when nobody chose one", 'county === null ? "There are no providers in the network yet." : ', ""],
  ]),
  ...inFile("src/app/(desk)/network/staffing.tsx", [
    ["say of someone who is excluded that only the name is the same", 'count("held") - excluded', 'count("held")'],
  ]),
  ...inFile("src/app/(desk)/overview/open-work.tsx", [
    ["say that files wait for a decision when there are none", 'ready.length > 0 && " All', '" All'],
  ]),
  ...inFile("src/app/(desk)/overview/page.tsx", [
    ["call a new finding recredentialing on the overview", "due === again ? ", "due > 0 ? "],
  ]),
  ...inFile("src/app/(desk)/queue/page.tsx", [
    ["show the chair the same file twice", '.filter((i) => !mine.includes(i)), ""],\n        ["Decided"', ', ""],\n        ["Decided"'],
    ["leave a decline out of the queue of its second reviewer", "...(toReview.length > 0 ? ", "...(toReview.length < 0 ? "],
  ]),
  ...inFile("src/app/(desk)/rules/page.tsx", [
    ["say twice that a rule is for each owner", 'r.per === "location" && ', '(r.per === "location" || r.per === "owner") && '], ["leave out that a license is for each location", 'r.per === "location" && ', 'r.per === "subject" && '],
  ]),
  ...inFile("src/app/(desk)/scans/page.tsx", [
    ["offer everyone the button to have a scan read", 'const mayRead = person.role === "coordinator";', "const mayRead = true;"],
  ]),
  ...inFile("src/app/actions.ts", [
    ["give the tour on a desk that belongs to somebody", "if (!stop || session.owned) return;", "if (!stop) return;"],
    ["take any word from a browser for a stop of the tour", "Number.isInteger(index) ? STOPS[index] : undefined", "STOPS[index]"],
    ["leave people as somebody else after the tour", "  if (!person || session.owned) return;\n  await rememberPerson(person.id);\n", "  if (!person || session.owned) return;\n"],
    ["end the tour on a desk that belongs to somebody", "if (!person || session.owned) return;", "if (!person) return;"],
    ["send a recruiter to a page they cannot open after the tour", 'person.role === "recruiter" ? "/invitations" : null', "null"],
    ["apply again without being asked for the password", "if (signer && !signer.ok) return signer;\n  const result = await again.applyAgain(", "const result = await again.applyAgain("],
    ["sign a recredentialing form without being asked for the password", "if (signer && !signer.ok) return signer;\n  return finish(reviews.signReview(", "return finish(reviews.signReview("],
    ["leave somebody on the old file after they applied again", "  await rememberPerson(result.caseId);\n  redirect(`/cases/${result.caseId}`);", "  redirect(`/cases/${result.caseId}`);"],
    ["save a change and leave claims for the hourly run", "    await tellClaims();\n", ""],
    ["send what waits as soon as claims is turned on again", "  if (result.ok) refresh();\n  return result;", "  if (result.ok) await tellClaims();\n  return result;"],
    ["forget the address when someone starts over", "workspaces.startOver(session.db, session.workspaceId, from)", "workspaces.startOver(session.db, session.workspaceId, null)"],
    ["start over as often as anyone likes", '  if (!(await workspaces.mayStartOver(session.db, from))) redirect("/?busy=today");\n', ""],
    ["throw away what someone signed by starting over", 'if (session.owned) redirect("/queue");', ""],
    ["put the code of an invitation in the request log", "/invite#${made.code}", "/invite?code=${made.code}"],
    ["leave the email about a change lying around", "    deliverSoon();\n", ""],
    ["send the values on a page to someone who cannot open it", "  if (!result.ok && !opensFiles(session.person.role)) return result;\n", ""],
    ["go on counting a notice that was opened", '  revalidatePath("/(desk)", "layout");\n', ""],
    ["say that the recruiter was somebody else first", "await rememberWorkspace(samples, recruits ? RECRUITER : undefined);\n  } else if (recruits)", "await rememberWorkspace(samples);\n  }\n  if (recruits)"],
  ]),
  ...inFile("src/app/api/sweep/route.ts", [
    ["never send again what claims did not answer", "sendEverywhere(db)", "Promise.resolve(0)"],
    ["run the hourly job for anyone while it has no secret", "if (!secret || !same(", "if (secret && !same("],
    ["run the hourly job for anyone who sends something", "!same(request.headers.get(\"authorization\") ?? \"\", `Bearer ${secret}`)", 'request.headers.get("authorization") === null'],
    ["stop the hourly job at the first step that fails", "      failed.push(name);", "      throw error;"],
    ["say that the hourly job went well when it did not", "{ status: failed.length > 0 ? 500 : 200 }", "{ status: 200 }"],
  ]),
  ...inFile("src/app/directory/[id]/serve.ts", [
    ["date a file to a few seconds from now", "Math.min(found.changedAt.getTime(), Date.now())", "found.changedAt.getTime()"],
    ["send the whole directory to a crawler that has it", "if (hasIt(request.headers, tag, found.changedAt))", "if (Date.now() < 0)"],
    ["go by the date when the tag says that the file changed", "if (tags !== null) return", "if (tags?.includes(tag)) return"],
    ["believe a crawler that has it from the future", "since <= Date.now() && ", ""],
  ]),
  ...inFile("src/app/globals.css", [
    ["write grey text too light to read", "--color-soft: #565866;", "--color-soft: #83858f;"],
    ["write amber text too dark to read on a dark surface", "--color-wait: #ffd28a;", "--color-wait: #a8741a;"],
    ["mark a new notice so that nobody can read it", "--color-marker: rgb(95 224 220 / 0.2);", "--color-marker: #c9f7ef;"],
    ["hide the buttons from someone who asked for less motion", "  .btn {\n    transition: none;\n  }\n  .scan-light {", "  .btn,\n  .scan-light {"],
  ]),
  ...inFile("src/components/account-form.tsx", [
    ["show a password while it is typed", "(shown ? \"text\" : \"password\")", "\"text\""],
    ["lose the code from the link", "value={code ?? \"\"}", "value=\"\""],
  ]),
  ...inFile("src/components/alerts.tsx", [
    ["show one made-up alert without its mark", '    <p className="mb-1 w-fit rounded bg-marker px-1.5 text-sm">Example</p>\n', ""],
  ]),
  ...inFile("src/components/answers.tsx", [
    ["leave what was typed behind when someone jumps to another part", 'form={PART} name="to" value={id}', 'name="to" value={id}'],
  ]),
  ...inFile("src/components/applicant.tsx", [
    ["go on asking on the page of a closed file", "file.decision ? [] : awaited(file, state)", "awaited(file, state)"],
    ["go on asking on the page for a paper that nobody needs any more", "awaited(file, state)", "file.requests.filter((r) => !file.documents.some((d) => d.requestId === r.id))"],
    ["ask for a signature by the day of another question", "form?.state === \"with_applicant\" ? awaitedOn(file, form)!.dueOn : null", "open[0]?.dueOn ?? null"],
    ["ask for a signature by the day of an older question on the same form", "form?.state === \"with_applicant\" ? awaitedOn(file, form)!.dueOn : null", "form ? (awaitedOn(file, form)?.dueOn ?? null) : null"],
  ]),
  ...inFile("src/components/apply-form.tsx", [
    ["forget a yes when someone looks something up", '          <input type="hidden" name={name} value="yes" />\n', ""],
    ["send a signature with another name on it", "if (!matches) wrong.typedName", "if (!name) wrong.typedName"],
    ["send a signature without the box", 'if (!data.has("agreed"))', `if (${NEVER})`],
    ["send a signature without the password", 'if (password !== "not asked" && !data.get("password"))', `if (${NEVER})`],
    ["say about a job only that something is wrong", '<Wrong id={`${id}-to`}>{to.wrong}</Wrong>', '<Wrong id={`${id}-to`}>{undefined}</Wrong>'],
    ["make no look chosen before anyone chose", "choice(value === \"no\" && !yes)", "choice(value !== \"yes\")"],
    ["send a yes for a no", "name={name} value=\"no\"", "name={name} value=\"yes\""],
    ["tell a person that they only look around", "{password && <p", "{<p"],
    ["leave someone who looks around without a password", " defaultValue={password ?? undefined}", ""],
  ]),
  ...inFile("src/components/evidence/from-source.tsx", [
    ["show the second person what the first one saw", "if (line.hidden) return <p>", "if (Date.now() < 0) return <p>"],
  ]),
  ...inFile("src/components/evidence/problem.tsx", [
    ["show compliance why a Data Bank finding was settled", "{reads ? resolution.reason : \"The reason is visible only to people who can open this result.\"}", "{resolution.reason}"],
  ]),
  ...inFile("src/components/feed.tsx", [
    ["take whoever saves a language for somebody who has said the last name", "listing?.lastName) ?? \"\"}", "listing?.lastName) ?? names[0]}"],
  ]),
  ...inFile("src/components/follow.tsx", [
    ["show another item after somebody signs the open one", 'queueMicrotask(() => window.history.replaceState(null, "", address.pathname + address.search + address.hash));', ""],
    ["lose the open item after a switch to another person", "address.hash));\n  });", "address.hash));\n  }, [watch]);"],
    ["change the address before the router can notice it", 'queueMicrotask(() => window.history.replaceState(null, "", address.pathname + address.search + address.hash));', 'window.history.replaceState(null, "", address.pathname + address.search + address.hash);'],
  ]),
  ...inFile("src/components/proposed.tsx", [
    ["show the form of the second reviewer to everybody", "person.id === proposed.reviewer ? (", "person.id !== \"\" ? ("],
    ["show the button to withdraw a decline to everybody", "{person.id === proposed.by && (", "{person.id !== \"\" && ("],
    ["keep from the chair why a decline came back", " Reason: {one.end.reason}", ""],
  ]),
  ...inFile("src/components/remedy.tsx", [
    ["leave out of the page who a question about a removed item was about", "{targetNameOf(file, e.lineId) && ", "{false && "],
    ["show the forms to people who cannot use them", "works ? formFor(way, props) : null", "formFor(way, props)"],
    ["offer a question to someone who has to stay out", " && !mustStayIndependent(p, file, people)", ""],
    ["offer the answer to someone who was not asked", "open && e.to === person.id ? (", "open ? ("],
    ["show compliance a question about a Data Bank result", "asked.length > 0 && !mayRead(person, file, line)", "Date.now() < 0"],
    ["offer to resolve a Data Bank finding to a coordinator who may not open it", "  if (!mayRead(person, file, line)) return null;\n", ""],
    ["choose a status before anybody has looked", 'className="field" required defaultValue=""', 'className="field"'],
  ]),
  ...inFile("src/components/review-form.tsx", [
    ["send a second application to the full review", "action={again ? applyAgain : signReview}", "action={signReview}"],
    ["send a full review with an answer missing", "return problemsIn(values).length > 0;", "return false;"],
    ["show a review in red before anybody has done anything", "wrong: tried || looked.has(field) ? wrong.get(field) : undefined", "wrong: wrong.get(field)"],
  ]),
  ...inFile("src/components/roster.tsx", [
    ["say that staff may see members at a hospital that is not in the network", "{open ? ", "{true ? "],
  ]),
  ...inFile("src/components/scans/reader-steps.tsx", [
    ["leave out on the page that an answer about a scan is an earlier one", '"The AI model is not available right now, so this is a recorded result."', '"Live."'],
    ["leave out on the page that text recognition used the saved words", 'page.text?.how === "recorded"', "Date.now() < 0"],
  ]),
  ...inFile("src/components/scans/value-to-review.ts", [
    ["ask about the name on a scan before the license number", "open.find((v) => v.field === REVIEW_FIRST) ?? ", ""],
    ["leave no way to correct an answer about a scan", "forPerson.find((v) => v.field === picked)", "open.find((v) => v.field === picked)"],
  ]),
  ...inFile("src/components/signed.tsx", [
    ["claim a signature of the second reviewer on a decline from before", "{confirmed && (\n", "{(confirmed ??= { reviewer: decision.fairnessReviewer ?? \"\" } as never) && (\n"],
  ]),
  ...inFile("src/components/use-checked.ts", [
    ["say nothing about a wrong box until someone goes on", "    if (!isEmpty(box) || problem(key)) lookAt(key);\n", ""],
    ["complain about every empty box someone passes", "if (!isEmpty(box) || problem(key)) lookAt(key);", "lookAt(key);"],
    ["complain about a date that is half typed", "if (!box || box.contains(event.relatedTarget)) return;", "if (!box) return;"],
    ["leave an error standing after it was put right", 'if (problem(key) || target.type === "radio") lookAt(key);', 'if (target.type === "radio") lookAt(key);'],
    ["look at one box of a job and forget the others", "Object.fromEntries([...new Set([...Object.keys(before), key])].map((k) => [k, now[k] ?? null]))", "({ ...before, [key]: now[key] ?? null })"],
    ["send a part with something wrong in it", "    event.preventDefault();\n    setFound(wrong);", "    setFound(wrong);"],
    ["leave someone to look for the problem", '?.focus();\n  }, [state, stops]);', ';\n  }, [state, stops]);'],
    ["ask for everything before someone may go back", 'if (!typed.has(key) || "anyway" in by.dataset)', 'if ("anyway" in by.dataset)'],
    ["lose something typed wrong without a word", 'if (!typed.has(key) || "anyway" in by.dataset) delete', "delete"],
    ["lose half a job without a word", "      if (together.some((key) => typed.has(key))) together.forEach((key) => typed.add(key));\n", ""],
    ["hold back someone who wants to leave it out", ' || "anyway" in by.dataset', ""],
    ["comment on a name that is half typed", 'if (key === "npi" || key === "orgNpi" || cautions[key]) ', ""],
  ]),
  ...inFile("src/docs/diagram.ts", [
    ["leave a stray piece of line in a diagram", "near(kept.at(-2)![axis], point[axis]))) kept.pop();", "near(kept.at(-2)![axis], point[axis]))) break;"],
    ["leave a long loose piece of line in a diagram", "for (const line of drawing.lines) line.points = withoutDetours(line.points);", ""],
    ["correct a drawing that has no usable positions", "if (!places.flat().every(Number.isFinite)) return svg;", ""],
    ["draw an arrow along the top of a box", "if (!alongTop(p, q)) continue;", "if (p || alongTop(p, q)) continue;"],
    ["draw a line through a box in a diagram", "if (inTheWay(line, label, drawing) <= before.trouble) return true;", "if (before) return true;"],
    ["leave the word next to a line where the line used to be", "moveLabel(label, across, place);", "void moveLabel;"],
  ]),
  ...inFile("src/docs/rank.ts", [
    ["find sections that have only one of the words", "scores.includes(0) ? 0 : ", ""],
  ]),
  ...inFile("src/docs/read.ts", [
    ["send a link in the docs to the wrong page", "path.posix.dirname(from)", '"."'],
    ["leave half a page out of search", "headings.map((heading, i) => {", "headings.slice(0, 1).map((heading, i) => {"],
  ]),
  ...inFile("src/motion/diagram-view.tsx", [
    ["highlight only the boxes that a box leads to", "filter(({ from, to }) => from === id || to === id)", "filter(({ from }) => from === id)"],
  ]),
  ...inFile("src/motion/path.ts", [
    ["draw a line through the text on a phone", "if (to < from) return [];", `if (${NEVER}) return [];`],
  ]),
  ...inFile("src/motion/play.ts", [
    ["move things for someone who asked for less motion", 'if (matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};', ""],
    ["start an animation on a page that is gone", "if (stopped || !anime) return;", "if (!anime) return;"],
  ]),
];
