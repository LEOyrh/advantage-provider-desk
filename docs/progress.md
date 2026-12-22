# Progress

Newest first. Dates are US Central time.

## December 22, 2026: fixes after a separate review

- A second agent attacked the first version and found twelve problems, nine of them serious. All twelve are fixed. The story is in [agent-log.md](agent-log.md).
- 193 tests, up from 85. The breaking script knows 93 safeguards, up from 37, and a test notices each one.
- Each visitor's copy of the demo is now safe from someone else opening hundreds of them.

## December 21, 2026: first working version

**Done**

- Research on the rules, with sources: [regulations.md](regulations.md)
- Design, workflow and data diagrams: [design.md](design.md)
- Rules engine, 23 requirements, each with its citation
- Database that only adds evidence and refuses improper decisions
- AI reading of 50 sample documents with a real model, scored against the known answers
- Screens for coordinators, the medical director, the committee chair, compliance and applicants
- Monthly check that opens a file when something new turns up
- Every role walked through in a browser, on a desktop and at phone width

- A script that breaks each safeguard on purpose, to prove the tests would notice

**Changed along the way**

- The first design assumed any checked fact was enough. NCQA lets software collect answers only if staff record that they reviewed them, so a third mark was added.
- License checks moved from the person to each location, because of the tribal health program exemption.
- Nurses' discipline comes from Nursys. The first design asked the doctors' federation for everyone.

**Next**

1. Background jobs for source checks, so a slow board does not hold up a page
2. The plan's own sign-in
3. One real source. The NPI registry is free and needs no account, so it goes first
4. Browser tests that run on every change. Today the walk through the screens is done by hand and by a script outside this repository
5. Sit with a coordinator for an hour and watch where this gets in their way
