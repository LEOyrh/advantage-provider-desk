// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.

/**
 * The tour: one way through the whole app, as everybody who uses it. It only looks. Nothing on the way is changed, so it
 * can be taken at any time, and the sample files are the same afterwards.
 */
export interface Stop {
  /** Whoever sees this page. Null is whoever is there already. */
  as: string | null;
  page: string;
  /** What to point at: an element with this `data-guide`. Null puts the words in the middle. */
  at: string | null;
  title: string;
  words: string;
}

export const STOPS: Stop[] = [
  {
    as: null,
    page: "/overview",
    at: null,
    title: "Welcome to Advantage Provider Desk",
    words: "A health plan uses this app to verify doctors, clinics and hospitals before members can see them. This short tour shows each step as seven of the people who use it. It does not change any data.",
  },
  {
    as: "ruth",
    page: "/overview",
    at: "path",
    title: "From application to approval",
    words: "Each box is one item in a provider’s file, such as a license or an insurance policy. Green items are complete and red items have an open issue, so you can see how far each file is.",
  },
  {
    as: "tessa",
    page: "/invitations",
    at: "invited",
    title: "Inviting providers",
    words: "Tessa recruits providers. She sends an invitation link, sees who has not finished the form and gets a suggestion for the follow-up call. She cannot open files, because recruiting is separate from credentialing decisions.",
  },
  {
    as: "marsh",
    page: "/cases/marsh",
    at: "applicant",
    title: "The applicant’s view",
    words: "Joel is a nurse practitioner who applied to the network. He can see the information he submitted and what the plan still needs. He can send documents and answer questions here, also from his phone.",
  },
  {
    as: "nora",
    page: "/queue",
    at: "queue",
    title: "The work queue",
    words: "Nora is a credentialing coordinator. Her files are sorted by deadline, and each one shows the next step. The deadlines come from Oklahoma’s credentialing law.",
  },
  {
    as: "nora",
    page: "/cases/fenwick",
    at: "lines",
    title: "Three steps for each item",
    words: "AI reads the document, the app checks the source, and a coordinator reviews the result. The file can be approved only when every item is complete.",
  },
  {
    as: "nora",
    page: "/cases/fenwick?line=license%3Ariverside",
    at: "evidence",
    title: "Evidence for each item",
    words: "This panel shows the text from the document, the licensing board’s result with its date, and who reviewed them. You can check where every value came from.",
  },
  {
    as: "nora",
    page: "/scans",
    at: "reader",
    title: "Reading difficult documents",
    words: "Two AI models from different companies read the same page, and the second one does not see the first result. If they disagree or the page is unclear, a person reviews the value. You can choose a sample page and try it.",
  },
  {
    as: "ike",
    page: "/problems",
    at: "problems",
    title: "Resolving issues",
    words: "Every open issue shows its next step. If a licensing board does not respond, the item stays open and you can try again. After that, two people can verify the license manually. The second person does not see the first result.",
  },
  {
    as: "nora",
    page: "/cases/kessler?line=discipline",
    at: "evidence",
    title: "Conflicting records",
    words: "Dr. Kessler-Boyd reported no past discipline, but the Texas board has a reprimand under her former name. The app shows both records. The coordinator can ask her for an explanation, and the committee makes the decision.",
  },
  {
    as: "brandt",
    page: "/cases/fenwick",
    at: "decision",
    title: "Approving a file",
    words: "Dr. Brandt is the medical director and can approve files that do not need the committee. AI does not make a recommendation, and staff cannot approve a file they worked on. The app saves a copy of the evidence with the signature.",
  },
  {
    as: "osei",
    page: "/queue",
    at: "queue",
    title: "Committee decisions",
    words: "Dr. Osei chairs the credentialing committee. The committee decides on every facility and on files with issues that the medical director cannot approve alone. Only the committee can decline a provider, and a second reviewer checks each decline for discrimination.",
  },
  {
    as: "nora",
    page: "/feed",
    at: "systems",
    title: "Updating the directory and claims",
    words: "When a decision is saved, the app updates the member directory and the claims system. If the claims system does not respond, the app sends the update again until it is received. The directory file uses the format Medicare asks for.",
  },
  {
    as: "nora",
    page: "/network",
    at: "counties",
    title: "Providers by county",
    words: "The map shows how many approved providers work in each county. Select a county or a specialty to see who they are. Below the map, each provider and organization has a page with its locations, roster and credentialing history.",
  },
  {
    as: "ruth",
    page: "/monitoring",
    at: "monthly",
    title: "Monitoring after approval",
    words: "Every 30 days the app checks everyone in the network against the federal lists and licensing boards again. Select Run now to see a provider whose license was suspended after approval.",
  },
  {
    as: "ruth",
    page: "/log",
    at: "log",
    title: "The activity log",
    words: "The log records every change and every file that was opened, with the person and the time. The database does not allow entries to be edited or deleted.",
  },
  {
    as: "nora",
    page: "/overview",
    at: "people",
    title: "Try it yourself",
    words: "You can switch to any person on this list. For example, switch to Dr. Brandt, approve Alice Fenwick, and then open Directory and claims. To restore the original files, choose Reset the demo in the menu.",
  },
];
