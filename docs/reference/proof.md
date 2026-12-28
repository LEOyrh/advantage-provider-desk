# Rule safeguards

This page lists each rule, its source, how the app applies it, and how we test that it still works.

The last column names the safeguards that were removed to test the rule. `npm run break` removes each one in a copy of the code, one at a time, and at least one test has to fail each time. You can run it yourself and get the same result. [Testing](../engineering/testing.md#testing-the-safeguards) explains how it works.

> Software cannot make a plan compliant, because that takes policies, contracts and trained people. This page covers the part that software can enforce, and lists [what it does not do yet](#not-done-yet) and [what stays with the plan](#what-stays-with-the-plan). This page is not legal advice.

## Who may join the network

| Rule | Source | What the app does | Safeguards removed to test it |
|---|---|---|---|
| The board that issued the license confirms it | 42 CFR 422.204(b)(2) | The applicant's copy does not count as the check. A result of "No record" is an issue, and the item does not pass. The one exception is a facility with [a letter instead of its license](rules.md#tribal-health-programs) | `pass a license when the source has no record`, `ignore a different number at the source` |
| The license is in effect on the day of the decision | CMS manual, ch. 6, §60.3 | If the board's record shows that it is not in effect, or its end date has passed, the file cannot be approved, whatever anyone writes. The board's result may be up to 120 days old | `let Inactive pass as active`, `pass a license that ran out`, `approve a license that is not in effect` |
| No one on the federal exclusion list is approved | 42 CFR 422.204(b)(4) | A confirmed match prevents approval, in the app and in the database | `approve someone confirmed to be on an exclusion list`, `approve someone confirmed on an exclusion list, in the database` |
| A name match alone does not confirm or clear anyone | OIG guidance | Only a recorded identity check resolves it | `settle a name match without an identity check`, `wave a name match through as explained` |
| A facility is licensed | 42 CFR 422.204(b)(1) | The file of a facility without a license stays open, unless [a letter can take its place](rules.md#tribal-health-programs) | `let a facility in without a license` |
| A facility meets a recognized standard | 42 CFR 422.204(b)(1) | It is accredited, or was inspected in the last 36 months. We chose the 36-month limit | `accept a survey of any age` |
| A facility's owners are also checked | Practice, after OIG data brief A-02-24-01013 | Every owner on the form is checked, even one missing from the profile | `check only the first owner`, `ignore owners who differ from the profile` |
| Checks are recent when the decision is made | CMS manual §60.3, NCQA | Most checks have an expiry date, and are repeated after it. Insurance [does not have one yet](#not-done-yet) | `accept checks of any age` |
| A tribal program's license exemption applies to the job | 25 U.S.C. 1621t | It applies only where the program employs the person, and the committee decides | `stretch the tribal exemption to people it does not employ`, `keep the tribal exemption from the committee` |
| A facility operated by the Indian Health Service, a tribe or tribal organization, or an urban Indian organization can meet the license requirement without a state license | 25 U.S.C. 1647a(a)(2). How it applies to a plan is [a question for counsel](rules.md#tribal-health-programs) | The plan can accept a letter instead of the license. A coordinator reviews it, and the committee decides. Everyone else has to send the license | `take a letter instead of a license from any other facility`, `take a letter instead of a license without a review`, `take a letter that does not say that the facility meets the standards`, `keep the letter instead of a license from the committee` |
| This does not apply to a facility whose license was suspended or revoked | 25 U.S.C. 1647a(b)(1) | The app also checks the license with the state, when the facility applies and in each monthly run. A suspended or revoked license prevents approval until the state shows it as active again, even if the state later has no record or one that says it expired | `accept a letter instead of a license that was suspended`, `forget a revoked license once the state has no record any more`, `forget a revoked license once the state says that it expired`, `forget a revoked license because of what the state said in between`, `pay a facility with a letter while its license is suspended` |
| Federal tort coverage can take the place of a facility's policy only where federal law covers its operator | 25 U.S.C. 5321(d) and 1660i, CMS Model QHP Addendum, section 7 | The letter is accepted from the Indian Health Service, a tribe or a tribal organization. An urban Indian organization sends its policy, although the law covers it too. Accepting its letter is [not done yet](#not-done-yet) | `take a tort letter for a policy from a facility the law does not name`, `give an urban Indian organization the coverage of a tribe` |

## Hospitals and medical groups

[Hospitals and medical groups](../product/organizations.md) explains how this works.

| Rule | Source | What the app does | Safeguards removed to test it |
|---|---|---|---|
| Each doctor in a group is reviewed | CMS manual §60.3 | Being on the list does not allow anyone to see members. A physician cannot be listed as someone who needs no review, however the title is written | `take a physician for somebody who needs no review`, `take any title for someone who is supervised`, `let a physician we know come in as supervised staff`, `list a physician as supervised, in the database`, `look at only one of two jobs` |
| Hospital staff are reviewed if members can choose them | CMS manual §60.3 | The list has to show who is in the directory | `let hospital staff who are in the directory go without a review`, `guess whether hospital staff are in the directory` |
| No contract with an organization that employs an excluded person | 42 CFR 422.752(a)(8) | New staff are checked in the same step, and everyone is checked each month. The organization cannot be approved while that person works there, even if the match was found on a doctor's own file | `wait for the monthly check to look at new staff`, `forget the people on a roster in the monthly check`, `approve a place while an excluded person still works at one of its clinics`, `say nothing to a place when someone who works there is confirmed as excluded`, `approve a hospital while a doctor works there who is excluded on their own file` |
| No one sees members before the exclusion list has responded | Practice | A person without a review waits for a clear result for the name on the roster | `let someone see members before the exclusion list has answered`, `take an answer about another name`, `forget to ask again about someone new when the list was down` |
| A license is valid in its own state | 42 CFR 422.204(b)(2) | A new workplace in another state needs its own review first | `let a license reach a place in another state` |
| An excluded person who comes back is detected | 42 CFR 422.752(a)(8) | A confirmed match is always raised again. A comparison made before the match was confirmed no longer counts | `go by what somebody said about a name before it was confirmed`, `forget a confirmation about an owner` |
| A typing mistake does not remove anyone from a list | Practice | One row that cannot be read stops the whole list, and unusual changes need a confirmation | `take over the rows that can be read and forget the others`, `say nothing when most of a roster would be gone`, `say nothing when a number had another name on any roster`, `say nothing when someone has two numbers`, `update a roster without anyone looking at the notes` |
| You can see what each roster contained, and until when | 42 CFR 422.504(d) | A roster entry can be ended. It cannot be edited or removed | `rewrite a line of a roster`, `remove a line of a roster` |

## The directory and claims

[Directory and claims](../architecture/feed.md) explains how this works.

| Rule | Source | What the app does | Safeguards removed to test it |
|---|---|---|---|
| The directory is updated within 30 days | 42 CFR 422.111(m)(3) | It changes in the same step as the decision, the roster or the finding | `decide about someone in the network and tell nobody`, `change a roster and not tell the directory`, `say nothing when somebody works at a place no more` |
| No one on the exclusion list or the preclusion list is paid | 42 CFR 422.224 | The claims system is updated to "do not pay" as soon as a person confirms the match, on the provider's own file or on the file of an organization. Staff without a file of their own have no entry in the claims system. If it lists one of them anyway, the comparison finds it | `go on paying someone confirmed on the exclusion list`, `go on paying someone who was confirmed on the file of a hospital`, `pay an excluded provider again once they leave a place`, `say that somebody whom nobody may pay is only out of the network` |
| Payment stays stopped until a later review | 42 CFR 422.224 | When a check is too old to support a decision, the problem it found still counts. Only an approval from a later day ends the stop, and payment starts on that day | `forget a stop once the proof is too old`, `pay someone again because of an approval from the same day`, `never pay someone again whom the committee approved after the match`, `pay for the years on the exclusion list once somebody is off it` |
| Questions that need a person are resolved by a person | Practice | A name on a list, an action of a board and a report in the Data Bank stay on the file until someone has resolved them, even if a later result leaves them out | `forget a name or an action once the source leaves it out`, `overlook a new report in the Data Bank`, `forget a suspension that two people saw`, `let an answer that does not say end a hold nobody has looked at`, `show only the last thing that was ever wrong with a license` |
| A provider who is removed from the list can come back | 42 CFR 1001.3002 | A file opens for them, and the list can be checked again. Another person with the same name who stays on the list does not prevent approval | `leave a doctor who was confirmed at a clinic without a file that somebody can decide`, `leave nobody a way to ask the list again`, `rule somebody out for good because a namesake stays on the list`, `hold it against a nurse for good, in the database`, `let an old answer undo that somebody was let back in` |
| Someone confirmed as excluded at one location is not approved on their own file | 42 CFR 422.224 | The app and the database require a clear result from a later day first, and then the committee has to decide | `approve somebody who was confirmed at a place where they work`, `approve somebody who was confirmed at a place where they work, in the database`, `take any answer of the list for a clear one, in the database`, `go by what somebody compared before it was confirmed, in the database` |
| An exclusion applies from its own date | 42 CFR 1001.1901(b) | The start date comes from the list, and the day we found the match is not used. With two lists, the earlier date applies | `pay an excluded provider up to the day somebody noticed`, `pay from the later of two lists`, `go by the day of somebody else with the same name` |
| A tribal PRC program is told whom federal money cannot pay | 42 CFR 1001.1901(b), 25 U.S.C. 1647a(b)(2) | [PRC claims](../architecture/prc.md) shows a provider as excluded from the first day on the list. A name that nobody has compared, or a result that is more than 30 days old, does not count as a clear result, and lists that are only about Medicare are kept apart. For a day when the provider was not in the network, the program is asked to look up the license | `tell a PRC program that an excluded provider can be paid`, `let a PRC program pay for the first day on the exclusion list`, `take an old look at the exclusion list for a new one`, `take a monthly run that found something for a clear answer`, `tell a PRC program that somebody is excluded because of a list about Medicare`, `let a PRC program pay a doctor who left the network with a suspended license` |
| Members do not find someone for long who may be excluded | Practice | A doctor whose name is on the exclusion list leaves the directory if nobody has compared the Social Security number by the next day. If the birth date or the NPI number is the same too, the doctor leaves it at once | `leave a doctor in the directory whose name nobody compares`, `leave a doctor in the directory who has the birth date of the person on the list`, `overlook that the list has the NPI number of the doctor` |
| Members find only providers who can see them | 42 CFR 422.111(b)(3), 422.120 | A suspended license removes a doctor from the directory before anyone has decided, at every location that needs that license. No one is listed at a location that is not in the network, or before their start date | `leave a doctor with a suspended license in the directory`, `leave a doctor alone at a hospital that needs the license which was suspended`, `let an organization outside the network have somebody there for the plan`, `count a line that starts next month`, `send members to someone whose license does not reach the place` |
| A provider is not paid for the time after an organization reported that they had left | Practice | The dates are kept for each organization. If a later list shows them again with an old start date, the day the plan was notified is used | `pay for the time in which a list said that they had left, because a later one gives an old day`, `forget the day we heard that somebody works there`, `pay for the days between two organizations`, `say that an organization the plan took back had been there all the time` |
| Care without a license is not paid by mistake | Practice | After a suspension, payment restarts with the decision. After a gap, it restarts on the day we saw the renewal. One person's manual check alone changes nothing | `give a license back as soon as the board does`, `pay for the time without a license`, `count a look from its own day when the second one came later` |
| Each provider has the date of the last change that members can see | [CMS guide](https://www.cms.gov/files/zip/mpf-ma-provider-directory-technical-guide-09042026-final-zip.zip) | A change that was sent only to the claims system does not count | `date a provider by something that members cannot see`, `date a provider by a correction that only claims heard` |
| Anyone can read the directory, and it contains no private information | 42 CFR 422.120 | There is no sign-in. It does not include the reason for a hold or a date of birth. The workspace of a real person has no directory | `publish providers whom members must not find`, `publish the desk of a real person` |
| Medicare's checks find no errors | [CMS testing memo](https://www.cms.gov/files/document/ma-provider-directory-testing-memo-05082026-final-pdf.pdf) | The page runs the same checks first, with the same codes | `overlook that a provider is missing whether they take new patients`, `say yes when nobody has said whether they take new patients` |
| A change that the claims system did not receive is not lost | Practice | It is saved until there is a receipt, and in the demo it is sent again with the next change or **Send again**. After three attempts a person is notified | `never send again what got no answer`, `tell nobody that claims does not answer`, `tell nobody that claims refused something` |
| Two messages in the wrong order do no harm | Practice | Each has a number, and the higher one is used | `let an old message that comes late undo a new one`, `take the same message twice` |
| No one continues to be paid by mistake | Practice | Everything in the claims system, including names, is compared with what it should contain. After a correction it is compared again | `overlook a line that only claims has`, `overlook that claims has another first day`, `overlook that claims has another name for the provider`, `say that claims has it right without looking` |
| No one leaves the network without the claims system being updated | Practice | The database refuses the change while the claims system still lists them | `let someone go while claims still pays them` |
| No one is added to the network by a message alone | Practice | The database requires a matching network membership, and numbers the changes itself | `put someone in the network by a message alone`, `let somebody choose the number of a change` |

## The application

[Applying](../product/applying.md) explains how this works.

| Rule | Source | What the app does | Safeguards removed to test it |
|---|---|---|---|
| The applicant states whether they had discipline, lost privileges, a felony, or have a limit on the work | CMS manual §60.3 | The form cannot be signed with a question open. A yes goes to the committee with what the person wrote, without waiting for a board, and staff cannot resolve it as explained | `sign with a question still open`, `overlook a felony the applicant reports`, `wait for a board before the committee hears of discipline`, `explain a felony away` |
| Every gap in work history of more than six months is explained | NCQA CR 3 | The applicant is asked immediately, and each gap is a separate issue on the file | `skip the question about a gap`, `see only the first gap in the work history`, `keep a reason that was given for another gap` |
| A form is correct before it is sent | Practice | Each box is checked in the browser and again on the server, with the same rules | `send a part with something wrong in it`, `check a job in the browser by other rules`, `lose something typed wrong without a word` |
| Only the applicant signs | 12A O.S. 15-109, NCQA CR 3 | They sign in their own account, and enter their name and their password again | `sign without the password`, `sign with somebody else's name` |
| They agree to sign electronically | 12A O.S. 15-105(b) | They tick a box themselves, and the wording is saved | `sign without agreeing to sign on screen` |
| They sign the answers they were shown | Practice | A change in another tab stops the signature | `sign answers that changed after they were shown` |
| The signed application does not change | NCQA CR 8 | The database refuses changes, and the receipt compares the hash | `change an application after it was signed`, `call a changed application intact` |
| They can keep a copy | 12A O.S. 15-108(c) | They can download the form with the time and the hash | `leave the form out of the copy` |
| The application is private to the applicant | Practice | Only their account opens it | `show one account what another has signed`, `open somebody's own desk to anyone with its number` |
| No sample data is created about a real person | Practice | Real numbers are checked only in the real registry, and no sample documents are created for them | `make something up about a real person`, `make a paper up about somebody who can be real` |
| A yes-or-no answer about an organization is as serious as one about a person | CMS-855A section 3 | It goes to the committee with what was written | `overlook an organization that was barred` |
| Every check is repeated when someone applies again | 42 CFR 422.204(b)(2)(i) | A new file opens without the reviews of the old one. A copy of an old result does not count as a check | `take an answer from an earlier file for one from today`, `follow a file that is still open, in the database` |
| Earlier problems stay visible | Practice | A suspension, an action or a name that no one has compared is on the new file from the start, even if it comes from two or three files back | `leave a suspension behind when somebody applies again`, `leave a name behind that nobody has compared`, `look for what was wrong on the last file only` |
| A yes that becomes a no is detected | Practice | The committee reads both answers, and only the committee can resolve it | `forget a yes from a form that ended with a no`, `forget a yes from the first signature on a review`, `show only the last form to whoever applies again` |
| A report from the Data Bank is used for one review | 45 CFR 60.20 | It stays on its file, and the Data Bank is checked again. The database enforces this too | `take an answer of the Data Bank along to another review`, `take a report of the Data Bank along to another review, in the database` |
| Someone who applies again answers and signs again | NCQA CR 3 | They answer every question again, and sign with their name and password | `keep the old answers when somebody applies again`, `apply again without being asked for the password` |
| Leaving an excluded owner off the form does not remove them | Practice | They are checked until a person has seen proof of this sale. The database enforces this too | `take the word of an owner for a sale`, `take the proof of one sale for the sale of somebody else`, `take the proof of a first sale for the second, in the database`, `take an owner for gone on the word of the applicant, in the database` |

## Recruiting

[Recruiting](../product/recruiting.md) explains how this works.

| Rule | Source | What the app does | Safeguards removed to test it |
|---|---|---|---|
| Recruiters do not take part in the decision | Practice | The role cannot open files, and every command refuses it | `show the files to whoever recruits`, `let a coordinator invite` |
| Private answers stay private | Practice | Recruiters see which part comes next, but not which yes-or-no question. The list looks the same after a yes as after a no | `say which question someone stopped at`, `make room for the name of a question`, `step back on the list after a yes`, `keep the time of each answer` |
| The provider is notified of a decline by the plan, with reasons | 42 CFR 422.205(a), 36 O.S. 4405.1 | The recruiter sees "decided", for an approval and a decline alike | `tell whoever recruited them about a decline` |
| An invitation is for one person | Practice | It belongs to the first person who starts, and a stranger who opens the link later sees no name. If the wrong person started, creating a new link releases it | `let two people use one invitation`, `show a stranger who was invited`, `leave the invitation with whoever had the first link` |
| It does not overwrite what a provider wrote | Practice | Only empty answers are filled in | `replace what someone typed with the invitation`, `let the registry replace what someone typed` |

## Failures and missed information

| Rule | Source | What the app does | Safeguards removed to test it |
|---|---|---|---|
| A failed check does not count as passed | Practice | If a source is unavailable, the item stays open | `let a source that is down pass` |
| Discipline is found even when the applicant leaves it out | 42 CFR 422.204(b)(2) | The board's result and the application are compared, both ways | `overlook discipline the application left out`, `overlook discipline only the applicant reports` |
| Every issue is resolved | Practice | Each one is resolved separately, by name, with a reason | `raise only the first problem on a line`, `finish a line when one of its problems is settled` |
| Providers are monitored between reviews | NCQA CR 5 | Monthly monitoring opens a file when something changed | `flag nothing in the monthly check`, `keep a monthly finding from the committee` |
| Recredentialing happens at least every three years | 42 CFR 422.204(b)(2)(ii) | Monthly monitoring opens it six months before the due date, and a monthly finding does not move that date later | `never open a full review`, `let a monthly finding push the full review back` |
| It comes with updated information and a new signature | CMS manual §60.3 | The provider reads the information the plan has, answers the questions again and signs | `take the last signature for the new review`, `take a full review with an answer missing` |
| A problem with a provider the plan pays does not wait for their documents | Practice | During recredentialing, a source's result counts before the provider has sent anything | `hide what a source says about somebody in the network behind a missing paper` |
| Providers do not lose their place because the plan was slow | Practice | A review can be ended only if something was requested in time and not sent. The database enforces this too. If a signature gets too old while the plan works, it is requested once more, with at least two weeks to provide it. A request about one thing does not count when another is missing, and a request that was already resolved cannot be used against them later | `call a review unfinished before the day to send something has passed`, `hold a question about one thing against somebody when another thing is missing`, `count a question about a name for the paper next to it as well`, `let the database end a review for something they were not asked for`, `forget that a request was over`, `let the database end a review for a request that was over already`, `let the database end a review before its day`, `let a review end because the plan took too long to use the signature` |

## Notifications

[Notifications](../architecture/notifications.md) explains how this works.

| Rule | Source | What the app does | Safeguards removed to test it |
|---|---|---|---|
| The people who need to act are notified | Practice | The notice and the change are saved together, or neither is saved | `lose a notice and carry on`, `leave an answer from the applicant unnoticed`, `tell nobody when a file is finished for the second time` |
| A monthly finding reaches a person | NCQA CR 5 | Compliance, the medical directors and the coordinator are notified the same day | `keep a monthly finding from compliance` |
| Emails contain no private details | Practice | They state only that something is new or needed | `say in an email what it is about` |
| A decline comes from the plan, with reasons | 42 CFR 422.205(a), 36 O.S. 4405.1 | The applicant's notice states that there is a decision, but not what it is | `tell the applicant how it was decided before the plan does` |
| An email is not lost, and a second attempt does not send a second copy | Practice | It is sent again under one key. After 20 hours a person is asked to call | `take a failed email for one that was sent`, `use a new key for every try`, `give up on an email without telling anyone` |
| The record of who was notified cannot be changed later | NCQA CR 8 | The text of a notice, and the time it was opened, cannot be changed | `change what someone was told`, `change when someone opened it` |

## Who decides

| Rule | Source | What the app does | Safeguards removed to test it |
|---|---|---|---|
| A person reviews every result in a file | NCQA FAQ, 2023 | A file with an unreviewed result cannot be approved | `skip the human review`, `review evidence nobody looked at` |
| One person's report does not count as a check | Practice. It is called the four-eyes principle | A second person repeats a manual check without knowing what the first one found | `count a check by hand that nobody repeated`, `let one person do both checks by hand`, `show the second person what the first one saw`, `tell the second person how the first one checked`, `pass two checks by hand that differ`, `take one check by hand for two, in the database` |
| A source's result cannot be overwritten | Practice | It stays valid until it is too old, even if the source does not respond the next time. After that, the committee sees the earlier result | `forget what a source said when it does not answer the next time`, `say nothing when the source had said something else before` |
| A decision waits for open questions | Practice | The item and the decision wait for the colleague who was asked | `go on while a colleague still has a question`, `resolve an issue while a colleague still has a question about it`, `decide while a colleague still has a question, in the database`, `keep a late question between two people` |
| Only a clean file may skip the committee | NCQA CR 2 | The medical director signs clean files. The database refuses the rest, and also a clean file if the committee chair has already signed a decision to decline that provider | `let the medical director sign a committee file`, `let the medical director sign a file that is not clean, in the database`, `let a medical director undo the committee's vote alone`, `let a medical director undo the committee's vote alone, in the database` |
| People do not approve or decline a provider if they worked on the file | Practice | This is refused in the app and in the database | `let people decide files they worked on`, `take a signature from someone who worked on the file`, `let someone decide after they answered a question`, `keep the chair away from a hospital because they decided about one of its doctors` |
| A committee votes on every file that is not clean | NCQA CR 2 | Its chair records at least three votes, and the result has to match the decision. We chose the minimum of three | `accept a committee of one`, `accept a vote that went the other way` |
| A decline has a written reason | 42 CFR 422.205(a), 36 O.S. 4405.1 | A decline without a reason is refused. The notice is due in 10 days | `decline without a written reason` |
| A decline is not based on board certification alone | 36 O.S. 4405.1 | This is refused | `decline on board certification alone` |
| A second person checks each decline for discrimination | Practice. 42 CFR 422.205(a) forbids discrimination by type of license, but it does not ask for a second person | It has to be a medical director or chair who did not work on the file. A decline is final only when this person has confirmed it under their own name, for the evidence the chair signed | `take a second reviewer from any role`, `accept the signer as their own second reviewer`, `let another medical director confirm a decline`, `confirm a decline after its evidence has changed`, `confirm a decline after a check has expired`, `take a decline that nobody has confirmed, in the database`, `take a decline for other evidence than what was confirmed, in the database` |

## The audit record

| Rule | Source | What the app does | Safeguards removed to test it |
|---|---|---|---|
| Every change records who, what and when | NCQA CR 8 | Each change writes an entry in the log, or it fails. Resolving an issue and deciding also need a reason | `make a change without a line in the log`, `take a check by hand without a name` |
| Dates and names in the log are correct | NCQA CR 8 | The server writes the time and the name, and the log cannot be edited. A name is only as reliable as the sign-in behind it, and [staff do not have a sign-in yet](#not-done-yet) | `write somebody else's name in the log`, `allow evidence to be edited` |
| Access and refusals are recorded | Good practice. For health data also 45 CFR 164.312(b) | A log entry is written before a file opens, and also for each refusal. Only compliance reads these entries | `show a file without writing down who saw it`, `turn someone away without a line in the log`, `send someone away from a page without a line`, `act as someone else without a line in the log`, `show everyone who looked at what`, `change who looked` |
| Evidence does not change | NCQA CR 8 | The database refuses edits and deletes | `allow evidence to be edited`, `add evidence to a decided file` |
| You can see what was known when the decision was made | 42 CFR 422.504(d) | The evidence is saved with the decision and compared each time the file opens | `take a decision with no evidence in it`, `overlook a review changed after the signature` |

## Personal data

| Rule | Source | What the app does | Safeguards removed to test it |
|---|---|---|---|
| A Data Bank report is used only for the review it was requested for | 45 CFR 60.20 | A coordinator can request it and open it only if the file is assigned to them. Compliance can see that there is a report, but not its content. The applicant sees neither. Opening it is logged | `open a Data Bank result to compliance`, `open a Data Bank result to a coordinator who has nothing to do with the file`, `let a coordinator request the Data Bank result of a file that is not theirs`, `ask the applicant about a Data Bank result` |
| Its content is not copied elsewhere | 45 CFR 60.20 | The content is not copied into findings or decisions | `put Data Bank content in a finding`, `copy Data Bank answers into the decision`, `put a question about a Data Bank result in the log`, `show compliance a question about a Data Bank result`, `put why a Data Bank finding was settled in the log`, `copy why a Data Bank finding was settled into the decision` |
| Social Security numbers are not stored | Practice. A leak means notices under 24 O.S. 162-166 | There is no field for one, and typing one is refused | `take a Social Security number on the application`, `store a Social Security number in groups of another size`, `take a Social Security number as somebody's name` |
| An applicant sees only their own file | Practice | This is checked by the page and by every command | `let an applicant into someone else's file` |
| People can do only what their role allows | NCQA CR 8 | Each command has a list of roles | `let any role run any command on a file`, `let any role run any command on a desk` |

## AI

| Rule | Source | What the app does | Safeguards removed to test it |
|---|---|---|---|
| AI does not make decisions | Our choice. We found no rule about AI in credentialing. NCQA points to the NIST AI framework | It can only return a value and the line it copied. There is no field for anything else | `use a reading whose words are not on the page` |
| Values that the AI invents are detected | Our choice, guided by the same framework | The line that the AI copied has to be in the document and show exactly that value | `accept a quote that is not in the document`, `accept a date the quote does not show`, `take a no that answers the next question` |
| Two AIs that agree do not count as verification | Our choice. [Both misread the same number](../architecture/reading.md#test-results-for-the-two-ai-models) | On a scan, only text recognition can confirm a value without a person | `let two AIs that agree settle a value on a scan`, `take two AIs that agree on a scan for proof`, `file a scan that still has something open` |
| A name or number has to be complete and in its expected position | Our choice | On a scan it counts only directly next to words we know, with nothing cut off | `take the insurer on a scan for the insured`, `take half a name off a scan`, `take half a number off a scan` |
| A page is not filed before a person has seen it | Our choice | If anything on it changed since, they are shown it again | `file a scan that changed while someone was looking` |
| The second reading is independent | Our choice | It uses another company's model, and covers only the open questions | `ask the second reader of a scan about everything` |
| One person cannot teach the AI alone | Our choice | A second person approves each note, and the database checks that too | `let someone approve their own note to the AI`, `let the database take it when someone approves their own note` |
| A note to the AI does not contain an answer | Our choice | The app refuses a note with any part of a value from the page | `take a note to the AI that gives away the answer` |
| The second reading does not use the notes | Our choice | Only the first AI receives notes | `give the second reader the notes too` |
| A recorded answer is not presented as a live one | Our choice | The page and the log both show which it was | `pass a recorded answer about a scan off as live`, `leave out on the page that an answer about a scan is an earlier one` |
| A page is not sent to a company that keeps it | Practice. With health data, 45 CFR 164.502(e) asks for a contract first | The gateway may use only hosts that agreed not to keep it | `let a company that keeps the page read a scan` |
| A person can take over from the AI | Our choice, guided by the same framework | They type the value and the line that shows it, and the same checks run. They cannot change what an applicant typed | `take a person's reading without a quote`, `let the plan change an answer the applicant typed` |

## Accounts

Accounts are built to [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html), which binds federal agencies and is good practice for everyone else.

| Rule | What the app does | Safeguards removed to test it |
|---|---|---|
| Password guessing is limited | Ten wrong attempts in 15 minutes, or a hundred in a row | `let someone guess one password forever`, `let slow guessing go on for good` |
| Leaked passwords are refused | Passwords are checked against a public list, without sending the password | `take a leaked password` |
| Inactive users are signed out | After 30 minutes, and after 24 hours at most | `stay signed in when nobody is there` |
| A stranger cannot find out whether an account exists | The response is the same in both cases | `say that an email was free` |
| The owner is notified about a new password | An email is sent every time | `change a password without telling the owner` |

## Not done yet

| Rule | Source | What is missing |
|---|---|---|
| Staff sign in, with a second step | NIST, and any security review | Applicants have accounts. Staff are still a menu in the demo |
| An applicant signs again when an answer changes, or when the signature gets too old | NCQA CR 3 | They can do this once a file is decided. While it is open, a signed form cannot be changed, and an old signature delays the file |
| Current hospital privileges are recorded | CMS manual §60.3 | The app does not ask for them. A list from the applicant would be enough |
| A letter with the reason after a decline, and an appeal | 42 CFR 422.202 and 422.205 | The file shows when the letter is due. The app does not write or send it |
| The committee's members and its minutes are recorded | NCQA CR 2 | Its chair records the count of votes, without names |
| 60 days of written notice before a plan ends a contract without cause | CMS manual §60.4 | The app shows its own notice, and sends no letter |
| No information is older than six months at the decision | CMS manual §60.3 | This is true for anything a source confirms again. Insurance has an end date, but the check itself does not expire |
| Contracted doctors are consulted about the criteria for credentialing | 42 CFR 422.204(b)(2)(iii) | Nothing in the app. The plan needs a process for it |
| A provider with a contract who is added to the Preclusion List is paid until 60 days after the plan has notified their members | 42 CFR 422.222(a)(1)(ii) | The app stops payment from the first day on the list |
| The member and the provider get a written notice when a payment is refused because of the exclusion list or the Preclusion List | 42 CFR 422.224(b) | The app tells the claims system. It does not write to the member or the provider |
| An urban Indian organization can send a letter about federal tort coverage instead of its policy | 25 U.S.C. 1660i | The app still asks for the policy |
| Every profession a plan contracts with | 42 CFR 422.204 | Doctors and nurse practitioners only |
| Applicants can see what was submitted and correct it | NCQA CR 1 | They see what they signed, their status and what is missing. They cannot dispute a source's result yet |
| Records are kept 10 years, counted from the end of the contract | 42 CFR 422.504(d) and (e) | Nothing is deleted from a file, but there is no schedule, legal hold or export |
| A yearly audit of changes, from a random sample | NCQA CR 8 | The log has the necessary data. The app does not draw the sample |
| Members are notified when their doctor leaves | 42 CFR 422.111(e) | The app has no member data. It shows who left, and when |
| Someone signs once a year that the directory is correct | 42 CFR 422.111(m)(4) | The app does not ask for this |
| Each entry in the directory is verified every 90 days, from plan year 2028 | 42 U.S.C. 1395w-22(c)(3) | The app does not ask the provider yet. The address and the answers have no date of their own |
| The directory in FHIR | CMS guide | Plain JSON, which Medicare accepts for plan year 2027 |
| Emails about an account explain how to reach a person | NIST SP 800-63B-4, section 4.6 | They come from an address that is not monitored |
| The operator is alerted when something looks wrong | Good practice | [Designed](../version-2/design.md#logging-and-alerts) |
| Real results from boards and federal lists | 42 CFR 422.204 | [Simulated](../../src/sources/index.ts), behind one function |

## What stays with the plan

- **Policies and training.** NCQA asks for a written policy, named roles and yearly training. Software can only enforce what the policy requires.
- **Contracts.** The plan needs one with every company that holds the data, and one with any verification vendor. The plan [keeps the responsibility](https://www.ecfr.gov/current/title-42/section-422.504) either way.
- **Questions for counsel.** These are whether Oklahoma's deadlines and insurance laws apply to the plan, whether committee records are privileged, and what a data breach would require. See [the list](../version-2/design.md#questions-for-the-plan).
- **The decision.** The app is designed so that people at the plan make every decision.
