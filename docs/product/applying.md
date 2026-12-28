# Applying

This page describes how a doctor, a nurse practitioner or a hospital applies, what signing means in this prototype, and what happens between the application and the decision.

To try it, choose to apply on the home page. Create an account, or [look around without one](../architecture/accounts.md#looking-around). A button fills in all the answers for a fictional doctor or hospital. Someone who was [invited](recruiting.md) finds the first answers already filled in.

## From the first question to the file

```mermaid
%% The applicant enters an NPI number. If the number can be real, the app looks it up in the registry and fills in the name. The applicant completes a few short parts, one at a time, and only valid answers are saved. Then they check everything and sign with their name and password, and the application becomes a file in their own workspace. They send the documents, an AI reads them, and the plan verifies and decides. After a decline they can apply again.
flowchart TD
  N[NPI number] --> R{Can it be real?}
  R -- yes --> G[Check the real registry,<br/>fill in the name]
  R -- no --> Q[A few short parts, one at a time.<br/>Only valid answers are saved]
  G --> Q
  Q --> K[Check your answers]
  K --> P[Sign with your name<br/>and password]
  P --> F[A file in<br/>your own workspace]
  F --> S[Send the documents.<br/>An AI reads them]
  S --> D{The plan verifies<br/>and decides}
  D -- approved --> I[In the network]
  D -- declined --> A[Apply again]
  A --> P
```

## What it asks a doctor or nurse practitioner

The application has eleven short parts. The table groups them by subject.

| Part | Why |
|---|---|
| NPI number | It finds you in the public registry, so there is less to type |
| Name, date of birth, profession, specialty | We use these to search the boards and federal lists, and an earlier name finds older records |
| Where you see patients | It decides which state license is needed, and whether [a tribal program's exemption](../reference/rules.md) can apply |
| Five years of work history | CMS asks for it. Every gap of more than six months needs a reason |
| Board certification | Proof is requested only if you say you have it |
| Controlled drugs | The documents are requested only from someone who prescribes them |
| Discipline, lost privileges, felonies, limits on the work | The CMS manual requires a statement about each (chapter 6, section 60.3) |
| Illegal drugs | NCQA asks for it |

Answering yes to a disclosure question does not end the application. The form asks for a sentence or two about what happened, and the answer raises an issue on the file, even if no board has reported anything. A coordinator cannot resolve this issue, so the file goes to the committee, which reads what you wrote.

This is shorter than Oklahoma's uniform application, which has 14 sections. A plan would decide which form it accepts, and [that question is open](../version-2/design.md#questions-for-the-plan).

## What it asks a hospital or another organization

The application has seven parts. A hospital, a home health agency, a skilled nursing facility, a surgery center, a hospice or a medical group can apply.

| Part | Why |
|---|---|
| Its own NPI number | The registry has one kind for people and one for organizations, and the form does not accept a person's number |
| Its legal name, its type, and who operates it | This decides which documents it needs. A medical group is not asked for a license. For a facility operated by the Indian Health Service, a tribe or an urban Indian organization, [the plan can accept a letter instead of some documents](../reference/rules.md#tribal-health-programs) |
| Locations | Each location has its own license, or a letter instead |
| Everyone who owns 5% or more | An excluded owner is a reason not to pay the whole organization. Medicare also uses 5% as the limit. If no one owns that much, the applicant ticks a box that says so |
| Who signs, with their title | A person signs for an organization, and the signature carries their name |
| What agencies and accreditors have done | Fines, limits on a license, the end of an agreement |
| Convictions and bans | Of the organization, its owners and the people who run it |

The last two are what Medicare asks on [its own form, the CMS-855A](https://www.cms.gov/Medicare/CMS-Forms/CMS-Forms/downloads/cms855a.pdf). That form also asks for the tax number, the board members and the managers. This one does not, and a plan would add them. The documents use the [state's own names](https://oklahoma.gov/health/services/licensing-inspections/medical-facilities-service.html) for the licenses. In Oklahoma, for example, a home health agency is licensed as a home care agency.

You can try this with the sample hospital. Change who operates it to a tribe or tribal organization, sign, and send good copies of everything. The file then has letters instead of the state licenses and the insurance policy, and each letter raises an issue that a coordinator has to resolve.

Every owner is an item on the file and is looked up on the federal exclusion list. The committee decides on every facility.

## While you type

| What you do | What happens |
|---|---|
| Leave a box with an error in it | The page explains the error next to the box, and checks again each time you press a key until it is corrected |
| Leave an empty box | Nothing happens until you try to continue, and then the page points it out |
| Type an NPI number | The page counts the digits. If the last digit does not fit the others, the number cannot belong to anyone, and the page says so |
| Give a job an end before its start, or a birthday on February 30 | The page shows the error next to the box it is about |
| Continue with an error | Nothing is sent, and the cursor goes to the first error |
| Press **Back**, or pick another part from the list | Valid answers are kept. If there is an error, you choose whether to correct it or leave it out |

The browser and the server use [the same code](../decisions.md#18-one-set-of-rules-for-the-browser-and-the-server) for this. The server checks everything again, because a browser can be made to send anything.

The form also works without JavaScript, but then only the server checks the answers.

## What happens to an answer

- **It is saved when you continue, go back or jump to another part.** You can stop and come back later, also on another device.
- **An answer with an error is not saved.** Something that looks like a Social Security number is not stored in the database, whichever box it was typed into.
- **The form asks about gaps immediately** and shows the months of each one, instead of raising them in a letter ten days later. The same rule later decides whether the file has any gaps.
- **A note is removed when its answer changes to no**, and the reason for a gap is removed when the gap changes, so nothing is stored that you can no longer see.
- **A second tap does not answer the next question.** The Yes and No buttons are inactive for most of a second after a question appears.

## NPI registry lookup

The NPI registry is the only real source in this prototype. It is public, free and needs no key.

An NPI number has a check digit. A number that passes the check can belong to a real person. For such a number, the server checks the registry itself, so a user cannot submit a false result. The app does not check any simulated source about that person, because the result would be fictional, so those items stay open on the file.

A number that fails the check cannot belong to anyone, so it gets simulated results, like the sample files.

If the registry does not respond, you can continue, and the file records that there was no response. The file also shows the day of the check. You can check the registry 20 times while you fill in the form. After you sign it, the plan's staff can check it 60 times. Once this limit is reached, the registry is no longer checked, and an item that still needs the check stays open.

## Signing

Signing takes three things: a ticked box that says you agree to sign on the screen, your name as it is on the form, and your password again. If an answer or the wording changed after the page was opened, the page asks you to look again. If you are signed out or your password changes in the meantime, nothing is signed.

The app stores:

- the form and the statement, word for word, and every answer
- the name you typed, with a title if you added one and nothing else, the account, and the time from the server
- a code made from your internet address, instead of the address itself. The code for the same address changes every day
- a SHA-256 fingerprint of all of it

The database does not allow that row to be changed. The receipt calculates the fingerprint again each time you open it, and shows if anything is different. You can download a copy. In Oklahoma, a record that someone cannot store or print cannot be enforced against them (12A O.S. 15-108).

> A signature proves that someone with this account's password agreed to these words at this time. It does not prove who they are. In a real plan a person compares a photo ID. For someone who is only looking around, the password is filled in, so that signature does not prove anything.

## Where it goes

The application becomes a file in a workspace that belongs to your account. The workspace contains the plan's fictional staff and no sample files. You can open it as yourself, or as the plan to check your own file.

Only your account can open that workspace. It keeps real dates, it is not deleted automatically like a demo copy, and it cannot be reset. It is deleted when the account is deleted. A real plan would have to keep it for ten years.

The form with your answers is not sent to an AI model. Some of your answers are, because they are printed on the [sample documents](#documents) that you send. For a person, these are the name, the profession and the specialty. For an organization, they are its name, its type and sometimes who operates it. Some letters from tribal and federal programs also show the name of a place, and some document numbers contain digits from the NPI. The year on a training document is calculated from the year of birth, but the date of birth itself is not on any document. The app stores each answer together with the line on the signed form where it appears. It then [checks that this line shows the answer](ai.md#how-a-reading-is-checked), as it does with the lines that the AI copies.

## Documents

Your file shows what is missing, and you can send it before anyone asks. The site does not accept real documents, because a real license has a real person on it. Instead, it generates a fictional document that fits your application. You choose what to send:

| | |
|---|---|
| **A good copy** | The simulated board has the same number and the same dates, so it passes |
| **One with an error** | The plan has to find the mistake. The page tells you what it is, but does not tell the plan's staff |

| Mistake | On | How it is found |
|---|---|---|
| One digit of the number is wrong | Licenses, drug registrations, the Medicare agreement | By the board or other source, because its record has another number |
| The date cannot be read | Training, board certificate, accreditation | By the AI, which leaves the date empty. The plan then asks for a better copy |
| The amount is too low | Insurance | By the rules, which compare it with the plan's minimum |
| It is from another employer | The letter that replaces insurance at a tribal program | By the rules, because the names have to match |
| It is about another facility or organization | The letters that replace a facility's license or policy | By the rules, because the names have to match |

**An AI model reads each document when it is received**, live, and [the same checks](ai.md#how-a-reading-is-checked) apply as for every other reading. The documents contain [some of the answers from your application](#what-happens-to-an-answer), such as your name and specialty, so those are sent to the model. If the model does not respond, the document is kept, and a person at the plan reads it. Each document counts toward [the limits](../version-2/costs.md#spending-limits-for-the-public-demo).

If the NPI number can belong to a real person, there are no documents, and that file stays open.

## Applying again

After a decline, or after your place in the network has ended, the file has a form to apply again. It is the same form as for [recredentialing](reviews.md#what-the-provider-does). You read what the plan has and the application you sent, say whether all of it is still right, answer the questions again, and sign with your name and password. That opens a new file.

| Carried over | Not carried over |
|---|---|
| Everything you have signed since the last approval, printed under the new answers | The old answers to the questions. The new ones count |
| The documents and letters that counted on the day of the decision, and what was read from them | What anyone at the plan reviewed or resolved on the old file, and their requests and questions |
| Any problem that a source reported, on every file since the last approval | All other results from sources. Every source is checked again |
| Your explanations of what has changed, from every form since the last approval | |

**A signature applies to one date.** For this reason the form is signed again even when nothing has changed. The old application stays as it was signed.

**Earlier problems are shown on the new file.** Suppose the application was declined because a board had suspended the license. On the new file that board has not been checked yet, and it may be unavailable for a week. The new file therefore starts with the problems from the old one: a license or an NPI number not in effect, an action of a board, or a possible match on a federal list that no one has confirmed or ruled out. Each is shown with its date, and none of them counts as a current result. Once the source has responded again, a person has to consider both results. Only an approval from the plan clears these earlier problems, so they can also come from two or three files back. A lapsed accreditation is not included, because the new certificate or a survey resolves it.

**Data Bank reports are not carried over.** Federal law ties each one to [the review it was requested for](../architecture/security.md#sensitive-data). The Data Bank is checked again instead.

**An answer that changes from yes to no** goes to the committee. If you named a conviction last time and say there is none this time, the committee reads both answers. A single member of staff cannot approve it alone.

**Owners who have sold their share.** When you apply for an organization again, you list its owners and their shares again. Enter 0 for someone who has sold, and add anyone new. The app continues to look for the old owner on the exclusion list until a coordinator records which proof of the sale they saw. Each of these records applies to one sale and one signed form. The coordinator therefore has to see proof again if the owner buys a share back and sells it, or if you sign a new form for the same file. When the committee approves the file, the profile is updated with the new owners. If nobody has seen proof of a sale by then, the former owner stays in the profile with a share of 0.

**Applying again is not an appeal.** The right to appeal remains, with its own deadlines.

You can only apply again from your latest application, because an older one does not include later changes. You also cannot apply while you are in the network, or while another file about you is open. In this demo, you can apply at most five times and do not have to wait in between. Some plans require a waiting time, and this plan would have to set its own.

Someone who was on the exclusion list can apply on any day, but cannot be approved until they have been removed from the list. If they are approved, they are paid [from the day of the approval](../architecture/feed.md#effects-of-each-event), and not for the days before it.

## Emails and notices

You get an [email](../architecture/notifications.md#email-content) when the plan needs something and when there is a decision. The email does not say what it is about, but your new notices are at the top of the page the next time you sign in.

## Not built yet

- Sending documents of your own. See [what that requires](../version-2/design.md#reading-real-documents).
- Changing an answer or signing again after you have signed an application. Only a form for recredentialing can be signed again. If the signature on any other application expires before the decision, the file cannot be approved.
- Changing a name, a place or who operates an organization on the form when you apply again. You write down the change, and someone at the plan has to read it. Only the owners are updated automatically.
- Education and hospital privileges, which the form does not ask about.
- The tax number, the board and the managers of an organization, and separate types for dialysis centers, rural health clinics and federally qualified health centers.
- Applying again for members from the plan's old records, whose first application is not in this app.
