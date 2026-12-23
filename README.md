# Advantage Provider Desk

A prototype for credentialing at a small Medicare Advantage plan in Oklahoma: checking that doctors, nurses and facilities are who they say they are before the plan pays them.

**AI reads it. The source confirms it. A person signs for it.**

Each requirement in a provider's file carries three marks:

| Mark | Who makes it | What it means |
|---|---|---|
| Read | AI | It copied this value from a document, with the exact words it came from |
| Checked | A licensing board, registry or federal list | It gave this answer, on this date |
| Reviewed | A named person | They compared the two and signed for it |

A missing mark is work left to do. A file with one missing cannot be approved, and nobody who worked on a file can be the one who decides it.

**[Open the demo](https://advantage-provider-desk.leoyrh.com)** or **[read the docs](https://advantage-provider-desk.leoyrh.com/docs)**. The docs are also here, in [docs](docs/index.md).

## A five-minute tour

Open the demo and you get your own copy of the data, so change anything. The menu at the top right switches who you are.

1. **Nora Pell, coordinator.** Open Joel Marsh. The AI's reading of his board certificate was refused because its quote did not show the value. Read it yourself, ask him for the missing papers, then switch to **Joel Marsh** and send them.
2. **Nora Pell** again. Open Renata Kessler-Boyd. Her application says she was never disciplined. Texas says otherwise, under an earlier name.
3. **Ike Sandoval, coordinator.** Open Redbud Trail Home Health and look at its second owner. Confirm he is the person on the exclusion list, and see what that does to the file.
4. **Dr. Marcus Osei, committee chair.** Try to decline Redbud for the wrong reason.
5. **Ruth Adair, compliance.** Run the monthly check. A doctor approved last year has been suspended since.
6. **Nora Pell.** Choose **Read a scan** and drag a page to the reader. Two AIs and a text reader go over it, and you settle what they cannot.
7. **Yourself.** Go back to the home page and choose Apply. Answer the questions, or let the button fill them in for a doctor who does not exist. Sign, then open the file as the plan.

## What is real and what is not

- **Real:** the federal and Oklahoma rules, each with a citation. The AI's readings, mistakes included: recorded from Claude Haiku 5.5 for the sample files, and live from two AIs under **Read a scan**. The database rules.
- **Made up:** every person, clinic and document, apart from [two old papers](docs/architecture/reading.md#the-pages) from public collections. The NPI numbers fail the official check digit, so they cannot belong to anyone.
- **Simulated:** the answers from boards and federal lists. They sit behind [one function](src/sources/index.ts) that a real connection would replace. The NPI registry is the exception: when an applicant enters a number that can belong to a real person, [the real one is asked](docs/product/applying.md#the-npi-registry-is-real).

This is a prototype. Applicants can make an account and sign an application. Staff cannot sign in yet, and it must not hold real provider data.

## Read more

| | |
|---|---|
| [How a file moves](docs/product/workflow.md) | The process, for individuals and for facilities, and what happens when something goes wrong |
| [Applying](docs/product/applying.md) | The application, one question at a time, and what signing it means |
| [What AI may do](docs/product/ai.md) | Where AI helps, what a source must confirm, what a person decides |
| [Reading documents](docs/architecture/reading.md) | Two AIs, a text reader and a person, and what each got right |
| [System overview](docs/architecture/overview.md) | The parts, with diagrams. Data model, security and failures follow it |
| [Decisions](docs/decisions.md) | What was chosen and what it costs, assumptions, what was left out |
| [Build or buy](docs/product/build-or-buy.md) | What to get from a vendor and what to build |
| [Rules](docs/reference/rules.md) | Every rule with its source, and what could not be confirmed |
| [Proof](docs/reference/proof.md) | What the app does about each rule, how we know it works, and what is not done yet |
| [Costs](docs/version-2/costs.md) | The bill if every provider in Oklahoma joined, and where each number comes from |
| [Working with an AI agent](docs/engineering/agent-log.md) | Mistakes made while building, and what caught them |
| [Accounts](docs/architecture/accounts.md) | Signing up and in, the limits, and what is kept |
| [Version 2](docs/version-2/design.md) | Staff accounts, recruiting, live reading and notifications |
| [Changelog](docs/changelog.md) | What changed in each version, and how it was checked |

## Where things are

```
src/domain       The rules. No AI, no database, no clock. Start with evaluate.ts
src/extraction   What the AI is asked, how its answer is checked, what it said
src/server       Everything a person can do, each in one transaction with its log line
src/sources      Simulated boards and federal lists, and the real NPI registry
src/db, db       Loading and saving, and the tables with their guards
src/seed         The made-up people and documents
src/app          Pages
src/docs, docs   The documentation site, and the pages it is made from
```

## Run it

Needs Node 24. Nothing else: without a `DATABASE_URL` it runs a real Postgres inside the process, and the data is gone when you stop it.

```
npm install
npm run dev
```

| Command | What it does |
|---|---|
| `npm test` | Rules, commands and database guards, against a real Postgres |
| `npm run break` | Breaks a list of safeguards on purpose, one at a time in a copy of the project, and checks that a test goes red |
| `npm run eval` | Scores the recorded AI readings against the known answers |
| `npm run extract` | Runs the model on every document again. Needs the Claude command line tool, signed in |
| `npm run migrate` | Sets up a hosted database. Needs `DATABASE_URL` |

## License

Copyright (c) 2026 Leo Yong. All rights reserved. You may read this and run an unmodified copy to evaluate it. You may not copy, change, reuse or publish any of it without written permission. [LICENSE](LICENSE) has the terms.
