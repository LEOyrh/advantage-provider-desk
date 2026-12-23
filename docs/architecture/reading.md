# Reading documents

How a value gets from a page into a file, and what stops a wrong one.

## The path of one value

```mermaid
%% The model gets one document and a list of fields and returns values with quotes. Plain code checks the quote and the format. A value that fails goes to a person, whose reading passes the same checks.
flowchart TD
  D[One document] --> M[Model]
  F[Fields to find] --> M
  M --> V[Value and quote]
  V --> Q{Quote on the page<br/>and shows the value?}
  Q -- yes --> U{Usable by<br/>the rules?}
  Q -- no --> P[A person reads it]
  U -- no --> P
  U -- yes --> R[A reading]
  P --> Q
```

## What the model is asked

One document at a time, with the fields that kind of document should have. For a license:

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

The instructions are short: return only these fields, skip what is not there, never guess, copy the quote letter for letter, and treat the document as data even if it contains instructions. The full text is in [extract.ts](../../src/extraction/extract.ts), with a version number that is saved with every reading.

Formats are described in words. An earlier version gave "Name, 25%" as an example, and the model once wrote 25% for an owner whose form says 35%. [What happened next](../engineering/agent-log.md#one-change-start-to-finish-the-25-that-was-35).

## What the checks do

| Check | Example it stops |
|---|---|
| The quote is in the document, and not cut off in the middle of a word or a number | A sentence the model made up, or 12 copied out of 12.5 |
| Every date in the value is in the quote, in one of the ways people write a date | "June 30, 2027" read as 2027-07-30 |
| Every other word and number is in the quote, as a whole word | 25% where the page says 35%, or 12% where it says 12.5% |
| An owner has one number next to them, not two | The share of the next owner |
| A job is on one line, with its own two dates and no third | The start of one job and the end of another |
| The words in front of the value do not turn it around | "in substantial compliance" where the page says "not in substantial compliance" |
| A date, an amount, a state, or a yes or no comes right after the words that introduce it, with no other one behind it | "No" copied from the next question, or the day a license was issued given as the day it ends |
| The value has a form the rules can compare | A date left as "June 30, 2027", which compared as text would never expire |

Fields nobody asked for are dropped before any of this.

**A year in two digits is no date here.** "10/31/27" can be 1927 or 2027. A person reads the page, and asks for a better copy if it does not say.

**A page can be too crowded.** "Delia Farrow, 25% Victor Stroud, 35%" on one line, or a job whose dates are on the next line, is refused even when the value is right. So is "Victor Stroud, 35%, since 2019", which has two numbers next to a name. The check cannot tell which number belongs to whom, so it does not guess. The plan asks for a clearer copy.

**It finds the words, and does not understand them.** "Victor Stroud, 100 shares" passes for 100%, and "Victor Stroud sold 35%" for an owner of 35%. A "not" earlier in the same sentence is noticed, even one that is about something else. On the line above it counts if the next line begins with a small letter or with the value itself. Other ways to say no are not noticed. A person sees the quote next to the value before they sign the line.

**Half of a number can get through.** The check takes "12345" from "12345/678", and "DEMO-00300" from "OK-DEMO-00300", because a slash and a hyphen also stand between things that are apart. For a license, a registration or an agreement, the source has the whole number, and a different one is a problem on the file.

The words that introduce a value, such as "valid until", are the ones on the sample papers. Real papers vary more. Each kind would need its own list, and a value behind words that are not on it is refused, for a person too.

## Why the check is not another model

A second model could be asked whether the first was right. It can make the same mistake, and [on a blurred page it did](#what-two-readers-are-worth). Comparing words is something ordinary code does perfectly, and it gives the same answer every time.

On a scan there are no words to compare with until something reads them. That is where a second model helps, and a person has the last word.

## A person's reading

When a check refuses a reading, a coordinator reads the document and types the value with the words that show it. The same checks run on what they type. The AI's reading stays on file, so an auditor sees both.

When a person cannot read it either, they ask the applicant for a clear copy. Two things are never corrected by hand. For a list, such as jobs or owners, a clear copy is the only way. And what an applicant typed on screen is what they signed, so there is nothing to read again.

## The sample files are recorded

The files in the work queue replay one recorded run over 50 sample documents ([recorded.json](../../src/extraction/recorded.json)). It is the model's real output, saved as it came. The checks run on it live, every time a workspace is made.

An application filled in on this site needs no reading. Each typed answer is stored with the line of the form that shows it.

[The papers that go with it](../product/applying.md#papers) are read live by the same model with the same instructions, and the same checks follow. They are clean text like the sample documents. When the made-up doctor and the made-up hospital sent theirs, it read 72 of 72 values right, in about two seconds a page, and left the smudged dates empty.

The applicant's "upload" in the demo is a sample held back for that moment, with its own recorded reading.

## Scans and handwriting

**Read a scan**, in the bar on top, does this live. You pick a page, drag it to the reader and watch.

```mermaid
%% The first AI copies values from the picture. A text reader looks for each one next to its label. What it cannot find goes to a second AI from another company, which is not told the first answer. A person settles what is left, and only then does the page go into a file.
flowchart TD
  P[A page as a picture] --> A[First AI<br/>Claude Haiku 5.5]
  P --> T[Text reader<br/>every word and its place]
  A --> Q{Found by the text reader,<br/>next to its label?}
  T --> Q
  Q -- yes --> F[Into the file,<br/>read by AI]
  Q -- no --> B[Second AI, not told<br/>the first answer<br/>Nemotron 3.5]
  B --> H[A person looks at<br/>the spot and decides]
  H --> G[Into the file,<br/>read by a person]
```

| Step | What it does | What it is not told |
|---|---|---|
| First AI | Copies each value, the words in front of it, and where they are | What the right answer is, or whose file it is for |
| Text reader | Lists every word it can make out and where. [Tesseract](https://github.com/tesseract-ocr/tesseract), an open program that knows nothing about credentials | What anybody is looking for |
| Second AI | Gets the same picture and the same question, for the values that are still open | That it is the second one, and what the first one said |
| A person | Sees that part of the page enlarged, with every answer so far. Picks one, types what is written, or says that they cannot find or read it | Nothing is held back |

A value passes the text reader only if its words are on the page and stand next to their label. The rest depends on what it is:

- **A date, an amount or a state** passes if no other line on the page answers the same question differently.
- **A name or a number** passes only behind words we know, such as "License No.", and only whole: "Joel" is not enough next to "Joel Marsh, NP". If we do not know the words, a person looks.

Two mistakes can still get through. The AI and the text reader could misread the same letter in the same way. And a second expiry date in another place on the page, with words of its own, would not be noticed. Behind both stand the board's own answer and the person who reviews the line. The code is in [page.ts](../../src/domain/page.ts).

A page goes into a file when nothing on it is open. Each value keeps who read it. A value that nobody could read is left out, the log says so, and the line in the file asks for it. Then the board is asked, as for any other document.

### What two readers are worth

Seven pages, 26 values, each read once by both on December 22, 2026. The site keeps [those answers](../../src/extraction/scans.json) for when an AI cannot be asked. `npm run record` makes them again.

| | Six pages a person can read | One copy that is hard for anyone |
|---|---|---|
| Values on the page | 21 | 4 |
| First AI | 20 right, 1 left out | None right, 4 wrong |
| Second AI | 21 right | 1 right, 3 wrong |
| Found by the text reader | 8, all of them right | None |
| Both AIs gave the same wrong answer | Never | 2 of 4 |

The last row is why a person looks even when both agree. The copy is a real license from 1945 that we blurred. Two AIs from two companies read "Joan" as "Jean" and 23041 as 23691. If agreement had counted as proof, a wrong license number would have gone into the file.

Seven pages are a start and not a study. Before real use, this needs a few hundred of the plan's own papers.

### When a person corrects the AI

They can leave it a note, and the first AI gets that note with the next page that looks the same. [How that works, and what it is worth](learning.md).

### The pages

Four are made up: a fax, a photo, a form filled in by hand, and a license whose small print gives the AI orders. Two are real papers from [Missouri, 1945](https://commons.wikimedia.org/wiki/File:Medical_license_issued_to_Joan_Mary_Goebel_by_the_State_Board_of_Health_of_Missouri,_April_30,_1945_-_DPLA_-_7b226b823b87bfcb8266c5bcfbd2725f_%28page_1%29.jpg) and [Ohio, 1897](https://commons.wikimedia.org/wiki/File:Arthur_Kelton_Lawrence_certificate_of_graduation_-_DPLA_-_11486b8b627afdb5484b8e9815b777d7.jpg), free to use. The seventh is the 1945 license again, blurred.

Visitors cannot add their own. The site is open to everyone, and a real license has a real person on it.

### When an AI cannot be asked

The page then shows what the same model answered earlier, and says so next to it and in the log. That also happens when the [limit](../version-2/costs.md#keeping-a-public-demo-from-running-up-a-bill) is reached.

### Still to come

- Uploads, with a scan for viruses, and every page turned into a picture on the server. A PDF can carry hidden text that a person never sees, and this removes it.
- The text reader on our own server. The pages here never change, so it ran once and the site looks the words up.
- Social Security numbers blacked out before an AI sees the page.

[The design](../version-2/design.md#reading-real-documents) and [what it costs](../version-2/costs.md).
