# Introduction

Advantage Provider Desk is a prototype for provider credentialing, built around a small, fictional Medicare Advantage plan in Oklahoma. Before a doctor, nurse practitioner or facility joins the network, the plan's staff use the app to check the provider's license, insurance and history, and whether Medicare allows the plan to pay that provider.

## The problem

Information about a provider comes in applications, certificates and board web pages. Staff retype it, compare it by eye and follow up on what's missing. When an auditor asks two years later why a provider was approved, the answer may be spread across several inboxes.

We built this prototype to keep the documents, the source results and the reviews in one file for each provider. It also records who made each decision and why.

## How each part of a file is checked

A file has one item for each thing the plan verifies, such as the license or the training. Most items go through three steps:

| Step | Who does it | What it records | Limits |
|---|---|---|---|
| Read | AI | The value in the document, with the exact words that show it | Can't set a status, resolve an issue or suggest a decision |
| Verified | A licensing board, registry or federal list | The result from the source and its date | Can't say why the application and the source disagree |
| Reviewed | A coordinator | That they reviewed the item, with their name and the date | Can't approve or decline a provider. That is up to the medical director or the committee |

Some items need fewer steps because there's nothing to read or no source to check. For example, the provider doesn't send a document for the federal exclusion list, which names the people and organizations that Medicare can't pay. The work history has no outside source, so a coordinator reviews what the application says. A file can't be approved while an item is incomplete.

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
| See how other systems are updated | [Directory and claims](architecture/feed.md) |
| Know what it would cost | [Running costs](version-2/costs.md) |
| See what would go to production | [Version 2 design](version-2/design.md) |

## What is real and what is simulated

- **Real:** the rules, and the constraints in the database. The federal and Oklahoma rules and the standards of the National Committee for Quality Assurance (NCQA) each have a citation. The database blocks any change to a past record and any decision signed by someone who worked on the file. Every visitor works in their own copy of the demo, and past records are only removed when that whole copy or the account is deleted.
- **Real, but recorded for the sample files:** the AI readings. Claude Haiku 5.5 read the documents, and we saved the results, including its mistakes. The AI reads live on the **Read a scan** page, and when you apply yourself and send the sample documents for your application.
- **Fictional:** the plan, and every person, clinic and document apart from [two old documents](architecture/reading.md#the-pages) from public collections. The sample providers have National Provider Identifier (NPI) numbers that fail the official check-digit test, so the numbers can't belong to anyone.
- **Simulated:** the claims system, and the results from boards and federal lists. [The NPI registry](product/applying.md#npi-registry-lookup) is the only source that is connected.

If you apply with an NPI number that passes the check-digit test, it may belong to a real person, and we don't simulate results for real people. The app checks the number in the registry but not in the other sources, so those items stay incomplete. The registry result is saved with your application, and both are deleted when you delete your account.

> Please don't enter private information or a real provider's details. This prototype must not be used with real provider data, because [some protections aren't built yet](architecture/security.md#not-protected-yet). You can fill in the application with a sample doctor or hospital instead.
