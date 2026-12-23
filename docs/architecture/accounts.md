# Accounts

How an applicant signs up and signs in, what stops someone else from doing it for them, and what is kept.

The sample files need no account, and [looking around](#looking-around) the application needs no email. An account is for [applying](../product/applying.md): it holds your answers, and a desk with what you signed, which nobody else can open.

## Signing up

```mermaid
%% An applicant fills in the form. The site checks the password against leaked ones, counts the email, answers, and then sends a link. The applicant opens the link and enters the password again. Then the account is confirmed and they are signed in.
sequenceDiagram
  participant P as Applicant
  participant S as Site
  participant E as Their inbox
  P->>S: Name, email, password
  S->>S: Password leaked?
  S->>S: Too many emails?
  S-->>P: Check your inbox
  S->>E: Link, for 60 minutes
  E-->>P: Opens the link
  P->>S: The same password
  S->>S: Both right?
  S-->>P: Confirmed, signed in
```

The link alone is not enough. Without the password step, a stranger could sign up with your email and a password they know, wait for you to click the link, and share an account in your name.

If a stranger did start one with your email, sign up yourself. An account nobody confirmed gives way to a new one.

## Looking around

Someone who wants to see the application first can choose **Look around without an account**. They get an account with no email. It closes after a day, or after 30 minutes without use, and then nobody can open it again. Otherwise it is like any account: it signs with a password, and opens its own desk and no other.

The code has no way around the sign-in. A back door for demonstrations would be one more thing to guard, and this code is public.

- **Its password is worked out from the site's secret**, and filled in where one is needed. The database has only the usual hash. So the signing step is the real one.
- **Entering that password does not count as a try from its address.** Otherwise a class that shares one would lock itself out. Ten wrong ones still stop the account.
- **Its address ends in `trial.invalid`.** The [rules of the internet](https://www.rfc-editor.org/rfc/rfc6761#section-6.4) keep that ending from ever existing. No email goes to such an address, and nobody can sign up with one.
- **It proves nothing about who signed.** A real plan would switch it off, or keep it on a copy with no real applicants.

## The rules

| Rule | Value | Why |
|---|---|---|
| Password length | 15 to 128 characters, any characters | [NIST](https://pages.nist.gov/800-63-4/sp800-63b.html) asks for 15 when a password is the only step, and advises against rules about symbols |
| Leaked passwords | Refused | Looked up at [Have I Been Pwned](https://haveibeenpwned.com/API/v3#PwnedPasswords). It gets the first five characters of a hash, never the password |
| Wrong guesses at one account | 10 in any 15 minutes | Enough for a person, too few for a program |
| Tries from one address | 50 in any 15 minutes | An office shares an address |
| Wrong guesses in a row | 100, then only a new password helps | NIST's limit |
| Passwords entered to sign something | 20 a day for each account | Each one is a line that nobody can delete, so nobody should be able to write them without end |
| Emails to one person | 3 of a kind in an hour | Nobody can use the site to fill an inbox |
| Emails asked for from one address | 10 of a kind in a day | One person cannot use up the day for everyone |
| Links and password emails in total | 60 a day, then no new sign-ups. 75, then none at all | The free email plan stops at 100, and [notices have 15 of their own](notifications.md#limits). People with an account can still get in when sign-ups are full |
| Signed out when idle | 30 minutes after you last opened your account, your application or your desk | Reading the docs or the sample files does not count |
| Signed out no matter what | 24 hours | |
| An account nobody confirms | Forgotten after 7 days | |
| Accounts for looking around | 30 a day from one address, 300 a day in all | A class can share an address. A program cannot fill the database |

Each number is in one place: [auth.ts](../../src/server/auth.ts) or the top of [accounts.ts](../../src/server/accounts.ts).

A guess is written down before it is counted, so 25 at the same moment cannot slip through together. One that is refused stops counting, because nobody looked at its password. The refusal names the guess it refused, so the two can never drift apart. After the first refusal nothing more is written down until the limit lets up, so nobody can fill the database by knocking.

## What a stranger can find out

Whether an email has an account is private, so the site gives one answer either way:

| They try | They see | The owner gets |
|---|---|---|
| Signing up with your email | Check your inbox | An email that says you already have an account |
| Resetting your password | If it has an account, there is a link in its inbox | The link |
| Signing in with a wrong password | The two do not match, or the email is not confirmed yet | A line under Recent activity |

The third answer is less helpful than it could be. "Confirm your email first" would be clearer, but someone could sign up with your email, sign in with the same password, and learn from it that the email was free.

Time does not give it away either. For a sign-up or a reset, the answer comes before any work that depends on whether there is an account. For a sign-in, the library hashes the password even when it finds nobody.

The code in a link comes after a `#`. A browser keeps that part to itself, so a working link never lands in the host's request log.

## What is kept

| Table | What | How long |
|---|---|---|
| `account` | Name and email | Until deleted, or 7 days if never confirmed. An account for looking around goes after 24 hours |
| `credential` | A slow hash of the password (scrypt) | As long as the account |
| `account_session` | One row for each place someone is signed in. No address, no browser | Stops working after 30 minutes idle or 24 hours. The row goes when the next person signs in |
| `one_time_code` | Links for a new password, with the code stored as a hash | Works for 60 minutes. The row goes when used, or when the next person signs in after that |
| `account_event` | What happened and when, with marks in place of the email and address | Not decided yet |
| `outbox` | Which of three emails you were sent, and when. No address, no text | Until the account goes |
| `application_draft` | Your answers so far, and what the NPI registry said | Until you sign, or the account goes |
| `signed_application` | What you signed, each time, and the files on your desk | Until the account goes. A real plan has to keep it |
| `invitation_progress` | If the plan invited you: which part you are at, and the day you moved on | Until the account goes. That you were invited stays |

Anyone can delete their account from the account page, with their password. The name, email, password, answers and desk go at once. The log stays, because someone who broke in should not be able to erase it by deleting the account.

The log holds no email. It holds a mark made from the email and a secret, so the site can count tries and show you your own activity. Someone with both the log and the secret could test whether a given email is in it. The address mark changes every day.

Two companies keep copies for a while. [Resend](https://resend.com/pricing) sends the emails and keeps each one, with its address, for 30 days. [Neon](https://neon.com/docs/introduction/plans) hosts the database and can go back up to six hours, so what is deleted is there that much longer.

## Who does what

[Better Auth](https://better-auth.com) hashes passwords, makes sessions and signs links. It runs inside this app and writes to these tables, so there is no second company with the list of users. Its web address is not switched on: a browser can only reach it through the forms.

This project adds what it lacks or leaves open: the limits, the idle sign-out, the password step on the link, the log, and deleting an account.

It also sends an email whenever a password was changed. If it was not you, that email is how you find out, and it says how to take the account back. [NIST](https://pages.nist.gov/800-63-4/sp800-63b/events/) requires it after a reset. The database writes it together with the new password, and it is [tried 45 times](notifications.md#from-a-change-to-an-inbox).

## Known limits

- **Someone can make you reset your password.** Ten wrong guesses stop everyone from signing in to your account for a while, you included. A reset gets you back in. When someone has used up your three reset emails for the hour, the links in them still work. The other choice is to let the guessing go on.
- **Someone with two internet addresses can use up the day's links.** One can cause 40 of the 75: ten each of sign-ups, new links, resets, and the emails about a new password. Someone with many can also hold up one person's sign-up. A paid email plan and a test for humans would raise the bar.
- **Someone with ten internet addresses can use up the day's places for looking around.** Signing up and signing in still work then.
- **One inbox can have many addresses.** Some services deliver dana+1 and dana+2 to the same person, and here they are two people, each with three emails.
- **A password is the only step.** A passkey or a code from an app comes next, and staff will always need one.
- **An email address is not an identity.** An account proves that someone reads an inbox, and one for looking around not even that. A person still compares the photo ID.
- **Our emails have no reply address.** NIST wants one that says how to reach a person. A plan has a help desk for that. This prototype does not.
- **The log keeps growing.** How long to keep it is a question for the plan.
- **The links need JavaScript**, to read the part after the `#`.
