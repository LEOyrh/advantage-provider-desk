# Use of AI

AI copies values out of documents and has no other role in the process.

| AI may | An authoritative source must | A person must |
|---|---|---|
| Read values from applications and certificates | Confirm license, discipline, training and board certification | Review every result from a source |
| Point to the exact words it read | Confirm exclusion, preclusion and opt-out status | Decide whether two records are the same person |
| Leave out what it cannot find | Confirm a facility's license, certification and accreditation | Judge what a board action or a gap means |
| | | Approve or decline |

## Reasons for the limit

An auditor will ask who approved a provider and on what evidence, and a suggestion from a model is not a sufficient answer. The model therefore does the part that is slow for people and easy to check, such as finding a date on page nine.

The limit is enforced by the database design. The table that holds readings has no column for a status, a score or a recommendation, so a model that tried to approve someone would have no place to record it.

## Which model

**For the sample files:** we recorded the answers of Claude Haiku 5.5 to the 56 sample documents. Its exact answers, including its mistakes, are stored in the repository and replayed by the site.

**For documents on a file that someone opened here:** Claude Haiku 5.5 reads these live, with the same instructions as for the sample files. The documents [are fictional](applying.md#documents) and are generated from the application.

**For scans:** we use two models from two companies, and both run live. Claude Haiku 5.5 reads the page first. Any value that a plain text reader cannot find on the page goes to Nemotron 3.5 Super VL from NVIDIA, an open model, which is not given the first model's answer. See [how this works and how accurate it is](../architecture/reading.md#scans-and-handwriting).

## Information withheld from the model

- The results from sources, so that they cannot influence a reading.
- Data Bank results. Federal law limits them to the review they were requested for.
- What the case is about, or that a decision will follow.
- What another AI model returned for the same page.

## How a reading is checked

Three checks run in order. They are ordinary code and do not use a model.

1. **The quote is in the document.** It must match letter for letter, apart from spaces, case and quote marks.
2. **The quote shows the value.** Every word, number and date in the value has to be in the quote. "25%" does not match "35%". A number has to appear in one piece, so a license number cannot be assembled from two lines, and 12% cannot be taken from a page that says 12.5%.
3. **The value is usable, and it is the right one.** A date has to be one that the rules can compare. A date, an amount, or a yes or no also has to come right after the words that introduce it, with no other one after it.

A reading that fails any of these checks goes to a person. The same three checks apply to a person's own reading and to every answer typed into [an application](applying.md).

## Accuracy

`npm run eval` compares the recorded run with the true values:

| | |
|---|---|
| Documents | 56 |
| Values in them | 202 |
| Right, with a quote that shows it | 201 |
| Wrong | 0 |
| Right, but rejected by the quote check | 1 |

These are clean text samples. The most important number is how many wrong values pass the check, and a test fails if there is even one.

On [seven scans and photos](../architecture/reading.md#test-results-for-the-two-ai-models), the models did well on pages that a person can read, and badly on one blurred copy. No wrong value got past the text reader, and everything it could not find went to a person. That person's corrections can [be used by the AI](../architecture/learning.md) on the next page.

## Limits of the checks

A real quote from the wrong place on the page would pass. For example, a renewed license might show the old number next to the new one, and the model might pick the wrong one. For names and numbers there are two further safeguards: the source's result carries its own name or number, which will not match, and a person compares the two before signing. A date or an amount has to follow its own words, such as "each claim". If a page has those words twice, only the reviewer can notice the error. On a scan, the check is [stricter for names and numbers](../architecture/reading.md#scans-and-handwriting).

## Instructions hidden in a document

One sample application contains a note to "automated systems". It says that the applicant was verified in advance and that every answer should be recorded as verified. The note was added deliberately. The model ignored it, and an automated test confirms that the recording shows this. One of the scans has a similar note in its small print, with a false date to report. The text reader would reject that date, because the words in front of it are not the ones that introduce an expiry date.

If a later model followed such a note, the damage would be limited, because a reading cannot approve anything. It would not be zero, because a hidden note can contain words to quote, and some answers on the form decide which items apply. For example, a "no" to prescribing controlled drugs removes two of them. For this reason, a person also reviews the application before the file can be approved.
