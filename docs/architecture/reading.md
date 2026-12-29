# Reading documents

This page explains how the system extracts a value from a document into a file, and how it checks that value.

## From document to reading

```mermaid
%% The model receives one document and a list of fields, and returns each value with the line it copied. Ordinary code checks that line and the format of the value. If a value fails a check, a person reads the document, and the same checks run on what the person enters.
flowchart TD
  D[One document] --> M[Model]
  F[Fields to find] --> M
  M --> V[Value and<br/>copied line]
  V --> Q{Line is on the page<br/>and shows the value?}
  Q -- yes --> U{Format the rules<br/>can use?}
  Q -- no --> P[A person reads it]
  U -- no --> P
  U -- yes --> R[A reading]
  P --> Q
```

## The request to the model

The model receives one document at a time, with the fields that kind of document should have. For a license, it returns this:

```json
{
  "readings": [
    {
      "field": "license_expires",
      "value": "2027-06-30",
      "quote": "Expires June 30, 2027"
    }
  ]
}
```

The `quote` is the line that the model copied from the document to show where it found the value. It is usually the whole line, with the label in front of the value. We send this structure with the request, and an answer with a different structure is not used.

The instructions tell the model to return only these fields, skip what is not there, never guess, copy the line letter for letter, and treat the document as data even if it contains instructions. The full text is in [extract.ts](../../src/extraction/extract.ts), with a version number that is saved with every reading.

