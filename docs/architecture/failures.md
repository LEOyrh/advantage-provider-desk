# Handling failures

When a check fails, the provider can't be approved yet, and the page shows what to do about it.

## Resolving a failed item

A failed item lists the ways to resolve it, in the order to try them. The app marks the next step it recommends and shows the form for it. The **Issues** page in the top menu lists every issue: the ones waiting for you, the ones waiting for someone else, and the ones that are resolved.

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

When two people check something manually because the source doesn't respond, three rules apply:

1. **They check independently.** The second person can see that someone already checked, but not what they found. Otherwise they might just agree with it.
2. **The result is treated like one from the source.** If the name, number, status or date is wrong, the item gets an issue for it.
3. **The source comes first.** A coordinator can check it again at any time. Once it responds, its result replaces both manual checks.

If a source doesn't respond, the app keeps using its last result, because a website that's down tells us nothing new. For example, a state board says on December 1 that a license is suspended. The doctor says that the suspension has been lifted, so a coordinator checks again on December 10, but the board's website is down. The app still uses "Suspended", and nobody can change that to "Active" manually.

A license result counts for 120 days. After that, two people can check the license manually. Even if both of them find "Active", the file still shows the earlier suspension, and the committee decides.

| What failed | What to do, in this order |
|---|---|
| The source doesn't respond | Check it again. Verify manually. Have a second person repeat the check. Ask a colleague |
| The AI didn't read a value | Read it yourself, unless it is a list. Ask the applicant for a clear copy. Ask a colleague |
| A question is missing from a form | Ask the applicant for a complete form. Ask a colleague |
| A document is missing or out of date | Ask the applicant. Ask a colleague |
| Something doesn't match, and the applicant can explain it | Ask them for a letter. Decide what it means and record why. Ask a colleague |
| A name is on an exclusion list | Compare the Social Security number and record the result. Check the list again. Ask a colleague |

After the item is resolved, the file still shows what failed, what was tried, by whom and when. We chose the limits of two tries, two people and three days ourselves. A developer can change the number of tries and days in [policy.ts](../../src/domain/policy.ts).

**Try it.** Switch to Ike Sandoval, open the file of Owen Tillery and choose the state license. Check the board again. It still doesn't respond, so verify the license manually. Then switch to Nora Pell, do the same check, and sign. The item now shows how it was resolved.

### Ask a colleague

A coordinator who needs help can send a question about one item to one person: someone in compliance, a medical director, or another coordinator. The page suggests who most likely knows the answer.

- Nobody can resolve or sign the item, or approve or decline the provider, until the question is answered or withdrawn.
- The colleague sees the question at the top of their work queue, and answers on the item itself.
- After three days without an answer, compliance and the person who asked are notified.
- **Answering counts as work on the file.** Someone who answers can no longer approve or decline that provider. The form says so before the question is sent.
- **One medical director always has to stay out of it.** A decline needs a second reviewer who had no part in the file. If both medical directors had answered a question, neither of them could be that reviewer, and a file that has to be declined could never be closed.
- A question about a Data Bank result can only go to a medical director. Compliance sees that someone asked a question, but not what it says.

## Failures during daily work

