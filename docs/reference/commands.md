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

Records what a person learned by phone or on a website. It counts once a second person has done the same and wrote down the same. [Why](../architecture/failures.md#from-failed-to-passed).

| | |
|---|---|
| Who | Coordinator |
| Writes | A `source_check` with the method, a reference and their name |
| Refused when | The line is not waiting for a source or a second check. They did the first check themselves. The record's name or status is blank. How it was checked is missing. The source has to be asked directly, as exclusion lists and the Data Bank do |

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
| Refused when | The policy does not allow that answer. The evidence changed. Someone already settled it. A colleague still has a question about the line. The reason is too short |

### askApplicant

Asks for one or more things in a single message.

| | |
|---|---|
| Who | Coordinator |
| Writes | An `applicant_request` for each line, due in 14 days |
| Refused when | One was already asked for, is not something the applicant can send, or comes from the Data Bank. The monthly check opened the file, so the provider has no page for it |

### sendDocument

Answers a request.

| | |
|---|---|
| Who | The applicant on that file |
| Writes | A `document` and the readings from it |
| Refused when | Nobody asked for it, or it was already sent |

### writeLetter

The applicant explains something in their own words.

| | |
|---|---|
| Who | The applicant on that file |
| Writes | A `document` that points to the request |
| Refused when | Nobody asked, or it was already sent. The line needs a document, and a letter cannot take its place. It has fewer than 30 characters or more than 2,000 |

### sendPaper

Sends one paper of somebody who applied on this site. Nobody can send a real one here, so [the app makes it up](../product/applying.md#papers), right or with a mistake in it.

| | |
|---|---|
| Who | The applicant on that file |
| Writes | A `document`, as an answer to the request if there is one |
| Refused when | The file does not wait for it. The NPI number can belong to somebody real, or the file is one of the samples. The file is decided |

### sendAll

Sends a good copy of everything that is still missing.

| | |
|---|---|
| Who | The applicant on that file |
| Writes | A `document` for each |
| Refused when | Nothing is missing, or the app has no paper for it. The file is decided |

### readPapers

Has the AI read every paper on the file that nobody has read. The page calls it by itself when papers arrive.

| | |
|---|---|
| Who | The applicant on that file, or a coordinator |
| Writes | A `reading` for each value, with the model and the version of its instructions |
| Refused when | Everything is read. The AI does not answer, or [the limit](../architecture/security.md) is reached. Then a person reads the paper. The file is decided |

### applyAgain

Opens a new file after a no, or after their place in the network has ended. The papers come along, and so does what a source said that was wrong on any file since the last yes. Nothing else that anybody checked or reviewed does. [How it works](../product/applying.md#applying-again).

| | |
|---|---|
| Who | The applicant on that file |
| Writes | A `credential_case` that follows the old one, a `person` for its applicant, the `document` rows and what was read from them, a `reading` for each new answer, a `source_check` with `copy_of` for what was wrong, and a `signed_application` when they have an account |
| Refused when | The file is open, or there is a newer application. It is a full review of a person, which does not ask about earlier jobs. They are in the network. Another file about them is open. An answer is missing, or something has changed and they do not say what. The application or what the plan has about them changed after the page was opened. The box is not ticked, or the name is not theirs. They, or this account, have sent five applications |

### signReview

Signs the [full review](../product/reviews.md) that the monthly check has opened.

| | |
|---|---|
| Who | The provider on that file |
| Writes | The signed form as a `document`, a `reading` for each answer, and a `signed_application` when they have an account |
| Refused when | It is not a full review, or it is signed already and a decision can still rest on that signature. An answer is missing, or something has changed and they do not say what. What the plan has about them changed after the page was opened. The box is not ticked, or the name is not theirs |

### askColleague

Sends a question about one line to one person.

| | |
|---|---|
| Who | Coordinator |
| Writes | An `escalation`, due in 3 days |
| Refused when | Someone was already asked about this line, or it is finished. That person recruits, applies, or signs as the chair. It is about a Data Bank result, and they are not a medical director. They are the last medical director with no part in the file |

### answerColleague

| | |
|---|---|
| Who | The person who was asked |
| Writes | An `escalation_reply` |
| Refused when | Someone else was asked. It was answered or taken back. The answer is too short |

### takeBackQuestion

| | |
|---|---|
| Who | Coordinator |
| Writes | An `escalation_reply` that says so |
| Refused when | It was answered or taken back |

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

## On a scan

The pages under **Read a scan**. The code is in [scans.ts](../../src/server/scans.ts), and [this is the idea](../architecture/reading.md#scans-and-handwriting). All four are for a coordinator.

### readPage

Has the first AI read a page.

| | |
|---|---|
| Writes | A `page_answer` with every word it said, live or recorded |
| Refused when | It is not one of the sample pages. The page is in a file |

### readAgain

Has the second AI read what the text reader could not find.

| | |
|---|---|
| Writes | Another `page_answer` |
| Refused when | Nothing is open, or the second AI has answered already. The page was read again since |

### sayWhatItSays

A person settles one value.

| | |
|---|---|
| Writes | A `page_answer` with their name. A later one counts instead of an earlier one |
| Refused when | The text reader found the value. The second AI has not been asked. What they typed is not one value of that kind, or a rule could not use it. The page was read again since, or is in a file |

### fileThePage

Puts the page into the file it belongs to.

| | |
|---|---|
| Writes | A `document`, and a `reading` for each value with who read it. It answers the request for that paper, if there is one |
| Refused when | A value is still open. The page has changed since the person saw it. It is in the file already. The file is decided |

### teachAI

Leaves the first AI a note about a value it got wrong. [What happens to it](../architecture/learning.md).

| | |
|---|---|
| Writes | A `lesson` with the page it was written for, as numbers |
| Refused when | Nobody has settled the value, or the first AI had it right. The note gives away what the page says, or is too short or too long. There is one already |

### approveNote

From now on the AI gets the note.

| | |
|---|---|
| Writes | A `lesson_step` |
| Refused when | They wrote it themselves. It is approved already, or stopped |

### stopNote

Turns a note down, or stops one that is in use.

| | |
|---|---|
| Writes | A `lesson_step` |
| Refused when | It is stopped already |

## On everyone

### runMonthly

Asks the monthly lists and boards about every active provider, and opens the [full reviews](../product/reviews.md#when-it-opens) that are due.

| | |
|---|---|
| Who | Coordinator, compliance |
| Writes | A `monitoring_run`, new checks on open files, and new files where there is none. For a full review also a `person` for the provider, their papers from last time and a request to sign |
| Refused when | It already ran today, or the desk is full |

It holds every open file until it is done, so nobody can sign a file while a suspension is on its way in.

### updateRoster

Takes over the list of people who work at a hospital or medical group. [How it works](../product/organizations.md).

| | |
|---|---|
| Who | Coordinator |
| Writes | A new `roster_line` for whoever is new or changed, and an end on the old ones. A `staff_answer` for everybody it asked the exclusion list about. A `source_check` and a file if a name is on that list, or if it did not answer |
| Refused when | One row cannot be read. The list calls a physician supervised, or has the number of an organization. The roster or the list is not the one they compared. There are notes, and they did not say that they looked. Nothing is different |

Comparing comes first and changes nothing. It gives back a mark of the roster and the list, and the update has to bring the same one.

## On the directory and claims

The code is in [feed-commands.ts](../../src/server/feed-commands.ts), and [this is the idea](../architecture/feed.md). All five are for a coordinator. Everything else that both systems hear follows from a decision, a roster or a finding.

### savePlace

Writes down the address and phone number of a place, for everybody who works there.

| | |
|---|---|
| Writes | The `place_contact`, and a `network_change` for everybody at that place |
| Refused when | It is a mailbox, or has no number and street. The ZIP code or phone number is not one. It says so already |

### saveListing

Whether a provider takes new patients, their languages, their sex, and which part of their name is the last name.

| | |
|---|---|
| Writes | The `listing`, and a `network_change` that claims does not need |
| Refused when | An answer is not on the list. There are more than eight languages. The last name is not the end of the provider's name |

### sendAgain

Sends what claims has not taken, without waiting for the next try.

| | |
|---|---|
| Writes | How far each `network_change` is |
| Refused when | Nothing is waiting |

### correctClaims

Sends one line again that claims has wrong, or takes out someone nobody here knows. Then it asks claims what it has now, and says so if that is still wrong. Someone whom claims already refuses to pay is left alone.

| | |
|---|---|
| Writes | A new `network_change` |
| Refused when | Claims has it right, or does not answer. The last change is still on its way |

### switchClaims

Only in the demo: turns the stand-in for claims off and on.

| | |
|---|---|
| Writes | One word in `claims_system` |

## What is logged

| Action | Written by |
|---|---|
| `checked`, `checked_by_hand` | Asking a source. How the first person checked by hand is left out, so the second one does not see it |
| `corrected` | Reading by hand |
| `reviewed`, `settled` | Reviewing and settling. The reason is left out when it is about a Data Bank result |
| `asked_applicant`, `sent` | Requests, and the documents and letters that answer them |
| `read` | The AI reading papers. The app writes it, with the model |
| `received`, `applied_again` | An application that arrives, and the old file it follows |
| `asked_colleague`, `colleague_answered`, `question_taken_back` | A question to a colleague. The words are left out when it is about a Data Bank result |
| `opened_restricted` | Opening a Data Bank result |
| `decided` | A decision |
| `page_read`, `page_answered`, `filed` | Reading a scan, settling a value on it, and putting it into a file |
| `note_written`, `note_approved`, `note_stopped` | Teaching the AI |
| `roster` | A new list, with who is new, who left and who changed |
| `told` | What the directory and claims were told, on the file it came from |
| `place`, `listing`, `sent_again`, `corrected_claims`, `claims_switched` | Putting the directory or claims right |
| `monitored`, `found` | The monthly check, and what it or a new roster found |
| `invited` | Inviting a provider, and making a new link |
| `opened`, `refused`, `acted_as`, `downloaded` | Looking, and not a change. [Only compliance sees these](../architecture/security.md#the-log) |
