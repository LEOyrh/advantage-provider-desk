# Introduction

Advantage Provider Desk is a prototype for provider credentialing at a small Medicare Advantage plan. Before the plan pays a doctor, nurse or facility, the app verifies who they are and whether Medicare allows them to be paid.

## The problem

Information about a provider comes in applications, certificates and board web pages. Staff retype it, compare it by eye and follow up on what is missing. When an auditor asks two years later why a provider was approved, the answer is spread across several inboxes.

This prototype keeps the documents, the source results and the reviews in one file for each provider. It also records who made each decision and why.

## How an item is completed

A file has one item for each thing the plan verifies, such as the license or the work history. Most items go through the three steps below, but some need fewer. For example, a federal list has no document to read, and for work history the application itself is the proof.

| Step | Who does it | What it records | What it cannot do |
|---|---|---|---|
| Read | AI | The value in the document, with the exact words that show it | Set a status, resolve an issue, suggest a decision |
| Verified | A licensing board, registry or federal list | The result from the source and its date | Explain what a contradiction means |
| Reviewed | A named person | That they compared the document with the source result and signed the review | Decide a file they worked on |

An item is complete when every step it needs is done, and a file with an incomplete item cannot be approved.

## Where to go

| You want to | Read |
|---|---|
| See it work | [Five-minute tour](tour.md) |
| See what is built and what is missing | [Coverage](coverage.md) |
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

## What is real and what is simulated

- **Real:** the federal and Oklahoma rules and the standards of the National Committee for Quality Assurance (NCQA), each with a citation, and the database rules on who may decide and what may change. The AI readings are real too. For the sample files, we recorded them when Claude Haiku 5.5 read the documents, and we kept its mistakes. On the **Read a scan** page, and in any file that you open yourself with sample documents, the AI reads live.
- **Fictional:** every person, clinic and document, apart from [two old documents](architecture/reading.md#the-pages) from public collections. Their National Provider Identifier (NPI) numbers fail the official check-digit test, so they cannot belong to anyone.
- **Simulated:** the claims system, and the results from boards and federal lists. Results from the NPI registry are simulated only for the sample providers. When an applicant enters a number that can belong to a real person, the app checks [the real registry](product/applying.md#npi-registry-lookup) and does not simulate any other results for that person. The app reaches the sources through one function and the claims system through one file, so a real connection would replace only that code.

> This prototype must not be used for real provider data. Applicants can create an account and sign an application, but staff cannot sign in yet.
