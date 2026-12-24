// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { addMonths } from "@/domain/dates";
import type { Listing, Place } from "@/domain/feed";
import type { Location, Organization, Practitioner, Subject } from "@/domain/types";

/**
 * The rest of the sample network, so that it has the size and the spread of a small plan. Everybody here was approved
 * before the demo opens and has nothing open. All of them are made up: the towns and the ZIP codes are real, the clinics
 * and streets are not, and the NPI numbers fail the official check digit.
 */

/** Three years after the last review, and it is due again after the demo. */
const CYCLE = 36;
function nextReview(since: string, today: string): string {
  let next = addMonths(since, CYCLE);
  while (next <= today) next = addMonths(next, CYCLE);
  return next;
}

const clinic = (name: string, city: string, street: string, zip: string, phone: string) => ({ name, city, street, zip, phone });
const CLINICS = {
  scissortail: clinic("Scissortail Medical Associates", "Oklahoma City", "900 Sample Lincoln Boulevard", "73104", "4055550101"),
  bluestem: clinic("Bluestem Cardiology", "Oklahoma City", "3300 Sample Expressway, Suite 410", "73112", "4055550102"),
  larkspur: clinic("Larkspur Lane Family Clinic", "Norman", "210 Sample Porter Avenue", "73069", "4055550103"),
  foothills: clinic("Wichita Foothills Clinic", "Lawton", "1500 Sample Gore Boulevard", "73501", "5805550104"),
  winterwheat: clinic("Winter Wheat Family Practice", "Enid", "620 Sample Garriott Road", "73701", "5805550105"),
  willowfork: clinic("Willow Fork Medical Clinic", "Stillwater", "45 Sample Hall Street", "74074", "4055550106"),
  tallgrass: clinic("Tallgrass Internal Medicine", "Bartlesville", "318 Sample Frank Avenue", "74003", "9185550107"),
  dogwood: clinic("Dogwood Hollow Clinic", "Tahlequah", "77 Sample Muskogee Avenue", "74464", "9185550108"),
  sandstone: clinic("Sandstone Creek Clinic", "McAlester", "1200 Sample Carl Street", "74501", "9185550109"),
  clearboggy: clinic("Clear Boggy Medical Clinic", "Ada", "501 Sample Arlington Street", "74820", "5805550110"),
  arbuckle: clinic("Arbuckle View Clinic", "Ardmore", "88 Sample Commerce Street", "73401", "5805550111"),
  catalpa: clinic("Catalpa Street Clinic", "Durant", "230 Sample First Avenue", "74701", "5805550112"),
  pecangrove: clinic("Pecan Grove Medical Clinic", "Shawnee", "415 Sample Kickapoo Street", "74801", "4055550113"),
  saltfork: clinic("Salt Fork Clinic", "Ponca City", "19 Sample Grand Avenue", "74601", "5805550114"),
  quartz: clinic("Quartz Hills Clinic", "Altus", "1010 Sample Main Street", "73521", "5805550115"),
  sagebrush: clinic("Sagebrush Flats Clinic", "Guymon", "505 Sample Ellison Street", "73942", "5805550116"),
  cimarronbend: clinic("Cimarron Bend Clinic", "Woodward", "1717 Sample Oklahoma Avenue", "73801", "5805550117"),
  cavanal: clinic("Cavanal View Clinic", "Poteau", "300 Sample Dewey Avenue", "74953", "9185550118"),
  cypressbend: clinic("Cypress Bend Family Clinic", "Idabel", "62 Sample Central Avenue", "74745", "5805550119"),
  bluejay: clinic("Bluejay Hill Clinic", "Vinita", "144 Sample Wilson Street", "74301", "9185550120"),
  sycamorebend: clinic("Sycamore Bend Clinic", "Tulsa", "1900 Sample Harvard Avenue", "74114", "9185550124"),
  mingomeadow: clinic("Mingo Meadow Medical Associates", "Tulsa", "7100 Sample Mingo Road, Suite 200", "74133", "9185550125"),
  chisholm: clinic("Chisholm Trace Nursing Center", "Chickasha", "2020 Sample Fourth Street", "73018", "4055550121"),
  copperlantern: clinic("Copper Lantern Surgery Center", "Oklahoma City", "3310 Sample Expressway", "73112", "4055550122"),
  regional: clinic("Foothills Regional Hospital", "Lawton", "4000 Sample Cache Road", "73505", "5805550123"),
};
type ClinicId = keyof typeof CLINICS;
const at = (id: ClinicId): Location => ({ id, name: CLINICS[id].name, city: CLINICS[id].city, state: "OK", tribalProgram: false, employed: true });

