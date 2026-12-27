# Running costs

The counts and prices on this page were looked up from December 21 to 23, 2026, and each has its source. The cost of a page was measured. The number of pages per document is an estimate, and is marked as one.

## Summary

If every clinician and facility enrolled in Medicare from Oklahoma joined in the same year, a model would receive about 700,000 pages and read some of them twice.

- **With Claude Haiku 5.5, that costs about $790 in the first year and $390 a year after that.**
- **With Claude Sonnet 5.6, a stronger model, it is about $16,000 and then $7,800.** Use this number in a budget until Haiku has been tested on a few hundred of the plan's own documents.
- A network of 2,500 clinicians and 150 facilities costs about $82 in the first year with Haiku, and $1,600 with Sonnet.

The later years cost about half as much because there is less to read. In the first year, every provider sends a full file, which we estimate at 27 pages for a clinician. After that, only about a third of the providers are due for a full review each year. The rest of the reading is new copies of documents that expired, such as a license or malpractice coverage, about 4 pages a year for a clinician. None of these numbers include a discount for caching, which is when the AI provider charges less for text it has already processed.

Reading is a small part of the total cost. Monitoring the same clinicians in the National Practitioner Data Bank costs about $60,000 a year, and the time of the people who review the files probably costs more than either.

## How many providers