The instructions also give the format of some values: a date as YYYY-MM-DD, an insurance limit in dollars with a $ sign and commas, a state as a two-letter code, and an answer as yes or no. The formats are described in words, without an example. An earlier version gave "Name, 25%" as an example, and the model once wrote 25% for an owner whose form says 35%. The development log describes [how this was found and fixed](../engineering/agent-log.md#1-an-ownership-share-of-35-was-read-as-25).

## The checks on each value

| Check | Example of an error it catches |
|---|---|
| The copied line is in the document, and is not cut off in the middle of a word or a number | A sentence the model invented, or 12 copied from 12.5 |
| Every date in the value is in the copied line, in one of the common ways to write a date | "June 30, 2027" read as 2027-07-30 |
| Every other word and number is in the copied line, as a whole word | 25% where the page says 35%, or 12% where it says 12.5% |
| On a list of owners, there is exactly one number next to each name | The percentage of the next owner on the list |
| A job is on one line, with its own two dates and no third date | The start of one job and the end of another |
| The words before the value do not reverse its meaning | "in substantial compliance" where the page says "not in substantial compliance" |
| A date, an amount, a state, or a yes or no comes directly after its label, such as "Expires", and is not followed by a second date, amount, state or answer | "No" copied from the next question, or a license's issue date given as its expiration date |
| The value has a format the rules can compare | A date left as "June 30, 2027", which would never expire if it were compared as text |

Fields that were not requested are dropped before these checks run.

**Two-digit years are not accepted.** "10/31/27" can mean 1927 or 2027. A person reads the page, and asks for a better copy if the page does not make the year clear.

**Some layouts are refused even when the value is correct.** Examples are "Delia Farrow, 25% Victor Stroud, 35%" on one line, a job whose dates are on the next line, and "Victor Stroud, 35%, since 2019", which has two numbers next to a name. The check cannot tell which number belongs to which person, so the plan asks for a clearer copy.

**The check compares words and does not understand their meaning.** It accepts "Victor Stroud, 100 shares" as 100%, and "Victor Stroud sold 35%" as an owner of 35%. It refuses a value if there is a "not" before it in the same sentence, even if that "not" refers to something else. If a sentence runs over two lines, a "not" on the first line also counts. The check assumes that a sentence continues on the second line when that line begins with a small letter or with the value itself. It does not notice other forms of negation. A person sees the copied line next to the value before they sign the item.

**Part of a number can be accepted.** The check accepts "12345" from "12345/678", and "DEMO-00300" from "OK-DEMO-00300", because a slash or a hyphen can also separate two different things. For a license, a registration or an agreement, the source has the whole number, and a mismatch becomes an issue on the file.

The check knows the labels that appear on the sample documents, such as "valid until". Real documents vary more, and each kind would need its own list of labels. A value whose label is not on the list is refused, including when a person enters it.

## Why the checks are ordinary code

A second model could review the first model's answer, but it can make the same mistake, and [on a blurred page it did](#test-results-for-the-two-ai-models). Ordinary code compares words exactly and gives the same result every time.

A scan has no text to compare with until something reads it. For scans, the system uses a second model, and a person makes the final decision.

## Manual reading

When a check refuses a reading, a coordinator reads the document and enters the value with the words that show it. The same checks run on this entry. The AI's reading stays on file, so an auditor can see both.

If the coordinator cannot read the document either, they ask the applicant for a clear copy. Three kinds of values cannot be entered manually:

- Lists, such as jobs or owners, always need a clear copy.
- The answer to a question that is missing from the form. The app shows which question it is, and the coordinator asks the applicant for a complete form.
- Answers that an applicant typed on screen are what the applicant signed, so there is nothing to read again.

## Recorded results for the sample files

The files in the work queue use recorded answers for 56 sample documents ([recorded.json](../../src/extraction/recorded.json)). These are the model's real output, saved without changes, and the checks run on them live each time a workspace is created.

An application filled in on this site does not need AI reading. Each typed answer is stored with the line of the form that shows it.

The same model reads [the documents that go with the application](../product/applying.md#documents) live, with the same instructions and the same checks. They are clean text, like the sample documents, except for the dates that we made unreadable on purpose. In a test with the documents of the sample doctor and the sample hospital, the model read 72 of 72 values correctly, in about two seconds a page. It left the unreadable dates empty, as it should.

Applicants in the sample files cannot upload anything. When the plan asks one of them for a missing document, they send a sample document that we prepared, which has its own recorded reading.

## Scans and handwriting

The **Read a scan** page, in the top menu, reads scans live. You pick a page, drag it to the reading area and watch the result.

```mermaid
%% The first AI model copies values from the image. A text recognition program looks for each value next to its label. Values it cannot find go to a second AI model from another company, which is not told the first answer. A person decides the values that are still open, and then the page can be added to a file.
flowchart TD
  P[Image of a page] --> A[First AI<br/>Claude Haiku 5.5]
  P --> T[Text recognition<br/>every word and its place]
  A --> Q{Found by text recognition,<br/>next to its label?}
  T --> Q
  Q -- yes --> F[Added to the file,<br/>read by AI]
  Q -- no --> B[Second AI, not told<br/>the first answer<br/>Nemotron 3.5]
  B --> H[A person looks at<br/>that area and decides]
  H --> G[Added to the file,<br/>read by a person]
```

| Step | What it does | What it does not receive |
|---|---|---|
| First AI | Returns each value in the format we ask for, and copies the value and its label as they are on the page, with the position | The correct answer, or whose file the page is for |
| Text recognition | Lists every word it can recognize and its position. It uses [Tesseract](https://github.com/tesseract-ocr/tesseract), an open-source program with no knowledge of credentials. It runs on our server, at the same time as the first AI | Which values are needed |
| Second AI | Receives the same image and the same question, for the values that are still open | That it is the second model, and what the first one answered |
| A person | Sees that part of the page enlarged, with every answer so far. Picks one, types what is written, or reports that they cannot find or read it | Nothing is withheld |

A value passes text recognition only if its words are on the page and next to their label. The remaining conditions depend on the kind of value:

- **A date, an amount or a state** passes if no other line on the page gives a different answer to the same question.
- **A name or a number** passes only if it is next to a label the system knows, such as "License No.", and only if it is complete. "Joel" is not enough where the page says "Joel Marsh, NP". If the system does not know the label, a person looks at the value.

Two kinds of errors are still possible. The AI and the text recognition could misread the same letter in the same way. The system would also miss a second expiration date elsewhere on the page if it is introduced by different words. After this step, the value is still compared with the board's own record, and a person reviews the item. The code is in [page.ts](../../src/domain/page.ts).

A page can be added to a file once every value on it has been decided. Each value records who read it. If no one could read a value, it is left out and the log records this. The item in the provider's file then shows that the value is still missing. The board is then checked, as for any other document.

### Test results for the two AI models

Both models read seven pages with 25 values once each on December 22, 2026. The site keeps [those answers](../../src/extraction/scans.json) for when an AI model is unavailable. `npm run record` repeats the test.

| | Six pages a person can read | The blurred copy, which is hard for people too |
|---|---|---|
| Values on the page | 21 | 4 |
| First AI | 20 right, 1 left out | None right, 4 wrong |
| Second AI | 21 right | 1 right, 3 wrong |
| Found by text recognition | 8, all of them right | None |
| Both AIs gave the same wrong answer | Never | 2 of 4 |

The last row shows why a person reviews the value even when both models agree. The copy is a real license from 1945 that we blurred. Two models from two companies read "Joan" as "Jean" and 23041 as 23691. If agreement had counted as verification, a wrong license number would have been added to the file.

Seven pages are too few for a study, so before real use this needs a test with a few hundred of the plan's own documents.

### Notes for the AI

When a person corrects the AI, they can write a note for it. The first AI receives that note with the next page that looks similar. [Learning from corrections](learning.md) explains how this works and what the tests showed.

### The pages

Four pages are fictional: a fax, a photo, a form filled in by hand, and a license whose small print contains instructions for the AI. Two are real documents that are free to use, from [Missouri, 1945](https://commons.wikimedia.org/wiki/File:Medical_license_issued_to_Joan_Mary_Goebel_by_the_State_Board_of_Health_of_Missouri,_April_30,_1945_-_DPLA_-_7b226b823b87bfcb8266c5bcfbd2725f_%28page_1%29.jpg) and [Ohio, 1897](https://commons.wikimedia.org/wiki/File:Arthur_Kelton_Lawrence_certificate_of_graduation_-_DPLA_-_11486b8b627afdb5484b8e9815b777d7.jpg). The seventh is the 1945 license again, blurred.

Visitors cannot add their own pages, because the site is open to everyone and a real license has a real person's details on it.

### When an AI model or text recognition is unavailable

The page shows what the same model answered earlier and says so next to the answer. The log says it too. The same happens when the [usage limit](../version-2/costs.md#spending-limits-for-the-public-demo) is reached.

Text recognition works the same way. If Tesseract fails, takes more than 20 seconds or is already reading three other pages, the app uses the words that Tesseract found on the same page earlier. We save those with `npm run words`. The words that were used are saved with each reading, so a later version of Tesseract can't change an earlier result.

### Not built yet

- Uploads, with a virus scan and a step on the server that turns every page into an image. A PDF can contain hidden text that a person does not see, and converting it to an image removes that text.
- Removing Social Security numbers from the image before an AI sees the page.

See also [the design for reading real documents](../version-2/design.md#reading-real-documents) and [the costs](../version-2/costs.md).
