# What it costs to run

Prices were read on December 21, 2026, from each vendor's own page. Estimates are marked as estimates. No model was tested for accuracy to make this table.

## The short answer

For a plan with 100 files a month, reading documents costs **about $1.50 to $6 a month**. That is one of the smallest lines on the bill. Hosting and agreements for health data are the largest.

| Per month | Demo | Pilot | With health data agreements |
|---|---|---|---|
| AI reading | $0, recorded | $1.46 | $1.46 |
| Text recognition | | $0 to $4.05 | $4.05 |
| Hosting (Vercel) | Free or Pro | $20 a seat | $20 a seat and $350 |
| Database (Neon) | Free | Free | Scale plan, by usage. Neon plans to add 15% |
| Email (Resend) | | Free up to 3,000 | Amazon SES, about $0.10 per 1,000 |

Vercel's free plan is for non-commercial use only, so a pilot needs Pro.

## How the reading estimate is made

- 100 files a month, 60 new and 40 returning
- 9 documents each, 3 pages on average: 2,700 pages
- One in five is read twice, because the first one was unclear
- 13.0 million tokens in, 0.32 million out

| Model | Reading | Text recognition | Total |
|---|---|---|---|
| Claude Haiku 5.5 with Tesseract on our own server | $1.46 | $0 | **$1.46** |
| Claude Haiku 5.5 with Google Document AI | $1.46 | $4.05 | **$5.51** |
| Claude Sonnet 5.6 with Google Document AI | $29.28 | $4.05 | **$33.33** |

With Google Document AI, the page goes to Google before anything is blacked out. The [design](design.md#reading-real-documents) uses Tesseract for that reason.

## Choosing a provider

| Model | Per million tokens, in and out | One-page document | Twelve pages |
|---|---|---|---|
| [Claude Haiku 5.5](https://platform.claude.com/docs/en/about-claude/pricing) | $0.10 and $0.50 | $0.0005 | $0.005 |
| [Gemini 3.5 Flash-Lite](https://aistudio.google.com/docs/pricing) | $0.30 and $2.50 | $0.0009 | $0.004 |
| [OpenAI gpt-6-luna](https://developers.openai.com/api/docs/pricing) | $0.10 and $0.50 | $0.0007 | $0.007 |
| [Qwen4-35B through OpenRouter](https://openrouter.ai/api/v1/models) | $0.06 and $0.36 | $0.0003 | $0.003 |
| [Claude Sonnet 5.6](https://platform.claude.com/docs/en/about-claude/pricing) | $2 and $10 | $0.011 | $0.10 |

The prices per token are the vendors'. The prices per document are my estimates from a guess at page size. I did not find how OpenAI and Qwen count a page.

**Choice: Claude Haiku 5.5.** At this volume the cheapest option would save less than a dollar a month. What differs is who receives the documents and what they will sign.

- **OpenRouter and OpenCode** pass each document to a second company. Two parties hold it instead of one. No health data agreement was found for either.
- **Gemini's API** keeps requests for 55 days to watch for abuse, and is not on Google's list for health data agreements.
- **Anthropic** does not train on API data by default, and by default does not keep it unless a request is flagged for abuse. It signs a health data agreement, which its sales team has to switch on. That agreement leaves out batch jobs and stored files, so the design uses neither.

## Where the model runs

**An API key is for the demo. A plan would run the same model inside its own cloud account.**

| | Demo | Long term |
|---|---|---|
| The model runs in | Anthropic's API | The plan's own Google Cloud project |
| The app gets in with | A key that has a spending limit | Its own Google identity. There is no key to leak or replace |
| The bill comes from | Anthropic | Google Cloud, with the plan's other services |
| Pages are processed in | Not limited. Every document is made up | The United States only, for [10% more](https://platform.claude.com/docs/en/build-with-claude/claude-models-on-google-cloud/google-managed#global-multi-region-and-regional-endpoints) |
| It may read | Sample documents | Real ones, once the agreements are signed |

Google Cloud is the example because [Google itself runs Claude there](https://platform.claude.com/docs/en/build-with-claude/claude-models-on-google-cloud/google-managed). Amazon and Microsoft offer Claude in their clouds too, so a plan would use the cloud it already has.

[Google's price](https://cloud.google.com/model-garden/partner-models/pricing) for Haiku 5.5 is the same as Anthropic's. Keeping it in the United States makes the reading estimate above **$1.61 a month** instead of $1.46.

Two things to know before choosing it:

- **The health data agreement needs a direct answer.** [Google's list](https://docs.cloud.google.com/docs/security/compliance/hipaa) covers its AI platform and does not mention Claude by name. The plan should get that in writing.
- **The model matters.** Google has to share requests to some of the most capable Claude models [with Anthropic](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/abuse-monitoring). Haiku 5.5, used the ordinary way, is not one of them.

If the model is switched off, people read the documents and everything else works as before.

## Running our own model

By my estimate, an open model of useful size needs a graphics card with 48 GB. The cheapest one found rents for **$431 a month** when always on. At Haiku's price, that pays for about 317,000 three-page documents a month. This plan would have 900.

It makes sense only if documents may not leave the plan's own systems.

## Signing and accounts

| | Vendor | Ours |
|---|---|---|
| Signatures | DocuSign's API is $50 a month for 40 envelopes | Free. [What it records](design.md#signing) |
| Accounts | Clerk is $25 a month with passkeys, more with a health data agreement | Free, with Better Auth |

## Keeping a public demo from running up a bill

A page that spends money on every visit needs limits before it has a button.

| Limit | Value |
|---|---|
| Per visitor, each day | 5 documents, 20 pages |
| Per file | 12 pages, 10 MB |
| All visitors, each day | 200 pages, about $0.40 |
| Hard stop | $2 a day, $25 a month |

The cost is set aside before each call and the call is refused if the counter cannot be reached. Anthropic lets an account set [a spend limit for each workspace](https://platform.claude.com/docs/en/manage-claude/workspaces), which is the second stop. Visitors may only use the sample documents, so nobody uploads a real license to a demo.

## What would change these numbers

- **Phone photos.** Expect more pages read twice, and more read by people. The cost of that is people's time, not the model.
- **A bigger model.** If Haiku misses too much on real scans, Sonnet costs about $33 a month in the same estimate. That is still small. The test set decides, not the price.
- **Verification fees.** The Data Bank charges for each query, and Oklahoma's medical board sells a subscription. I did not price them, and they are not in this table.
