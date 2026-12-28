# Directory and claims

A credentialing decision has to reach two other systems: the **directory**, where members look for a doctor, and the **claims system**, which pays the bills. When a change is saved, an update for both is saved with it, so no one has to enter it a second time.

To try it, open the demo and choose **Directory and claims** in the top menu.

Tribal health programs that pay for care at outside clinics have a claims system of their own. [PRC claims](prc.md) explains what this app can tell them.

## Effects of each event

| Event | Claims system | Directory |
|---|---|---|
| The provider was approved | Pays from the day of the decision | Listed, at every place they work |
| They apply, or were declined | Not updated | Not listed |
| A board suspended or revoked their license | Holds bills from the day we learned of it, at every place that needs a license from that board | Removed there at once |
| The board reinstated the license | Continues to hold bills until the provider is approved again. Then it pays, from the day of that decision | Listed again from that day |
| Their license expired | Holds bills from the day after its last day | Removed |
| The board shows that the license was renewed after all, or two people verify that manually | Pays from the day we saw the renewal. With two people it is the day of the second check. Care in between stays on hold | Listed again |
| Their name is on an exclusion list, and the numbers haven't been compared | Holds bills from the day this name was first seen. A person with the same name who was ruled out before on the provider's own file doesn't count | Stays listed that day and the next, because most of these matches are someone else. After that they are removed until someone has compared the numbers. If the birth date or the NPI number is the same too, they are removed at once |
| The next result from the list doesn't include that name | Continues to hold bills. Someone still has to record who the match was | Nothing changes. If they are still listed, they stay listed until the end of the day after the name was first seen. If they were removed, they stay removed until someone has compared the numbers |
| The list had that name when it was checked for a group they work for | Holds bills from the day this name was first seen. This applies whether or not they have a file open, and also when that group is still applying itself. They can't be approved until someone has compared the numbers | They stay listed that day and the next, and are then removed until someone has compared the numbers. If the birth date or the NPI number is the same too, they are removed at once |
| One person checked a board manually and saw a suspension | Not updated until a second person has seen the same. Then it holds bills from that day | Stays listed until then |
| The numbers were compared, and it is them | Pays nothing from the first day on the list, which can be years ago | Removed everywhere |
| The numbers were compared on the file of a group they work for, and it is them | Pays nothing from the first day on the list. A file about their own place in the network opens at once | Removed everywhere |
| The list no longer has any record of them, and the committee approves them again | Pays from the day of that decision. The years on the list stay unpaid | Listed again |
| The numbers were compared, and it is someone else | Pays again, from the first day as before | Stays listed, or is listed again if they had been removed |
| An owner of a facility is confirmed as excluded | Holds the facility's bills until a later review approves it without them | Removed |
| A hospital's license was suspended | Holds the hospital's bills, and pays its doctors | No one is listed there |
| The committee ended their place in the network | Out of network from that day | Removed |
| A group's new list no longer includes them | Out of network at that place. Their other places aren't affected. A provider who may not be paid stays unpaid | Removed there |
| They return to that place | Pays there from the first day on the new list, or from the day of a recredentialing that includes the place. The list can also say that they never left, give a first day from before we learned that they had left, or give an earlier first day than last time. In all three cases, claims pays from the day we receive that information. The time in between stays unpaid | Listed there again |
| A group corrects the first day of someone on its list | Uses the new day. A day that was already reported to claims as unpaid stays unpaid. A list from the same day replaces the one before it, as if the correct one had been received first | Stays listed |
| A hospital was approved | Pays the hospital, and its doctors who are in the network themselves | All of them are listed there |
| A hospital lost its place in the network | Out of network, and so are its doctors there | Removed |
| The committee approves the hospital again | Pays both again from the day of that decision. The time in between stays unpaid | Listed again |
| A doctor's review adds a license from another state | Pays them there from the day of that review, at each place that has them on its list | Listed there |
| Someone starts next month | Updated that day, as soon as someone opens the workspace | Listed at the same time |

A stop is a hold or an end of payment that protects members. It takes effect immediately and doesn't need a signature. Ending a provider's place in the network permanently requires a decision.

**Check results expire, but stops don't.** A check of an exclusion list is valid for 30 days, and most other checks for 120. After that, the result can't be used for a decision, and the source has to be checked again. What the check found stays in effect, so a stop doesn't end when its check expires.

**A person decides what a match or a board action means.** A source can't confirm whether a name on a list is this doctor, or what an action of a board means. The name or the action therefore stays on the file until someone has recorded a conclusion, even if a later result no longer includes it. The hold stays as well, and an incomplete result changes nothing.

