# Commands

Every change a person can make to a file. Opening the demo makes a private copy and starting over throws it away, log and all. [Accounts](../architecture/accounts.md), [applications](../product/applying.md) and [invitations](../product/recruiting.md) have their own code. The only other thing a browser can write is that you opened a [notice](../architecture/notifications.md). The commands are in [commands.ts](../../src/server/commands.ts), and all of them follow [the same path](../architecture/request-lifecycle.md).

Each returns either a message for the person, or a reason it was refused. Every one is refused when the role is wrong, the file does not exist, an applicant names a file that is not theirs, the text contains a Social Security number, or the desk has had 2,000 changes. Those are left out below. So are the notices, because [they follow from the change](../architecture/notifications.md#nobody-can-forget-to-tell-someone) and not from the command.

## On a file

### runChecks

Asks a source about one line, or about every line that is waiting. When the NPI number can belong to a real person, it asks the real registry and leaves the simulated sources alone.

| | |
|---|---|
| Who | Coordinator |
| Writes | A `source_check` for each question |
| Refused when | Nothing is waiting for a source, or the file is decided. The desk has asked the real registry 60 times |

### checkByHand

Records what a person learned by phone or on a website.

| | |
|---|---|
| Who | Coordinator |
| Writes | A `source_check` with the method, a reference and their name |
| Refused when | The line is not waiting for a source. The record's name or status is blank. How it was checked is missing. The source has to be asked directly, as exclusion lists and the Data Bank do |

### readByHand

Reads a value the AI missed or got wrong.

| | |
|---|---|
| Who | Coordinator |
| Writes | A `reading`. The AI's stays |
| Refused when | The words are not in the document, do not show the value, or show another one beside it. The value is in a form the rules cannot use, or is a list. The applicant typed and signed the document |

### reviewLine

Signs for one line.

| | |
|---|---|
| Who | Coordinator |
| Writes | A `line_review` with the fingerprint |
| Refused when | The evidence changed since the page was opened, or the line is not ready |

### settleFinding

Says what a problem means.

| | |
|---|---|
| Who | Coordinator |
| Writes | A `resolution` with a reason, and an identity check for a name match |
| Refused when | The policy does not allow that answer. The evidence changed. Someone already settled it. The reason is too short |

### askApplicant

Asks for one or more things in a single message.

| | |
|---|---|
| Who | Coordinator |
| Writes | An `applicant_request` for each line, due in 14 days |
| Refused when | One was already asked for, is not something the applicant can send, or comes from the Data Bank |

### sendDocument

Answers a request.

| | |
|---|---|
| Who | The applicant on that file |
| Writes | A `document` and the readings from it |
| Refused when | Nobody asked for it, or it was already sent |

### openRestricted

Opens a Data Bank result.

| | |
|---|---|
| Who | Coordinator, medical director, committee chair |
| Writes | A log line and nothing else |
| Refused when | There is no result, or it is not a restricted one |

### decide

Approves or declines, and closes the file.

| | |
|---|---|
| Who | Medical director for clean practitioner files. Committee chair for anything |
| Writes | A `decision` with the full evidence and its hash, and the `membership` |
| Refused when | The evidence changed since the page was opened. A line is open, unless the file cannot be approved and is being declined. The person worked on the file. The file is not clean and the person is not the chair. The reason is too short |

A committee decision also needs at least three votes that match the outcome and a statement about conflicts. An approval needs a review in 12 or 36 months, and is refused when the provider is excluded or a license is not in effect. A decline needs grounds and a second reviewer: another medical director or committee chair who did not work on the file. A missing board certification is not enough on its own under Oklahoma law.

## On everyone

### runMonthly

Asks the monthly lists and boards about every active provider.

| | |
|---|---|
| Who | Coordinator, compliance |
| Writes | A `monitoring_run`, new checks on open files, and new files where there is none |
| Refused when | It already ran today |

It holds every open file until it is done, so nobody can sign a file while a suspension is on its way in.

## What is logged

| Action | Written by |
|---|---|
| `checked`, `checked_by_hand` | Asking a source |
| `corrected` | Reading by hand |
| `reviewed`, `settled` | Reviewing and settling |
| `asked_applicant`, `sent` | Requests and answers |
| `opened_restricted` | Opening a Data Bank result |
| `decided` | A decision |
| `monitored`, `found` | The monthly check, and what it found |
| `invited` | Inviting a provider, and making a new link |
| `opened`, `refused`, `acted_as`, `downloaded` | Looking, and not a change. [Only compliance sees these](../architecture/security.md#the-log) |
