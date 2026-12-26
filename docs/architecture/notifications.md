# Notifications

This page describes who is notified about each event, how notices are delivered, and what happens when an email cannot be sent.

Everyone has a **Notices** button at the top of the page, which shows a number when there are new notices. An applicant with an account also gets an email for important events.

## Who is notified

The staff in this prototype are fictional and have no inbox. For them, the last column shows what they would receive once they have accounts. Until then, the Notices page shows the email as it would look. Applicants who signed up with an email address really get these emails.

| Event | Who is notified | By email too |
|---|---|---|
| An application is signed | The applicant, and the coordinator who gets the file | Yes |
| The plan asks for something | The applicant, with the list and the date | Yes |
| The applicant sends what the plan asked for, or signs the recredentialing form again | The coordinator responsible for the file | |
| A file is ready to be signed | Whoever can sign it: the committee chair, or the medical directors if the file does not need the committee | |
| The chair signs a decline | The second reviewer | |
| The second reviewer sends the decline back | The chair | |
| The chair withdraws the decline | The second reviewer | |
| The evidence changes before the second review | The chair and the second reviewer | |
| A decision is final | The applicant, and the coordinator responsible. After a decline, the chair too | Yes |
| A deadline is five days away | Whoever has the next step: applicant, coordinator, or the people who can sign. If a decline is waiting, the second reviewer and the chair | Yes |
| A source did not respond, and no one has checked it again by the next day | The coordinator responsible | |
| Someone verified an item manually | The other coordinators, because a second person has to do the same | |
| A coordinator asks a colleague | The colleague, with the date | Yes |
| The colleague answers | The person who asked | |
| The answer is late | The colleague, the person who asked, and compliance | Yes |
| Monthly monitoring or a new roster finds something | Compliance, the medical directors, and the coordinator responsible | Yes |
| Monthly monitoring starts [recredentialing](../product/reviews.md) | The provider, with the day to sign by, and the coordinator responsible | The provider |
| Recredentialing is due, and the provider has not sent something by the date the plan gave them | The committee chair, once | Yes |
| Someone who was invited sends their application, or it is decided | The person who invited them. [The notice does not include the outcome](../product/recruiting.md#what-you-do-not-see) | |
| A new roster has doctors who never applied | Everyone who recruits | |
| The claims system refuses a change, or has not responded three times | The coordinators | |
| An email could not be sent | The coordinator responsible, who is asked to call the applicant | |

The applicant's notice states that there is a decision, but not what it is. The plan sends a decline in writing, with its reasons.


## How notices are created

Notices do not depend on individual commands. After every change, one function compares the file with its previous state and determines what is new and who needs to know. A command added later gets its notices without extra code. The function is in [notices.ts](../../src/domain/notices.ts), next to the other rules, and like them it does not use a database or a clock.

The notice is saved in the same transaction as the change. If the notice cannot be saved, the change is not saved either, and a refused change does not create a notice.

## Email content

> **We need something from you**
>
> We need something from you for your application. Sign in to see it.

The email contains nothing else, whatever it is about. It does not include a name, a reason or a license problem, because an email is easy to forward and cannot be recalled.

There are three emails: something new, something needed, and [your password was changed](accounts.md#what-the-sign-in-library-does).

## How emails are sent

```mermaid
%% A command saves the change, the notices and an outbox row together. A sender reserves the row for five minutes, sends the email with a key that prevents duplicates, and marks the row as sent. If the email service does not respond, the row waits and is tried again with the same key.
sequenceDiagram
  participant C as Command
  participant D as Postgres
  participant S as Sender
  participant E as Email service
  C->>D: Change, notices, outbox
  S->>D: Reserve a row
  S->>E: Send, with a key
  E-->>S: Accepted
  S->>D: Mark as sent
  Note over S,E: If there is no response
  S->>D: Wait, try again later
```

**The sender runs directly after a change**, once the page has been returned to the user. It sends every email that is due, including those from other changes.

**Each row has one sender at a time.** Reserving a row moves its next try five minutes ahead. If the site stops during sending, the reservation expires and another sender takes over.

**A repeated try does not send a second email.** The key consists of the row's id and a hash of the email's wording. [Resend drops a copy with the same key for 24 hours](https://resend.com/docs/dashboard/emails/idempotency-keys). If a new version of the site changes the wording, the key changes too. A second copy can then be delivered, but no email is lost.

**Sending stops after 20 hours.** The wait doubles after each try, up to four hours. After 20 hours the key is close to expiring at the email service, so the sender stops and the coordinator is asked to call. The same happens when the daily limits have held an email back for two days.

**The email about a new password follows different rules.** The database writes it in the same step as the password, so a password cannot change without it. It is tried 45 times, which takes about a week with the hourly run. A second copy does no harm, and the owner would not learn of the change in any other way.

**Notices are combined while an email waits.** If an email is waiting for its first try, the next notice for that person is added to it.

## Deadline reminders

A missed deadline does not create a change in the data, so the app has to check for it. Each workspace is checked once a day, when the first person opens it. Each deadline creates one notice for each file and is not repeated daily.

**An hourly run is built and tested, and switched off on the demo.** Without it, a workspace that no one opens sends no reminders, and a failed email waits for the next change in any workspace. If that change is more than 20 hours later, the coordinator is asked to call and the email is not sent. A real plan needs the hourly run. The deployment page explains [how to switch it on](../engineering/deploying.md#the-hourly-run).

It would be a [cron job on Vercel](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs) that calls one address with a secret. Vercel does not repeat a call that failed, and may make one twice. Each step therefore does only the work that is left, and repeating it changes nothing. The run also removes expired sign-ins and links.

It runs every hour instead of every minute because each run wakes the database, and the free plan counts the hours it is awake.

## Limits

| What | Limit | Why |
|---|---|---|
| Notices by email, for one person | 10 a day. The rest wait and are sent as one | To avoid filling a person's inbox |
| Notices by email, in total | 15 a day, apart from the [75 for links and passwords](accounts.md#the-rules) | The email plan ends at 100, and notices must not use up the emails for people who cannot sign in |
| Emails in one run | 20 | To keep each run short |

## What is kept

The app keeps what each person was told, and when they first opened the notice or marked it as read. Neither can be changed afterwards, through the app or directly in the database. The button for marking notices as read affects only those on the page, so a notice that was never shown is not recorded as opened. Each file has a list of who was notified, with both times, because an auditor may ask whether someone was told.

When an invited provider deletes their account, the notices about them are also deleted for the staff member who invited them.

The outbox stores no address and no text. It stores whose account the email is for and which of the three emails it is. The address is looked up when the email is sent. These rows are deleted with the account.

## Known limits

- **The letter after a decline is not tracked.** The coordinator gets one notice, which says that the letter has to be sent within ten days. The app does not know whether it was sent.
- **A provider is not notified about a review that monthly monitoring started because of a finding.** Only the plan sees that file. If the review ends the provider's place in the network, they learn about it from the plan's letter.
- **A response that takes over ten seconds counts as a failure**, although that email may have been delivered. Such an email does not count toward a daily limit, so a few more emails than the limit can go out.
- **A bounced email is recorded as delivered.** The service accepts it first and finds out later. It can report bounces, but the app does not receive those reports yet.
- **There is no daily summary.** Staff would want one email a day instead of twenty. This depends on staff accounts.
- **People cannot choose which notices they get.** It should not be possible to switch off notices about a decision or a legal deadline, but the others could be optional.
- **The emails come from an address that is not monitored.** A real plan would include a phone number and a contact person.
- **There are no text messages.** Each message costs money, and the person has to give consent first.
