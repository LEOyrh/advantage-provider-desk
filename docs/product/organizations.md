# Hospitals and medical groups

This page explains who is reviewed at an organization, who may see members, and what changes when an organization sends a new roster.

To try it, open the demo, go to the network page, open **Cottonwood Bend Medical Group**, and choose to update its roster. A button fills in the roster that the group sent.

## Who is reviewed

| | What the plan reviews | Example in the demo |
|---|---|---|
| A doctor or nurse practitioner | The person, with a license for each place they work | Samuel Arden |
| A hospital, home health agency or other facility | The organization: license, Medicare agreement, accreditation, insurance, owners. Some of its staff also need a review of their own, as the next table shows | Persimmon Creek Hospital |
| A medical group | Each of its doctors and nurse practitioners, [but not the group](../decisions.md#19-doctors-in-a-medical-group-are-reviewed-individually) | Cottonwood Bend Medical Group |

A hospital, a home health agency or a group [applies on this site](applying.md#what-it-asks-a-hospital-or-another-organization), like a doctor does.

Not everyone who works there needs a file. Medicare's manual [says who does](../reference/rules.md#people-who-work-for-an-organization):

| How they work | Review of their own |
|---|---|
| Sees members on their own | Yes |
| Hospital staff, and members find them in the directory | Yes |
| Hospital staff, and members do not choose them | No |
| Only under someone's direct supervision | No. A physician cannot be listed this way |
| Student, resident or fellow | No |

**Being on the roster does not by itself allow a person to see members.** The page of each organization shows everyone with one status: in the network, applying, invited, never applied, declined, needs no review, not looked up yet, or on the exclusion list. While the hospital itself is not in the network, no one may see members there.

A person also may not see members at a place in these three cases:

- They start later.
- The place was not part of their own review, and the plan has not checked a license for the state it is in.
- They need no review of their own, and the exclusion list has not been checked for them yet.

Someone who does need a review cannot see members until it is approved.

## Updating a roster

```mermaid
%% A group sends its roster. The app accepts all of it or none, shows what is different, and changes the roster only after a person approves. Anyone who is new and not in the network is looked up on the exclusion list immediately, and new doctors are also passed to recruiting.
flowchart TD
  L[The group sends its roster] --> R{Can every row<br/>be read?}
  R -- no --> P[Shows which rows and why.<br/>Nothing changes]
  P --> L
  R -- yes --> C[Shows who is new,<br/>who left, what changed]
  C --> O{Anything unusual?}
  O -- yes --> Q[A person asks the group]
  Q --> Y
  O -- no --> Y[A coordinator approves]
  Y --> N{Do they need<br/>a review?}
  N -- yes, and never applied --> I[Recruiting invites them]
  Y --> X{On the exclusion list?}
  X -- no --> W[Checked again<br/>every month]
  X -- yes --> F[A file opens. They may<br/>not see members]
  X -- no response --> A[A file opens to check again.<br/>They may not see members]
```

**The whole roster is accepted or rejected.** A number with a typing mistake would remove the right person from the roster and add a stranger. For this reason, one row that cannot be read stops the whole roster. The page shows which row it is and what is wrong with it.

**Full roster or changes only.** You choose which of the two you are sending. A missing name is treated as someone who left only when you send a full roster.

**A short list of accepted titles.** Someone who is supervised needs a title such as RN, LPN or PA. This keeps physicians from being listed as supervised staff. There are many ways to write that someone is a physician, such as "M.D.", "Surgeon" or "Dr." before the name, and the app cannot know all of them. The app and the database therefore only accept titles that are on the list.

**Entries that need a second look.** Some rows can be read but are unusual. In these cases a person has to confirm that they looked, and the log keeps what they saw:

- The number belongs to another name, here or at any other organization, today or in the past.
- The same name has another number somewhere, or a number is one digit away from someone who is missing.
- One person leaves and one with almost the same name is added.
- A physician on an earlier roster is supervised staff on this one.
- The plan declined this person before.
- The new roster would remove more than half of the current entries.
- The roster has a column that the app does not read, which may say that someone has left.

**Changes during approval.** If the current roster or the submitted one changes between the comparison and the approval, the app stops and you compare again.

The app reads rows copied from a spreadsheet, and CSV files, up to 500 rows. The columns can be in any order and have the usual names. "Rusk, Colleen, NP" and "Colleen Rusk" are recognized as the same person. Any of these stops the roster: Social Security numbers, two columns that could be the same one, one number for two names, and a start date more than half a year ahead.

## Someone on the roster is excluded

A plan can be penalized for a contract with a place that employs a person excluded from federal health programs ([42 CFR 422.752(a)(8)](https://www.ecfr.gov/current/title-42/section-422.752)). Everyone on the roster of an organization in the network is therefore checked every month, in one of two ways. Doctors and nurse practitioners who are in the network are checked individually. Everyone else is checked as part of the organization that lists them. This includes staff who need no review, people who are applying, and people the plan declined.

1. **Immediate check.** The app checks the list when the new roster is applied, and again when a name on it changes. It does not wait for monthly monitoring.
2. **Possible match.** A name alone is not proof, so a file opens and someone compares the Social Security number. Until then this person may not see members.
3. **Confirmed match.** The place cannot be approved while the person works there. Both the app and the database enforce this.
4. **The person leaves.** The group sends a new roster without them. The file goes to the committee, which decides whether the place stays in the network.
5. **The person returns.** This opens a new file, even if someone resolved the last one. A new number does not avoid the check, because the list is searched by name.

**An exclusion can also be confirmed on the doctor's own file.** On that day, every place that lists the doctor also gets a file, and none of these places can be approved. A place can be approved again once the doctor has left it. The doctor can only return to the network if a later review approves them.

**A match at a place also applies to the doctor.** If the check of a place finds a doctor's name on the list, the match is also shown on the doctor's own file. The doctor cannot be approved until someone has compared the Social Security numbers. If someone confirms the match on the file of one place, it applies to the doctor everywhere.

If the match is confirmed and the doctor is in the network, the app immediately opens a file about the doctor, because the committee has to decide whether they can stay in the network. The committee cannot approve that file until the list has been checked again on a later day. The new check has to show no match, or someone has to compare the numbers again and find that the name belongs to someone else.

A nurse has no file of their own. If a match was confirmed for a nurse, it ends when a check on a later day no longer finds the same name on the list.

**A doctor who loses their place in the network** is no longer checked individually. From that day on, they are checked on behalf of the places that list them.

You can try this with two people in the demo. Carla Dunmore, a nurse on the new roster of Cottonwood Bend Medical Group, is on the exclusion list. Leon Mabry at Persimmon Creek Hospital only has the same name as someone on the list.

## Updates to the directory and claims

The member directory and the claims system are both updated in the same step as the roster. Someone who left is removed from the directory at that place, and stays listed at their others. Someone with a later start date is added the first time anyone opens the workspace on or after that day. When the hospital itself joins the network, its doctors appear there with it. See [Directory and claims](../architecture/feed.md).

## What is kept

The app stores one entry for each person at each place, with the day it began and the day it ended. A change ends the entry and starts a new one, and the database does not allow any other change. Every version is therefore kept, with the day it was replaced. If someone corrects a start date, the app works with the new date from then on, and the history still shows the old one. Each update is one entry in the [log](../reference/commands.md#what-is-logged).

The result from the exclusion list for each person is kept too, including when there was no match.

A signed file keeps the list of staff as it was that day.

## Not built yet

- A login for the group, so that it can send the roster itself.
- Excel files, and layouts with one column for each location.
- A check of the national registry for each title. Today the app relies on what the group writes, and on the file of anyone who has one.
- [Delegated credentialing](../decisions.md#left-out-and-why), where a large group does the reviews and the plan audits them.