If someone rules out a name on the provider's own file, that name doesn't put payment on hold again. The exception is a provider who was later confirmed to be on the list. A conclusion recorded on the file of a place counts for that file. If the list later returns the name for another place or on the provider's own file, someone has to record a conclusion once more.

**The app stores exact days.** Several organizations can have the same doctor at one place, and each can report something different about the past. The app stores the dates when each organization had a place in the network, and the dates when each had the doctor on its list. A day counts for a place when both are true. These rules apply:

- What a doctor reports about their own office also counts, until an organization there reports that they left. After that, only an organization in the network or the doctor's next recredentialing can bring them back. A later statement that the doctor never left therefore doesn't close a gap.
- An organization that lists the doctor again can give a first day inside the gap. If it later gives an earlier day, the days before the one it gave first stay unpaid.
- When an organization reports that a doctor left, that counts even if the organization has no place in the network itself. This can leave a day unpaid, but it can't cause a day to be paid.
- While an organization has no place in the network, its statements about the past don't make any day payable.

**Every stop can be ended.** There is always a file on which it can end, and someone who can check the source again.

| Stop | What ends it |
|---|---|
| A name that hasn't been compared | Someone compares the numbers and records who it is. If the list had the name only when it was checked for a group they work for, that can be on either file |
| Confirmed on a list, on their own file | That file is declined. Once they are off the list they [apply again](../product/applying.md#applying-again), and the committee decides on the new file |
| Confirmed at a place where they work | A check of the list from a later day that finds nothing, or only people with other numbers. Then the committee decides on their own file. That resolves every name the list had until then, also on the files of places where they work. If someone has compared a name on the provider's own file since the confirmation, that comparison stays valid |
| An owner of a facility | A person has seen proof that the owner has sold, and the committee approves the facility after that. Both can be on the day the owner was confirmed. If they are named as an owner again later, proof of a new sale is needed |
| A nurse or an assistant, who never has a file of their own | A later check of the exclusion list that no longer finds the same name. The plan checks every month for each organization that has the person on its roster, and if the name is back on the list, a coordinator compares the numbers again. The claims system has no entry for this person, because it only gets providers whom the plan has reviewed. If there is an entry anyway, the comparison on the Directory and claims page shows that the entry has to say "do not pay". The organization stays in the network, but it can't be approved again until this person has left or is off the exclusion list |
| A suspended license | The board reinstates it, and the committee sees both results before it decides |
| An expired license | The board shows the renewal, including when monthly monitoring finds it |

The days of a stop aren't paid afterwards. A person comes off the exclusion list only when the Inspector General reinstates them. That is [not automatic when the exclusion period ends](https://oig.hhs.gov/exclusions/reinstatement.asp): they have to apply, and they receive a letter.

A medical group is paid but isn't listed. Members look for a doctor, and [Medicare asks plans to leave groups out](https://www.cms.gov/files/document/mpf-provider-directory-implementation-office-hours-qa-09162026-final-pdf.pdf).

Two federal rules are mandatory. No one on the exclusion list or the preclusion list is paid ([42 CFR 422.224](https://www.ecfr.gov/current/title-42/section-422.224)), and an exclusion counts from its own date, whenever the plan finds out ([42 CFR 1001.1901(b)](https://www.ecfr.gov/current/title-42/section-1001.1901)).

**The Preclusion List has an exception that the app doesn't follow yet.** If a provider with a contract is added to that list and isn't excluded, the plan first has to notify the members who got care from them. It can't refuse payment because of the list until 60 days after that notice ([42 CFR 422.222(a)(1)(ii)](https://www.ecfr.gov/current/title-42/section-422.222)). Our app stops the payment from the provider's first day on the list, so a real version has to add those 60 days.

**The holds are our own choice.** A plan pays under its contract with the provider, which has to state how fast ([42 CFR 422.520(b)](https://www.ecfr.gov/current/title-42/section-422.520)). A hold therefore can't last long. A coordinator has until the end of the next day to compare a name. Most matches are someone else, so we leave the provider in the directory for that time. After that, members can't find the provider until someone has compared the numbers. The app checks this deadline the first time someone opens the workspace each day, whenever someone saves a change, and in [the hourly run](../engineering/deploying.md#the-hourly-run).

## How updates are sent

```mermaid
%% A change in the workspace and the updates about it are saved in one transaction. The directory reads the updates directly. Each update is sent to the claims system, which returns a receipt. If it does not respond, the update is saved and sent again later, and after the third attempt a coordinator is notified. If it refuses the update, a coordinator is notified and corrects the cause, and the change is sent again automatically.
flowchart TD
  D[Decision, roster,<br/>monitoring or address] --> W[Work out the status<br/>of each provider]
  W --> N{Has anything<br/>changed?}
  N -- no --> Z[No update]
  N -- yes --> S[(Saved together<br/>with the change)]
  S --> P[Directory<br/>updated at once]
  S --> C{Claims system}
  C -- accepts --> R[Receipt]
  C -- no response --> T[Sent again later, at least<br/>1, 5, 15 and then 60<br/>minutes apart]
  T --> C
  T -. third time .-> O[A coordinator is notified<br/>and can send it again]
  C -- refuses --> H[A coordinator is notified<br/>and corrects the cause]
  H --> F[The change is sent<br/>again automatically]
```

**Updates are created automatically.** The app works them out from the files, the rosters and the date, so they don't depend on which button someone pressed. An update is saved in the same transaction as the change, and if one fails, so does the other. The database refuses to end someone's place in the network while the last update to both systems lists them as in the network. It also refuses to send an update that lists someone as in the network when they have no place there.

**Updates aren't lost or counted twice.** Each message has an id and a number. If the response is lost, the same message is sent again and returns the same receipt. If an old message is received after a newer one, the higher number is used.

**The claims system doesn't delay a decision.** If it is unavailable, the medical director can still sign, and members see the change in the directory. The claims system receives the latest update when it is available again. If two changes were waiting, it receives only the second.

**The claims system doesn't receive the reason.** It receives the number, the name, the place, the status and the date. A coordinator can see the reason for a hold, which billing staff don't need.

**Waiting updates are sent when the claims system is back.** In the demo, that happens when someone presses **Send again** or saves another change, because [the hourly run is off](../engineering/deploying.md#the-hourly-run). With the hourly run on, the app sends them within about an hour and nobody has to press a button.

## Comparing records with the claims system

The claims system can have a wrong record even if every message was correct. Someone may have edited a record there manually, or it may have been wrong before this app was introduced. The page therefore requests all records from the claims system and compares them one by one. A coordinator can send the correct record from there. The page then requests the record again and shows what the claims system has now, because a receipt shows only that the message was received.

In the demo, the claims system still pays Warren Tibbs, a doctor who has no file here. Sending only changes would not reveal this.

## The public directory

A Medicare Advantage plan has to publish its directory in a format that programs can read, without a sign-in ([42 CFR 422.120](https://www.ecfr.gov/current/title-42/section-422.120)). Since plan year 2026 it also has to give it to Medicare for [Medicare's own site](https://www.medicare.gov/plan-compare/), and to update it within 30 days of learning about a change ([42 CFR 422.111(m)](https://www.ecfr.gov/current/title-42/section-422.111)).

The demo publishes both files. The links are on the page:

- `index.json` lists the files.
- `providers.json` has every provider members can find, with their places, languages and [specialty codes](https://taxonomy.nucc.org/), and whether they take new patients.

They have the layout that plans use for plan year 2027, from [Medicare's guide of September 4, 2026](https://www.cms.gov/files/zip/mpf-ma-provider-directory-technical-guide-09042026-final-zip.zip). Medicare's program checks every night whether anything has changed. If nothing has, the site returns status 304 without a file.

**Medicare's checks run on the page first.** Medicare [publishes what it checks](https://www.cms.gov/files/document/ma-provider-directory-testing-memo-05082026-final-pdf.pdf), with a code for each check. The page runs those checks on your file and shows what is missing, with a form to correct it. The demo starts with one finding: P1012, because no one has recorded whether Colleen Rusk takes new patients.

**Last names may need a manual answer.** Medicare wants the parts of a name in separate fields, and the application has one field for the whole name. No rule can split it reliably, because "Maria de la Cruz" and "Maria del Carmen Reyes" look the same to a program. If a name has more than two words, the page asks a person once and offers every possible last name. Until someone answers, the file uses the last word, and the question stays open. The page doesn't ask about a middle initial.

## Simulated parts and known limits

- **The claims system is simulated.** It keeps its own tables, can be turned off, and refuses to pay at an address without a street. A real one has its own format, such as a file or the X12 274 transaction. Only [claims.ts](../../src/payer/claims.ts) would change.
- **The plan's number is fictional** (H9999-001-000), and so is every provider in the file.
- **Members from the old records can't apply again here.** Their first application isn't in this app, so there is nothing to sign again. They would have to fill in a new one, and that opens a separate workspace.
- **A confirmed match can't be undone.** Someone who confirmed the wrong person can only decline the file. A real version needs a correction that two people sign.
- **An incorrect list can leave days unpaid.** If a group leaves someone out by mistake and adds them back a week later, that week stays unpaid. The app can't know which of the two lists was wrong, so a person has to contact claims.
- **A message has one status and one day.** It states what applies from that day on. What claims received about the days before doesn't change. Someone who left a place in June and is on the exclusion list since October therefore has two messages. If claims was unavailable in between, it receives only the second. A real claims system would receive every period.
- **Two people can record two different problems.** One records a suspension manually, and the other records that the license has ended. Both saw that it isn't in effect, so claims holds the bills. The page gives the suspension as the reason, although only one of them saw it, and the hold ends with a decision.
- **When the app removes a hospital from the directory, it also removes the doctors who work there for the hospital.** One reason can be that the hospital's name matches an exclusion list and nobody has compared the numbers in time. The doctors stay listed at their other places. The doctor's entry doesn't show staff why the doctor was removed, so they have to look at the hospital's entry.
- **The letter from the Inspector General isn't on the file.** The app relies on the list. If an exclusion is overturned from its first day on, someone has to tell claims to pay for the time in between.
- **A confirmed nurse who shares a name with someone else on the list** stays on hold after they come off it themselves, because the list always returns a result for that name. A person has to resolve that outside the app.
- **Someone without a file who is excluded a second time** is unpaid from the first time on, although they were off the list in between. No one in the claims system is in this situation today.
- **A nurse who was confirmed twice, under two names,** can cause one more question about the older name after both exclusions are over. The app stores the end of only the last one.
- **A nurse who applies later** starts with a new file, and an exclusion that had already ended for them needs a decision there. An application opens a separate workspace today, so this case doesn't occur yet.
- **A second license that names no place** doesn't count at a hospital in that state yet. The review has to state which place it is for.
- **A license that expires after an approval** is noticed by the next monthly monitoring run, so up to a month later. The hold then counts from its last day.
- **The contract is assumed to be signed.** Approval means that someone is qualified, but a plan also needs a contract with them before it pays in-network rates. Here the day of the decision is the first day in the network.
- **Medicare will ask whether a date older than 30 days is right** (C4010). The file gives the day of the last real change, so most providers will get that remark at some point, and the page doesn't show it. The guide also accepts the day someone last confirmed that nothing has changed. This app doesn't ask providers for that yet.
- **FHIR isn't built.** Medicare takes plain JSON for 2027, and expects FHIR in a later year.
- **One header is missing.** Medicare would like to know the length of the file in advance, and Next.js removes that header. It counts as a remark (C4007). A real version would write the file to storage and serve it from there, which would also work better for a larger file.
- **Members aren't notified.** When their doctor leaves, a plan writes to them ([42 CFR 422.111(e)](https://www.ecfr.gov/current/title-42/section-422.111)). That requires a list of members, which this app doesn't have.
- **A title without a comma is treated as a last name.** The application refuses "Ana Ruiz, MD". It can't tell that "Ana Ruiz MD" has a title, because MD could be a name.
- **The yearly statement isn't included.** The plan's chief executive, or its head of finance or operations, has to sign that the directory is right. The app also doesn't ask each provider every 90 days whether their entry is still right. That second requirement [starts with plan year 2028](../reference/rules.md#records-privacy-and-vendors).

## The code

| Part | Code |
|---|---|
| The status of each provider, and what has changed | [domain/feed.ts](../../src/domain/feed.ts) |
| Comparing the claims system with what it was sent | [domain/claims-comparison.ts](../../src/domain/claims-comparison.ts) |
| What stops payment, regardless of how old the check is | [domain/stops.ts](../../src/domain/stops.ts) |
| On which days someone is at a place | [domain/presence.ts](../../src/domain/presence.ts) |
| The file for Medicare, and its checks | [domain/directory.ts](../../src/domain/directory.ts) |
| Saving updates, sending them, trying again | [server/feed.ts](../../src/server/feed.ts) |
| What a person can correct | [server/feed-commands.ts](../../src/server/feed-commands.ts), [explained](../reference/commands.md#on-the-directory-and-claims) |
| The simulated claims system | [payer/claims.ts](../../src/payer/claims.ts) |
