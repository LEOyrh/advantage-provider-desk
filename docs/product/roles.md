# Roles and permissions

Six roles. Each sees something else, [hears about something else](../architecture/notifications.md#who-hears-what), and each is limited by the server on every request, not by what the screen shows.

| | Coordinator | Medical director | Committee chair | Compliance | Recruiting | Applicant |
|---|---|---|---|---|---|---|
| See all files, the network, rules and log | Yes | Yes | Yes | Yes | No | No |
| See their own file | | | | | | Yes |
| See who looked at what, and download the log | | | | Yes | | |
| Ask a source, or check by hand | Yes | | | | | |
| Repeat a check that a colleague did by hand | Yes | | | | | |
| Ask a colleague, or take the question back | Yes | | | | | |
| Answer a question a colleague asked them | Yes | Yes | | Yes | | |
| Correct a reading | Yes | | | | | |
| Have a scan read, settle what is open, and file it | Yes | | | | | |
| Write the AI a note, or approve someone else's | Yes | | | | | |
| Review a line, settle a problem | Yes | | | | | |
| Ask the applicant for something | Yes | | | | | |
| Have the AI read a paper that nobody has read | Yes | | | | | Their own |
| Send a document that is missing, or write a letter when asked | | | | | | Yes |
| Apply again after a decision | | | | | | Yes |
| Open a Data Bank result | Yes, logged | Yes, logged | Yes, logged | No | No | No |
| Approve a clean file | | Yes | Yes | | | |
| Approve anything else | | | Yes, with a vote | | | |
| Decline | | | Yes, with a vote | | | |
| Update who works at a hospital or medical group | Yes | | | | | |
| See what the directory and claims go by | Yes | Yes | Yes | Yes | | |
| Put an address right, send again, correct claims | Yes | | | | | |
| Run the monthly check | Yes | | | Yes | | |
| Look up and invite providers, and see how far they are | | | | Yes | Yes | |

## Rules that hold for everyone

- **Nobody decides a file they worked on.** Reviewing, settling, correcting, asking a source, asking the applicant and answering a colleague's question all count as work. The second reviewer on a decline is held to the same rule.
- **Nobody can approve** a provider who is confirmed to be on an exclusion list, or whose license is not in effect.
- **Nobody confirms their own check by hand.** A second person does it again.
- **Nobody can edit or delete evidence.** A correction is a new row with a name on it.
- **A decided file is closed.**

The app explains each of these in plain words. The database refuses most of them a second time, on its own. [Which rule is enforced where](../architecture/security.md#where-each-rule-is-enforced).

## Why the applicant sees less

An applicant sees what is needed from them, what they sent, and the decision. NCQA gives practitioners a right to see what they submitted, correct it and ask for status. References, peer review and Data Bank results stay closed to them. [The rules](../reference/rules.md#records-privacy-and-vendors).

## Why recruiting sees less

Whoever brings a provider in has a reason to want a yes. So they open no file and decide nothing, and they see how far somebody is without seeing an answer. [How that works](recruiting.md#what-you-do-not-see).

## In the demo

The sample files need no sign-in. The menu at the top right lets you act as any of ten people, which shows the roles faster than ten passwords would. With [an account](../architecture/accounts.md) you can [apply](applying.md), and then act as the plan's staff on your own file. Every permission above already takes the person from [one file](../../src/server/session.ts), so the rules stay as they are when sign-in replaces it.
