// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { inFile, type Safeguard } from "./safeguard";

/** The project itself: settings, scripts, license. */
export const project: Safeguard[] = [
  ...inFile("LICENSE", [
    ["publish without a license", "All rights reserved.", "MIT."],
  ]),
];
