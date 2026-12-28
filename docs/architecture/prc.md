# PRC claims

The Indian Health Service and tribal health programs use Purchased/Referred Care (PRC) to pay for care at outside clinics and hospitals. A PRC program has its own claims system, separate from the health plan's. This page explains what our app can tell that system about a provider, and what's still needed to connect the two.

To try it, open the demo, choose **Directory and claims** in the top menu and then **Open PRC claims**.

## Two claims systems

| | The health plan's claims system | A PRC program's claims system |
|---|---|---|
| Which bills it pays | Care for the health plan's members | Care outside the tribe's own clinics that the PRC program has approved, usually with a referral |
| When it pays | Before PRC | Last, after Medicare, Medicaid and private insurance ([25 U.S.C. 1623(b)](https://www.law.cornell.edu/uscode/text/25/1623), [42 CFR 136.61](https://www.ecfr.gov/current/title-42/section-136.61)) |
| How much it pays | What the plan's contract with the provider says | At most the part that no one else has covered, within the limits of the federal rules ([42 CFR 136.203](https://www.ecfr.gov/current/title-42/section-136.203), and [136.30](https://www.ecfr.gov/current/title-42/section-136.30) for hospitals) |
| What it needs to know about a provider | Whether they're in the network, and since when | Whether they're on the federal exclusion list, and whether the health plan is holding their bills |

One visit can go through both. The health plan pays first and sends an explanation of benefits (EOB), which shows what's left. The PRC program needs that EOB before it can pay the rest.

## Why a PRC program needs these results

**An exclusion applies to PRC too.** When a provider is on the exclusion list, no federal health care program may pay for their care ([42 CFR 1001.1901(b)](https://www.ecfr.gov/current/title-42/section-1001.1901)). For the Office of Inspector General, that means [every program that provides health benefits with federal money](https://oig.hhs.gov/faqs/exclusions-faq/), apart from the insurance for federal employees. There are a few exceptions, such as some emergencies.

For example, an excluded cardiologist sends the health plan a bill for $480. The plan pays nothing because of the exclusion, so the EOB shows that the whole bill is unpaid. If the PRC program doesn't know about the exclusion, it could pay the bill, although federal money can't be used for it.

**A suspended license can stop the payment too.** If a state has suspended a provider's license, no federal health care program can pay that provider for the care of an Indian patient ([25 U.S.C. 1647a(b)(2)](https://www.law.cornell.edu/uscode/text/25/1647a)). The plan checks every month whether the licenses in its network are still in effect. The plan doesn't check the license of a doctor who has left, so the PRC program has to look it up.

**A hold delays the EOB.** If a state board suspends a doctor's license, the health plan holds the doctor's bills. The PRC program is then waiting for an EOB and can't see why the EOB hasn't arrived.

## What the PRC program sees

The page has four sample claims. The answer depends on the provider, the location and the day of the care. If more than one row of this table fits, the first one counts:

| What the health plan knows | What the PRC program sees |
|---|---|
| A coordinator has confirmed that the provider is on the exclusion list | **Do not pay**, for care from the first day on the list. That day can be years before anyone at the plan found out. The exclusion doesn't apply to care from before that day, but the PRC program still has to look up the license, so it sees **Check first** |
| The provider was on the exclusion list in the past, and the care was on or after their first day on it but before the plan approved them again | **Check first**, and ask the Inspector General for the day they were reinstated. The plan only knows the day of its own approval |
| The name is on the exclusion list, and no one has compared the Social Security number yet to see if it's the same person | **Wait**, because the check isn't finished. The PRC program doesn't see that a name matched, because most matches are someone else. If the provider is no longer in the network at that location, the plan may never finish the check, so the answer is **Check first** |
| The provider's bills are on hold for another reason | **Wait** for the EOB. The PRC program doesn't see the reason |
| There's no clear result from the exclusion list for the last 30 days | **Check first**, by looking the provider up on the exclusion list |
| The plan can't pay the provider because of the Medicare opt-out list or the Preclusion List | **Check first**. Those two lists are about Medicare, so the PRC program has to decide for itself |
| The provider isn't in the provider file described below | **Check first**, because the file doesn't show whether they're on the exclusion list |
| The provider has left the network, or the care was before the first day of the provider's current status | **Check first**, by looking up whether the provider's state license was in effect on the day of the care. The provider file doesn't say that, and it doesn't say why the provider left or why the status changed |
| None of these, so the provider was in the network on the day of the care | **Continue**, and check the referral, the EOB and the rate |

You can change two of the answers in the demo:

- **James Calloway:** open his file as Nora Pell and record that he's the person on the exclusion list. His claim changes from "Wait" to "Do not pay".
- **Lena Hartwell:** choose **Run now** on the Monthly monitoring page. The app finds that her license is suspended, and her claim changes from "Continue" to "Wait".

The app only gives this information. Someone at the PRC program decides about the payment.

## The provider file

A coordinator can download a file with one row for each location of every provider who is or was in the network. It also has a row for anyone else if someone at the plan has confirmed that they're on the exclusion list. The download is logged. The file has these columns:

| Column | What it contains |
|---|---|
| `npi`, `provider`, `location`, `city`, `state` | Who the row is about, and where they work |
| `plan_status`, `plan_status_since` | `in_network`, `on_hold`, `do_not_pay` or `out_of_network`, and the first day it applies |
| `exclusion_list` | `not_on_list`, `excluded`, `check_not_finished` or `no_recent_result` |
| `excluded_from`, `approved_again_on` | The first day on the exclusion list, and the day the plan approved them again. Both are empty if the provider was never on the list |
| `exclusion_list_checked_on` | The day of the last result from the exclusion list. A monthly check counts only if every source responded and nothing was found |
| `file_date` | The day the file was made |

The file doesn't give the reason for a hold. It also has nothing from the Data Bank, because a Data Bank report [can't be passed on](../reference/rules.md#records-privacy-and-vendors).

## What isn't built

**There's no connection to a real PRC claims system.** We read the public description of a claims product for PRC programs. It says that connections to a program's other systems are planned and tested with each customer, and it doesn't publish a file format. The columns above are therefore our own proposal, and nothing is sent anywhere.

These questions have to be answered before the two systems can be connected:

- How does the file get to the PRC program, and how often? A monthly file is too slow for a provider who was confirmed as excluded today.
- Does the PRC system know the location of the care? The health plan's status can differ between two locations of the same doctor.
- What happens to bills that were already paid, if an exclusion turns out to have started earlier?
- Does the tribe also use money that isn't federal? A lawyer would have to say whether an exclusion stops that payment too.
- Who at the PRC program may see the file, and what agreement does the plan need for that?

Referrals, eligibility, other insurance and rates belong to the PRC program, so this app doesn't handle them. The EOB comes from the health plan's claims system.

## The code

| Part | Code |
|---|---|
| What the PRC program sees, and the rows of the file | [domain/prc.ts](../../src/domain/prc.ts) |
| Times on the exclusion list, and names that no one has compared | [domain/feed.ts](../../src/domain/feed.ts) |
| Loading the providers, and who can download the file | [server/prc.ts](../../src/server/prc.ts) |
| The sample claims | [seed/prc-claims.ts](../../src/seed/prc-claims.ts) |
