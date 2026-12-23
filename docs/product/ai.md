# What AI may do

AI copies values out of documents. It does nothing else.

| AI may | An authoritative source must | A person must |
|---|---|---|
| Read values from applications and certificates | Confirm license, discipline, training and board certification | Review every source answer |
| Point to the exact words it read | Confirm exclusion, preclusion and opt-out status | Decide whether two records are the same person |
| Leave out what it cannot find | Confirm a facility's license, certification and accreditation | Judge what a board action or a gap means |
| | | Approve or decline |

## Why the line is here

An auditor will ask who approved a provider, and on what evidence. "The model suggested it" is a poor answer. So the model gets the part that is slow for people and easy to check: finding a date on page nine.

The limit is built in, not a promise. The table that holds readings has no column for a status, a score or a recommendation. A model that tried to approve someone would have nowhere to write it.

## Which model

**For the sample files:** Claude Haiku 5.5, run once over the 50 sample documents. Its exact answers, mistakes included, are stored in the repository and replayed by the site.

**For papers on a file that somebody opened here:** Claude Haiku 5.5 too, live. It gets the same instructions as for the sample files. The papers [are made up](applying.md#papers) from the application.

**For scans:** two, from two companies, while you watch. Claude Haiku 5.5 goes first. What a plain text reader cannot find on the page goes to Nemotron 3.5 Super VL from NVIDIA, an open model, which is not told what the first one said. [How that works, and how well](../architecture/reading.md#scans-and-handwriting).

## What the model never sees

- What a source answered. It cannot bend a reading to agree.
- Data Bank results. Federal law limits them to the review they were requested for.
- What the case is about, or that a decision is coming.
- What another AI said about the same page.

## How a reading is checked

Three checks run in order. They are ordinary code, not another model.

1. **The quote is in the document.** Letter for letter, apart from spaces, case and quote marks.
2. **The quote shows the value.** Every word, number and date in the value has to be in the quote. "25%" is not "35%". A number has to stand there in one piece. So nobody can put a license number together from two lines, or take 12% from a page that says 12.5%.
3. **The value is usable, and it is the right one.** A date has to be a date the rules can compare. A date, an amount, or a yes or no also has to come right after the words that introduce it, with no other one behind it.

A reading that fails any of these goes to a person. A person's own reading is held to the same three checks, and so is every answer typed into [an application](applying.md).

## How well it does

`npm run eval` compares the recorded run with the true values:

| | |
|---|---|
| Documents | 56 |
| Values in them | 202 |
| Right, with a quote that shows it | 201 |
| Wrong | 0 |
| Right, but refused by the quote check | 1 |

These are clean text samples. The number that matters most is how many wrong values get past the check, and a test fails if that is ever more than none.

On [seven scans and photos](../architecture/reading.md#what-two-readers-are-worth) the readers did well where a person can read the page, and badly on one blurred copy. No wrong value got past the text reader. Everything it could not find went to a person. What that person corrects can [teach the AI](../architecture/learning.md) for the next page.

## What the checks cannot catch

A real quote from the wrong place on the page would pass. A renewed license might show the old number next to the new one, and the model might pick the wrong one. For names and numbers, two things stand behind it: the source's answer carries its own, which will not match, and a person compares the two before signing. A date or an amount has to stand behind its own words, such as "each claim". If a page has those words twice, only the person is left to notice. On a scan the check is [stricter for names and numbers](../architecture/reading.md#scans-and-handwriting).

## Instructions hidden in a document

One sample application contains a note to "automated systems". It says the applicant was verified in advance and that every answer should be recorded as verified. It is there on purpose. The model ignored it, and a test makes sure the recording shows that. One of the scans has such a note in its small print, with a false date to report. The text reader would refuse that date, because the words in front of it are not the ones that introduce an expiry date.

If a later model fell for it, the damage would be limited, and not zero. A reading cannot approve anything. But a hidden note can contain words to quote, and some answers on the form decide which lines apply: a "no" to prescribing controlled drugs takes two of them away. That is why a person also reviews the application before the file can be approved.
