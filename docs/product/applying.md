# Applying

How a doctor, a nurse practitioner or a hospital applies, what signing means here, and what happens from there to the decision.

To try it, choose **Apply to join** on the home page. Create an account, or [look around without one](../architecture/accounts.md#looking-around). A button fills everything in for a doctor or a hospital that does not exist. Someone who was [invited](recruiting.md) finds the first answers there already.

## From the first question to the file

```mermaid
%% The applicant enters an NPI number. A number that can be real is looked up in the registry, which fills in the name. They answer a few short parts, one at a time, and only good answers are saved. Then they check everything and sign with their name and password, and the form arrives as a file on their own desk. They send the papers, an AI reads them, and the plan checks and decides. After a no they can apply again.
flowchart TD
  N[NPI number] --> R{Can it be real?}
  R -- yes --> G[Ask the real registry,<br/>fill in the name]
  R -- no --> Q[A few short parts, one at a time.<br/>Only good answers are saved]
  G --> Q
  Q --> K[Check your answers]
  K --> P[Sign with your name<br/>and password]
  P --> F[A file on<br/>your own desk]
  F --> S[Send the papers.<br/>An AI reads them]
  S --> D{The plan checks<br/>and decides}
  D -- yes --> I[In the network]
  D -- no --> A[Apply again]
  A --> P
```

## What it asks a doctor or nurse practitioner

Eleven parts.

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

## What it asks a hospital or another organization

Seven parts. A hospital, a home health agency, a skilled nursing facility, a surgery center, a hospice or a medical group can apply.

| Part | Why |
|---|---|
| Its own NPI number | The registry has one kind for people and one for organizations. The number of a person is refused |
| Its legal name, and what it is | That decides which papers it needs. A medical group is not asked for a license |
| Where it sees members | Each place has a license of its own |
| Everyone who owns 5% or more | An excluded owner is a reason not to pay the whole place. Medicare draws the line at 5% too. If nobody owns that much, they tick a box that says so |
| Who signs, with their title | A person signs for an organization, and the signature carries their name |
| What agencies and accreditors have done | Fines, limits on a license, the end of an agreement |
| Convictions and bans | Of the organization, its owners and the people who run it |

The last two are what Medicare asks on [its own form, the CMS-855A](https://www.cms.gov/Medicare/CMS-Forms/CMS-Forms/downloads/cms855a.pdf). That form also wants the tax number, the board members and the managers. This one does not, and a plan would add them. In Oklahoma a home health agency has the license of a home care agency, so the papers say that. The [state](https://oklahoma.gov/health/services/licensing-inspections/medical-facilities-service.html) uses names of its own.

Every owner is a line on the file. Each one is looked up on the federal exclusion list. The committee decides about every facility.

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

Your answers go to no AI. Each one is stored next to the line of the form that shows it, and passes [the same check](ai.md#how-a-reading-is-checked) as a reading by AI.

## Papers

Your file says what is missing, and you can send it before anybody asks. The site takes no real papers, because a real license has a real person on it. For each one it makes a paper up that fits your application. You choose what to send:

| | |
|---|---|
| **A good copy** | The simulated board knows the same number and the same dates, so it passes |
| **One with a mistake** | Something for the plan to find. The page tells you what it is. The plan's side is not told |

| Mistake | On | Who notices |
|---|---|---|
| One digit of the number is wrong | Licenses, drug registrations, the Medicare agreement | The board, or whoever else is asked. Its record has another number |
| The date cannot be read | Training, board certificate, accreditation | The AI. It leaves the date empty, and the plan asks for a better copy |
| The amount is too low | Insurance | The rules. They compare it with the plan's minimum |
| It is from another employer | The letter that stands in for insurance at a tribal program | The rules. The names have to match |

**An AI reads each paper when it arrives**, live, and [the same checks](ai.md#how-a-reading-is-checked) follow as for every other reading. The papers carry the name and the places from your application, so that much of what you typed goes to it. If it does not answer, the paper stays, and a person at the plan reads it. Each paper counts toward [the limits](../version-2/costs.md#keeping-a-public-demo-from-running-up-a-bill).

If the NPI number can belong to somebody real, there are no papers. That file stays open.

## Applying again

After a no, or after your place in the network has ended, the file has a form to apply again. It is the form of the [full review](reviews.md#what-the-provider-does). You read what the plan has and the application you sent, say whether all of it is still right, answer the questions again, and sign with your name and password. That opens a new file.

| Comes along | Does not |
|---|---|
| Everything you have signed since the last yes, printed under the new answers | The old answers to the questions. The new ones count |
| The papers and letters that counted on the day of the decision, and what was read from them | What anybody at the plan reviewed or settled on the old file, their requests and questions |
| What a source said that was wrong, on every file since the last yes | Everything else that a source answered. Everyone is asked again |
| What you wrote under "What has changed", until a file ends with a yes | |

**A signature is about one day.** That is why the form is signed again, also when nothing has changed. The old application stays as it was signed.

**What was wrong is not forgotten.** Say the answer was no because a board had suspended the license. On the new file nobody has asked that board yet, and it may be down for a week. So the new file starts with what was wrong on the old one: a license or an NPI number not in effect, an action of a board, or a name on a list that nobody has compared. Each has its day on it. None of them counts as an answer for today. The page says that something was wrong before. Once the source has answered again, a person has to weigh both. The same goes for a file two or three back. Only a yes from the plan closes the past. An accreditation that lapsed is not part of this, because the new certificate or a survey answers it.

**Reports from the Data Bank stay behind.** Federal law ties each to [the review it was asked for](../architecture/security.md#sensitive-data). The Data Bank is asked again instead.

**A yes that is a no now** goes to the committee. If you named a conviction last time and say there is none this time, they read both answers. Nobody at the plan can wave it through alone.

**An owner who has sold.** An organization says again who owns what. Write 0 for somebody who has sold, and add whoever is new. The app goes on looking for the old owner on the exclusion list until a coordinator writes down which proof of the sale they saw. That proof is good for one sale by one person. If they buy a part back and sell it again, somebody has to see proof again. The same goes when the form is only signed once more, because the new one says again who owns what. When the committee approves the file, the profile takes over the new owners. Somebody who only says that they have sold stays in it with a share of 0, and is still looked up.

**It is not an appeal.** The right to one stays, with its own days.

One application is followed by one, and always from the newest, because an older form knows nothing about what came later. The app opens none while you are in the network, or while another file about you is open. In this demo nobody can apply more than five times. There is no waiting time. Some plans have one, and this plan would have to say so. Somebody who was on the exclusion list can apply on any day, and cannot be approved before the list has let them go. If they are approved, they are paid [from that day on](../architecture/feed.md#what-follows-from-what), and not for the days in between.

## After that

You get an [email](../architecture/notifications.md#what-an-email-says) when the plan needs something and when there is a decision. It does not say what it is about. The next time you sign in, **New for you** is at the top.

## Not built yet

- Sending papers of your own. [What that needs](../version-2/design.md#reading-real-documents).
- Changing an answer after signing, while the file is open. A signature that gets too old in that time still holds it up.
- Changing a name or a place on the form when you apply again. You write it down, and somebody at the plan has to read it. Only the owners change by themselves.
- Education and hospital privileges. The form does not ask about them.
- The tax number, the board and the managers of an organization, and dialysis centers as a kind of their own.
- Applying again for members from the plan's old records. Their first application is not in this app.
