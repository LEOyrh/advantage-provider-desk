# Roadmap

What comes next, in order. The order follows one question: what does the next step need to exist first? What has shipped is in the [changelog](changelog.md).

## Next: version 2

| Step | What it adds | Why in this place |
|---|---|---|
| 1. Accounts | Sign up and sign in are [done](architecture/accounts.md). Next: invitations for staff, and a second step | Everything after it needs to know who is asking |
| 2. Guided application | [Done](product/applying.md) for doctors, nurse practitioners and organizations: one question at a time, NPI registry, signing, papers, and applying again. Next: changing an answer while the file is open | It creates the files that the rest of the system works on |
| 3. Recruiting | [Done](product/recruiting.md): staff look a provider up, invite them, and see who is stuck. Next: a look at the exclusion list first, and reminders | An invitation needs an application to open |
| Rosters | [Done](product/organizations.md): who works at a hospital or medical group, and what a new list changes. Next: groups that send it on their own account | It was not in the first plan. Without it, a group's new doctor is invisible until a claim comes in |
| Full reviews | [Done](product/reviews.md): the monthly check opens them, the provider signs again, and the committee can end one that nobody finishes. Next: letters | They need the monthly check, and papers that can come along from the last file |
| Directory and claims | [Done](architecture/feed.md): both hear of a change when it is saved, and the directory is in Medicare's format. Next: the plan's own claims system | It needs decisions, rosters and the monthly check, because each of them changes who may be paid |
| 4. Live reading and uploads | Reading scans live, with two AIs and spending limits, is [done](architecture/reading.md#scans-and-handwriting) for seven sample pages, and so is [learning from corrections](architecture/learning.md). Next: uploads | Uploads need an account to limit and an application to attach to |
| 5. Notifications | [Done](architecture/notifications.md): a tray for everyone and email for applicants. Next: a daily summary for staff, and emails that bounce | Now there are events worth telling people about |
| 6. Admin log and alerts | The log of who looked is [done](architecture/security.md#the-log). Alerts are [a mock-up](version-2/design.md#logging-and-alerts) in the demo. Next: something that watches | Now there is something to watch |
| 7. Background source checks | A slow board no longer holds up a page | It ends with a notification, so those came first |

[The design for all seven](version-2/design.md).

## Before a pilot with real data

- An answer from the plan's privacy officer and counsel to [the open questions](version-2/design.md#questions-for-the-plan)
- Signed agreements with every company that would hold the data
- A second database login that cannot change tables or triggers
- A security test by someone who did not build it
- An hour next to a coordinator, watching where this gets in their way

## Later

- One real source at a time, or [a verification vendor](product/build-or-buy.md) for all of them
- Site visits, withdrawn applications, appeals and hearings
- The directory in FHIR, a question to each provider every 90 days, and letters to members whose doctor leaves
- Backups, legal holds and ten years of records

[Why each of these was left out so far](decisions.md#left-out-and-why).
