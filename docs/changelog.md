# Changelog

What changed in each version, why, and how it was checked. Newest first, with US Central dates. The exact moment each version went live is on the [Deployments](/docs/deployments) page.

## 0.3.0

December 22, 2026

**Added**

- This documentation: 25 pages with search, diagrams and a contents list. The same Markdown files can be read on GitHub.
- The [version 2 design](version-2/design.md) and [what it would cost](version-2/costs.md), based on vendor prices read on December 21.
- A deployment history that the release script writes by itself.
- A restrictive [license](reference/license.md), a copyright line in every source file, and a notice on every page.

**Changed**

- A production build now also updates the database, after the build succeeds. Before, that was a separate step that a person had to remember.
- The progress page became this changelog and the [roadmap](roadmap.md).

**Corrected**

- The progress page dated the fixes below December 22. They were merged late on December 21, Central time.

**How it was checked**

- New tests check every link and diagram in the docs, and that every command, table and setting is written down. Another fails if a source file has no copyright line.
- New breaks for each of those, and for the guard on the deployment history. A test notices every one.
- Every page opened in a browser at desktop and phone width.

## 0.2.0

December 21, 2026

First version on the public site.

**Fixed**

A second AI agent, which had written none of the code, was asked to attack it. It found twelve problems, nine of them serious. All twelve are fixed. Among them:

- The monthly check found a suspended license and told nobody, because that doctor already had a file open.
- Settling a small problem on a line hid a bigger one behind it.
- The fingerprint stored with a decision was not made from the evidence stored with it, so comparing them proved nothing.

**Added**

- Limits on how many demo copies one visitor can open.

**How it was checked**

- 41 new tests were written first, and 35 of them failed on the old code. 193 tests in total, up from 85.
- 93 safeguards broken on purpose, up from 37. A test notices each one.
- Two people signing at once, and the monthly check running during a signature, tried on the hosted database.

[The whole story](engineering/agent-log.md#a-third-one-a-separate-reviewer-found-what-85-passing-tests-did-not).

## 0.1.0

December 21, 2026

First working version. It ran only on a developer's computer.

**Added**

- Research on the rules, [each with its source](reference/rules.md).
- A rules engine with 23 requirements.
- A database that only adds evidence and refuses improper decisions.
- AI reading of 50 sample documents with a real model, scored against the known answers.
- Screens for coordinators, the medical director, the committee chair, compliance and applicants.
- A monthly check that opens a file when something new turns up.
- A script that breaks safeguards on purpose, to prove the tests would notice.

**Changed along the way**

- The first design assumed any checked fact was enough. NCQA lets software collect answers only if staff record that they reviewed them, so a third mark was added.
- License checks moved from the person to each location, because of the tribal health program exemption.
- Nurses' discipline comes from Nursys. The first design asked the doctors' federation about everyone.
