# Handling failures

When a check fails, the file cannot move forward, and the page shows the steps to resolve it.

## Resolving a failed item

A failed item lists every way to resolve it, in the order to try them. The recommended next step is marked, and its form is shown there. The **Issues** page, in the top menu, lists all issues: those waiting for you, those waiting for someone else, and those already resolved.

```mermaid
%% A coordinator checks a source twice. If the source does not respond, one person verifies the item manually, and a second person does the same without knowing what the first one found. If the two results match, the item passes. If they differ, one of the two checks again. A colleague can be asked for help at any point. If the source responds later, its result replaces both manual checks.
flowchart TD
  A[Check the source] --> B{Did it respond?}
  B -- yes --> P[The rules evaluate the result,<br/>and a person reviews it]
  B -- no --> C[Check once more]
  C -- it responds --> P
  C -- no response --> D[One person phones<br/>or looks it up]
  D --> E[A second person does the same,<br/>without knowing what the first one found]
  E --> F{Do the results<br/>match?}
  F -- yes --> P
  F -- no --> G[One of them checks again]
  G --> F
  D -. need help? .-> H[Ask a colleague.<br/>They have 3 days]
  H -. their answer .-> D
```

Three safeguards apply to a result that did not come from the source directly:

1. **Two people check independently.** The second person sees that a check was made, but does not see its result, because they might otherwise only agree with it.
2. **The rules evaluate the result** as if it came from the source. A wrong name, number, status or date is a separate issue.
3. **The source takes precedence.** It can be checked again at any time. Once it responds, its result replaces both manual checks.

The source's last result stays valid until it expires, even if the source does not respond the next time. This prevents someone from rechecking a suspended license until the board is unavailable and then entering "Active" manually. If the result does expire and two people check manually, the page shows the source's earlier result, and the file goes to the committee.

| What failed | The steps, in order |
|---|---|
| The source does not respond | Check it again. Verify manually. Have a second person repeat the check. Ask a colleague |
| The AI did not read a value | Read it yourself, unless it is a list. Ask the applicant for a clear copy. Ask a colleague |
| A question is missing from a form | Ask the applicant for a complete form. Ask a colleague |
| A document is missing or out of date | Ask the applicant. Ask a colleague |
| Something does not match, and the applicant can explain it | Ask them for a letter. Decide what it means and record why. Ask a colleague |
| A name is on an exclusion list | Compare the Social Security number and record the result. Check the list again. Ask a colleague |

After the item passes, its history stays on file: what failed, what was tried, by whom and when. The limits of two tries, two people and three days are our own choice. A developer can change the number of tries and days in [policy.ts](../../src/domain/policy.ts).

**Try it.** Open Owen Tillery as Ike Sandoval and choose the state license. Check the board again. It still does not respond, so verify the license manually. Switch to Nora Pell, do the same check, and sign. The item now shows how it was resolved.

### Ask a colleague

A coordinator who needs help can send a question about one item to one person: someone in compliance, a medical director, or another coordinator. The page suggests who most likely knows the answer.

- The item stays open. It cannot be resolved or signed, and the provider cannot be approved or declined, until the question is answered or withdrawn.
- The colleague sees the question at the top of their work queue, and answers on the item itself.
- After three days without an answer, compliance and the person who asked are notified.
- **Answering counts as work on the file.** A person who answers can no longer approve or decline that provider. The form states this before the question is sent.
- **One medical director is always left out.** A decline needs a second review from someone who had no part in the file. If both medical directors had answered a question, neither could give that review, and the file could not be closed.
- A question about a Data Bank result can go only to a medical director. Compliance sees that a question was asked, but not its content.

## Failures during daily work

