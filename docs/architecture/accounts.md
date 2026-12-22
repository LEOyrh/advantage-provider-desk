# Accounts

How an applicant signs up and signs in, what stops someone else from doing it for them, and what is kept.

The demo needs no account. It keeps its own menu of made-up people, in its own tables. An account cannot open a demo file yet, and a demo person cannot open an account.

## Signing up

```mermaid
%% An applicant fills in the form. The site checks the password against leaked ones, counts the email, and sends a link. The applicant opens the link and enters the password again. Then the account is confirmed and they are signed in.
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

If a stranger did start one with your email, reset the password from your inbox. Theirs stops working.

## The rules

| Rule | Value | Why |
|---|---|---|
| Password length | 15 to 128 characters, any characters | [NIST](https://pages.nist.gov/800-63-4/sp800-63b.html) asks for 15 when a password is the only step, and advises against rules about symbols |
| Leaked passwords | Refused | Looked up at [Have I Been Pwned](https://haveibeenpwned.com/API/v3#PwnedPasswords). It gets the first five characters of a hash, never the password |
| Wrong guesses at one account | 10, then a 15-minute rest | Enough for a person, too few for a program |
| Guesses from one address | 50 in 15 minutes | An office shares an address |
| Wrong guesses in a row | 100, then only a new password helps | NIST's limit |
| Emails to one person | 4 an hour | Nobody can use the site to fill an inbox |
| Emails asked for from one address | 10 an hour | |
| Emails in total | 90 a day | The free email plan stops at 100 |
| Signed out when idle | 30 minutes | |
| Signed out no matter what | 24 hours | |

Each number is in one place: [auth.ts](../../src/server/auth.ts) or the top of [accounts.ts](../../src/server/accounts.ts).

A guess is written down before it is counted, so 25 at the same moment cannot slip through together. One that is refused is taken off the count again, because nobody looked at its password.

## What a stranger can find out

Whether an email has an account is private, so the site gives one answer either way:

| They try | They see | The owner gets |
|---|---|---|
| Signing up with your email | Check your inbox | An email that says you already have an account |
| Resetting your password | If it has an account, a link is on its way | The link |
| Signing in with a wrong password | That email and password do not match | A line under Recent activity |

The answer does not wait for the email to be sent, so its speed gives nothing away either.

## What is kept

| Table | What | How long |
|---|---|---|
| `account` | Name and email | Until deleted |
| `credential` | A slow hash of the password (scrypt) | Until deleted |
| `account_session` | One row for each place someone is signed in. No address, no browser | Until sign-out or 24 hours |
| `one_time_code` | Links for a new password, with the code stored as a hash | 60 minutes |
| `account_event` | What happened and when, with marks in place of the email and address | Not decided yet |

Anyone can delete their account from the account page, with their password. The name, email and password go at once. The log stays, because someone who broke in should not be able to erase it by deleting the account.

The log holds no email. It holds a mark made from the email and a secret, so the site can count tries and show you your own activity. Someone with both the log and the secret could test whether a given email is in it. The address mark changes every day.

## Who does what

[Better Auth](https://better-auth.com) hashes passwords, makes sessions and signs links. It runs inside this app and writes to these tables, so no other company holds the list of users. Its web address is not switched on: a browser can only reach it through the forms.

This project adds what it lacks or leaves open: the limits, the idle sign-out, the password step on the link, the log, and deleting an account.

## Known limits

- **Someone can lock you out for a while.** Ten wrong guesses rest your account for everyone, you included. A password reset gets you back in. The other choice is to let the guessing go on.
- **A password is the only step.** A passkey or a code from an app comes next, and staff will always need one.
- **An email address is not an identity.** An account proves that someone reads an inbox. A person still compares the photo ID.
- **The log keeps growing.** How long to keep it is a question for the plan.
