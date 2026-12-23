# Applying

How a doctor or nurse practitioner fills in the application, what signing means here, and what is kept.

To try it, choose **Apply to join** on the home page. Create an account, or [look around without one](../architecture/accounts.md#looking-around). A button fills everything in for a doctor who does not exist. Someone who was [invited](recruiting.md) finds the first answers there already.

## From the first question to the file

```mermaid
%% The applicant enters an NPI number. A number that can belong to a real person is looked up in the registry, which fills in the name. They answer eleven parts, one at a time, and only good answers are saved. Then they check everything and sign with their name and password, and the form arrives as a file on their own desk.
flowchart TD
  N[NPI number] --> R{Can it belong to<br/>a real person?}
  R -- yes --> G[Ask the real registry,<br/>fill in the name]
  R -- no --> Q[Eleven parts, one at a time.<br/>Only good answers are saved]
  G --> Q
  Q --> K[Check your answers]
  K --> P[Sign with your name<br/>and password]
  P --> F[A file on<br/>your own desk]
```

## What it asks, and why

| Part | Why |
|---|---|
| NPI number | It finds you in the public registry, so there is less to type |
| Name, date of birth, profession, specialty | Boards and federal lists are searched by these. An earlier name finds older records |
| Where you see patients | It decides which state license is needed, and whether [a tribal program's exemption](../reference/rules.md) can apply |
| Five years of work history | CMS asks for it. Every gap of more than six months needs a reason |
| Board certification | Proof is asked for only if you say you have it |
| Controlled drugs | Someone who does not prescribe them is never asked for the papers |
| Discipline, lost privileges, felonies, limits on the work | The CMS manual requires a statement about each (chapter 6, section 60.3) |
| Illegal drugs | NCQA asks for it |

A yes does not end the application. It asks for a sentence or two about what happened, and sends the file to the committee, which reads it. That does not wait for a board to answer, and a coordinator cannot explain it away.

This is shorter than Oklahoma's uniform application, which has 14 sections. A plan would decide which form it accepts. [That question is open](../version-2/design.md#questions-for-the-plan).

## While you type

| What you do | What happens |
|---|---|
| Leave a box with something wrong in it | The page says what, right there. It looks again with every key until it is right |
| Leave an empty box | Nothing yet. It is pointed out when you try to go on |
| Type an NPI number | The page counts the digits. When the last digit does not fit the others, nobody can have that number, and the page says so |
| Give a job an end before its start, or a birthday on February 30 | The page tells you at the box it is about |
| Continue with something wrong | Nothing is sent, and the cursor goes to the first problem |
| Press **Back**, or pick another part from the list | What is right comes along. If something is wrong, you choose: put it right, or leave it out |

The browser and the server use [the same code](../decisions.md#18-one-set-of-rules-for-the-browser-and-the-server) for this. The server checks everything again, because a browser can be made to send anything.

Without JavaScript the form still works. Then only the server checks.

## What happens to an answer

- **It is saved when you continue, go back or jump to another part.** You can stop and come back, on another device too.
- **An answer with a problem is not saved.** Something that looks like a Social Security number never reaches the database, whichever box it was typed into.
- **Gaps are asked about on the spot**, each with its months, instead of in a letter ten days later. The same rule later decides whether the file has any.
- **A note goes when its answer changes to no**, and the reason for a gap goes when it becomes another gap. Nothing is stored that you can no longer see.
- **A second tap does not answer the next question.** Yes and No wait for most of a second after a question appears.

## The NPI registry is real

It is the only source in this prototype that is. It is public, free and needs no key.

An NPI number has a check digit. When the number passes, it can belong to a real person, and two things follow. The registry is asked, by the server, so nobody can send in an answer of their own. And no simulated source is ever asked about that person, because its answer would be made up. The file stays open on those lines.

A number that fails cannot belong to anyone. It gets simulated answers, like the sample files.

If the registry does not answer, the applicant goes on and the file says that it did not answer. The file also says which day it was asked. One application can ask 20 times, and the plan's people 60 times after that. Then nobody is asked, and the file does not claim otherwise.

## Signing

Signing takes three things: a ticked box that says you agree to sign on the screen, your name as it is on the form, and your password again. If an answer or the wording changed after the page was opened, it asks you to look again. If you are signed out or your password changes in the meantime, nothing is signed.

What is kept:

- the form and the statement, word for word, and every answer
- the name you typed, with a title if you added one and nothing else, the account, and the time from the server
- a mark made from the internet address, which is different the next day
- a SHA-256 fingerprint of all of it

The database refuses to change that row. The receipt works out the fingerprint again each time you open it, and says if anything is different. You can download a copy. In Oklahoma, a record that someone cannot store or print does not hold against them (12A O.S. 15-108).

> A signature proves that someone with this account's password agreed to these words at this time. It does not prove who they are. In a real plan a person compares a photo ID. For someone who only looks around the password is filled in, so that signature proves nothing at all.

## Where it goes

The form arrives on a desk that belongs to your account. The plan's made-up staff are on it, and no sample files. You can open it as yourself, or as the plan and check your own file.

Only your account can open that desk. It keeps real dates, it is never swept away like a demo copy, and nobody can start it over. It goes when the account does. A real plan would have to keep it for ten years.

Nothing you typed goes to an AI. Each answer is stored next to the line of the form that shows it, and passes [the same check](ai.md#how-a-reading-is-checked) as a reading by AI.

## After that

You get an [email](../architecture/notifications.md#what-an-email-says) when the plan needs something and when there is a decision. It does not say what it is about. The next time you sign in, **New for you** is at the top.

## Not built yet

- Sending papers. The file says which ones are missing, and that part comes next.
- Correcting an answer after signing, and signing again when a signature gets too old.
- An application for hospitals and other facilities.
- Education and hospital privileges. The form does not ask about them.
