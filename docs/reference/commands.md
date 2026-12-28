# Commands

This page lists every change a person can make to a file. Opening the demo creates a private copy, and resetting the demo deletes that copy, including its log. [Accounts](../architecture/accounts.md), [applications](../product/applying.md) and [invitations](../product/recruiting.md) have their own code. The only other thing a browser can record is that a [notice](../architecture/notifications.md) was opened. The commands are in [commands.ts](../../src/server/commands.ts), and all of them follow [the same path](../architecture/request-lifecycle.md).

Each command returns either a message for the person or the reason it was refused. Every command is refused in these cases, which are not repeated below:

- The person's role does not allow it.
- The file does not exist, or an applicant names a file that is not theirs.
- The text contains a Social Security number.
- The workspace has had 2,000 changes.

Notices are also left out, because [they are created from the change itself](../architecture/notifications.md#how-notices-are-created) and not by the command.

## On a file

### runChecks

Checks a source for one item, or for every item that is waiting for a source. When the NPI number can belong to a real person, it checks the real registry and does not use the simulated sources.

| | |
|---|---|
| Who | Coordinator |
| Writes | A `source_check` for each check |
| Refused when | No item is waiting for a source, or the file is decided. The workspace has checked the real registry 60 times |

### checkByHand

Records the result of a manual check by phone or on a website. It counts once a second person has done the same check and recorded the same result. [Failures](../architecture/failures.md#resolving-a-failed-item) explains why.

| | |
|---|---|
| Who | Coordinator |
| Writes | A `source_check` with the method, a reference and their name |
| Refused when | The item is not waiting for a source or a second check. The same person did the first check. The record's name or status is blank. The person chose "No record", which is only allowed for a facility with [a letter instead of its license](rules.md#tribal-health-programs). The method is missing. The source is an exclusion list or the Data Bank, because these have to be checked directly |

### readByHand

Records a value that the AI missed or got wrong.

| | |
|---|---|
| Who | Coordinator |
| Writes | A `reading`. The AI's reading is kept |
| Refused when | The words are not in the document, do not show the value, or show another one beside it. The value is in a form the rules cannot use, or is a list. The applicant typed and signed the document |

### reviewLine

Signs for one item.

| | |
|---|---|
| Who | Coordinator |
| Writes | A `line_review` with the fingerprint |
| Refused when | The evidence changed since the page was opened, or the item is not ready. The item is a Data Bank result that this coordinator may not [open](#openrestricted) |

### settleFinding

Records how an issue was resolved.

| | |
|---|---|
| Who | Coordinator |
| Writes | A `resolution` with a reason, and an identity check for a name match |
| Refused when | The policy does not allow that resolution. The evidence changed. Someone already resolved the issue. A colleague still has an open question about the item. The reason is too short. The issue is about a Data Bank result that this coordinator may not [open](#openrestricted) |

### askApplicant

Requests one or more things in a single message.

| | |
|---|---|
| Who | Coordinator |
| Writes | An `applicant_request` for each item, due in 14 days |
| Refused when | One of them was already requested, is not something the applicant can send, or comes from the Data Bank. Monthly monitoring opened the file, so the provider has no page for it |

### sendDocument

Sends a document in response to a request.

| | |
|---|---|
| Who | The applicant on that file |
| Writes | A `document` and the readings from it |
| Refused when | It was not requested, or it was already sent |

### writeLetter

Sends an explanation written by the applicant.

| | |
|---|---|
| Who | The applicant on that file |
| Writes | A `document` that points to the request |
| Refused when | It was not requested, or it was already sent. The item needs a document, which a letter cannot replace. It has fewer than 30 characters or more than 2,000 |

### sendPaper

Sends one document for someone who applied on this site. Real documents cannot be sent here, so [the app creates a sample](../product/applying.md#documents), either correct or with a mistake in it.

| | |
|---|---|
| Who | The applicant on that file |
| Writes | A `document`, as an answer to the request if there is one |
| Refused when | The file is not waiting for it. The NPI number can belong to a real person, or the file is one of the samples. The file is decided |

### sendAll

Sends a correct sample of every document that is still missing.

| | |
|---|---|
| Who | The applicant on that file |
| Writes | A `document` for each |
| Refused when | Nothing is missing, or the app has no sample document for it. The file is decided |

### readPapers

Has the AI read every unread document on the file. The page calls this automatically when documents are added.

| | |
|---|---|
| Who | The applicant on that file, or a coordinator |
| Writes | A `reading` for each value, with the model and the version of its instructions |
| Refused when | Everything has been read. The AI does not respond, or [the limit](../architecture/security.md) is reached, in which case a person reads the document. The file is decided |

### applyAgain

Opens a new file after a decline, or after the provider's network membership has ended. The documents are copied to the new file, along with any problem a source reported on any file since the last approval. No other checks or reviews are copied. [Applying again](../product/applying.md#applying-again) explains how it works.

| | |
|---|---|
| Who | The applicant on that file |
| Writes | A `credential_case` that follows the old one, a `person` for its applicant, the `document` rows and what was read from them, a `reading` for each new answer, a `source_check` with `copy_of` for each reported problem, and a `signed_application` when they have an account |
| Refused when | The file is open, or there is a newer application. It is a recredentialing of a person, which does not ask about earlier jobs. They are in the network. Another file about them is open. An answer is missing, or something has changed and they do not describe it. The application or the plan's information about them changed after the page was opened. The box is not ticked, or the name is not theirs. They, or this account, have sent five applications |

### signReview

Signs the [recredentialing](../product/reviews.md) form that monthly monitoring has opened.

| | |
|---|---|
| Who | The provider on that file |
| Writes | The signed form as a `document`, a `reading` for each answer, and a `signed_application` when they have an account |
| Refused when | The file is not a recredentialing, or it is already signed and a decision can still rely on that signature. An answer is missing, or something has changed and they do not describe it. The plan's information about them changed after the page was opened. The box is not ticked, or the name is not theirs |

### askColleague

Sends a question about one item to one person.

| | |
|---|---|
| Who | Coordinator |
| Writes | An `escalation`, due in 3 days |
| Refused when | Someone was already asked about this item, or it is finished. That person is a recruiter, an applicant or the committee chair. The question is about a Data Bank result, and that person is not a medical director. The question is about a Data Bank result that the coordinator who asks may not [open](#openrestricted). That person is the last medical director who has not worked on the file |

### answerColleague

Answers a question from a colleague.

| | |
|---|---|
| Who | The person who was asked |
| Writes | An `escalation_reply` |
| Refused when | Someone else was asked. The question was already answered or withdrawn. The answer is too short |

### takeBackQuestion

Withdraws a question to a colleague.

| | |
|---|---|
| Who | Coordinator |
| Writes | An `escalation_reply` that records the withdrawal |
| Refused when | The question was already answered or withdrawn |

### openRestricted

Opens a Data Bank result.

| | |
|---|---|
| Who | The coordinator who is assigned to the file, medical director, committee chair |
| Writes | A log entry only |
| Refused when | There is no result, or it is not a restricted one |

### decide

Approves the provider and closes the file, or signs a decline. A decline stays open until the second reviewer has confirmed it.

| | |
|---|---|
| Who | Medical director for clean practitioner files. Committee chair for any file |
| Writes | For an approval, a `decision` with the full evidence and its hash, and the `membership`. For a decline, a `proposed_decline` |
| Refused when | The evidence changed since the page was opened. A decline is waiting for its second review. An item is open, unless the file cannot be approved and is being declined. The person worked on the file. The file is not clean and the person is not the chair. The reason is too short |

A committee decision also needs at least three votes that match the outcome and a statement about conflicts. An approval needs a review date in 12 or 36 months, and is refused when the provider is excluded or a license is not in effect. A decline needs grounds and a second reviewer, who has to be another medical director or committee chair who did not work on the file. Under Oklahoma law, a missing board certification is not enough on its own.

### confirmDecline

Confirms that the second reviewer checked a decline for discrimination, which makes it final and closes the file. The code of this command and the next two is in [declines.ts](../../src/server/declines.ts).

| | |
|---|---|
| Who | The second reviewer that the chair named, and nobody else |
| Writes | A `proposed_decline_end`, a `decision` with the evidence the chair saw and today's date, and the `membership` |
| Refused when | The evidence changed since the chair signed. The decline was already answered, withdrawn or replaced. The person has worked on the file since |

### sendBackDecline

Sends the decline back to the chair, who can then decide again.

| | |
|---|---|
| Who | The second reviewer that the chair named, and nobody else |
| Writes | A `proposed_decline_end` with the reason |
| Refused when | The reason is too short or contains a Social Security number. Otherwise the same as for `confirmDecline` |

### withdrawDecline

Withdraws a decline before the second reviewer has answered.

| | |
|---|---|
| Who | The committee chair who signed it |
| Writes | A `proposed_decline_end` |
| Refused when | The decline was already answered, or was canceled because the evidence changed |

## On a scan

These commands are used on the pages under **Read a scan**. The code is in [scans.ts](../../src/server/scans.ts), and for the three commands about notes in [lessons.ts](../../src/server/lessons.ts). [Scans and handwriting](../architecture/reading.md#scans-and-handwriting) explains the approach. All of them are for a coordinator.

### readPage

Has the first AI and text recognition read a page.

| | |
|---|---|
| Writes | A `page_answer` with the AI's full output, and one with every word that text recognition found. Each says whether it is live or recorded |
| Refused when | It is not one of the sample pages. The page is already in a file |

### readAgain

Sends the page to the second AI, which reads the values that text recognition could not find.

| | |
|---|---|
| Writes | Another `page_answer` |
| Refused when | No value is open, or the second AI has already read the page. The page on the screen is out of date, because someone has had it read again |

### sayWhatItSays

Records a person's reading of one value.

| | |
|---|---|
| Writes | A `page_answer` with their name. A later one replaces an earlier one |
| Refused when | Text recognition found the value. The second AI has not read the page yet. The typed text does not fit the value, such as a word where a date is needed. The page on the screen is out of date, because someone has had it read again, or it is already in a file |

### fileThePage

Adds the page to the file it belongs to.

| | |
|---|---|
| Writes | A `document`, and a `reading` for each value with who read it. It answers the request for that document, if there is one |
| Refused when | A value is still open. The page has changed since the person saw it. It is already in the file. The file is decided |

### teachAI

Writes a note for the first AI about a value it got wrong. [Learning from corrections](../architecture/learning.md) explains how the note is used.

| | |
|---|---|
| Writes | A `lesson` with the page it was written for, stored as numbers |
| Refused when | No one has entered the value yet, or the first AI had it right. The note reveals what is on the page, or is too short or too long. There is already a note |

### approveNote

Approves a note, so that the AI receives it from then on.

| | |
|---|---|
| Writes | A `lesson_step` |
| Refused when | They wrote the note themselves. It is already approved or stopped |

### stopNote

Rejects a note, or stops one that is in use.

| | |
|---|---|
| Writes | A `lesson_step` |
| Refused when | It is already stopped |

## On everyone

### runMonthly

Checks the monthly lists and boards for every active provider, and opens each [recredentialing](../product/reviews.md#when-it-opens) that is due.

| | |
|---|---|
| Who | Coordinator, compliance |
| Writes | A `monitoring_run`, new checks on open files, and new files where there is none. For a recredentialing, also a `person` for the provider, their documents from last time and a request to sign |
| Refused when | It already ran today, or the workspace is full |

It locks every open file until it is done. This prevents someone from signing a file while a new suspension is being recorded.

### updateRoster

Updates the list of people who work at a hospital or medical group. [Hospitals and medical groups](../product/organizations.md) explains how it works.

| | |
|---|---|
| Who | Coordinator |
| Writes | A new `roster_line` for each person who is new or changed, and an end date on the old ones. A `staff_answer` for everyone checked against the exclusion list. A `source_check` and a file if a name is on that list, or if the list did not respond |
| Refused when | A row cannot be read. The list shows a physician as supervised, or has the number of an organization. The roster or the list is not the one they compared. There are notes, and they did not confirm that they read them. Nothing is different |

The coordinator compares the lists first, which does not change anything. The comparison returns a code that identifies this version of the roster and the list, and the update has to send the same code.

## On the directory and claims

The code is in [feed-commands.ts](../../src/server/feed-commands.ts), and [Directory and claims](../architecture/feed.md) explains the approach. All five commands are for a coordinator. All other updates to both systems follow from a decision, a roster or a finding.

### savePlace

Saves the address and phone number of a location, for everyone who works there.

| | |
|---|---|
| Writes | The `place_contact`, and a `network_change` for everyone at that location |
| Refused when | The address is a PO box, or has no number and street. The ZIP code or phone number is not valid. The same details are already saved |

### saveListing

Saves whether a provider takes new patients, their languages, their sex, and which part of their name is the last name.

| | |
|---|---|
| Writes | The `listing`, and a `network_change` that the claims system does not need |
| Refused when | An answer is not on the list. There are more than eight languages. The last name is not the end of the provider's name |

### sendAgain

Sends the updates that the claims system has not accepted, without waiting for the next scheduled attempt.

| | |
|---|---|
| Writes | The progress of each `network_change` |
| Refused when | Nothing is waiting |

### correctClaims

Resends one record that is wrong in the claims system, or removes a person who is in the claims system but not known here. It then checks the record in the claims system again and reports if it is still wrong. It makes no change for someone whom the claims system already refuses to pay.

| | |
|---|---|
| Writes | A new `network_change` |
| Refused when | The record in the claims system is correct, or the claims system does not respond. The last change is still being sent |

### switchClaims

Turns the simulated claims system off and on. This is available only in the demo.

| | |
|---|---|
| Writes | One word in `claims_system` |

## What is logged

| Action | Written by |
|---|---|
| `checked`, `checked_by_hand` | Checking a source. The first person's method for a manual check is left out, so that the second person does not see it |
| `corrected` | A person's reading of a value |
| `reviewed`, `settled` | Reviewing an item and resolving an issue. The reason is left out when it is about a Data Bank result |
| `asked_applicant`, `sent` | Requests, and the documents and letters that answer them |
| `read` | The AI reading documents. The app writes this entry and includes the model |
| `received`, `applied_again` | A new application, and the old file it follows |
| `asked_colleague`, `colleague_answered`, `question_taken_back` | A question to a colleague. The text is left out when it is about a Data Bank result |
| `opened_restricted` | Opening a Data Bank result |
| `decided` | A decision. For a decline, the second reviewer writes it |
| `proposed` | The chair signed a decline |
| `sent_back` | The second reviewer sent it back |
| `withdrew` | The chair withdrew it |
| `lapsed` | The app canceled a decline because the evidence changed |
| `page_read`, `page_answered`, `filed` | Reading a scan, entering a value from it, and adding it to a file |
| `note_written`, `note_approved`, `note_stopped` | Notes to the AI |
| `roster` | A new list, with who is new, who left and who changed |
| `told` | The update sent to the directory and claims system, on the file it came from |
| `place`, `listing`, `sent_again`, `corrected_claims`, `claims_switched` | Changes and corrections to the directory or the claims system |
| `monitored`, `found` | Monthly monitoring, and what it or a new roster found |
| `invited` | Inviting a provider, and making a new link |
| `opened`, `refused`, `acted_as`, `downloaded` | Access, which does not change anything. [Only compliance sees these](../architecture/security.md#the-log) |