| What fails | What happens | What a person does |
|---|---|---|
| A source is unavailable | The item shows an issue that says so. The provider can't be approved | A coordinator checks it again. If it still doesn't respond, two people [verify manually](#resolving-a-failed-item). That is possible for licenses, certificates, training, drug registrations and the Medicare agreement |
| A source returns an incomplete result | The item stays open and shows what is missing | The same steps |
| Two people check manually and get different results | Neither result counts. The item shows both and where they differ | One of them checks again |
| Someone tries to repeat their own check | The app refuses | A colleague does it |
| A colleague doesn't answer in time | Compliance and the person who asked get a notice | A coordinator withdraws the question and asks someone else |
| The AI leaves a value out | The item asks for a person to read it | A coordinator reads the document |
| The AI gets a value wrong | The app [checks each value](../product/ai.md#how-a-reading-is-checked) and refuses the ones that aren't in the line the AI copied. If the AI copied the wrong part of the page, a wrong name or number won't match the source's record. A date or amount is refused unless it comes right after its label | A coordinator reads the document |
| An AI model is unavailable, or takes longer than 25 seconds | The page shows the same model's earlier answer and says so. The log records it too | Continue, or have the page read again later |
| Two AI models read a scan differently, or neither can read it | The value stays open, and the page can't be added to a file | A coordinator looks at that part of the page and enters what it says |
| Someone else has a page read again, or decides a value, while you look at it | The app refuses your next step and shows you how the page looks now | Look at it again |
| Two people review the same item | The second review is refused, because the item has already been reviewed | Nothing |
| Two people sign the same file | One signature counts. The other person sees that the file already has a decision | Nothing |
| Monthly monitoring runs twice in a day | The second run is refused | Nothing |
| Monthly monitoring finds something while someone signs | The app finishes whichever started first, and then does the other. If monitoring was first, the app checks the signature against what monitoring found | Nothing |
| A deadline is close and no one has acted | Whoever has the next step gets a notice five days before | Take that step |
| The claims system doesn't respond | The decision still counts, and the directory is updated. The update for the claims system waits and is [sent when it is back](feed.md#how-updates-are-sent). A coordinator gets a notice after the third attempt | A coordinator presses **Send again**. If the hourly run is on, nobody has to do anything |
| The claims system refuses a change | It returns a reason, and a coordinator gets a notice right away | A coordinator [corrects the cause](feed.md#how-updates-are-sent). The app then sends the change again |
| The claims system has a wrong record that this app didn't send | [The comparison](feed.md#comparing-records-with-the-claims-system) on the **Directory and claims** page shows the difference | A coordinator sends the correct record from there |
| An email about a file can't be sent | The app tries again for 20 hours, with a key that prevents a second copy. Then the coordinator gets a notice | The coordinator calls the applicant |
| The email about a new password can't be sent | The app tries 45 times and then writes an entry to the system log | Whoever runs the site looks into it |
| Evidence changes while someone reads it, or is about to sign | The app refuses the review or signature and says that the evidence changed | Load the page again and read it again |

We tested the cases where two people act at the same time on the hosted database, with two real connections. The automatic tests don't cover them, because the test database only takes one connection at a time.

## System failures

| What fails | What visitors see | What to do |
|---|---|---|
| The database is down | The docs still work. The demo shows an error | Check Neon's status. No change is partly saved |
| The database has been idle | The first page takes a moment longer | Nothing. Neon starts it automatically |
| The connection to the database breaks while someone uses the app | After about 15 seconds, a message that something went wrong | Load the page again. If you were saving something, check whether it was saved before you do it again |
| The email service is down | Everything else works, and notices still appear on the page. Emails have to wait, and a link for signing up or a new password doesn't arrive | Check Resend's status. The app sends waiting emails after the next change. If the email for a notice has failed for 20 hours, the coordinator is asked to call the applicant instead. Applicants who didn't get a link can ask for a new one, but after three requests they have to wait an hour |
| The hourly run doesn't start, or [is off](../engineering/deploying.md#the-hourly-run) as in the demo | Reminders are created when someone opens the workspace. Waiting emails and claims updates are sent after the next change in the app. If that change comes more than 20 hours after an email failed, the app doesn't send the email and asks the coordinator to call the applicant | If it should be on, look at the cron job in Vercel. The next run does what this one missed |
| A build fails | Nothing. The last version keeps running | Fix it and deploy again |
| A migration fails | Nothing. It runs in one transaction, and the deployment stops | Fix the file. The migration wasn't applied, so it can be edited |
| A faulty version is deployed | The bug | [Return to the previous version](../engineering/deploying.md#rolling-back) |
| Too many visitors at once | A message that too many people are opening the demo | Wait a minute. If the message comes back, your internet address may have used up the 40 copies of the demo that it can open in a day. You can open new ones a day later at the latest |

## What to change first for real sources

In the prototype, you wait on the page while the app checks a source. That wouldn't work with real boards, because some take a minute or need a phone call. A real version would check the source in the background: you press the button, a separate job does the check, and you get a [notification](notifications.md) when the result is there. The rules would stay the same, because an item without a result already keeps a provider from being approved. This is step 7 of the [roadmap](../roadmap.md).