type Row = [id: string, name: string, profession: Practitioner["profession"], specialty: string, birthDate: string, npi: string, clinics: ClinicId[], since: string, sex: Listing["sex"], accepting: boolean, languages?: string[]];
const PEOPLE: Row[] = [
  ["castellanos", "Miriam Castellanos", "MD", "Internal medicine", "1974-05-11", "1990000601", ["scissortail"], "2019-09-10", "Female", true, ["english", "spanish"]],
  ["breck", "Howard Breck", "MD", "Internal medicine", "1966-11-30", "1990000602", ["scissortail"], "2020-10-06", "Male", false],
  ["raghunath", "Priya Raghunath", "MD", "Endocrinology", "1983-03-19", "1990000603", ["scissortail", "larkspur"], "2022-08-23", "Female", true, ["english", "hindi"]],
  ["vance", "Elliot Vance", "MD", "Psychiatry", "1979-12-02", "1990000604", ["scissortail"], "2023-04-18", "Male", true],
  ["halvorsen", "Sonja Halvorsen", "MD", "Neurology", "1971-08-08", "1990000605", ["scissortail"], "2021-09-14", "Female", false],
  ["whitlock", "Dana Whitlock", "NP", "Geriatrics", "1986-02-25", "1990000606", ["scissortail"], "2025-02-11", "Female", true],
  ["ibarra", "Rafael Ibarra", "MD", "Cardiology", "1973-06-17", "1990001207", ["bluestem"], "2019-11-05", "Male", true, ["english", "spanish"]],
  ["oduya", "Janet Oduya", "MD", "Cardiology", "1980-10-04", "1990000608", ["bluestem"], "2023-10-17", "Female", true],
  ["stroman", "Caleb Stroman", "MD", "Family medicine", "1985-01-29", "1990000609", ["larkspur"], "2022-11-15", "Male", true],
  ["tranmeyer", "Linh Tran-Meyer", "DO", "Family medicine", "1988-07-07", "1990000610", ["larkspur"], "2024-09-24", "Female", true, ["english", "vietnamese"]],
  ["reyeshart", "Monica Reyes-Hart", "NP", "Family medicine", "1990-04-13", "1990000611", ["larkspur"], "2025-06-03", "Female", true, ["english", "spanish"]],
  ["ashcroft", "Gordon Ashcroft", "MD", "Family medicine", "1968-09-21", "1990000612", ["foothills"], "2019-08-20", "Male", false],
  ["salcedo", "Beatriz Salcedo", "MD", "General surgery", "1977-03-06", "1990000613", ["foothills"], "2022-10-04", "Female", true, ["english", "spanish"]],
  ["moss", "Kelvin Moss", "NP", "Adult primary care", "1987-05-24", "1990000614", ["foothills"], "2025-10-21", "Male", true],
  ["voss", "Ruthanne Voss", "DO", "Family medicine", "1970-12-15", "1990000615", ["winterwheat"], "2020-09-01", "Female", true],
  ["kolbe", "Adrian Kolbe", "MD", "Internal medicine", "1982-08-31", "1990000616", ["winterwheat"], "2023-08-08", "Male", true, ["english", "german"]],
  ["quillen", "Theresa Quillen", "MD", "Family medicine", "1976-10-10", "1990000617", ["willowfork"], "2019-12-10", "Female", true],
  ["dunmoor", "Wesley Dunmoor", "MD", "Orthopedic surgery", "1972-02-18", "1990000918", ["willowfork"], "2022-09-13", "Male", true],
  ["fisk", "Corinne Fisk", "MD", "Internal medicine", "1978-06-28", "1990000619", ["tallgrass"], "2020-11-17", "Female", true],
  ["haddad", "Omar Haddad", "MD", "Pulmonary disease", "1975-01-09", "1990000620", ["tallgrass"], "2023-12-05", "Male", true, ["english", "arabic"]],
  ["barnhill", "Leah Barnhill", "DO", "Family medicine", "1984-11-12", "1990000621", ["dogwood"], "2024-10-29", "Female", true],
  ["swift", "Jonah Swift", "NP", "Family medicine", "1991-09-03", "1990000622", ["dogwood"], "2026-03-17", "Male", true],
  ["marchetti", "Vincent Marchetti", "MD", "Internal medicine", "1967-04-26", "1990000623", ["sandstone"], "2019-10-15", "Male", false],
  ["thornbury", "Alicia Thornbury", "MD", "Gastroenterology", "1981-07-14", "1990000624", ["sandstone"], "2025-04-08", "Female", true],
  ["edmondson", "Paul Edmondson", "MD", "Family medicine", "1973-05-30", "1990000625", ["clearboggy"], "2020-08-18", "Male", true],
  ["demir", "Yusuf Demir", "MD", "Nephrology", "1979-02-03", "1990000926", ["clearboggy", "pecangrove"], "2023-09-19", "Male", true, ["english", "turkish"]],
  ["nettles", "Carolyn Nettles", "MD", "Family medicine", "1969-12-27", "1990000627", ["arbuckle"], "2022-12-06", "Female", true],
  ["okafor", "Stephen Okafor", "MD", "Cardiology", "1977-08-16", "1990000628", ["arbuckle", "catalpa"], "2024-11-12", "Male", true],
  ["lockridge", "Amber Lockridge", "NP", "Family medicine", "1989-03-22", "1990000629", ["catalpa"], "2025-08-26", "Female", true],
  ["farrow", "Denise Farrow", "MD", "Obstetrics and gynecology", "1976-09-09", "1990000630", ["pecangrove"], "2021-10-12", "Female", true],
  ["trammell", "Isaac Trammell", "DO", "Family medicine", "1980-01-17", "1990000631", ["pecangrove"], "2023-11-07", "Male", true],
  ["coley", "Harriet Coley", "MD", "Family medicine", "1965-07-01", "1990000632", ["saltfork"], "2019-09-24", "Female", false],
  ["briscoe", "Nathan Briscoe", "MD", "Ophthalmology", "1974-11-23", "1990000633", ["saltfork"], "2022-08-30", "Male", true],
  ["pettibone", "Joy Pettibone", "NP", "Adult primary care", "1983-06-05", "1990000934", ["quartz"], "2025-05-20", "Female", true],
  ["arriaga", "Luis Arriaga", "MD", "Family medicine", "1978-10-19", "1990000635", ["sagebrush"], "2020-12-01", "Male", true, ["english", "spanish"]],
  ["whitcomb", "Tara Whitcomb", "NP", "Family medicine", "1992-02-12", "1990000636", ["sagebrush"], "2026-06-09", "Female", true, ["english", "spanish"]],
  ["lang", "Everett Lang", "DO", "Family medicine", "1971-04-04", "1990000637", ["cimarronbend"], "2021-11-16", "Male", true],
  ["mercado", "Sylvia Mercado", "MD", "Family medicine", "1975-08-22", "1990000638", ["cavanal"], "2023-08-29", "Female", true, ["english", "spanish"]],
  ["vandiver", "Curtis Vandiver", "NP", "Family medicine", "1985-12-20", "1990000639", ["cypressbend"], "2025-09-16", "Male", true],
  ["aldercott", "Devin Aldercott", "NP", "Family medicine", "1988-05-18", "1990000640", ["sycamorebend"], "2024-12-03", "Male", true],
  ["wrenfield", "Tobias Wrenfield", "DO", "Family medicine", "1974-09-26", "1990000641", ["sycamorebend"], "2020-10-20", "Male", true],
  ["amundsen", "Colette Amundsen", "MD", "Family medicine", "1981-11-08", "1990000942", ["sycamorebend"], "2023-09-05", "Female", true, ["english", "french"]],
  ["sandoz", "Marguerite Sandoz", "MD", "Internal medicine", "1969-01-14", "1990000643", ["mingomeadow"], "2019-11-19", "Female", false],
  ["ferreira", "Nadia Ferreira-Cole", "MD", "Cardiology", "1977-07-30", "1990000644", ["mingomeadow"], "2022-10-25", "Female", true, ["english", "portuguese"]],
  ["brandvold", "Hollis Brandvold", "MD", "Dermatology", "1983-04-02", "1990000645", ["mingomeadow"], "2025-03-11", "Female", true],
  ["keene", "Rosalind Keene", "MD", "Internal medicine", "1972-03-15", "1990000646", ["bluejay"], "2022-09-27", "Female", true],
];

