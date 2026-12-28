// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
/** All documentation pages in reading order. The files are in `docs`, so they can also be read on GitHub. */

export interface DocPage {
  /** File name in `docs` without `.md`, which is also the address after `/docs/`. */
  path: string;
  title: string;
  about: string;
  /** The page has no Markdown file, because it is built from data the running system recorded. */
  live?: true;
}

export const DOCS: { title: string; pages: DocPage[] }[] = [
  {
    title: "Start here",
    pages: [
      { path: "index", title: "Introduction", about: "What the app does and how it is designed" },
      { path: "tour", title: "Five-minute tour", about: "Eleven steps to try in the demo" },
      { path: "coverage", title: "Coverage", about: "Each part of a credentialing platform and where to find it in the app" },
      { path: "setup", title: "Setup", about: "How to run a copy, and what each command does" },
    ],
  },
  {
    title: "Product",
    pages: [
      { path: "product/workflow", title: "Credentialing workflow", about: "From application to decision and recredentialing, for providers and facilities" },
      { path: "product/applying", title: "Applying", about: "The application form, its checks and the electronic signature" },
      { path: "product/recruiting", title: "Recruiting", about: "How to find and invite providers and follow up with them" },
      { path: "product/reviews", title: "Recredentialing", about: "The review every three years, and what happens if it is not completed" },
      { path: "product/organizations", title: "Hospitals and medical groups", about: "Rosters, who can see members, and how roster updates work" },
      { path: "product/roles", title: "Roles and permissions", about: "What each role can and cannot do" },
      { path: "product/ai", title: "Use of AI", about: "What AI does, what sources verify and what people decide" },
      { path: "product/build-or-buy", title: "Build or buy", about: "What to buy from a vendor and what to build" },
    ],
  },
  {
    title: "Architecture",
    pages: [
      { path: "architecture/overview", title: "System overview", about: "The main parts, how they connect and where the code is" },
      { path: "architecture/accounts", title: "Accounts", about: "Sign-up, sign-in and account security" },
      { path: "architecture/notifications", title: "Notifications", about: "Who is notified, and what happens when an email fails" },
      { path: "architecture/request-lifecycle", title: "How a change is saved", about: "The steps between a click and a saved change" },
      { path: "architecture/rules-engine", title: "Rules engine", about: "How the app calculates status, issues and next steps" },
      { path: "architecture/reading", title: "Reading documents", about: "What the AI models are asked and how their results are checked" },
      { path: "architecture/learning", title: "Learning from corrections", about: "How notes from staff are used on similar pages, and test results" },
      { path: "architecture/feed", title: "Directory and claims", about: "How decisions update the directory and the claims system" },
      { path: "architecture/prc", title: "PRC claims", about: "What a tribal PRC program can learn from the health plan about a provider" },
      { path: "architecture/data-model", title: "Data model", about: "Tables, relationships and database rules" },
      { path: "architecture/security", title: "Security and privacy", about: "Threats, controls and known gaps" },
      { path: "architecture/failures", title: "Handling failures", about: "Unavailable sources, conflicting changes and failed deployments" },
    ],
  },
  {
    title: "Version 2",
    pages: [
      { path: "version-2/design", title: "Version 2 design", about: "Accounts, a guided application, signing, live reading and notifications" },
      { path: "version-2/costs", title: "Running costs", about: "Estimated cost if every provider in Oklahoma joined, with sources" },
    ],
  },
  {
    title: "Engineering",
    pages: [
      { path: "decisions", title: "Decisions", about: "Design decisions, their trade-offs and what was left out" },
      { path: "engineering/testing", title: "Testing", about: "What is tested, and how the tests themselves are checked" },
      { path: "engineering/agent-log", title: "Working with an AI agent", about: "Mistakes found during development and how they were caught" },
      { path: "engineering/deploying", title: "Deploying", about: "How to release a change and roll it back" },
    ],
  },
  {
    title: "Reference",
    pages: [
      { path: "reference/rules", title: "Credentialing rules", about: "Every rule with its source, and open questions" },
      { path: "reference/proof", title: "Rule safeguards", about: "How the app enforces each rule, and the test for it" },
      { path: "reference/commands", title: "Commands", about: "Every action a user can take, and when it is refused" },
      { path: "reference/glossary", title: "Glossary", about: "The trade terms used here, with a short explanation" },
      { path: "reference/license", title: "License", about: "What is allowed under the license" },
    ],
  },
  {
    title: "Releases",
    pages: [
      { path: "changelog", title: "Changelog", about: "What changed in each version, and how it was checked" },
      { path: "deployments", title: "Deployments", about: "Every production release, recorded automatically", live: true },
      { path: "roadmap", title: "Roadmap", about: "Planned work, in order" },
    ],
  },
];

export const DOC_PAGES = DOCS.flatMap((group) => group.pages);
export const docHref = (path: string) => (path === "index" ? "/docs" : `/docs/${path}`);
export const REPOSITORY = "https://github.com/LEOyrh/advantage-provider-desk";
