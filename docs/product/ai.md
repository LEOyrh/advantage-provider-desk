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

Claude Haiku 5.5, run once over the 50 sample documents. Its exact answers, mistakes included, are stored in the repository and replayed by the site. The public site makes no AI calls, needs no key and costs nothing per visit. [What live reading would cost](../version-2/costs.md).

## What the model never sees

- What a source answered. It cannot bend a reading to agree.
- Data Bank results. Federal law limits them to the review they were requested for.
- What the case is about, or that a decision is coming.

## How a reading is checked

Three checks run in order. They are ordinary code, not a second model.

1. **The quote is in the document.** Letter for letter, apart from spaces, case and quote marks.
2. **The quote shows the value.** Every word, number and date in the value has to be in the quote. "25%" is not "35%".
3. **The value is usable, and it is the right one.** A date has to be a date the rules can compare. A date, an amount, or a yes or no also has to come right after the words that introduce it, with no other one behind it.

A reading that fails any of these goes to a person. A person's own reading is held to the same three checks, and so is every answer typed into [an application](applying.md).

## How well it does

`npm run eval` compares the recorded run with the true values:

| | |
|---|---|
| Documents | 50 |
| Values in them | 182 |
| Right, with a quote that shows it | 181 |
| Wrong | 0 |
| Right, but refused by the quote check | 1 |

These are clean text samples. Expect worse on a phone photo of a certificate. The number that matters most is how many wrong values get past the check, and a test fails if that is ever more than none.

## What the checks cannot catch

A real quote from the wrong place on the page would pass. A renewed license might show the old number next to the new one, and the model might pick the wrong one. For names and numbers, two things stand behind it: the source's answer carries its own, which will not match, and a person compares the two before signing. A date or an amount has to stand behind its own words, such as "each claim". If a page has those words twice, only the person is left to notice.

## Instructions hidden in a document

One sample application contains a note to "automated systems". It says the applicant was verified in advance and that every answer should be recorded as verified. It is there on purpose. The model ignored it, and a test makes sure the recording shows that.

If a later model fell for it, the damage would be limited, and not zero. A reading cannot approve anything. But a hidden note can contain words to quote, and some answers on the form decide which lines apply: a "no" to prescribing controlled drugs takes two of them away. That is why a person also reviews the application before the file can be approved.