const FACILITIES: { subject: Organization; since: string }[] = [
  { subject: { kind: "organization", id: "chisholmtrace", name: "Chisholm Trace Nursing Center", npi: "1990000647", facilityType: "Skilled nursing facility", locations: [at("chisholm")], owners: [{ id: "tolliver", name: "Marvin Tolliver", share: 100 }], staff: [] }, since: "2024-10-08" },
  { subject: { kind: "organization", id: "lanternsurgery", name: "Copper Lantern Surgery Center", npi: "1990000648", facilityType: "Surgery center", locations: [at("copperlantern")], owners: [{ id: "delacroix", name: "Rosa Delacroix", share: 55 }, { id: "ames", name: "Philip Ames", share: 45 }], staff: [] }, since: "2025-01-28" },
  { subject: { kind: "organization", id: "foothillsregional", name: "Foothills Regional Hospital", npi: "1990000649", facilityType: "Hospital", locations: [at("regional")], owners: [{ id: "foothillsauthority", name: "Foothills Hospital Authority", share: 100 }], staff: [] }, since: "2023-09-05" },
];

export const restOfTheNetwork = (today: string): { subject: Subject; since: string; nextReviewOn: string }[] =>
  [
    ...PEOPLE.map(([id, name, profession, specialty, birthDate, npi, clinics, since]) => ({
      subject: { kind: "practitioner", id, name, formerNames: [], birthDate, npi, profession, specialty, locations: clinics.map(at) } satisfies Practitioner,
      since,
    })),
    ...FACILITIES,
  ].map(({ subject, since }) => ({ subject, since, nextReviewOn: nextReview(since, today) }));

/** Street, ZIP code and phone number of each clinic, for the directory. */
export const MORE_CONTACTS: Record<string, Pick<Place, "street" | "zip" | "phone">> = Object.fromEntries(Object.entries(CLINICS).map(([id, { street, zip, phone }]) => [id, { street, zip, phone }]));

export const MORE_LISTINGS: Record<string, Listing> = Object.fromEntries([
  ...PEOPLE.map(([id, , , , , , , , sex, accepting, languages = ["english"]]): [string, Listing] => [id, { accepting, sex, languages }]),
  ...FACILITIES.map(({ subject }): [string, Listing] => [subject.id, { accepting: true, sex: null, languages: ["english"] }]),
]);
