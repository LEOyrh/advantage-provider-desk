# Build or buy

**Recommendation: buy the verification. Build the file, the exceptions, the decision and the record.**

## Why buy verification

Checking a license with a state board is the same job for every plan in the country. Companies called credentials verification organizations (CVOs) do it all day, and NCQA certifies them. According to [NCQA's 2025 guide](https://wpcdn.ncqa.org/www-prod/NCQA-Credentialing-eBook-2025.pdf), a plan that uses a certified one can skip several reviews it would otherwise owe on that vendor.

Building it means a contract, a login and a parser for each source, and somebody on call when one of them changes. Here is what that looks like for the sources in this prototype:

| Source | How software can reach it |
|---|---|
| NPI registry | Free public API |
| OIG exclusion list | Free monthly file, plus an online Social Security number check that a person does |
| SAM.gov | Free API with a key and a daily limit |
| National Practitioner Data Bank | Paid query, for registered organizations only |
| Oklahoma medical board | Paid subscription |
| Oklahoma osteopathic board | A separate board, so a separate arrangement |
| Training programs | Each program's own office |

## Why build the rest

A vendor reports facts. What the plan does with them is still on the plan: under federal rules it "maintains ultimate responsibility" for work it delegates ([42 CFR 422.504(i)](https://www.ecfr.gov/current/title-42/section-422.504)).

What is particular to a plan is what happens after the facts arrive:

- which problems its medical director may sign for, and which go to committee
- how it treats a tribal clinic's license exemption
- what it tells a provider it turns down
- what it can show an auditor two years later

That is the part this prototype builds.

The claims system and the plan's website are bought or belong to somebody else already. What has to be built is small and easy to forget: [telling them](../architecture/feed.md) what was decided, and noticing when they did not hear.

## What keeps the choice open

Every answer has the same shape, whether it came from a vendor, an API or a person on the phone: who was asked, what they said, when, and how ([SourceCheck](../../src/domain/types.ts)). A plan could start with a vendor for everything, then move the free sources in-house, or change vendors, without touching the rules or the screens.

## What to ask a vendor

1. Which checks are NCQA certified, and which are not?
2. Do we get the raw answer with its date, or only "verified"?
3. What do you send when a source does not answer?
4. Do you check owners of facilities, or only the facility?
5. Can we export everything, in a form we can read without you, for ten years?
6. Where is the data kept, and who can see it?
7. Do you use AI anywhere, and can you show us its mistakes?

## When buying everything would be better

If the plan has a few dozen providers, a full credentialing product is the cheaper choice, and this prototype is most useful as a list of what to look for in one. Building starts to pay when the plan's own rules, its tribal providers and its audit trail do not fit the product.

Vendor prices are not in this note. They are given by quote, and I did not ask for any.
