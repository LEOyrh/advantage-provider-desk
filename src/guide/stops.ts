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
    words: "A health plan uses this app to verify doctors, clinics and hospitals before they join its network. In this short tour you follow the process from invitation to monitoring, as seven people in six roles. The tour itself does not change any data.",
  },
  {
    as: "ruth",
    page: "/overview",
    at: "path",
    title: "From application to approval",
    words: "Each box is one item in a provider’s file, such as a license or an insurance policy. Green items are complete, red items have an open issue, and the others still have steps to finish.",
  },
  {
    as: "tessa",
    page: "/invitations",
    at: "invited",
    title: "Inviting providers",
    words: "Tessa sends an invitation link, sees who has not finished the form and gets a suggestion for the follow-up call. She cannot open files, because recruiting is separate from credentialing decisions.",
  },
  {
    as: "marsh",
    page: "/cases/marsh",
    at: "applicant",
    title: "The applicant’s view",
    words: "Joel is a nurse practitioner who applied to the network. On this page, which also works on a phone, he can send documents, answer questions, and see what he submitted and what the plan still needs.",
  },
  {
    as: "nora",
    page: "/queue",
    at: "queue",
    title: "The work queue",
    words: "Nora’s files are sorted by deadline, and each one shows the next step. The plan bases its deadlines on Oklahoma’s credentialing law, although that law may not apply to Medicare Advantage.",
  },
  {
    as: "nora",
    page: "/cases/fenwick",
    at: "lines",
    title: "The steps for each item",
    words: "For most items, AI reads the document, the app checks the source, and a coordinator reviews the result. The file can be approved only when every item is complete.",
  },
  {
    as: "nora",
    page: "/cases/fenwick?line=license%3Ariverside",
    at: "evidence",
    title: "Evidence for each item",
    words: "This panel shows the text from the document, the licensing board’s result with its date, and who reviewed them.",
  },
  {
    as: "nora",
    page: "/scans",
    at: "reader",
    title: "Reading difficult documents",
    words: "An AI model reads the page first, and a text recognition tool checks whether each value it gives is really on the page. If the tool cannot find a value, a second AI model from another company reads the page too. It is not told what the first one answered, because that could influence its own answer. A person then decides which value is right. Choose a sample page to try it.",
  },
  {
    as: "ike",
    page: "/problems",
    at: "problems",
    title: "Resolving issues",
    words: "Every open issue shows its next step. If a licensing board does not respond, the item stays open and you can try again later. If it still does not respond, one person verifies the license by phone or on the board’s website. A second person then does the same without seeing what the first one found, and the two results have to match.",
  },
  {
    as: "nora",
    page: "/cases/kessler?line=discipline",
    at: "evidence",
    title: "Conflicting records",
    words: "Dr. Kessler-Boyd reported no past discipline, but the Texas board has a reprimand under the name Renata Kessler. The app shows both records. The coordinator can ask her for an explanation, and the committee makes the decision.",
  },
  {
    as: "brandt",
    page: "/cases/fenwick",
    at: "decision",
    title: "Approving a file",
    words: "Dr. Brandt can approve files that do not need the committee. AI does not make a recommendation, and staff cannot approve a file they worked on. The app saves a copy of the evidence with the signature.",
  },
  {
    as: "osei",
    page: "/queue",
    at: "queue",
    title: "Committee decisions",
    words: "The credentialing committee decides on every facility, and on files with issues that the medical director cannot approve alone. Only the committee can decline a provider, and a second reviewer checks each decline for discrimination.",
  },
  {
    as: "nora",
    page: "/feed",
    at: "systems",
    title: "Updating the directory and claims",
    words: "When a decision is saved, the app updates the member directory and the claims system. If the claims system is offline, the update waits and can be sent when the system is back online. The directory file uses the format Medicare asks for.",
  },
  {
    as: "nora",
    page: "/network",
    at: "counties",
    title: "Providers by county",
    words: "The map shows how many approved providers work in each county. Select a county or a specialty to see who they are. The lists below the map link to a page for each provider and organization, with its locations, roster and credentialing history.",
  },
  {
    as: "ruth",
    page: "/monitoring",
    at: "monthly",
    title: "Monitoring after approval",
    words: "Every 30 days, Ruth or a coordinator checks everyone in the network against the federal lists and the licensing boards. Select Run now to see a provider whose license was suspended after approval.",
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
    words: "You can switch to any of these people. For example, switch to Dr. Brandt, approve Alice Fenwick, and then open Directory and claims. To restore the original files, choose Reset the demo in the menu.",
  },
];
