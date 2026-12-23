// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import * as commands from "@/server/commands";
import * as scans from "@/server/scans";

/** What the commands are made of, and what only looks. */
const PARTS = ["canRequest", "isWaiting", "must", "noSsn", "onDesk", "onFile", "openFile", "loadPages", "mayCall"];

/** The name of everything that people can do to a file. Tests compare their own lists with this one, so a new command cannot be forgotten. */
export const COMMANDS = Object.entries({ ...commands, ...scans })
  .filter(([name, what]) => typeof what === "function" && !PARTS.includes(name))
  .map(([name]) => name)
  .sort();