| What fails | What happens | What a person does |
|---|---|---|
| A source is unavailable | The item shows an issue stating that the source did not respond. The file cannot be approved | Checks it again. If it still does not respond, two people [verify manually](#resolving-a-failed-item). That is possible for licenses, certificates, training, drug registrations and the Medicare agreement |
| A source returns an incomplete result | The item stops and shows what is missing | The same steps |
| Two people check manually and record different results | Neither counts. The item shows both results and where they differ | One of them checks again |
| Someone tries to repeat their own check | Refused | A colleague does it |
| A colleague does not answer in time | Compliance and the person who asked get a notice | Withdraws the question and asks someone else |
| The AI leaves a value out | The item asks for a person to read it | Reads the document |
| The AI gets a value wrong | [The quote check](../product/ai.md#how-a-reading-is-checked) refuses a value that the quoted words do not show. If the AI quoted the wrong part of the page, a wrong name or number will not match the source's record, and a date or amount is refused unless it comes directly after its label | Reads the document |
| An AI model is unavailable, or takes longer than 25 seconds | The page shows the same model's earlier answer, and states this. The log records it too | Continues, or has the page read again later |
| Two AI models read a scan differently, or neither can read it | The value stays open, and the page cannot be added to a file | Looks at that part of the page and enters what it says |
| Someone else has a page read again, or decides a value, while you look at it | Your next step is refused, and you see the current state of the page | Reviews it again |
| Two people review the same item | The second person's review is refused, because the item has already been reviewed | Nothing |
| Two people sign the same file | One signature counts. The other person is told the file has a decision | Nothing |
| Monthly monitoring runs twice in a day | The second run is refused | Nothing |
| Monthly monitoring finds something while someone signs | The app finishes one before it starts the other, so the second takes the result of the first into account | Nothing |
| A deadline is close and no one has acted | Whoever has the next step gets a notice five days before | The next step |
| The claims system does not respond | The decision stands and the directory is updated. The update waits and is [sent when the claims system is back](feed.md#how-updates-are-sent). A coordinator is notified after the third attempt | Presses **Send again**. With the hourly run on, nobody has to do anything |
| The claims system refuses a change | It returns a reason, and a coordinator gets a notice at once | [Corrects the cause](feed.md#how-updates-are-sent). The change is then sent again automatically |
| The claims system has a wrong record that this app did not send | [The comparison](feed.md#comparing-records-with-the-claims-system) on the **Directory and claims** page shows the difference | Sends the correct record from there |
| An email about a file cannot be sent | It is tried again for 20 hours, with a key that prevents a second copy. Then the coordinator gets a notice | Calls the applicant |
| The email about a new password cannot be sent | It is tried 45 times. Then an entry is written to the system log | Whoever runs the site investigates |
| Evidence changes while someone reads it, or is about to sign | The review or signature is refused, with a message that the evidence changed | Reloads the page and reads it again |

The cases in which two people act at the same time were tested on the hosted database with two real connections. They are not part of the automatic tests, which run on a database that takes one connection at a time.

## System failures

| What fails | What visitors see | What to do |
|---|---|---|
| The database is unreachable | The docs still work. The demo shows an error | Check Neon's status. No change is partly saved |
| The database has been idle | The first page takes a moment longer | Nothing. Neon starts it automatically |
| The connection to the database breaks while someone uses the app | After about 15 seconds, a message that something went wrong | Load the page again. Anyone who was saving something should check whether it was saved before doing it again |
| The email service is unavailable | Everything else works. Notices still appear on the page, but their emails have to wait. A link for signing up or a new password is not delivered | Check Resend's status. Waiting emails are sent after the next change in the app. If the email for a notice has failed for 20 hours, the coordinator is asked to call the applicant instead. Applicants who did not get a link can ask for a new one, but after three requests they have to wait an hour |
| The hourly run does not start, or [is off](../engineering/deploying.md#the-hourly-run) as on the demo | Reminders are created when someone opens the workspace. Waiting emails and claims messages are sent after the next change in the app. If that change comes more than 20 hours after an email failed, the email is not sent, and the coordinator is asked to call the applicant | If it should be on, look at the cron job in Vercel. The next run does what this one missed |
| A build fails | Nothing. The last version keeps running | Fix it and deploy again |
| A migration fails | Nothing. It runs in one transaction and the deployment stops | Fix the file. The migration was not applied, so it can be edited |
| A faulty version is deployed | The bug | [Return to the previous version](../engineering/deploying.md#rolling-back) |
| Too many visitors at once | A message that too many people are opening the demo | Wait a minute. If the message comes back, someone at your internet address may have used up the 40 copies of the demo that one address can open in a day. New ones are possible a day later at the latest |

## What to change first for real sources

Source checks run while the user waits. This would be the first part to fail with real boards, because some of them take a minute or need a phone call. The fix is a background job: the click records the request, a worker checks the source, and the result is saved as a new row. The rules do not change, because an item without a result already stops the file. This is step 7 of the [roadmap](../roadmap.md). The user will receive the result as a [notification](notifications.md).
