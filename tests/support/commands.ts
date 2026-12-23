// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import * as again from "@/server/again";
import * as commands from "@/server/commands";
import * as feed from "@/server/feed-commands";
import * as lessons from "@/server/lessons";
import * as papers from "@/server/papers";
import * as rosters from "@/server/rosters";
import * as scans from "@/server/scans";
import * as signing from "@/server/sign-review";

/** What the commands are made of, and what only looks. */
const PARTS = [
  ...["must", "noSsn", "safeText", "onDesk", "onFile", "openFile", "loadPages", "loadLessons", "mayCall", "newest", "takeIn", "loadUninvited", "mayUpdateRoster", "compareList", "compareClaims", "mayMendFeed"],
  ...["wantsPaper", "papersToSend", "unreadPapers", "otherFiles", "membershipOf", "formOn", "whyNotAgain", "againMark", "confirmPassword", "reviewMark", "knownOn", "signedAnswers", "typedOn"],
];

/** The name of everything that people can do to a file. Tests compare their own lists with this one, so a new command cannot be forgotten. */
export const COMMANDS = Object.entries({ ...commands, ...scans, ...lessons, ...rosters, ...feed, ...papers, ...again, ...signing })
  .filter(([name, what]) => typeof what === "function" && !PARTS.includes(name))
  .map(([name]) => name)
  .sort();
