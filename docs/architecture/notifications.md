# Notifications

Who hears about what, how a notice reaches them, and what happens when an email does not.

Everyone has a **Notices** button at the top of the page, with a number on it when something is new. An applicant with an account also gets an email when it matters.

## Who hears what

| When | Who hears | By email too |
|---|---|---|
| An application is signed | The applicant, and the coordinator who gets the file | Yes |
| The plan asks for something | The applicant, with the list and the date | Yes |
| The applicant sends it, or signs a review once more | The coordinator responsible for the file | |
| A file is ready to be signed | Whoever can sign it: the committee chair, or the medical directors if the file is clean | |
| A decision is signed | The applicant, and the coordinator responsible | Yes |
| A deadline is five days away | Whoever has the next step: applicant, coordinator, or the people who can sign | Yes |
| A source did not answer, and the day is over | The coordinator responsible | |
| Someone checked by hand | The other coordinators: a second person has to do the same | |
| A coordinator asks a colleague | The colleague, with the date | Yes |
| The colleague answers | Whoever asked | |
| The answer is late | The colleague, whoever asked, and compliance | Yes |
| The monthly check or a new roster finds something | Compliance, the medical directors, and the coordinator responsible | Yes |
| The monthly check opens a [full review](../product/reviews.md) | The provider, with the day to sign by, and the coordinator responsible | The provider |
| A full review is due, and something they were asked for in time is missing | The committee chair, once | Yes |
| Someone who was invited sends their application, or it is decided | Whoever invited them. [Never how it was decided](../product/recruiting.md#what-you-do-not-see) | |
| A new roster has doctors who never applied | Everyone who recruits | |
| Claims refuses a change, or has not answered three times | The coordinators | |
| An email could not be sent | The coordinator responsible: "Call them" | |

The applicant's notice says that there is a decision, and not which one. A decline comes from the plan, in writing, with its reasons.

The staff in this prototype are made up and have no inbox. The last column is what the plan's staff would get once they have accounts. Until then, the Notices page shows the email as it would look.

## Nobody can forget to tell someone

No command has a line that says "notify Nora". After every change, one function compares the file with how it was before and says what is news and for whom. A command written next year gets its notices without anyone thinking of it. The function is in [notices.ts](../../src/domain/notices.ts), next to the other rules, and like them it knows no database and no clock.

The notice is saved in the same transaction as the change. A change without its notice does not happen, and neither does a notice about a change that was refused.

## What an email says

> **We need something from you**
>
> We need something from you for your application. Sign in to see it.

That is all, whatever it is about. No name, no reason, no license problem. An email is easy to forward and hard to take back.

There are three: something new, something needed, and [your password was changed](accounts.md#who-does-what).

## From a change to an inbox

```mermaid
%% A command saves the change, the notices and an outbox row together. A sender claims the row for five minutes, sends the email with a key that stops duplicates, and marks the row as sent. If the service does not answer, the row waits and is tried again with the same key.
sequenceDiagram
  participant C as Command
  participant D as Postgres
  participant S as Sender
  participant E as Email service
  C->>D: Change, notices, outbox
  S->>D: Claim a row
  S->>E: Send, with a key
  E-->>S: Accepted
  S->>D: Mark as sent
  Note over S,E: No answer?
  S->>D: Wait, try again later
```

**The sender runs right after a change**, once the page has been answered. It takes whatever is due, not only its own.

**A row has one sender at a time.** Claiming it moves its next try five minutes ahead. If the site stops in the middle, the claim runs out and someone else takes over.

**A second try is not a second email.** The key is the id of the row and a mark of the words. [Resend drops a copy with the same key for 24 hours](https://resend.com/docs/dashboard/emails/idempotency-keys). When a new version of the site has other words, the key is new too. Then a second copy can arrive, and nothing gets lost.

**It gives up in time.** The wait doubles after each try, up to four hours. After 20 hours the key is close to being forgotten, so it stops and tells the coordinator to call. The same happens when the daily limits have held an email back for two days.

**The email about a new password is different.** The database writes it in the same step as the password, so there is no new password without it. It is tried 45 times, which takes about a week with the hourly run, because a second copy does no harm and nobody else would tell the owner.

**Two things at once are one email.** While an email waits for its first try, the next notice for that person joins it.

## Deadlines and silence

Nothing happens when nobody does anything, so somebody has to look. Each desk is looked over once a day: by the first person who opens it. Each deadline is a notice once for each file, not every day.

**An hourly run is built and tested, and switched off on the demo.** Without it, a desk that nobody opens reminds nobody, and an email that failed waits for the next change on any desk. When that comes more than 20 hours later, it is a call for the coordinator and no longer an email. A real plan needs it on. [How to switch it on](../engineering/deploying.md#the-hourly-run).

It would be a [cron job on Vercel](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs) that calls one address with a secret. Vercel does not repeat a call that failed, and may make one twice. So every step does what is left to do, and doing it again changes nothing. It also removes sign-ins and links that have run out.

Every hour and not every minute, because each run wakes the database, and the free plan counts the hours it is awake.

## Limits

| What | Limit | Why |
|---|---|---|
| Notices by email, for one person | 10 a day. The rest wait and go out as one | Nobody's inbox fills up |
| Notices by email, in total | 15 a day, apart from the [75 for links and passwords](accounts.md#the-rules) | The email plan ends at 100, and news must not use up the emails for people who cannot sign in |
| Emails in one run | 20 | A run stays short |

## What is kept

What someone was told, and when they first opened it or marked it as read. Neither can be changed afterwards, by the app or around it. The button marks only what is on the page, so nothing counts as opened that was never shown. **Who was told** on each file shows both, because "nobody told me" is a question an auditor asks as well.

What an inviter was told about someone goes when that person deletes their account.

The outbox has no address and no text. It says whose account it is for and which of the three emails it is. The address is looked up when it is sent. It all goes when the account does.

## Known limits

- **Nobody follows the letter after a decline.** The coordinator hears once that it is due within ten days. The app does not know whether it was sent.
- **A provider does not hear about a review that the monthly check started.** That file belongs to the plan. If their membership ends, the letter has to tell them.
- **An answer that takes over ten seconds counts as a failure**, although that email may have arrived. It then counts for no daily limit.
- **An email that bounces looks like one that arrived.** The service accepts it first and finds out later. It can report back, and nothing listens yet.
- **No daily summary.** Staff would want one email a day instead of twenty. It waits for staff accounts.
- **Nobody can choose what they get.** A decision or a legal deadline should not be possible to switch off. The others could be.
- **The emails come from an address nobody reads.** A real plan puts a phone number and a person in them.
- **No text messages.** They cost money per message and need consent first.
