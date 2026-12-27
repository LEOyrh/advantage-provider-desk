# How a change is saved

This page describes what happens between a click and a saved change. Every command on a file follows the same path.

## One review, step by step

```mermaid
%% A coordinator reviews an item. The action checks the form. The command locks and evaluates the file. The database saves the review, the log entry and any notices together, and the page reloads.
sequenceDiagram
  participant P as Coordinator
  participant A as Action
  participant C as Command
  participant D as Postgres
  P->>A: Review this item
  A->>A: Form complete?
  A->>C: User identity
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

| Step | What it prevents |
|---|---|
| 1. Check the form | Missing fields, oversized text, and values that are not on the list |
| 2. Take the user from the session | Someone sending a request as another user |
| 3. Check the role | A coordinator making a decision, or an applicant opening another file |
| 4. Lock the file | Two people changing it at the same time |
| 5. Evaluate it again | Acting on information that was current when the page loaded and has since changed |
| 6. Compare the fingerprint when reviewing, resolving or deciding | Signing for evidence that changed while the person was reading |
| 7. Make the change | |
| 8. Write the log entry | A change that cannot be traced. A command that does not write its log entry fails |
| 9. Notify the people who need to know | Changes that are seen only by people who happen to open the file. The app compares the file with its earlier state to decide [who is notified](notifications.md) |
| 10. Database guards | A wrong signer, changed history or a change to a closed file, if the code above missed it |

Steps 4 to 10 are one transaction, so if any step fails, none of the changes are saved. Emails are sent afterwards, because an email service can be slow or unavailable and a review should not wait for it.

Monthly monitoring covers every provider at once, so it has its own path. It locks every open file, checks the sources, and then adds the new results and their log entries. All of this is one transaction.

## How a change can be refused

- **The form is not valid.** The person is asked to reload the page and try again.
- **A rule does not allow it.** The app explains the reason in plain language. For example, it tells someone who worked on a file that another person has to approve or decline the provider.
- **The system fails.** The transaction rolls back and the error goes to the server log. The person sees that the change failed, without the technical details.

## Fingerprints

A fingerprint is a short hash of the exact evidence behind an item, which includes its documents, readings and the source's result. The page sends back the fingerprint it showed. If the evidence has changed since then, the command refuses the change and asks the person to read the evidence again.

A whole file also has a fingerprint, made from the same record that is saved with a decision. The decision form sends it back, so a person cannot sign for evidence that was not on their page.

Reviews and resolved issues store the fingerprint too. When new evidence is added, the old review no longer matches and the item reopens automatically.

## Decisions

Signing a decision follows the same path, with three additions:

1. A file can be approved only if nothing is open. This is checked inside the same transaction as the signature. A file that cannot be approved can be declined with items still open.
2. A full record of the evidence is saved with the decision, along with its SHA-256 hash.
3. Membership changes in the same transaction, so approval and network membership always match.

A decline takes this path twice. The chair's signature saves the reason, the vote and the hash of the evidence. When the second reviewer confirms it, the app evaluates the file again as of the day the chair signed, and the hash has to be the same. It also compares that day with today, so a check that has expired since then counts as a change. The wording of an issue is left out of this second comparison, because some of it counts days, such as "121 days ago". The hash does include the wording. If an update of the app changes it, a decline that is waiting at that moment is canceled and has to be signed again. After every change in the workspace, and once a day, the app does the same comparison for each decline that is waiting and cancels those that no longer match. See [what the two people do](../product/workflow.md#when-the-committee-declines).

These steps lock every file in the workspace, as monthly monitoring does, so the second of two actions waits and then reads the files again. If the chair has withdrawn the decline in the meantime, the reviewer's confirmation is refused. The same happens if monitoring has added a suspension, because the app then cancels the decline.

When someone opens a decided file, the page calculates the hash again from the stored record and shows whether it still matches. See [what the hash proves](security.md#what-the-hash-proves).
