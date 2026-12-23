# Proof for each rule

For each rule: where it comes from, what the app does about it, and how we know that still works.

The last column names what was broken on purpose. `npm run break` removes each of those safeguards in a copy, one at a time, and at least one test has to fail. Run it and you get the same answer. [How it works](../engineering/testing.md#breaking-things-on-purpose).

> Software cannot make a plan compliant. Policies, contracts and trained people do that. This page covers the part software can hold, and lists [what it does not do yet](#not-done-yet) and [what stays with the plan](#what-stays-with-the-plan). Nothing here is legal advice.

## Who may join the network

| Rule | Source | What the app does | Broken to prove it |
|---|---|---|---|
| The license is confirmed by the board that issued it | 42 CFR 422.204(b)(2) | The applicant's copy never counts as the check. "No record" is a problem, not a pass | `pass a license when the source has no record`, `ignore a different number at the source` |
| The license is in effect on the day of the decision | CMS manual, ch. 6, §60.3 | If the board says it is not, or its end date has passed, the file cannot be approved, whatever anyone writes. The board's answer may be up to 120 days old | `let Inactive pass as active`, `pass a license that ran out`, `approve a license that is not in effect` |
| Nobody on the federal exclusion list is approved | 42 CFR 422.204(b)(4) | A confirmed match rules the file out, in the app and in the database | `approve someone confirmed to be on an exclusion list`, `approve someone confirmed on an exclusion list, in the database` |
| A name match is not enough, either way | OIG guidance | Only a recorded identity check settles it | `settle a name match without an identity check`, `wave a name match through as explained` |
| A facility is licensed | 42 CFR 422.204(b)(1) | A facility without a license stays open | `let a facility in without a license` |
| A facility meets a recognized standard | 42 CFR 422.204(b)(1) | It is accredited, or was inspected in the last 36 months. The 36 is our number | `accept a survey of any age` |
| A facility's owners are checked too | Practice, after OIG data brief A-02-24-01013 | Every owner on the form, even one missing from the profile | `check only the first owner`, `ignore owners who differ from the profile` |
| Checks are recent when the decision is made | CMS manual §60.3, NCQA | Most checks have a last day. After that they are done again. Insurance [does not yet](#not-done-yet) | `accept checks of any age` |
| A tribal program's license exemption belongs to the job | 25 U.S.C. 1621t | It applies only where the program employs the person, and the committee decides | `stretch the tribal exemption to people it does not employ`, `keep the tribal exemption from the committee` |

## Hospitals and medical groups

[How it works](../product/organizations.md).

| Rule | Source | What the app does | Broken to prove it |
|---|---|---|---|
| Each doctor in a group is reviewed | CMS manual §60.3 | Being on the list lets nobody see members. A physician cannot be listed as someone who needs no review, whichever way the title is written | `take a physician for somebody who needs no review`, `take any title for someone who is supervised`, `let a physician we know come in as supervised staff`, `list a physician as supervised, in the database`, `look at only one of two jobs` |
| Hospital staff are reviewed if members can choose them | CMS manual §60.3 | The list has to say who is in the directory | `let hospital staff who are in the directory go without a review`, `guess whether hospital staff are in the directory` |
| No contract with a place that employs an excluded person | 42 CFR 422.752(a)(8) | New staff are looked up in the same step, and everyone each month. The place cannot be approved while that person works there, also when it was found on a doctor's own file | `wait for the monthly check to look at new staff`, `forget the people on a roster in the monthly check`, `approve a place while an excluded person still works at one of its clinics`, `say nothing to a place when someone who works there is confirmed as excluded`, `approve a hospital while a doctor works there who is excluded on their own file` |
| Nobody sees members before the exclusion list has answered | Practice | A person without a review waits for a clean answer about the name on the roster | `let someone see members before the exclusion list has answered`, `take an answer about another name`, `forget to ask again about someone new when the list was down` |
| A license counts in its own state | 42 CFR 422.204(b)(2) | A new workplace in another state needs its own review first | `let a license reach a place in another state` |
| An excluded person who comes back is noticed | 42 CFR 422.752(a)(8) | A confirmed match is never taken as known. What somebody had compared before it does not count any more | `go by what somebody said about a name before it was confirmed`, `forget a confirmation about an owner` |
| A typing mistake takes nobody off a list | Practice | One row that cannot be read stops the whole list, and what looks odd needs a yes | `take over the rows that can be read and forget the others`, `say nothing when most of a roster would be gone`, `say nothing when a number had another name on any roster`, `say nothing when someone has two numbers`, `update a roster without anyone looking at the notes` |
| You can see what each roster said, and until when | 42 CFR 422.504(d) | A line is ended, never edited or removed | `rewrite a line of a roster`, `remove a line of a roster` |

## The directory and claims

[How it works](../architecture/feed.md).

| Rule | Source | What the app does | Broken to prove it |
|---|---|---|---|
| The directory is updated within 30 days | 42 CFR 422.111(m)(3) | It changes in the same step as the decision, the roster or the finding | `decide about someone in the network and tell nobody`, `change a roster and not tell the directory`, `say nothing when somebody works at a place no more` |
| Nobody on the exclusion list or the preclusion list is paid | 42 CFR 422.224 | Claims hears "do not pay" the moment a person confirms the match, on whichever file | `go on paying someone confirmed on the exclusion list`, `go on paying someone who was confirmed on the file of a hospital`, `pay an excluded provider again once they leave a place`, `say that somebody whom nobody may pay is only out of the network` |
| It stays that way until a later review | 42 CFR 422.224 | A check gets too old to decide on, and what it found still counts. Only an approval from a later day ends it, and payment starts on that day | `forget a stop once the proof is too old`, `pay someone again because of an approval from the same day`, `never pay someone again whom the committee approved after the match`, `pay for the years on the exclusion list once somebody is off it` |
| A person answers what only a person can | Practice | A name on a list, an action of a board and a report in the Data Bank stay on the file until somebody has settled them, whatever a later answer leaves out | `forget a name or an action once the source leaves it out`, `overlook a new report in the Data Bank`, `forget a suspension that two people saw`, `let an answer that does not say end a hold nobody has looked at`, `show only the last thing that was ever wrong with a license` |
| Whoever is off the list can come back | 42 CFR 1001.3002 | A file opens for them, the list can be asked again, and a namesake who stays on it is no obstacle | `leave a doctor who was confirmed at a clinic without a file that somebody can decide`, `leave nobody a way to ask the list again`, `rule somebody out for good because a namesake stays on the list`, `hold it against a nurse for good, in the database`, `let an old answer undo that somebody was let back in` |
| Nobody confirmed at one place is approved on their own file | 42 CFR 422.224 | The app and the database want a clear answer from a later day first, and then it takes the committee | `approve somebody who was confirmed at a place where they work`, `approve somebody who was confirmed at a place where they work, in the database`, `take any answer of the list for a clear one, in the database`, `go by what somebody compared before it was confirmed, in the database` |
| An exclusion counts from its own date | 42 CFR 1001.1901(b) | The first day comes from the list, and not from the day we noticed. With two lists, the earlier one counts | `pay an excluded provider up to the day somebody noticed`, `pay from the later of two lists`, `go by the day of somebody else with the same name` |
| Members find only who can see them | 42 CFR 422.111(b)(3), 422.120 | A suspended license takes a doctor out before anybody has decided, at every place that needs it. Nobody is listed at a place that is not in the network, or before they start | `leave a doctor with a suspended license in the directory`, `leave a doctor alone at a hospital that needs the license which was suspended`, `let an organization outside the network have somebody there for the plan`, `count a line that starts next month`, `send members to someone whose license does not reach the place` |
| Nobody is paid for the time after a place said that they had left | Practice | The days are kept for each organization. If a later list has them with an old first day, the day we heard it counts | `pay for the time in which a list said that they had left, because a later one gives an old day`, `forget the day we heard that somebody works there`, `pay for the days between two organizations`, `say that an organization the plan took back had been there all the time` |
| Care without a license is not paid by accident | Practice | After a suspension the money starts with the decision, and after a gap with the day we saw the renewal. One person's look alone changes nothing | `give a license back as soon as the board does`, `pay for the time without a license`, `count a look from its own day when the second one came later` |
| Each provider has the date of the last change that members can see | [CMS guide](https://www.cms.gov/files/zip/mpf-ma-provider-directory-technical-guide-09042026-final-zip.zip) | A change that only claims heard does not count | `date a provider by something that members cannot see`, `date a provider by a correction that only claims heard` |
| Anyone can read the directory, and nothing in it is private | 42 CFR 422.120 | No sign-in. It has no reason for a hold and no date of birth. The desk of a real person has none | `publish providers whom members must not find`, `publish the desk of a real person` |
| Medicare's checks find nothing | [CMS testing memo](https://www.cms.gov/files/document/ma-provider-directory-testing-memo-05082026-final-pdf.pdf) | The page makes the same checks first, with the same codes | `overlook that a provider is missing whether they take new patients`, `say yes when nobody has said whether they take new patients` |
| A change that claims did not get is not lost | Practice | It is sent until there is a receipt. After three tries a person hears of it | `never send again what got no answer`, `tell nobody that claims does not answer`, `tell nobody that claims refused something` |
| Two messages in the wrong order do no harm | Practice | Each has a number, and the higher one counts | `let an old message that comes late undo a new one`, `take the same message twice` |
| Nobody goes on being paid by mistake | Practice | Everything claims has is compared with what it should have, also the names. After a correction it is compared again | `overlook a line that only claims has`, `overlook that claims has another first day`, `overlook that claims has another name for the provider`, `say that claims has it right without looking` |
| Nobody leaves the network in silence | Practice | The database refuses it while claims still has them | `let someone go while claims still pays them` |
| Nobody gets in by a message | Practice | The database wants a place in the network behind it, and numbers the changes itself | `put someone in the network by a message alone`, `let somebody choose the number of a change` |

## The application

[How it works](../product/applying.md).

| Rule | Source | What the app does | Broken to prove it |
|---|---|---|---|
| The applicant states whether they had discipline, lost privileges, a felony, or have a limit on the work | CMS manual §60.3 | Nobody can sign with a question open. A yes goes to the committee with what the person wrote, without waiting for a board, and staff cannot explain it away | `sign with a question still open`, `overlook a felony the applicant reports`, `wait for a board before the committee hears of discipline`, `explain a felony away` |
| Every gap in work history of more than six months is explained | NCQA CR 3 | The applicant is asked on the spot, and each gap is a problem of its own on the file | `skip the question about a gap`, `see only the first gap in the work history`, `keep a reason that was given for another gap` |
| A form is right before it is sent | Practice | Each box is checked in the browser and again on the server, with the same rules | `send a part with something wrong in it`, `check a job in the browser by other rules`, `lose something typed wrong without a word` |
| Only the applicant signs | 12A O.S. 15-109, NCQA CR 3 | On their own account, with their name and their password again | `sign without the password`, `sign with somebody else's name` |
| They agree to sign on a screen | 12A O.S. 15-105(b) | A box they tick themselves, with the words kept | `sign without agreeing to sign on screen` |
| They sign what they saw | Practice | A change in another tab stops the signature | `sign answers that changed after they were shown` |
| What they signed stays as it was | NCQA CR 8 | The database refuses changes, and the receipt compares the hash | `change an application after it was signed`, `call a changed application intact` |
| They can keep a copy | 12A O.S. 15-108(c) | A download with the form, the time and the hash | `leave the form out of the copy` |
| It is theirs alone | Practice | Only their account opens it | `show one account what another has signed`, `open somebody's own desk to anyone with its number` |
| Nothing is made up about a real person | Practice | Real numbers go to the real registry only, and get no made-up papers | `make something up about a real person`, `make a paper up about somebody who can be real` |
| A yes or no about an organization is as serious as one about a person | CMS-855A section 3 | It goes to the committee with what was written | `overlook an organization that was barred` |
| Applying again starts every check over | 42 CFR 422.204(b)(2)(i) | A new file, without the reviews of the old one. A copy of an old answer counts for nothing | `take an answer from an earlier file for one from today`, `follow a file that is still open, in the database` |
| What was wrong is not forgotten | Practice | A suspension, an action or a name nobody has compared is on the new file from the start, also from a file two or three back | `leave a suspension behind when somebody applies again`, `leave a name behind that nobody has compared`, `look for what was wrong on the last file only` |
| A yes that becomes a no is seen | Practice | The committee reads both answers, and nobody else can settle it | `forget a yes from a form that ended with a no`, `forget a yes from the first signature on a review`, `show only the last form to whoever applies again` |
| A report from the Data Bank is used for one review | 45 CFR 60.20 | It stays on its file, and the Data Bank is asked again. The database checks it too | `take an answer of the Data Bank along to another review`, `take a report of the Data Bank along to another review, in the database` |
| It is answered and signed again | NCQA CR 3 | With every question, the name, the password and the day | `keep the old answers when somebody applies again`, `apply again without being asked for the password` |
| An excluded owner does not leave by being left out | Practice | They are looked up until a person has seen proof of this sale. The database checks it too | `take the word of an owner for a sale`, `take the proof of one sale for the sale of somebody else`, `take the proof of a first sale for the second, in the database`, `take an owner for gone on the word of the applicant, in the database` |

## Recruiting

[How it works](../product/recruiting.md).

| Rule | Source | What the app does | Broken to prove it |
|---|---|---|---|
| Whoever recruits has no say in the decision | Practice | The role opens no file, and every command refuses it | `show the files to whoever recruits`, `let a coordinator invite` |
| Private answers stay private | Practice | They see which part comes next, and never which yes-or-no question. The list looks the same after a yes as after a no | `say which question someone stopped at`, `make room for the name of a question`, `step back on the list after a yes`, `keep the time of each answer` |
| The provider hears a decline from the plan, with reasons | 42 CFR 422.205(a), 36 O.S. 4405.1 | Whoever recruited them sees "decided", for a yes and a no alike | `tell whoever recruited them about a decline` |
| An invitation is for one person | Practice | The first one who starts has it, and a stranger who opens the link later sees no name. If the wrong person started, a new link takes it back | `let two people use one invitation`, `show a stranger who was invited`, `leave the invitation with whoever had the first link` |
| It never overwrites what a provider wrote | Practice | Only empty answers are filled in | `replace what someone typed with the invitation`, `let the registry replace what someone typed` |

## When something goes wrong

| Rule | Source | What the app does | Broken to prove it |
|---|---|---|---|
| A check that failed is not a check that passed | Practice | A source that is down leaves the line open | `let a source that is down pass` |
| Discipline is found even when the applicant leaves it out | 42 CFR 422.204(b)(2) | The board's answer and the application are compared, both ways | `overlook discipline the application left out`, `overlook discipline only the applicant reports` |
| Every problem is dealt with | Practice | Each one is settled on its own, by name, with a reason | `raise only the first problem on a line`, `finish a line when one of its problems is settled` |
| Providers are watched between reviews | NCQA CR 5 | A monthly check opens a file when something changed | `flag nothing in the monthly check`, `keep a monthly finding from the committee` |
| A full review happens at least every three years | 42 CFR 422.204(b)(2)(ii) | The monthly check opens it six months before, and a monthly finding never moves that date later | `never open a full review`, `let a monthly finding push the full review back` |
| It comes with updated information and a new signature | CMS manual §60.3 | The provider reads what the plan has, answers the questions again and signs | `take the last signature for the new review`, `take a full review with an answer missing` |
| Bad news about somebody the plan pays does not wait for their papers | Practice | What a source says counts on a full review before anything has come in | `hide what a source says about somebody in the network behind a missing paper` |
| Nobody loses their place because the plan was slow | Practice | Only something asked for in time, and not sent, can end a review. The database checks it too. If a signature gets too old while the plan works, it is asked for once more, with at least two weeks to give it. A question about one thing never counts when another is missing, and one that was settled in summer cannot be held against them in winter | `call a review unfinished before the day to send something has passed`, `hold a question about one thing against somebody when another thing is missing`, `count a question about a name for the paper next to it as well`, `let the database end a review for something they were not asked for`, `forget that a request was over`, `let the database end a review for a request that was over already`, `let the database end a review before its day`, `let a review end because the plan took too long to use the signature` |

## Telling people

[How it works](../architecture/notifications.md).

| Rule | Source | What the app does | Broken to prove it |
|---|---|---|---|
| Whoever has to act hears about it | Practice | The notice is saved with the change, or neither is | `lose a notice and carry on`, `leave an answer from the applicant unnoticed`, `tell nobody when a file is finished for the second time` |
| A monthly finding reaches a person | NCQA CR 5 | Compliance, the medical directors and the coordinator hear the same day | `keep a monthly finding from compliance` |
| Emails give nothing away | Practice | They say that something is new or needed, and nothing else | `say in an email what it is about` |
| A decline comes from the plan, with reasons | 42 CFR 422.205(a), 36 O.S. 4405.1 | The applicant's notice says that there is a decision, and not which one | `tell the applicant how it was decided before the plan does` |
| An email is not lost, and a second try does not send a second copy | Practice | It is tried again under one key. After 20 hours a person is told to call | `take a failed email for one that was sent`, `use a new key for every try`, `give up on an email without telling anyone` |
| Nobody can say later that they were told, or were not | NCQA CR 8 | What someone was told, and when they opened it, cannot be changed | `change what someone was told`, `change when someone opened it` |

## Who decides

| Rule | Source | What the app does | Broken to prove it |
|---|---|---|---|
| A person reviews every answer in a file | NCQA FAQ, 2023 | A file with an unreviewed answer cannot be approved | `skip the human review`, `review evidence nobody looked at` |
| One person's word is not a check | Practice. It is called the four-eyes principle | A second person repeats a check by hand without seeing the first answer | `count a check by hand that nobody repeated`, `let one person do both checks by hand`, `show the second person what the first one saw`, `tell the second person how the first one checked`, `pass two checks by hand that differ`, `take one check by hand for two, in the database` |
| Nobody writes over what a source said | Practice | What a source said holds until it is too old, even if it is silent the next time. After that, the committee sees what it had said | `forget what a source said when it does not answer the next time`, `say nothing when the source had said something else before` |
| Nobody signs around an open question | Practice | The line and the decision wait for the colleague who was asked | `go on while a colleague still has a question`, `settle a problem while a colleague still has a question about it`, `decide while a colleague still has a question, in the database`, `keep a late question between two people` |
| Only a clean file may skip the committee | NCQA CR 2 | The medical director signs clean files. The database refuses the rest | `let the medical director sign a committee file`, `let the medical director sign a file that is not clean, in the database` |
| Nobody decides a file they worked on | Practice | Refused in the app and in the database | `let people decide files they worked on`, `take a signature from someone who worked on the file`, `let someone decide after they answered a question`, `keep the chair away from a hospital because they decided about one of its doctors` |
| A committee votes on every file that is not clean | NCQA CR 2 | Its chair records a vote of at least three, and it has to match the decision. The three is our number | `accept a committee of one`, `accept a vote that went the other way` |
| A decline has a written reason | 42 CFR 422.205(a), 36 O.S. 4405.1 | No reason, no decline. The notice is due in 10 days | `decline without a written reason` |
| A decline does not rest on board certification alone | 36 O.S. 4405.1 | Refused | `decline on board certification alone` |
| A second person checks each decline for discrimination | Practice | It has to be a medical director or chair who did not work on the file | `take a second reviewer from any role`, `accept the signer as their own second reviewer` |

## The record an auditor sees

| Rule | Source | What the app does | Broken to prove it |
|---|---|---|---|
| Who, what and when, for every change | NCQA CR 8 | Each change writes a line in the log, or it fails. Settling a problem and deciding also need a reason | `make a change without a line in the log`, `take a check by hand without a name` |
| No false dates and no borrowed names | NCQA CR 8 | The server writes the time and the name, and the log cannot be edited. A name is worth as much as the sign-in behind it, and [staff have none yet](#not-done-yet) | `write somebody else's name in the log`, `allow evidence to be edited` |
| Who looked, and who was turned away | Good practice. For health data also 45 CFR 164.312(b) | Opening a file writes a line first, and a refusal writes one too. Only compliance reads them | `show a file without writing down who saw it`, `turn someone away without a line in the log`, `send someone away from a page without a line`, `act as someone else without a line in the log`, `show everyone who looked at what`, `change who looked` |
| Evidence stays as it was | NCQA CR 8 | The database refuses edits and deletes | `allow evidence to be edited`, `add evidence to a decided file` |
| You can see what was known when the decision was made | 42 CFR 422.504(d) | The evidence is saved with the decision and compared each time the file opens | `take a decision with no evidence in it`, `overlook a review changed after the signature` |

## Personal data

| Rule | Source | What the app does | Broken to prove it |
|---|---|---|---|
| A Data Bank report is used only for the review it was requested for | 45 CFR 60.20 | Compliance can see that there is a report, not what it says. The applicant sees neither. Opening it is logged | `open a Data Bank result to compliance`, `ask the applicant about a Data Bank result` |
| It does not spread | 45 CFR 60.20 | What it says is not copied into findings or decisions | `put Data Bank content in a finding`, `copy Data Bank answers into the decision`, `put a question about a Data Bank result in the log`, `show compliance a question about a Data Bank result`, `put why a Data Bank finding was settled in the log`, `copy why a Data Bank finding was settled into the decision` |
| Social Security numbers stay out | Practice. A leak means notices under 24 O.S. 162-166 | There is no place for one, and typing one is refused | `take a Social Security number on the application`, `store a Social Security number in groups of another size`, `take a Social Security number as somebody's name` |
| An applicant sees only their own file | Practice | Checked by the page and by every command | `let an applicant into someone else's file` |
| People can do only what their role allows | NCQA CR 8 | Each command has a list of roles | `let any role run any command on a file`, `let any role run any command on a desk` |

## AI

| Rule | Source | What the app does | Broken to prove it |
|---|---|---|---|
| AI never decides | Our choice. We found no rule about AI in credentialing. NCQA points to the NIST AI framework | It can only return a value with a quote. There is no field for anything else | `use a reading whose words are not on the page` |
| AI does not make things up unnoticed | Our choice, guided by the same framework | The quote has to be in the document and has to show the value, and no other | `accept a quote that is not in the document`, `accept a date the quote does not show`, `take a no that answers the next question` |
| Two AIs that agree are not proof | Our choice. [Both misread the same number](../architecture/reading.md#what-two-readers-are-worth) | On a scan, only the text reader can clear a value without a person | `let two AIs that agree settle a value on a scan`, `take two AIs that agree on a scan for proof`, `file a scan that still has something open` |
| A name or number has to be whole and in its place | Our choice | On a scan it counts only right next to words we know, with nothing cut off | `take the insurer on a scan for the insured`, `take half a name off a scan`, `take half a number off a scan` |
| Nobody files a page they have not seen | Our choice | If anything on it changed since, they are shown it again | `file a scan that changed while someone was looking` |
| The second look is independent | Our choice | Another company's model, and only the open questions | `ask the second reader of a scan about everything` |
| Nobody teaches the AI alone | Our choice | A second person approves each note, and the database checks that too | `let someone approve their own note to the AI`, `let the database take it when someone approves their own note` |
| A note to the AI never holds an answer | Our choice | The app refuses one with any part of a value from the page | `take a note to the AI that gives away the answer` |
| The second look gets no help | Our choice | Only the first AI ever gets notes | `give the second reader the notes too` |
| A recorded answer never passes for a live one | Our choice | The page and the log both say which it was | `pass a recorded answer about a scan off as live`, `leave out on the page that an answer about a scan is an earlier one` |
| A company that keeps the page does not get it | Practice. With health data, 45 CFR 164.502(e) asks for a contract first | The gateway may use only hosts that agreed not to keep it | `let a company that keeps the page read a scan` |
| A person can take over | Our choice, guided by the same framework | They type the value with its quote, and the same checks run. They cannot change what an applicant typed | `take a person's reading without a quote`, `let the plan change an answer the applicant typed` |

## Accounts

Built to [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html), which binds federal agencies and is good practice for everyone else.

| Rule | What the app does | Broken to prove it |
|---|---|---|
| Guessing is limited | Ten wrong tries in 15 minutes, a hundred in a row | `let someone guess one password forever`, `let slow guessing go on for good` |
| Leaked passwords are refused | Checked against a public list, without sending the password | `take a leaked password` |
| An empty chair is signed out | After 30 minutes, and after 24 hours at most | `stay signed in when nobody is there` |
| A stranger learns nothing | The same answer whether or not an account exists | `say that an email was free` |
| The owner hears about a new password | An email, every time | `change a password without telling the owner` |

## Not done yet

| Rule | Source | What is missing |
|---|---|---|
| Staff sign in, with a second step | NIST, and any security review | Applicants have accounts. Staff are still a menu in the demo |
| An applicant signs again when an answer changes, or when the signature gets too old | NCQA CR 3 | They can once a file is decided. While it is open, a signed form cannot be changed, and an old one holds it up |
| The hospital privileges someone has now | CMS manual §60.3 | Not asked for. A list from the applicant would do |
| A letter with the reason after a decline, and an appeal | 42 CFR 422.202 and 422.205 | The file shows when the letter is due. Nothing writes or sends it |
| Who sat on the committee, and its minutes | NCQA CR 2 | Its chair records the count of votes, without names |
| 60 days of written notice before a plan ends a contract without cause | CMS manual §60.4 | The app shows its own notice, and sends no letter |
| No information is older than six months at the decision | CMS manual §60.3 | True for what a source confirms again. Insurance has an end date and no last day for the check |
| Every profession a plan contracts with | 42 CFR 422.204 | Doctors and nurse practitioners only |
| Applicants can see what was sent in and correct it | NCQA CR 1 | They see what they signed, their status and what is missing. There is no way to dispute a source's answer yet |
| Records are kept 10 years, counted from the end of the contract | 42 CFR 422.504(d) and (e) | Nothing is deleted from a file, but there is no schedule, legal hold or export |
| A yearly audit of changes, from a random sample | NCQA CR 8 | The log has what it needs. Nothing draws the sample |
| Members hear when their doctor leaves | 42 CFR 422.111(e) | The app knows no members. It shows who left, and when |
| Someone signs once a year that the directory is right | 42 CFR 422.111(m)(4) | Nothing asks for it |
| Each entry in the directory is verified every 90 days, from plan year 2028 | 42 U.S.C. 1395w-22(c)(3) | Nobody asks the provider yet. The address and the answers have no date of their own |
| The directory in FHIR | CMS guide | Plain JSON, which Medicare takes for plan year 2027 |
| Emails about an account say how to reach a person | NIST SP 800-63B-4, section 4.6 | They come from an address nobody reads |
| Whoever runs this is told when something looks wrong | Good practice | [Designed](../version-2/design.md#logging-and-alerts) |
| Real answers from boards and federal lists | 42 CFR 422.204 | [Simulated](../../src/sources/index.ts), behind one function |

## What stays with the plan

- **Policies and training.** NCQA asks for a written policy, named roles and yearly training. Software can only enforce what the policy says.
- **Contracts.** One with every company that holds the data, and one with any verification vendor. The plan [keeps the responsibility](https://www.ecfr.gov/current/title-42/section-422.504) either way.
- **Questions for counsel.** Whether Oklahoma's clock and insurance laws reach the plan, whether committee records are privileged, and what a data breach would require. [The list](../version-2/design.md#questions-for-the-plan).
- **The decision.** That one is on purpose.
