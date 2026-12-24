# Roles and permissions

There are six roles. Each role sees different information and [receives different notifications](../architecture/notifications.md#who-is-notified). The server enforces the limits of each role on every request, regardless of what the screen shows.

| | Coordinator | Medical director | Committee chair | Compliance | Recruiting | Applicant |
|---|---|---|---|---|---|---|
| See all files, the network, rules and log | Yes | Yes | Yes | Yes | No | No |
| See their own file | | | | | | Yes |
| See who looked at what, and download the log | | | | Yes | | |
| Check a source, or verify manually | Yes | | | | | |
| Repeat a colleague's manual check | Yes | | | | | |
| Ask a colleague, or withdraw the question | Yes | | | | | |
| Answer a question a colleague asked them | Yes | Yes | | Yes | | |
| Correct a reading | Yes | | | | | |
| Have a scan read, resolve open values, and file it | Yes | | | | | |
| Write a note for the AI, or approve someone else's | Yes | | | | | |
| Review an item, resolve an issue | Yes | | | | | |
| Ask the applicant for something | Yes | | | | | |
| Have the AI read a document that has not been read | Yes | | | | | Their own |
| Send a missing document, or write a letter when asked | | | | | | Yes |
| Apply again after a decision | | | | | | Yes |
| Open a Data Bank result | Yes, logged | Yes, logged | Yes, logged | No | No | No |
| Approve a clean file | | Yes | Yes | | | |
| Approve anything else | | | Yes, with a vote | | | |
| Sign a decline | | | Yes, with a vote | | | |
| Confirm a decline, or send it back | | If the chair named them | If another chair named them | | | |
| Withdraw a decline that is not confirmed yet | | | The one who signed it | | | |
| Update who works at a hospital or medical group | Yes | | | | | |
| See the data that the directory and the claims system use | Yes | Yes | Yes | Yes | | |
| Correct an address, send an update again, correct the claims system | Yes | | | | | |
| Run monthly monitoring | Yes | | | Yes | | |
| Look up and invite providers, and see their progress | | | | Yes | Yes | |

## Rules that apply to everyone

- **A person cannot decide a file they worked on.** Reviewing, resolving, correcting, checking a source, asking the applicant and answering a colleague's question all count as work. The same rule applies to the second reviewer on a decline.
- **A decline needs two people.** It is final when the second reviewer has [confirmed it](workflow.md#when-the-committee-declines). Nobody else can do that for them.
- **A provider cannot be approved** if they are confirmed to be on an exclusion list, or if their license is not in effect.
- **A person cannot confirm their own manual check.** A second person has to repeat it.
- **Evidence cannot be edited or deleted.** A correction is a new row with the name of the person who made it.
- **A decided file is closed.**

The app explains each of these rules in plain words. The database also enforces most of them independently. See [which rule is enforced where](../architecture/security.md#where-each-rule-is-enforced).

## Limits on what applicants see

Applicants see what is needed from them, what they sent, and the decision. NCQA gives practitioners a right to see what they submitted, correct it and ask for status. References, peer review and Data Bank results are not shown to them. See [the rules](../reference/rules.md#records-privacy-and-vendors).

## Limits on what recruiters see

Recruiters have an interest in seeing their providers approved, so they do not take part in credentialing decisions and cannot open files. They can see how far a provider has got in the application, but not the answers. See [how this works](recruiting.md#what-you-do-not-see).

## The guided tour

The demo opens on **Overview**, which shows where every provider stands, what is left to do and which person does it. A short tour starts there. It goes through 16 stops as seven people in different roles, points at one part of a page at a time, and does not change any data. You can skip it, close it and continue later, or start it again with **Take the tour** at the top. It works on the sample files only.

Explanations also appear when you rest the pointer on a menu item, a column heading, a mark or a trade term such as NPI. On a phone you can tap the word. The [glossary](../reference/glossary.md) lists all of these terms.

[driver.js](https://driverjs.com) greys out the page and places the text box. Two other well-known libraries for tours, Shepherd and Intro.js, use the AGPL license, which does not fit the [license of this work](../reference/license.md).

## In the demo

The sample files need no sign-in. The menu at the top right lets you act as any of ten people, which is a quicker way to show the roles than signing in with ten passwords. With [an account](../architecture/accounts.md) you can [apply](applying.md), and then act as the plan's staff on your own file. Every permission above already gets the current person from [one source file](../../src/server/session.ts), so the rules will not change when sign-in replaces the menu.
