# When something fails

The rule for all of these: a failure stops the file, and never moves it forward. Then the page shows how to put it right.

## From failed to passed

A failed line lists every way out, in the order to try them. One step is marked as the one to take now, with its form right there. **Problems** in the bar on top has all of them in one list: what waits for you, what waits for someone else, and what was put right.

```mermaid
%% A source is asked twice. If it stays silent, one person checks by hand, and a second person does the same without seeing the first answer. If the two agree, the line passes. If they differ, one of them looks again. A colleague can be asked at any point. If the source answers later, its answer takes the place of both.
flowchart TD
  A[Ask the source] --> B{Did it answer?}
  B -- yes --> P[The rules read the answer,<br/>and a person reviews it]
  B -- no --> C[Ask once more]
  C -- it answers --> P
  C -- still nothing --> D[One person phones<br/>or looks it up]
  D --> E[A second person does the same,<br/>without seeing the first answer]
  E --> F{Do they say<br/>the same?}
  F -- yes --> P
  F -- no --> G[One of them looks again]
  G --> F
  D -. stuck? .-> H[Ask a colleague.<br/>They have 3 days]
  H -. their answer .-> D
```

Three checks stand behind an answer that a source did not give itself:

1. **Two people look, each on their own.** The second one sees that a check was made, and not what it said. If they were shown it, they might only agree with it.
2. **The rules read the answer** as if it came from the source. A wrong name, number, status or date is a problem of its own.
3. **The source has the last word.** It can be asked again at any time. Once it answers, that answer takes the place of both checks by hand.

It works the other way round too. What a source said last holds until it is too old, even if the source is silent the next time. So nobody can ask about a suspended license until the board is down, and then write "Active" by hand. If the answer does run out and two people check by hand, the page shows what the source had said before, and the file goes to the committee.

| What failed | The steps, in order |
|---|---|
| The source is silent | Ask again. Check by hand. Have it repeated. Ask a colleague |
| The AI could not read a value | Read it yourself, unless it is a list. Ask the applicant for a clear copy. Ask a colleague |
| A paper is missing or out of date | Ask the applicant. Ask a colleague |
| Something does not fit, and the applicant can explain it | Ask them for a letter. Decide what it means and say why. Ask a colleague |
| A name is on an exclusion list | Compare the Social Security number and say what you found. Ask the list again. Ask a colleague |

Once the line passes, it keeps its story: what failed, what was tried, by whom and when. Two tries, two people and three days are our choice, in [policy.ts](../../src/domain/policy.ts). No rule we read sets a number for any of them.

**Try it.** Open Owen Tillery as Ike Sandoval and choose the state license. Ask the board again: still nothing. Check it by hand. Switch to Nora Pell, do the same check, and sign. The line now says how it was put right.

### Ask a colleague

A coordinator who is stuck sends a question about one line to one person: someone in compliance, a medical director, or another coordinator. The page suggests who most likely knows.

- The line waits. Nobody can settle or sign it, and nobody can decide the file, until the answer is there or the question is taken back.
- The colleague finds it on top of their work queue, and answers on the line itself.
- After three days without an answer, compliance and whoever asked hear about it.
- **An answer is work on the file.** Whoever gives one cannot decide it. The form says so before the question goes out.
- **One medical director is always left out.** A decline needs a second look from someone who had no part in the file. If both had answered a question, nobody could give it, and the file could never be closed.
- A question about a Data Bank result goes to a medical director only. Compliance sees that there was one, and not what it said.

## In the work

| What fails | What happens | What a person does |
|---|---|---|
| A source is down | "The board did not answer" becomes a problem on the line. The file cannot be approved | Asks it again. If it stays silent, two people [check by hand](#from-failed-to-passed). That works for a license or certificate |
| A source answers without saying enough | The line stops and says what is missing | The same steps |
| Two people check by hand and write down different things | Neither counts. The line says what they differ on, and shows both | One of them looks again |
| Someone tries to repeat their own check | Refused | A colleague does it |
| A colleague does not answer in time | Compliance and whoever asked get a notice | Takes the question back and asks someone else |
| The AI leaves a value out | The line asks for a person | Reads the document |
| The AI gets a value wrong | The quote check refuses it. If a real quote came from the wrong place, a wrong name or number will differ from the source's. A date or amount is refused unless it comes right after its own words | Reads the document |
| An AI cannot be asked, or takes longer than 25 seconds | The page shows what the same model said earlier, and says so. So does the log | Goes on, or reads it again later |
| Two AIs read a scan differently, or neither can | The value stays open, and the page cannot go into a file | Looks at that part of the page and says what it says |
| Someone else has a page read again, or settles a value, while you look at it | Your next step is refused, and you see the page as it is now | Looks at it again |
| Two people review the same line | The second is told it is not ready for review | Nothing |
| Two people sign the same file | One signature counts. The other is told the file has a decision | Nothing |
| The monthly check runs twice in a day | The second run is refused | Nothing |
| The monthly check finds something while someone signs | The check waits for the signature or the signature waits for the check. Neither misses the other | Nothing |
| Nobody does anything until a deadline is close | Whoever has the next step gets a notice five days before | The next step |
| Claims does not answer | The decision stands and the directory has it. The message goes out again after 1, 5, 15 and then every 60 minutes, and a coordinator hears of it after the third time | Nothing, or **Send again** |
| Claims refuses a change | It says why, and a coordinator gets a notice at once | [Puts it right](feed.md#how-the-news-gets-there). The change goes out again by itself |
| Claims has something wrong that nobody sent | The comparison shows it | **Correct claims** |
| An email about a file does not go out | It is tried again for 20 hours, under a key that stops a second copy. Then the coordinator gets a notice | Calls the applicant |
| The email about a new password does not go out | It is tried 45 times. Then there is a line in the system log | Whoever runs the site looks into it |
| Evidence changes while someone reads it, or is about to sign | "The evidence changed while you were looking." | Reloads and reads it again |

The two-people cases were tried on the hosted database with two real connections. They are not part of the automatic tests, which run on a database that takes one connection at a time.

## In the system

| What fails | What visitors see | What to do |
|---|---|---|
| The database is unreachable | The docs still work. The demo shows an error | Check Neon's status. Nothing is half saved |
| A database that has been idle | The first page takes a moment longer | Nothing. Neon wakes it up |
| The email service is down | Everything works. Notices are on the page, and their emails wait. A link for signing up or a new password does not arrive | Check Resend's status. Notices go out with a later change, or become a call after 20 hours. People ask for a new link. Someone who asked three times waits an hour first |
| The hourly run does not come, or [is off](../engineering/deploying.md#the-hourly-run) as on the demo | Reminders come when someone opens the desk. Emails and messages to claims that wait go out with a later change, and an email becomes a call after 20 hours | If it should be on, look at the cron job in Vercel. The next run does what this one missed |
| A build fails | Nothing. The last version keeps running | Fix it and deploy again |
| A migration fails | Nothing. It runs in one transaction and the deployment stops | Fix the file. It never ran, so it can be edited |
| A bad version goes live | The bug | [Go back to the one before](../engineering/deploying.md#going-back) |
| Too many visitors at once | "Too many people are opening it right now" | Wait a minute. If one address used up its share, it clears within a day |

## What would need work first

Source checks run while the person waits. With real boards, some of which take a minute or need a phone call, that breaks down first. The fix is a background job: the click records the question, a worker asks it, and the answer arrives as a new row. The rules do not change, because a line without an answer already stops the file. It is step 7 of the [roadmap](../roadmap.md). The answer will arrive as a [notification](notifications.md).
