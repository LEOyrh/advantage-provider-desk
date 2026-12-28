# Roadmap

This page lists the next steps in order. Each step comes after the ones it depends on. Released work is in the [changelog](changelog.md).

## Next: version 2

| Step | What it adds | Why at this point |
|---|---|---|
| 1. Accounts | Sign up and sign in are [done](architecture/accounts.md). Next: invitations for staff, and a second step at sign-in | Every later step needs to know who the user is |
| 2. Guided application | [Done](product/applying.md) for doctors, nurse practitioners and organizations: one question at a time, NPI registry, signing, documents, and applying again. Next: changing an answer while the file is open | It creates the files that the rest of the system works on |
| 3. Recruiting | [Done](product/recruiting.md): staff look a provider up, invite them, and see who is stuck. Next: checking the exclusion list first, and reminders | An invitation needs an application to open |
| Rosters | [Done](product/organizations.md): who works at a hospital or medical group, and what a new list changes. Next: groups that send it on their own account | This was not on the first version of this roadmap. Without it, the plan does not know about a group's new doctor until a claim is submitted |
| Recredentialing | [Done](product/reviews.md): monthly monitoring opens the reviews, the provider signs again, and the committee can remove a provider whose review was not finished. Next: letters | It needs monthly monitoring, and documents that can be copied from the last file |
| Directory and claims | [Done](architecture/feed.md): both are updated when a change is saved, and the directory is in Medicare's format. A tribal PRC program can get [a file about the same providers](architecture/prc.md). Next: the plan's own claims system, and a real PRC claims system | It needs decisions, rosters and monthly monitoring, because each of them changes who may be paid |
| 4. Live reading and uploads | Reading scans live, with two AI models and spending limits, is [done](architecture/reading.md#scans-and-handwriting) for seven sample pages, and so is [learning from corrections](architecture/learning.md). Next: uploads | Uploads need an account to limit and an application to attach to |
| 5. Notifications | [Done](architecture/notifications.md): a list of notices for everyone and email for applicants. Next: a daily summary for staff, and handling emails that bounce | The earlier steps create the events that people need to be notified about |
| 6. Admin log and alerts | The access log is [done](architecture/security.md#the-log). Alerts are [a mock-up](version-2/design.md#logging-and-alerts) in the demo. Next: monitoring that raises real alerts | The earlier steps create the activity to monitor |
| 7. Background source checks | The app would check sources in the background, so a slow board would no longer delay a page | Staff would be notified when a result arrives, so notifications came first |

See [the design for the seven numbered steps](version-2/design.md).

## Before a pilot with real data

- An answer from the plan's privacy officer and counsel to [the open questions](version-2/design.md#questions-for-the-plan)
- Signed agreements with every company that would hold the data
- A second database login that cannot change tables or triggers
- A security test by someone who did not build it
- An hour with a coordinator, to see where the app slows down their work

## Later

- One real source at a time, or [a verification vendor](product/build-or-buy.md) for all of them
- Site visits, withdrawn applications, appeals and hearings
- The directory in FHIR, a standard format for health data that Medicare expects in a later year
- Asking each provider every 90 days whether their directory entry is still right
- Letters to members whose doctor leaves the network
- Backups, legal holds and ten years of records

[Why each of these was left out so far](decisions.md#left-out-and-why).
