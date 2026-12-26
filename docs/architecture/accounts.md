# Accounts

This page explains how an applicant signs up and signs in, how the account is protected from other people, and what data is kept.

The sample files need no account, and [looking around](#looking-around) the application needs no email. An account is for [applying](../product/applying.md). It stores your answers and gives you your own workspace, which is a private copy of the app with the file for your application. Other people cannot open it.

## Signing up

```mermaid
%% An applicant fills in the form. The site checks the password against a list of leaked ones, checks the email limits, responds, and then sends a link. The applicant opens the link and enters the password again. The account is then confirmed and the applicant is signed in.
sequenceDiagram
  participant P as Applicant
  participant S as Site
  participant E as Their inbox
  P->>S: Name, email, password
  S->>S: Check for leaked password
  S->>S: Check email limits
  S-->>P: Check your inbox
  S->>E: Link, for 60 minutes
  E-->>P: Opens the link
  P->>S: The same password
  S->>S: Check link and password
  S-->>P: Confirmed, signed in
```

The link requires the password as well. Without that step, a stranger could sign up with your email and a password they know, wait for you to click the link, and share an account in your name.

If a stranger did start an account with your email, you can still sign up yourself. A new sign-up replaces an account that was never confirmed.

## Looking around

Someone who wants to see the application first can choose **Look around without an account**. They get an account with no email. It closes after a day, or after 30 minutes without use, and cannot be opened again after that. In other respects it is like any account: it signs with a password, and opens only its own workspace.

The code has no way to bypass the sign-in. A bypass for demonstrations would need protection of its own, and this code is public.

- **The password is derived from the site's secret** and filled in where one is needed. The database stores only a hash of it, as for every account, so signing works in the same way as with a normal account.
- **Entering that password does not count toward the limit of 50 tries for one internet address.** Otherwise, a group of students on the same network could reach the limit together. Ten wrong passwords still block the account.
- **The email address ends in `trial.invalid`.** An [internet standard](https://www.rfc-editor.org/rfc/rfc6761#section-6.4) reserves that ending so that it cannot exist. No email is sent to such an address, and it cannot be used to sign up.
- **The account does not prove who signed.** A real plan would switch it off, or keep it on a copy with no real applicants.

## The rules

| Rule | Value | Why |
|---|---|---|
| Password length | 15 to 128 characters, any characters | [NIST](https://pages.nist.gov/800-63-4/sp800-63b.html) asks for 15 when a password is the only step, and advises against rules about symbols |
| Leaked passwords | Refused | Looked up at [Have I Been Pwned](https://haveibeenpwned.com/API/v3#PwnedPasswords). It receives the first five characters of a hash, never the password |
| Wrong guesses at one account | 10 in any 15 minutes | This is enough for a person, but too few for a program that guesses passwords |
| Tries from one internet address | 50 in any 15 minutes | People in the same office can share an address |
| Wrong guesses in a row | 100, then the password has to be reset | NIST's limit |
| Passwords entered to sign something | 20 a day for each account | Each one creates a log entry that cannot be deleted, so the number has to be limited |
| Emails to one person | 3 of a kind in an hour | Prevents someone from using the site to fill an inbox |
| Emails requested from one internet address | 10 of a kind in a day | Prevents one person from using up the daily total for everyone |
| Links and password emails in total | After 60 in a day, new sign-ups stop. After 75, none of these emails are sent | The free email plan stops at 100, and [notices have a separate limit of 15](notifications.md#limits). People with an account can still get in when sign-ups are full |
| Signed out when idle | 30 minutes after you last opened your account, your application or your workspace | Reading the docs or the sample files does not count |
| Signed out regardless of use | 24 hours | |
| An account that is not confirmed | Deleted after 7 days | |
| Accounts for looking around | 30 a day from one internet address, 300 a day in all | A group of students can share an address, and a program cannot fill the database |

Each number is defined in one place: [auth.ts](../../src/server/auth.ts) or the top of [accounts.ts](../../src/server/accounts.ts).

Each guess is recorded before it is counted, so 25 guesses at the same moment cannot get past the limit together. Those over the limit are refused without checking the password, and they are marked as refused so that they do not count as wrong passwords. After the first refusal, further guesses are refused without a record until the limit ends, so nobody can fill the database by trying again and again.

## What the site reveals about accounts

Whether an email has an account is private, so the site shows the same message in both cases:

| Action by a stranger | What they see | What the owner gets |
|---|---|---|
| Signing up with your email | A message to check the inbox | An email that says you already have an account |
| Resetting your password | A message that a link was sent if the email has an account | The link |
| Signing in with a wrong password | A message that the email and password do not match, or the email is not confirmed yet | An entry in the account's list of recent activity |

The third message is less helpful than it could be. A message to confirm the email first would be clearer, but someone could then sign up with your email, sign in with the same password, and learn that the email had no account.

Response times do not reveal it either. For a sign-up or a reset, the site responds before any work that depends on whether there is an account. For a sign-in, the library hashes the password even when it finds no account.

The code in a link comes after a `#`. A browser does not send that part to the server, so a working link does not appear in the host's request log.

## What is kept

| Table | What | How long |
|---|---|---|
| `account` | Name and email | Until deleted, or 7 days if never confirmed. An account for looking around is deleted after 24 hours |
| `credential` | A slow hash of the password (scrypt) | As long as the account |
| `account_session` | One row for each place someone is signed in, without the address or the browser | Stops working after 30 minutes idle or 24 hours. The row is deleted when the next person signs in |
| `one_time_code` | Links for a new password, with the code stored as a hash | Works for 60 minutes. The row is deleted when used, or when the next person signs in after that |
| `account_event` | What happened and when, with codes in place of the email and the internet address | Not decided yet |
| `outbox` | Which of three emails you were sent, and when, without the address or the text | Until the account is deleted |
| `application_draft` | Your answers so far, and what the NPI registry returned | Until you sign, or the account is deleted |
| `signed_application` | What you signed, each time, and the files in your workspace | Until the account is deleted. A real plan has to keep it |
| `invitation_progress` | If the plan invited you: which part you are at, and the day you moved on | Until the account is deleted. The record that you were invited stays |

Anyone can delete their account from the account page, with their password. The name, email, password, answers and workspace are deleted at once. The log stays, because someone who broke in should not be able to erase it by deleting the account.

The log does not contain the email. It contains a code made from the email and a secret, so the site can count tries and show you your own activity. Someone with both the log and the secret could test whether a given email is in it. The code for the internet address changes every day.

Two companies keep copies for a limited time. [Resend](https://resend.com/pricing) sends the emails and keeps each one, with its address, for 30 days. [Neon](https://neon.com/docs/introduction/plans) hosts the database and can restore the last six hours, so deleted data remains there for up to six hours longer.

## What the sign-in library does

[Better Auth](https://better-auth.com) hashes passwords, creates sessions and signs links. It runs inside this app and writes to these tables, so no second company holds the list of users. The library can also add its own API routes. This app does not use them, so a browser can only reach the library through our forms.

This project adds what the library lacks or leaves open: the limits, the idle sign-out, the password step on the link, the log, and deleting an account.

It also sends an email whenever a password was changed. If you did not make the change, the email tells you about it and explains how to take the account back. [NIST](https://pages.nist.gov/800-63-4/sp800-63b/events/) requires this email after a reset. It is put in the queue in the same step that changes the password, and the app [tries up to 45 times](notifications.md#how-emails-are-sent) to send it. The password is not in the email.

## Known limits

- **Someone can force you to reset your password.** Ten wrong guesses block all sign-ins to your account for a while, including yours. A reset lets you back in. If someone has used up your three reset emails for the hour, the links in them still work. The alternative is to allow the guessing to continue.
- **Someone with two internet addresses can use up the day's links.** The site sends at most 75 emails a day with links or about passwords, and one internet address can cause 40 of them. That is ten each for sign-ups, new confirmation links, password resets and changed passwords. Someone with many addresses can also delay one person's sign-up. A paid email plan and a test for humans would make this harder.
- **Someone with ten internet addresses can use up the day's accounts for looking around.** Signing up and signing in still work then.
- **One inbox can have many addresses.** Some services deliver dana+1 and dana+2 to the same person. The site treats them as two people, each with three emails.
- **A password is the only step.** The next step is a second proof at sign-in, such as a passkey or a code from an app. Staff will always need it.
- **An email address does not prove identity.** An account proves only that someone can read an inbox, and an account for looking around does not prove even that. A person still compares the photo ID.
- **Our emails have no reply address.** NIST wants one that states how to reach a person. A plan has a help desk for that, and this prototype does not.
- **The log keeps growing.** The plan has to decide how long to keep it.
- **The links need JavaScript** to read the part after the `#`.