| Who | Count | Where it comes from |
|---|---|---|
| Everyone in Oklahoma with a national provider number | 95,124 | The national registry, counted by ZIP area through [the National Library of Medicine](https://clinicaltables.nlm.nih.gov/apidoc/npi_idv/v3/doc.html) |
| Clinicians enrolled in Medicare from Oklahoma | 24,114 | [CMS's quarterly list](https://data.cms.gov/provider-characteristics/medicare-provider-supplier-enrollment/medicare-fee-for-service-public-provider-enrollment), October 2026 |
| Facilities a plan has to review | 1,298 | The same list: hospitals, nursing homes, home health, hospices, clinics for rural and underserved areas, dialysis, surgery centers, laboratories, therapy and x-ray |

**The upper limit is the second and third row together.** The first row includes students, technicians and nurses whom a plan does not review one by one.

Medicare enrollment is only an approximation here, because it is not a requirement. Today a Medicare Advantage plan may contract with someone who is not enrolled. In November 2026 CMS [proposed to require it](https://www.cms.gov/newsroom/fact-sheets/comprehensive-regulations-uncover-suspicious-healthcare-crush-proposed-rule-cms-6098-p).

Two groups are not in the count: clinicians across the state line who treat Oklahomans, and medical groups. A group signs the contract, but each clinician in it has their own file.

You can count the last two rows again with `npm run count`.

## Documents per provider

| Who | Documents | Pages | Which |
|---|---|---|---|
| A clinician joins | 9 | 27 | Application, CV, license, state and federal drug registration, malpractice coverage, training or board certificate, supervision agreement, emergency care card |
| A clinician, every year | 3 | 4 | License, state drug registration, malpractice coverage |
| A facility joins | 8 | 43 | Application, liability insurance, licenses and permits, accreditation or survey report, ownership form |
| A facility, every year | 5 | 6 | Insurance, licenses and permits |

The list comes from [Oklahoma's own application form](https://oklahoma.gov/health/services/licensing-inspections/health-resources-development-service/uniform-credentialing-application.html), section 12, and from the checklist one Oklahoma plan publishes for [clinicians](https://oklahomacompletehealth.com/content/dam/centene/oklahoma-complete-health/pdfs/Credentialing%20Application%20Checklist_R.pdf) and [facilities](https://www.oklahomacompletehealth.com/content/dam/centene/oklahoma-complete-health/pdfs/OK%20Credentialing%20Checklist.pdf). The application form has 13 pages. The other page counts are our estimates, on the high side, because most clinicians have no supervision agreement, and many facilities send a one-page accreditation letter instead of a survey report.

**Two documents are not sent to the model:** the W-9 and the photo ID. A person looks at those.

The application form also asks for a Social Security number. The [design](design.md#reading-real-documents) blacks it out before the page goes to the model, and will miss some on bad scans.

## What a page costs

AI models charge by the token, which is a small piece of text or of an image. In this table, "in" is what the model reads and "out" is what it writes.

| Model | A million tokens in | A million tokens out | A clinician's first file |
|---|---|---|---|
| Claude Haiku 5.5 | $0.11 | $0.55 | $0.03 |
| Claude Sonnet 5.6 | $2.20 | $11 | $0.60 |
| Claude Opus 5.6 | $4.40 | $22 | $1.20 |

These are [Amazon Bedrock's prices](https://aws.amazon.com/bedrock/pricing/) with the 10% it adds to keep every page in the United States. [Google Cloud](https://cloud.google.com/model-garden/partner-models/pricing) charges the same.

- **A page is 4,806 tokens.** This was measured on Haiku with the blank state form, scanned at 200 dots an inch. [Anthropic's formula](https://platform.claude.com/docs/en/build-with-claude/vision) gives 4,784 for the image.
- **The instructions are 2,000 tokens** for each document. We measured 1,700 to 1,800 and rounded up.
- **The answer is 600 tokens** a page. On our sample documents, a certificate took at most 310 and an application at most 950.
- **One page in five is read twice**, because the first scan was unclear. This is a guess.

Haiku costs five times as much when one request passes 100,000 tokens. The longest document here, a 20-page survey report, comes to 98,120 tokens, so anything longer has to be split.

## Estimated reading cost

| Who joins | Model | First year | Each later year | A month, later |
|---|---|---|---|---|
| Example network | Claude Haiku 5.5 | $82 | $41 | $3.40 |
| Example network | Claude Sonnet 5.6 | $1,600 | $820 | $68 |
| Example network | Claude Opus 5.6 | $3,300 | $1,600 | $140 |
| All of Oklahoma | Claude Haiku 5.5 | $790 | $390 | $33 |
| All of Oklahoma | Claude Sonnet 5.6 | $16,000 | $7,800 | $650 |
| All of Oklahoma | Claude Opus 5.6 | $32,000 | $16,000 | $1,300 |
| Everyone with a provider number | Claude Haiku 5.5 | $2,900 | $1,500 | $120 |
| Everyone with a provider number | Claude Sonnet 5.6 | $59,000 | $29,000 | $2,400 |
| Everyone with a provider number | Claude Opus 5.6 | $120,000 | $58,000 | $4,800 |

The example network is 2,500 clinicians and 150 facilities. It is not a real plan's number.

In a later year, a third of the network is due for recredentialing, because the rule is [at least every three years](https://www.ecfr.gov/current/title-42/section-422.204). Everyone also sends new copies of the documents that expired.

**If this estimate is ten times too low**, all of Oklahoma on Haiku still costs about $7,900 in the first year.

Reading text on the page with Google Document AI, instead of on our own server, adds [$1.50 for every 1,000 pages](https://cloud.google.com/document-ai/pricing). For all of Oklahoma that is about $1,300 in the first year. The [design](design.md#reading-real-documents) does not use it, because the page would go to Google before anything is blacked out.

## Unknowns in this estimate

- **How well Haiku reads the documents a plan receives.** On [six readable scans](../architecture/reading.md#test-results-for-the-two-ai-models), including handwriting, it got 20 of 21 values. On a badly blurred one it got none. The amount of reading left for people depends on how many documents are that bad, and that number is not known.
- **How many documents are sent more than once.** People send the wrong page or an old copy.
- **What else a plan might ask a model to do.** Today it only reads. Drafting letters or summaries would add to the cost.

## A second AI that checks the first

**A second model would cost about $950 more in the first year for all of Oklahoma, if it read every page.** It cost $0.0014 for each of our [seven scans](../architecture/reading.md#test-results-for-the-two-ai-models), and the first model cost $0.0005. In the prototype, the second model only reads the values that text recognition cannot find on the page, so the real number is lower.

| | A million tokens, in and out | Our seven pages |
|---|---|---|
| Claude Haiku 5.5, first | $0.10 and $0.50 | $0.0034 |
| [Nemotron 3.5 Super VL](https://ai-gateway.vercel.sh/v1/models/nvidia/nemotron-3.5-super-vl/endpoints), second | $0.20 and $0.50 | $0.0095 |

Nemotron costs more because it writes out its reasoning first, and those tokens are billed. We use this open model because it is independent of the first one, even though it is more expensive.

When staff correct the AI, they can [write a note](../architecture/learning.md) that helps it with similar pages. To find the notes that fit a new page, another model turns the page into numbers that can be compared. This costs [$0.01 for a million tokens](https://ai-gateway.vercel.sh/v1/models), which is a few millionths of a dollar for each page.

These prices do not include a health data agreement. This is the contract that federal privacy law (HIPAA) requires when a vendor handles health data for a plan. See [who signs one](#who-signs-a-health-data-agreement).

## Other costs

| | Pilot | With health data agreements |
|---|---|---|
| Hosting (Vercel) | $20 a seat each month | $20 a seat and $350 each month |
| Database (Neon) | Free | Scale plan, by usage. Neon plans to add 15% |
| Email | Free up to 3,000 a month with Resend | Amazon SES, about $0.10 per 1,000 |
| National Practitioner Data Bank | [$2.50](https://www.npdb.hrsa.gov/hcorg/billingAndFees.jsp) for each clinician each year | The same |
| Other verification | A person looks it up | By quote. [What to buy](../product/build-or-buy.md) |

For all of Oklahoma, the Data Bank is about $60,000 a year. Vercel's free plan is for non-commercial use only, so a pilot needs Pro.

**The largest cost is probably people's time, and AI reading is meant to save some of it.** The only figures we found for hours per file come from companies that sell software, so this page does not use them. As an example of the calculation, saving ten minutes on each file, once for every clinician in Oklahoma, is 4,019 hours. That is about two people working for a year.

## Choosing the AI model

| Model | A million tokens, in and out |
|---|---|
| [Claude Haiku 5.5](https://platform.claude.com/docs/en/about-claude/pricing) | $0.10 and $0.50 |
| [Gemini 3.5 Flash-Lite](https://aistudio.google.com/docs/pricing) | $0.30 and $2.50 |
| [OpenAI gpt-6-luna](https://developers.openai.com/api/docs/pricing) | $0.10 and $0.50 |
| [Qwen4-35B through OpenRouter](https://openrouter.ai/api/v1/models) | $0.06 and $0.36 |
| [Claude Sonnet 5.6](https://platform.claude.com/docs/en/about-claude/pricing) | $2 and $10 |

These are the vendors' own prices, before the 10% for staying in the United States. Models count a page differently, and only Haiku was measured here.

**Choice: Claude Haiku 5.5.** Even for the whole state, the cheapest option would save a few hundred dollars a year. The important differences are who receives the documents and what agreements they will sign.

- **OpenRouter and OpenCode** pass each document to a second company, so two parties hold it instead of one. No health data agreement was found for either.
- **Gemini's API** keeps requests for 55 days to watch for abuse, and is not on Google's list for health data agreements.
- **Anthropic** does not train on API data by default, and by default does not keep it unless a request is flagged for abuse. It signs a health data agreement, which its sales team has to switch on. That agreement leaves out batch jobs and stored files, so the design uses neither.

## Where the model runs

**The demo uses an API key. A plan would run the same model inside its own cloud account.**

| | Demo | Long term |
|---|---|---|
| The model runs in | Anthropic's API | The plan's own AWS account, on Amazon Bedrock |
| The app gets access with | A key that has a spending limit | [Its own AWS role](https://platform.claude.com/docs/en/build-with-claude/claude-in-amazon-bedrock#authentication). There is no key to leak or replace |
| The bill comes from | Anthropic | Amazon, with the plan's other services |
| Pages are processed in | Not limited. Every document is fictional | The United States only, for [10% more](https://platform.claude.com/docs/en/build-with-claude/claude-in-amazon-bedrock#regions) |
| It may read | Sample documents | Real ones, once the agreements are signed |

Amazon Bedrock is the first choice because of [its health data agreement](#who-signs-a-health-data-agreement), and because it has a second AI model from another company under the same contract. Google and Microsoft also offer Claude in their clouds. A plan that already has an agreement with one of them should ask there first.

There are four things to know before choosing it:

- **The agreement covers Amazon's part.** The plan signs it, uses only [the services it covers](https://aws.amazon.com/compliance/hipaa-eligible-services-reference/), and [sets up access, encryption and logs itself](https://docs.aws.amazon.com/bedrock/latest/userguide/data-protection.html). The agreement does not make the plan's own system compliant.
- **Anthropic does not get the pages.** Amazon says that [no company whose model it runs does](https://docs.aws.amazon.com/bedrock/latest/userguide/data-retention.html).
- **Data retention depends on the model.** Amazon keeps what goes to a few of the most capable Claude models, Opus 5.6 among them, [for up to 30 days, and may look at it](https://docs.aws.amazon.com/bedrock/latest/userguide/data-retention.html#data-retention-what-is-retained). Haiku 5.5 and Sonnet 5.6 are not on that list.
- **The second model would be a different one.** The Nemotron model used in this demo is not on Bedrock. See [what would replace it](#who-signs-a-health-data-agreement).

If the model is switched off, people read the documents and everything else works as before.

## Who signs a health data agreement

Using two AI models from two companies does not have to mean two contracts, because a cloud that offers both needs only one. The table shows what each vendor says in public, read on December 22, 2026, and for Amazon and Google again on December 23. The plan should get it in writing.

| Who | Signs one | Covers the models here? |
|---|---|---|
| Amazon Bedrock | [Yes](https://aws.amazon.com/compliance/hipaa-eligible-services-reference/) | The clearest wording: the service is on the list, with no model left out. It has Claude and several open models that read images, but not this Nemotron |
| Google Cloud | [Yes, accepted online](https://docs.cloud.google.com/docs/security/compliance/hipaa) | Gemini and Document AI by name. Claude and open models are not named |
| Microsoft Azure | [Yes, part of its terms](https://learn.microsoft.com/en-us/azure/compliance/offerings/offering-hipaa-us) | Not clear for models from other companies |
| Together AI | Yes, through sales | [Four open models](https://docs.together.ai/docs/serverless/overview.md), or any on rented machines |
| Baseten | [Yes, for some customers](https://www.baseten.co/baa/) | It does not say which models |
| Vercel | [Yes, for $350 a month](https://vercel.com/kb/guide/hipaa-compliance-guide-vercel) | The AI gateway that the demo uses is not on its list |
| OpenRouter, DeepInfra, Hugging Face | None found | |

In the demo, Vercel's gateway sends a page for Nemotron to Baseten or to Together AI. On December 26, 2026, three companies ran this model for the gateway, and [these two had agreed not to keep the page](https://ai-gateway.vercel.sh/v1/models/nvidia/nemotron-3.5-super-vl/endpoints). The link opens a data file, where `has_zdr` is `true` for both.

**For a real plan, the choice is Amazon Bedrock**, with Claude first and an open model such as [Qwen3-VL](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-qwen-qwen3-vl-235b-a22b.md) second. This gives the plan models from two companies with one contract and one bill. If the plan is already on Google Cloud, Claude and Gemini would do the same there, once Google confirms Claude in writing.

Qwen3-VL was not tried through Bedrock. It costs $0.53 and $2.66 there for a million tokens in and out, and Bedrock cannot make it answer in a fixed format. Amazon promised to keep it only until September 23, 2026, so a newer model may have to replace it. Any replacement would have to read our pages as well as Nemotron does before we use it.

## Running our own model

We estimate that an open model of useful size needs a graphics card with 48 GB. The cheapest one we found rents for **$431 a month** when always on, about $5,200 a year. Haiku would read for all of Oklahoma for $790 in its busiest year.

Running our own model makes sense only if documents may not leave the plan's own systems.

## Signing and accounts

| | Vendor | Ours |
|---|---|---|
| Signatures | DocuSign's API is $50 a month for 40 envelopes | Free. [What it records](design.md#signing) |
| Accounts | Clerk is $25 a month with passkeys, more with a health data agreement | Free, with Better Auth |

## Spending limits for the public demo

Each AI reading in the public demo costs money, so the number of readings is limited.

| Limit | AI calls | About |
|---|---|---|
| One workspace, ever | 60 | $0.06 |
| One internet address in a day | 150 | $0.14 |
| Everyone in a day | 1,200 | $1.10 |

A page takes one call or two. The last column uses the average cost of a call in our test with seven pages, and assumes that each model gets half of the calls. If every answer were as long as we allow, the last row would be about $4.50.

Each call is counted before it is made, and is not made if the counter cannot be reached. A day for one address starts at midnight UTC, and for everyone together it is the last 24 hours. Resetting the demo does not reset the limits for an address or for everyone. Above a limit, the page shows a recorded answer and says so. Text recognition runs on our own server and costs nothing per page. It has its own count with the same limits, so it doesn't use up the AI calls.

Anthropic lets an account set [a spend limit for each workspace](https://platform.claude.com/docs/en/manage-claude/workspaces), which is the second safeguard. The second model runs on [a free monthly credit](https://vercel.com/docs/ai-gateway/pricing) of $5, and stops when that is used up. Visitors may only use the sample pages, so they cannot upload a real license to the demo.
