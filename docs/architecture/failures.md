# When something fails

The rule for all of these: a failure stops the file, and never moves it forward.

## In the work

| What fails | What happens | What a person does |
|---|---|---|
| A source is down | "The board did not answer" becomes a problem on the line. The file cannot be approved | Tries again. A license or certificate can also be checked by hand. Try Owen Tillery in the demo |
| A source answers without saying enough | The line stops and says what is missing | Asks again, or checks a license or certificate by hand |
| The AI leaves a value out | The line asks for a person | Reads the document |
| The AI gets a value wrong | The quote check refuses it. If a real quote came from the wrong place, a wrong name or number will differ from the source's. A date or amount is refused unless it comes right after its own words | Reads the document |
| An AI cannot be asked, or takes longer than 25 seconds | The page shows what the same model said earlier, and says so. So does the log | Goes on, or reads it again later |
| Two AIs read a scan differently, or neither can | The value stays open, and the page cannot go into a file | Looks at that part of the page and says what it says |
| Someone else has a page read again, or settles a value, while you look at it | Your next step is refused, and you see the page as it is now | Looks at it again |
| Two people review the same line | The second is told it is not ready for review | Nothing |
| Two people sign the same file | One signature counts. The other is told the file has a decision | Nothing |
| The monthly check runs twice in a day | The second run is refused | Nothing |
| The monthly check finds something while someone signs | The check waits for the signature or the signature waits for the check. Neither misses the other | Nothing |
| Nobody does anything until a deadline is close | Whoever has the next step gets a notice five days before | The next step |
| An email about a file does not go out | It is tried again for 20 hours, under a key that stops a second copy. Then the coordinator gets a notice | Calls the applicant |
| The email about a new password does not go out | It is tried 45 times. Then there is a line in the system log | Whoever runs the site looks into it |
| Evidence changes while someone reads it, or is about to sign | "The evidence changed while you were looking." | Reloads and reads it again |

The two-people cases were tried on the hosted database with two real connections. They are not part of the automatic tests, which run on a database that takes one connection at a time.

## In the system

| What fails | What visitors see | What to do |
|---|---|---|
| The database is unreachable | The docs still work. The demo shows an error | Check Neon's status. Nothing is half saved |
| A database that has been idle | The first page takes a moment longer | Nothing. Neon wakes it up |
| The email service is down | Everything works. Notices are on the page, and their emails wait. A link for signing up or a new password does not arrive | Check Resend's status. Notices go out with a later change, or become a call after 20 hours. People ask for a new link. Someone who asked three times waits an hour first |
| The hourly run does not come, or [is off](../engineering/deploying.md#the-hourly-run) as on the demo | Reminders come when someone opens the desk, and emails that wait go out with a later change, or become a call after 20 hours | If it should be on, look at the cron job in Vercel. The next run does what this one missed |
| A build fails | Nothing. The last version keeps running | Fix it and deploy again |
| A migration fails | Nothing. It runs in one transaction and the deployment stops | Fix the file. It never ran, so it can be edited |
| A bad version goes live | The bug | [Go back to the one before](../engineering/deploying.md#going-back) |
| Too many visitors at once | "Too many people are opening it right now" | Wait a minute. If one address used up its share, it clears within a day |

## What would need work first

Source checks run while the person waits. With real boards, some of which take a minute or need a phone call, that breaks down first. The fix is a background job: the click records the question, a worker asks it, and the answer arrives as a new row. The rules do not change, because a line without an answer already stops the file. It is step 7 of the [roadmap](../roadmap.md). The answer will arrive as a [notification](notifications.md).
