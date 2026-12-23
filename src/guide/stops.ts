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
    title: "Want to see how it works?",
    words: "This is where a health plan checks doctors, clinics and hospitals before its members can see them. The tour takes you through it as seven different people. It changes nothing.",
  },
  {
    as: "ruth",
    page: "/overview",
    at: "path",
    title: "From the invitation to the yes",
    words: "Every box is one line of a file, such as a license or an insurance policy. Green is done. Red does not match. You see how far a file is before you read a word.",
  },
  {
    as: "tessa",
    page: "/invitations",
    at: "invited",
    title: "Tessa brings them in",
    words: "She sends a doctor a link. Then she sees who got stuck, and what to say on the phone. She never sees a file. She wants a yes, so she has no part in the decision.",
  },
  {
    as: "marsh",
    page: "/cases/marsh",
    at: "applicant",
    title: "Joel applied",
    words: "He sees his own file and nothing else: what the plan has from him, and what it still needs. If something is missing, he is asked for it here, and he can answer from his phone.",
  },
  {
    as: "nora",
    page: "/queue",
    at: "queue",
    title: "Nora starts her day here",
    words: "The file that is due first is on top, with the next step in plain words. The deadlines come from Oklahoma’s credentialing law.",
  },
  {
    as: "nora",
    page: "/cases/fenwick",
    at: "lines",
    title: "Three marks on every line",
    words: "AI read it. The source confirmed it. A person signed for it. A missing mark is work left to do, and a file with one missing cannot be approved.",
  },
  {
    as: "nora",
    page: "/cases/fenwick?line=license%3Ariverside",
    at: "evidence",
    title: "The proof is one click away",
    words: "The words on the paper, the board’s answer with its date, and who looked at both. Nobody has to take the app’s word for it.",
  },
  {
    as: "nora",
    page: "/scans",
    at: "reader",
    title: "A page that is hard to read",
    words: "Two AIs from two companies read the same page. The second is not told what the first one said. If they differ, or the page is bad, a person looks. Pick one and try it.",
  },
  {
    as: "ike",
    page: "/problems",
    at: "problems",
    title: "Something always goes wrong",
    words: "Every problem comes with its next step. A board that does not answer is never a pass. Ask again, and after that two people check by hand. The second is not shown what the first one found.",
  },
  {
    as: "nora",
    page: "/cases/kessler?line=discipline",
    at: "evidence",
    title: "Two records disagree",
    words: "She signed that she was never disciplined. Texas has a reprimand under her earlier name. The app shows both and takes no side. She is asked to explain, and the committee weighs it.",
  },
  {
    as: "brandt",
    page: "/cases/fenwick",
    at: "decision",
    title: "A person decides",
    words: "Dr. Brandt signs files with nothing wrong in them. The AI has no opinion here, and nobody decides a file they worked on. The signature keeps the evidence as it was on that day.",
  },
  {
    as: "osei",
    page: "/queue",
    at: "queue",
    title: "The hard ones go to the committee",
    words: "Anything with a problem in it goes to Dr. Osei and the committee, and so does every hospital. Only they can say no. Somebody else checks a no for discrimination first.",
  },
  {
    as: "nora",
    page: "/feed",
    at: "systems",
    title: "The rest of the plan hears of it",
    words: "A decision goes to the member directory and to claims as soon as it is saved. Claims hears it again and again until there is a receipt. The directory comes in the format Medicare asks for.",
  },
  {
    as: "ruth",
    page: "/monitoring",
    at: "monthly",
    title: "A yes gets old",
    words: "Every 30 days the app asks the federal lists and the boards about everybody in the network again. Run it, and you will see whose license was suspended since.",
  },
  {
    as: "ruth",
    page: "/log",
    at: "log",
    title: "Who did what, and who looked",
    words: "Every change is here, and every file that somebody opened, with a name and a time. Nobody can change a line of it. The database makes sure of that.",
  },
  {
    as: "nora",
    page: "/overview",
    at: "people",
    title: "Your turn",
    words: "Be anybody on this list. A good start is to be Dr. Brandt, sign for Alice Fenwick, and then look at Directory and claims. “Start over” in the menu brings the files back as they were.",
  },
];
