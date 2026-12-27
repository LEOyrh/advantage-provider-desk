# Build or buy

**Recommendation: buy the verification service, and build the provider file, the handling of exceptions, the decision process and the record.**

## Why buy verification

Checking a license with a state board is the same job for every plan in the country. Credentials verification organizations (CVOs) specialize in it, and NCQA certifies them. According to [NCQA's 2025 guide](https://wpcdn.ncqa.org/www-prod/NCQA-Credentialing-eBook-2025.pdf), a plan has to do several reviews of an organization that it hires for this work, and can skip some of them if the organization is certified.

Building it requires a contract, a login and a parser for each source, and someone on call when one of them changes. The table shows what this involves for the sources in this prototype:

| Source | How software can reach it |
|---|---|
| NPI registry | Free public API |
| Federal exclusion list, from the Office of Inspector General | Free monthly file, plus an online Social Security number check that a person does |
| SAM.gov, the federal list of barred contractors | Free API with a key and a daily limit. The prototype does not check it yet |
| National Practitioner Data Bank | Paid query, for registered organizations only |
| Oklahoma medical board | Paid subscription |
| Oklahoma osteopathic board | This is a separate board, so it needs a separate arrangement |
| Training programs | Each program's own office |

## Why build the rest

A vendor reports facts, and the plan remains responsible for what it does with them. Under federal rules it "maintains ultimate responsibility" for work it delegates ([42 CFR 422.504(i)](https://www.ecfr.gov/current/title-42/section-422.504)).

The steps after the facts are received are particular to each plan:

- which issues its medical director may sign for, and which go to the committee
- how it treats a tribal clinic's license exemption
- what it tells a provider it declines
- what it can show an auditor two years later

This prototype builds that part.

A plan buys its claims system and its website or already has them, but the connection to them has to be built. That connection [sends them each decision](../architecture/feed.md) and detects when an update was not received.

## Keeping the choice open

Every result has the same structure, whether it came from a vendor, an API or a phone call. It records which source was checked, what it returned, when, and how ([SourceCheck](../../src/domain/types.ts)). A plan could start with a vendor for everything and later move the free sources in-house, or change vendors, without changing the rules or the screens.

## What to ask a vendor

1. Which checks are NCQA certified, and which are not?
2. Do we get the raw result with its date, or only "verified"?
3. What do you send when a source does not respond?
4. Do you check owners of facilities, or only the facility?
5. Can we export everything, in a form we can read without you, for ten years?
6. Where is the data kept, and who can see it?
7. Do you use AI anywhere, and can you show us its mistakes?

## When buying everything would be better

If the plan has a few dozen providers, a full credentialing product is the cheaper choice, and this prototype is most useful as a list of what to look for in one. Building becomes worthwhile when the plan's own rules, its tribal providers and its audit trail do not fit the product.

This page does not include vendor prices, because vendors only give a price on request, and we did not ask for any.
