# Hospitals and medical groups

Who works there, who may see members, and what a new list changes.

To try it, open the demo and go to **Network**, then **Cottonwood Bend Medical Group**, then **Update the roster**. There is a button that fills in the list the group sent.

## Who is reviewed

| | What the plan reviews | Example in the demo |
|---|---|---|
| A doctor or nurse practitioner | The person, with a license for each place they work | Samuel Arden |
| A hospital, home health agency or other facility | The organization: license, Medicare agreement, accreditation, insurance, owners. The people in the next table are reviewed on top of that | Persimmon Creek Hospital |
| A medical group | Each of its doctors and nurse practitioners. [Not the group](../decisions.md#19-a-medical-group-is-its-people) | Cottonwood Bend Medical Group |

A hospital, a home health agency or a group [applies on this site](applying.md#what-it-asks-a-hospital-or-another-organization), like a doctor does.

Not everybody who works there needs a file. Medicare's manual [says who does](../reference/rules.md#people-who-work-for-an-organization):

| How they work | Review of their own |
|---|---|
| Sees members on their own | Yes |
| Hospital staff, and members find them in the directory | Yes |
| Hospital staff, and members do not choose them | No |
| Only under someone's direct supervision | No. A physician cannot be listed this way |
| Student, resident or fellow | No |

**Being on the list lets nobody see members.** The page of each organization shows everyone with one answer: in the network, applying, invited, never applied, turned down, needs no review, not looked up yet, or on the exclusion list. While the hospital itself is not in the network, nobody may see members there.

Three more things keep someone away from members at a place:

- They start later.
- The place is in another state than their license, and was not part of their own review.
- The exclusion list has not answered about them yet. That is only for people who need no review. The others wait for theirs.

## When a new list comes

```mermaid
%% A group sends its list. The app reads all of it or none, shows what is different, and changes the roster only after a person said yes. Whoever is new and not in the network is looked up on the exclusion list at once, and new doctors go to recruiting as well.
flowchart TD
  L[The group sends its list] --> R{Can every row<br/>be read?}
  R -- no --> P[Says which rows and why.<br/>Nothing changes]
  P --> L
  R -- yes --> C[Shows who is new,<br/>who left, what changed]
  C --> O{Anything odd?}
  O -- yes --> Q[A person asks the group]
  Q --> Y
  O -- no --> Y[A coordinator says yes]
  Y --> N{Do they need<br/>a review?}
  N -- yes, and never applied --> I[Recruiting invites them]
  Y --> X{On the exclusion list?}
  X -- no --> W[Asked again<br/>every month]
  X -- yes --> F[A file opens. They may<br/>not see members]
  X -- no answer --> A[A file opens to ask again.<br/>They may not see members]
```

**All or nothing.** A number with a typing mistake would take the right person off the roster and add a stranger. So one row that cannot be read stops the whole list. The page says which row and what is wrong with it.

**Whole list or changes.** You say which one it is. Only with a whole list does a missing name mean that someone left.

**A short list of titles.** Someone who is supervised needs a title such as RN, LPN or PA. A physician can be written in a dozen ways, "M.D.", "Surgeon" or "Dr." before the name. So the app does not look for physicians only. It stops at every title it does not know, and so does the database.

**Things to look at.** Some rows can be read and still look odd. Then a person has to say that they looked, and the log keeps what they saw:

- The number belongs to another name, here or at any other organization, today or in the past.
- The same name has another number somewhere, or a number is one digit away from someone who is missing.
- One person leaves and one with almost the same name comes.
- A physician on an earlier list is supervised staff on this one.
- The plan turned this person down before.
- More than half of the lines would end.
- The list has a column that the app does not read. It may say that someone has left.

**What you saw is what you get.** If the roster changes between looking and saying yes, or the list does, the app refuses and you compare again.

It reads what you copy out of a spreadsheet, and CSV files, up to 500 rows. The columns can be in any order and have the usual names. "Rusk, Colleen, NP" and "Colleen Rusk" are the same person. These stop the list: Social Security numbers, two columns that could be the same one, one number for two names, and a start date more than half a year ahead.

## Someone on the list is excluded

A plan can be penalized for a contract with a place that employs a person excluded from federal health programs ([42 CFR 422.752(a)(8)](https://www.ecfr.gov/current/title-42/section-422.752)). So everybody on a roster is looked up, in one of two ways. The plan asks about whoever is in the network itself, every month. About everybody else it asks for the place that lists them: staff who need no review, people who are applying, and people it turned down.

1. **At once.** The app asks when the new list is taken over, and again when a name on it changes. It does not wait for the monthly check.
2. **A name is not proof.** A file opens, and somebody compares the Social Security number. Until then this person may not see members.
3. **It is them.** The place cannot be approved while they work there. The app refuses, and so does the database.
4. **They leave.** The group sends a new list without them. The file goes to the committee, which decides whether the place stays.
5. **They come back.** That opens a new file, even if somebody settled the last one. A new number does not help them, because the list is asked by name.

**A doctor with a file of their own** can turn out to be excluded there. The day somebody confirms it, every place that lists them gets a file too, and none of them can be approved. For the place it ends when they leave. For the doctor it ends when a later review approves them.

**It also goes the other way.** A name that the list has for somebody at one place is on the doctor's own file as well, and nobody can approve them before somebody has compared the numbers. If somebody confirms it on the file of one place, it counts for the doctor everywhere. If they are in the network, a file of their own opens at once, because the committee has to decide about their place too. It cannot be approved until the list has been asked again on a later day. By then the list must have nothing, or somebody has to compare the numbers and find that it means other people. A nurse has no file of their own. For them it is over once the list has nothing on a later day, under the same name.

**A doctor who loses their place in the network** is not asked about on their own any more. From that day on, the places that list them are asked instead.

In the demo the nurse is Carla Dunmore. At the hospital, Leon Mabry only shares a name with someone on the list.

## What members and claims hear of it

Both hear of a new list in the same step. Someone who left is out of the directory at that place, and stays at their others. Someone who starts later appears that day, as soon as somebody opens the desk. When the hospital itself gets its place in the network, its doctors appear there with it. [Directory and claims](../architecture/feed.md).

## What is kept

One line for each person at each place, with the day it began and the day it ended. A change ends the line and starts a new one, and the database refuses anything else. So every version stays, with the day it was replaced. A corrected start date counts from the day of the correction, because nobody knew it before. Each update is one line in the [log](../reference/commands.md#what-is-logged).

What the exclusion list said about each person is kept too, also when it said nothing.

A signed file keeps the staff as they were that day.

## Not built yet

- A login for the group, so that it sends the list itself.
- Excel files, and layouts with one column for each location.
- A look at the national registry for each title. Today the app goes by what the group writes, and by the file of whoever has one.
- [Delegated credentialing](../decisions.md#left-out-and-why), where a large group does the reviews and the plan audits them.
