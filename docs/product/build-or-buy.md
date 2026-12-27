# Build or buy

**We recommend buying the checks with boards and federal lists, and building the rest.** The rest is the provider's file, the way problems are handled, the decision and the log.

## Why buy the checks

Every plan in the country has to check licenses with state boards, so there are companies that do this for them. They are called credentials verification organizations (CVOs), and NCQA certifies them. According to [NCQA's 2025 guide](https://wpcdn.ncqa.org/www-prod/NCQA-Credentialing-eBook-2025.pdf), a plan has to do several reviews of a company that it hires for this work, and can skip some of them if the company is certified.

If the plan built this itself, it would need a contract, a login and its own program for each source. Someone would also have to fix that program whenever a source changes. This is what it takes for the sources in this prototype:

| Source | How software can reach it |
|---|---|
| NPI registry | Free public API |
| Federal exclusion list, from the Office of Inspector General | Free monthly file, plus an online Social Security number check that a person does |
| SAM.gov, the federal list of barred contractors | Free API with a key and a daily limit. The prototype doesn't check it yet |
| National Practitioner Data Bank | Paid query, for registered organizations only |
| Oklahoma medical board | Paid subscription |
| Oklahoma osteopathic board | This is a separate board, so it needs a separate arrangement |
| Training programs | Each program's own office |

## Why build the rest

A vendor tells the plan what a source says. The plan still has to decide what to do with that answer, and the plan stays responsible. Federal rules say that a plan "maintains ultimate responsibility" for work it gives to others ([42 CFR 422.504(i)](https://www.ecfr.gov/current/title-42/section-422.504)).

What happens after the checks is different at each plan:

- which issues its medical director can sign for, and which go to the committee
- how it treats a tribal clinic that doesn't need a state license
- what it tells a provider it declines
- what it can show an auditor two years later

This prototype shows that part.

The plan would keep its own claims system and website. Only the connection to them has to be built. It [sends them each decision](../architecture/feed.md) and shows when an update wasn't received.

## Changing vendors later

The app saves every result in the same form, whether it came from a vendor, an API or a phone call. It records which source was checked, what it returned, when, and how ([SourceCheck](../../src/domain/types.ts)). So a plan could start with one vendor for everything. Later it could change vendors, or check the free sources itself, without changing the rules or the screens.

## What to ask a vendor

1. Which checks are NCQA certified, and which aren't?
2. Do we get the raw result with its date, or only "verified"?
3. What do you send when a source doesn't respond?
4. Do you check owners of facilities, or only the facility?
5. Can we export everything, in a form we can read without you, for ten years?
6. Where is the data kept, and who can see it?
7. Do you use AI anywhere, and can you show us its mistakes?

## When buying everything would be better

For a plan with a few dozen providers, a full credentialing product is the cheaper choice. This prototype can then serve as a list of what to look for in one. Building makes sense when the product doesn't fit the plan's own rules, its tribal providers or what it has to show an auditor.

This page doesn't include vendor prices, because vendors only give a price on request, and we didn't ask for any.
