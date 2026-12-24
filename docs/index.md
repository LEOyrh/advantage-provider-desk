# Introduction

Advantage Provider Desk is a prototype for provider credentialing at a small Medicare Advantage plan. It verifies the identity of a doctor, nurse or facility, and whether Medicare allows them to be paid, before the plan pays them.

AI reads the documents, primary sources verify the information, and a named person reviews each item and signs for it.

## The problem

Information about a provider comes in applications, certificates and board web pages. Staff retype it, compare it by eye and follow up on what is missing. When an auditor asks two years later why a provider was approved, the answer is spread across several inboxes.

Most of that work is reading and comparing, and a small part requires judgment. This prototype separates the two and records the name of the person who made each judgment.

## The idea

Every requirement in a file goes through three steps.

| Step | Who does it | What it records | What it cannot do |
|---|---|---|---|
| Read | AI | The value in the document, with the exact words that show it | Set a status, resolve an issue, suggest a decision |
| Verified | A licensing board, registry or federal list | The result from the source and its date | Explain what a contradiction means |
| Reviewed | A named person | That they compared the two and signed for the item | Decide a file they worked on |

An item is not complete until all three steps are done, and a file with an incomplete item cannot be approved.

## Where to go

| You want to | Read |
|---|---|
| See it work | [Five-minute tour](tour.md) |
| Find a certain part | [Coverage](coverage.md) |
| Understand the process | [Credentialing workflow](product/workflow.md) |
| Apply as a doctor would | [Applying](product/applying.md) |
| Know the limits on AI | [Use of AI](product/ai.md) |
| See how it is built | [System overview](architecture/overview.md) |
| Understand the design choices | [Decisions](decisions.md) |
| Check the regulations | [Credentialing rules](reference/rules.md) |
| See how each rule is tested | [Rule safeguards](reference/proof.md) |
| See what happens after a decision | [Directory and claims](architecture/feed.md) |
| Know what it would cost | [Running costs](version-2/costs.md) |
| See what would go to production | [Version 2 design](version-2/design.md) |

## What is real

- **Real:** the federal and Oklahoma rules, each with a citation, and the database rules on who may decide and what may change. The AI's readings are real too, including its mistakes. They were recorded from Claude Haiku 5.5 for the sample files. They are live on the **Read a scan** page, which uses two AI models, and on a file of your own.
- **Fictional:** every person, clinic and document, apart from [two old documents](architecture/reading.md#the-pages) from public collections. The NPI numbers fail the official check digit, so they cannot belong to anyone.
- **Simulated:** the claims system, and the results from boards and federal lists. Each one is behind a single function that a real connection would replace. The NPI registry is the exception. When an applicant enters a number that can belong to a real person, [the app checks the real registry](product/applying.md#npi-registry-lookup).

> This is a prototype. Applicants can create an account and sign an application. Staff cannot sign in yet, and the app must not hold real provider data.
