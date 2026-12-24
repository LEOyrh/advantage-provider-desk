// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.

/**
 * The county of each town in the sample data. A town that lies in more than one, such as Broken Arrow or Oklahoma City,
 * has its main county here. A real system would work out the county from the street address.
 */
const COUNTY_OF: Record<string, string> = {
  Ada: "Pontotoc",
  Altus: "Jackson",
  Ardmore: "Carter",
  Bartlesville: "Washington",
  Bristow: "Creek",
  "Broken Arrow": "Tulsa",
  Chickasha: "Grady",
  Claremore: "Rogers",
  Coweta: "Wagoner",
  Durant: "Bryan",
  Enid: "Garfield",
  Guymon: "Texas",
  Henryetta: "Okmulgee",
  Idabel: "McCurtain",
  Lawton: "Comanche",
  McAlester: "Pittsburg",
  Muskogee: "Muskogee",
  Norman: "Cleveland",
  "Oklahoma City": "Oklahoma",
  Okmulgee: "Okmulgee",
  "Ponca City": "Kay",
  Poteau: "Le Flore",
  Sapulpa: "Creek",
  Shawnee: "Pottawatomie",
  Stillwater: "Payne",
  Tahlequah: "Cherokee",
  Tecumseh: "Pottawatomie",
  Tulsa: "Tulsa",
  Vinita: "Craig",
  Wagoner: "Wagoner",
  Woodward: "Woodward",
};

const key = (town: string) => town.trim().toLowerCase();
const known = new Map(Object.entries(COUNTY_OF).map(([town, county]) => [key(town), county]));

/** Null for a town that is not in the list, so the page can say so. */
export const countyOf = ({ city, state }: { city: string; state: string }): string | null => (state === "OK" ? (known.get(key(city)) ?? null) : null);
