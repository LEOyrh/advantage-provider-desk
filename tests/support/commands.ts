// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import * as commands from "@/server/commands";
import * as feed from "@/server/feed-commands";
import * as lessons from "@/server/lessons";
import * as rosters from "@/server/rosters";
import * as scans from "@/server/scans";

/** What the commands are made of, and what only looks. */
const PARTS = ["must", "noSsn", "onDesk", "onFile", "openFile", "loadPages", "loadLessons", "mayCall", "newest", "takeIn", "loadUninvited", "mayUpdateRoster", "compareList", "compareClaims", "mayMendFeed"];

/** The name of everything that people can do to a file. Tests compare their own lists with this one, so a new command cannot be forgotten. */
export const COMMANDS = Object.entries({ ...commands, ...scans, ...lessons, ...rosters, ...feed })
  .filter(([name, what]) => typeof what === "function" && !PARTS.includes(name))
  .map(([name]) => name)
  .sort();
