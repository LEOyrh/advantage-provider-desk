// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { NEVER, inFile, type Safeguard } from "./safeguard";

/** The sample files and what they show. */
export const sampleData: Safeguard[] = [
  ...inFile("src/seed/feed.ts", [
    ["open the demo with a change that claims rejected", '  muskogee: at("200 Sample Depot Street", "74401", "9185550106"),\n', ""],
  ]),
  ...inFile("src/seed/made-up.ts", [
    ["make a paper up about somebody who can be real", "if (!nothingPrepared(subject) || couldBeReal(subject.npi)) return null;", "if (!nothingPrepared(subject)) return null;"],
    ["make papers up for a file that has its own", "if (!nothingPrepared(subject) || couldBeReal(subject.npi)) return null;", "if (couldBeReal(subject.npi)) return null;"],
    ["give every place of a facility the same license", "`FA-DEMO-${npi.slice(-4)}${nth}`", "`FA-DEMO-${npi.slice(-4)}1`"],
    ["send a good copy that has run out", "while (daysBetween(on, end) < 60) end", `while (${NEVER}) end`],
    ["send a policy that has not begun yet", "starts: monthsBefore(on, 5), ends: monthsBefore(on, -7)", "starts: monthsBefore(on, -5), ends: monthsBefore(on, -17)"],
    ["send the right letter for the one from another employer", "plain(employer) !== plain(place.name)", "employer !== \"\""],
    ["send a good copy for one with a mistake", "String((Number(digit) + 1) % 10)", "digit"],
  ]),
  ...inFile("src/seed/world.ts", [
    ["open the demo with a recredentialing that the last run should have opened", 'nextReviewOn: "2027-06-04"', 'nextReviewOn: "2027-05-04"'],
  ]),
];
