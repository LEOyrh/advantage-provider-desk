# Introduction

Advantage Provider Desk is a prototype for provider credentialing at a small Medicare Advantage plan. It checks that a doctor, nurse or facility is who they say they are, and is allowed to be paid by Medicare, before the plan pays them.

**AI reads it. The source confirms it. A person signs for it.**

## The problem

The facts about a provider arrive as applications, certificates and board web pages. Staff retype them, compare them by eye and chase what is missing. When an auditor asks two years later why a provider was approved, the answer is spread across inboxes.

Most of that work is reading and comparing. A small part is judgment. This prototype keeps the two apart, and keeps a name on every judgment.

## The idea

Every requirement in a file carries three marks.

| Mark | Who makes it | What it says | What it can never do |
|---|---|---|---|
| Read | AI | This value is in the document, in these exact words | Set a status, clear a problem, suggest a decision |
| Checked | A licensing board, registry or federal list | This is our answer, on this date | Say what a contradiction means |
| Reviewed | A named person | I compared the two and I stand behind it | Decide a file they worked on |

A missing mark is work left to do. A file with one missing cannot be approved.

## Where to go

| You want to | Read |
|---|---|
| See it work | [Five-minute tour](tour.md) |
| Find a certain part | [What it covers](coverage.md) |
| Understand the process | [How a file moves](product/workflow.md) |
| Apply as a doctor would | [Applying](product/applying.md) |
| Know where AI stops | [What AI may do](product/ai.md) |
| See how it is built | [System overview](architecture/overview.md) |
| Question the choices | [Decisions](decisions.md) |
| Check the regulations | [Credentialing rules](reference/rules.md) |
| See each rule proven | [Proof for each rule](reference/proof.md) |
| See what follows from a decision | [Directory and claims](architecture/feed.md) |
| Know what it would cost | [What it costs to run](version-2/costs.md) |
| See what would go to production | [Version 2 design](version-2/design.md) |

## What is real

- **Real:** the federal and Oklahoma rules, each with a citation. The AI's readings, mistakes included: recorded from Claude Haiku 5.5 for the sample files, live from two AIs under **Read a scan**, and live on a file of your own. The database guards on who may decide and what may change.
- **Made up:** every person, clinic and document, apart from [two old papers](architecture/reading.md#the-pages) from public collections. The NPI numbers fail the official check digit, so they cannot belong to anyone.
- **Simulated:** the claims system, and the answers from boards and federal lists. Each sits behind one function that a real connection would replace. The NPI registry is the exception: when an applicant enters a number that can belong to a real person, [the real one is asked](product/applying.md#the-npi-registry-is-real).

> This is a prototype. Applicants can make an account and sign an application. Staff cannot sign in yet, and it must not hold real provider data.
