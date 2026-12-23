# Hospitals and medical groups

Who works there, who may see members, and what a new list changes.

To try it, open the demo and go to **Network**, then **Cottonwood Bend Medical Group**, then **Update the roster**. There is a button that fills in the list the group sent.

## Who is reviewed

| | What the plan reviews | Example in the demo |
|---|---|---|
| A doctor or nurse practitioner | The person, with a license for each place they work | Samuel Arden |
| A hospital, home health agency or other facility | The organization: license, Medicare agreement, accreditation, insurance, owners. The people in the next table are reviewed on top of that | Persimmon Creek Hospital |
| A medical group | Each of its doctors and nurse practitioners. [Not the group](../decisions.md#19-a-medical-group-is-its-people) | Cottonwood Bend Medical Group |

Not everybody who works there needs a file. Medicare's manual [says who does](../reference/rules.md#people-who-work-for-an-organization):

| How they work | Review of their own |
|---|---|
| Sees members on their own | Yes |
| Hospital staff, and members find them in the directory | Yes |
| Hospital staff, and members do not choose them | No |
| Only under someone's direct supervision | No. A physician can never be listed this way |
| Student, resident or fellow | No |

**Being on the list lets nobody see members.** The page of each organization shows everyone with one answer: in the network, applying, invited, never applied, turned down, needs no review, or on the exclusion list. While the hospital itself is not in the network, nobody may see members there.

## When a new list comes

```mermaid
%% A group sends its list. The app reads all of it or none, shows what is different, and changes the roster only after a person said yes. New doctors go to recruiting, and other new staff are looked up on the exclusion list at once.
flowchart TD
  L[The group sends its list] --> R{Can every row<br/>be read?}
  R -- no --> P[Says which rows and why.<br/>Nothing changes]
  P --> L
  R -- yes --> C[Shows who is new,<br/>who left, what changed]
  C --> O{Anything odd?}
  O -- yes --> Q[A person asks the group]
  Q --> Y
  O -- no --> Y[A coordinator says yes]
  Y --> N{Who is new?}
  N -- needs a review --> I[Recruiting invites them]
  N -- needs none --> X{On the exclusion list?}
  X -- no --> W[Asked again<br/>every month]
  X -- yes --> F[A file opens. They may<br/>not see members]
```

**All or nothing.** A number with a typing mistake would take the right person off the roster and add a stranger. So one row that cannot be read stops the whole list. The page says which row and what is wrong with it.

**Whole list or changes.** You say which one it is. Only with a whole list does a missing name mean that someone left.

**Things to look at.** Some rows can be read and still look odd. The number belongs to someone else here. The same name comes back with another number. More than half of the lines would end. The plan turned this person down before. Then a person has to say that they asked.

**What you saw is what you get.** If the roster changes between looking and saying yes, or the list does, the app refuses and you compare again.

It reads what you copy out of a spreadsheet, and CSV files, up to 500 rows. The columns can be in any order and have the usual names. "Rusk, Colleen, NP" and "Colleen Rusk" are the same person. A list with Social Security numbers is refused.

## Someone on the list is excluded

A plan can be penalized for a contract with a place that employs a person excluded from federal health programs ([42 CFR 422.752(a)(8)](https://www.ecfr.gov/current/title-42/section-422.752)). So people without a file of their own are looked up as well.

1. **At once.** The app asks when the new list is taken over, not weeks later in the monthly check.
2. **A name is not proof.** A file opens, and somebody compares the Social Security number. Until then this person may not see members.
3. **It is them.** The place cannot be approved while they work there. The app refuses, and so does the database.
4. **They leave.** The group sends a new list without them. The file goes to the committee, which decides whether the place stays.
5. **They come back.** That opens a new file, even if somebody settled the last one.

In the demo this is Carla Dunmore. At the hospital, Leon Mabry only shares a name with someone on the list.

## What is kept

One line for each person at each place, with the day it began and the day it ended. A change ends the line and starts a new one, and the database refuses anything else. So the roster can be read for any day in the past. Each update is one line in the [log](../reference/commands.md#what-is-logged).

A signed file keeps the staff as they were that day.

## Not built yet

- A login for the group, so that it sends the list itself.
- Excel files, and layouts with one column for each location.
- [Delegated credentialing](../decisions.md#left-out-and-why), where a large group does the reviews and the plan audits them.
- Passing changes on to the [provider directory](../reference/proof.md#not-done-yet).
