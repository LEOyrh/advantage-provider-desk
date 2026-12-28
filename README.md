# Advantage Provider Desk

This is a credentialing prototype for a small Medicare Advantage plan in Oklahoma. Credentialing is how a health plan checks the identity and qualifications of doctors, nurses and facilities before they join its network.

AI reads the documents, primary sources verify the information, and a named person reviews each item and signs for it.

Most items in a provider's file go through three steps:

| Step | Who does it | What it means |
|---|---|---|
| Read | AI | The value was copied from a document, together with the exact words it came from |
| Verified | A licensing board, registry or federal list | The source returned this result on this date |
| Reviewed | A named person | They compared the two and signed for the item |

Some items need fewer steps, because there's nothing to read or no source to check. A file can't be approved while an item is incomplete, and the people who worked on a file can't approve or decline it.

**[Open the demo](https://advantage-provider-desk.leoyrh.com)** or **[read the docs](https://advantage-provider-desk.leoyrh.com/docs)**. The site only opens from inside the United States. The docs are also in this repository, in [docs](docs/index.md).

## A five-minute tour

When you open the demo you get your own copy of the data, so you can change anything. Use the menu at the top right to switch between people.

1. **Nora Pell, coordinator.** Open Joel Marsh. The AI read the specialty on his board certificate correctly but copied the wrong line, so the app rejected the specialty. Read the certificate yourself and request the missing documents. Then switch to **Joel Marsh** and send them.
2. **Nora Pell** again. Open Renata Kessler-Boyd. Her application says she was never disciplined, but the Texas record shows a disciplinary action under an earlier name.
3. **Ike Sandoval, coordinator.** Open Redbud Trail Home Health and look at its second owner. Confirm that he is the person on the exclusion list, and see how the file changes.
4. **Dr. Marcus Osei, committee chair.** Try to decline Redbud for the wrong reason. Then decline it for one that fits, and name Dr. Ingrid Lund as the second reviewer. Switch to **Dr. Lund** to confirm the decline or send it back.
5. **Ruth Adair, compliance.** Run monthly monitoring. A doctor who was approved last year has been suspended since then.
6. **Nora Pell.** Open **Read a scan** and drag a sample page into the reading area. Two AI models and text recognition software read it, and you decide the values that couldn't be confirmed.
7. **Yourself.** Go back to the home page and choose to apply. Answer the questions, or use the button that fills them in for a fictional doctor. Sign, then open the file as the plan.

## What's real and what isn't

- **Real:** the federal and Oklahoma rules, each with a citation, and the database rules. The AI's readings are real too, including its mistakes. They were recorded from Claude Haiku 5.5 for the sample files, and they come live from two AI models on the **Read a scan** page.
- **Fictional:** every person, clinic and document, apart from [two old documents](docs/architecture/reading.md#the-pages) from public collections. The NPI numbers fail the official check digit, so they can't belong to anyone.
- **Simulated:** the results from boards and federal lists. They come from [one function](src/sources/index.ts), which is where you would connect a real source. The app would also have to [check it in the background](docs/architecture/failures.md#what-to-change-first-for-real-sources), because some sources take a minute or need a phone call. The NPI registry is already real. When an applicant enters a number that can belong to a real person, [the app checks it there](docs/product/applying.md#npi-registry-lookup).

This is a prototype. Applicants can create an account and sign an application. Staff can't sign in yet, and the app must not hold real provider data.

## Read more

| | |
|---|---|
| [Credentialing workflow](docs/product/workflow.md) | The process for individuals and for facilities, and how problems are handled |
| [Applying](docs/product/applying.md) | The application, one question at a time, and what signing it means |
| [Use of AI](docs/product/ai.md) | Where AI helps, what a source must confirm, and what a person decides |
| [Reading documents](docs/architecture/reading.md) | How two AI models, text recognition and a person read a page, and the results of our tests |
| [System overview](docs/architecture/overview.md) | The parts of the system, with diagrams. The pages on the data model, security and failures follow it |
| [Decisions](docs/decisions.md) | What we chose and why, the downsides, our assumptions, and what we left out |
| [Build or buy](docs/product/build-or-buy.md) | What to get from a vendor and what to build |
| [Rules](docs/reference/rules.md) | Every rule with its source, and what couldn't be confirmed |
| [Proof](docs/reference/proof.md) | What the app does about each rule, how we know it works, and what isn't done yet |
| [Costs](docs/version-2/costs.md) | The estimated cost if every provider in Oklahoma joined, and the source of each number |
| [Working with an AI agent](docs/engineering/agent-log.md) | Mistakes made while building, and how they were found |
| [Accounts](docs/architecture/accounts.md) | Signing up and signing in, the limits, and what is stored |
| [Version 2](docs/version-2/design.md) | Staff accounts, recruiting, live reading and notifications |
| [Changelog](docs/changelog.md) | What changed in each version, and how it was checked |

## Where to start in the code

These files show how the app works:

| File | What it does |
|---|---|
| [policy.ts](src/domain/policy.ts) | Lists every requirement with its rule, its source and how long a check stays valid |
| [evaluate/index.ts](src/domain/evaluate/index.ts) | Works out the status of a file from its evidence |
| [ground.ts](src/domain/ground.ts) | Checks that the line the AI copied is in the document and shows the value |
| [decide.ts](src/domain/decide.ts) | Says who can approve or decline a provider, and what the decision has to contain |
| [unit-of-work.ts](src/server/unit-of-work.ts) | Saves a change and its log entry in one transaction |
| [declines.ts](src/server/declines.ts) | Handles the second signature that a decline needs |
| [outbox.ts](src/server/outbox.ts) | Keeps emails until they are sent. If sending fails, the app tries again later |
| [feed.ts](src/server/feed.ts) | Saves each update for the claims system together with the change that caused it. If sending an update fails, the app tries again later |
| [scan.ts](src/extraction/scan.ts) | Asks an AI model to read a scan, and checks the form of its answer |

These are the folders:

```
src/domain       The rules. No AI, no database, no clock
src/extraction   What the AI is asked, and the answers we saved for the sample files
src/server       Everything a person can do, each in one transaction with its log entry
src/sources      Simulated boards and federal lists, and the real NPI registry
src/payer        The simulated claims system
src/db, db       Loading and saving, and the tables with their guards
src/seed         The fictional people and documents
src/app          Pages
src/components   The parts of the pages
src/guide        The guided tour and the explanations of terms
src/geo          The counties and towns for the map of Oklahoma
src/motion       The animations
src/docs, docs   The documentation site, and the pages it is made from
tests            The tests
scripts          Tools, such as the one behind npm run break
```

## Run it

The only requirement is Node 24. Without a `DATABASE_URL`, the app runs a real Postgres database inside the process, and the data is deleted when you stop it.

```
npm install
npm run dev
```

| Command | What it does |
|---|---|
| `npm test` | Tests the rules, commands and database guards against a real Postgres |
| `npm run break` | Breaks a list of safeguards, one at a time in a copy of the project, and checks that a test fails each time |
| `npm run eval` | Scores the recorded AI readings against the known answers |
| `npm run extract` | Runs the model again on the sample documents whose prompt has changed. Needs the Claude command line tool, signed in |
| `npm run migrate` | Sets up a hosted database. Needs `DATABASE_URL` |

## License

Copyright (c) 2026 Leo Yong. All rights reserved. You may read this and run an unmodified copy to evaluate it. You may not copy, change, reuse or publish any of it without written permission. [LICENSE](LICENSE) has the terms.
