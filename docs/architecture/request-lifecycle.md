# Life of a change

What happens between a click and a saved change. Every command on a file follows the same path, so knowing one is knowing all of them.

## One review, step by step

```mermaid
%% A coordinator reviews a line. The action checks the form, the command locks and evaluates the file, the database saves the review, the log line and any notices together, and the page reloads.
sequenceDiagram
  participant P as Coordinator
  participant A as Action
  participant C as Command
  participant D as Postgres
  P->>A: Review this line
  A->>A: Form complete?
  A->>C: Who is asking
  C->>C: Allowed?
  C->>D: Lock the file
  D-->>C: Its evidence
  C->>C: Evaluate it
  C->>C: Same evidence?
  C->>D: Review, log, notices
  D->>D: File still open?
  D-->>C: Commit
  C-->>P: State license is reviewed
```

## The steps

| Step | What it stops |
|---|---|
| 1. Check the form | Missing fields, oversized text, values that are not on the list |
| 2. Take the person from the session | A browser that claims to be someone else |
| 3. Check the role | A coordinator deciding, an applicant opening another file |
| 4. Lock the file | Two people changing it at once |
| 5. Evaluate it fresh | Acting on what the page showed a minute ago |
| 6. Compare the fingerprint, when reviewing, settling or deciding | Signing for evidence that changed while you were reading |
| 7. Make the change | |
| 8. Write the log line | A change nobody can trace. A command that forgets its log line fails |
| 9. Tell whoever has to know | News that reaches only the people who happen to look. [Who that is](notifications.md) comes from comparing the file with how it was |
| 10. Database guards | A wrong signer, changed history or a closed file, if the code above missed it |

Steps 4 to 10 are one transaction. If any of them fails, none of it happened. An email goes out after that, because an email service can be slow or down and a review should not wait for it.

The monthly check looks at everyone at once, so it has its own path. It locks every open file first, then asks, then adds what is new and its log lines, all in one transaction.

## Three ways to say no

- **The form is wrong.** "That form was not complete. Reload the page and try again."
- **A rule says no.** A sentence written for the person using the app, such as "You worked on this file, so someone else has to decide it."
- **Something broke.** The transaction rolls back and the error goes to the server log. The person sees that it failed, without the details.

## Fingerprints

A fingerprint is a short hash of the exact evidence behind a line: its documents, readings and the source's answer. The page sends back the one it showed. If the evidence has changed since, the command refuses: "The evidence changed while you were looking. Read it again."

A whole file has one as well, made from the same record that is saved with a decision. The decision form sends it back, so nobody signs for evidence that was not on their page.

Reviews and settled problems store the fingerprint too. When new evidence arrives, the old review no longer matches and the line opens again. Nobody has to remember to reset it.

## Decisions

Signing follows the same path, with three additions:

1. To approve, nothing may be open, judged inside the same transaction as the signature. A file that cannot be approved can be declined with lines still open.
2. A full record of the evidence is saved with the decision, along with its SHA-256 hash.
3. Membership changes in the same transaction. A provider is never approved without being in the network, or the reverse.

When someone opens a decided file, the page makes the hash again from what is stored and says whether it still matches. [What that proves](security.md#what-the-hash-proves).
