// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
/** Every page of the documentation, in reading order. The files are in `docs`, so GitHub shows the same text. */

export interface DocPage {
  /** File name in `docs`, without `.md`. Also the address, after `/docs/`. */
  path: string;
  title: string;
  about: string;
  /** Has no file: the page is built from what the running system recorded. */
  live?: true;
}

export const DOCS: { title: string; pages: DocPage[] }[] = [
  {
    title: "Start here",
    pages: [
      { path: "index", title: "Introduction", about: "What this is, and the idea everything else follows from" },
      { path: "tour", title: "Five-minute tour", about: "Eleven things to try" },
      { path: "coverage", title: "What it covers", about: "Each job of a credentialing platform, and where you can watch it" },
      { path: "setup", title: "Run it yourself", about: "Set up a copy, and what each command does" },
    ],
  },
  {
    title: "Product",
    pages: [
      { path: "product/workflow", title: "How a file moves", about: "From application to decision to the next review, for people and for facilities" },
      { path: "product/applying", title: "Applying", about: "The application, one question at a time, and what signing it means" },
      { path: "product/recruiting", title: "Recruiting", about: "Find a provider, invite them, and see who could use a call" },
      { path: "product/reviews", title: "The full review", about: "What happens every three years, and when somebody never finishes" },
      { path: "product/organizations", title: "Hospitals and medical groups", about: "Who works there, who may see members, and what a new list changes" },
      { path: "product/roles", title: "Roles and permissions", about: "Who can do what, and what nobody can do" },
      { path: "product/ai", title: "What AI may do", about: "Where AI helps, what a source must confirm, what a person decides" },
      { path: "product/build-or-buy", title: "Build or buy", about: "What to get from a vendor and what to build" },
    ],
  },
  {
    title: "Architecture",
    pages: [
      { path: "architecture/overview", title: "System overview", about: "The parts, how they connect, and where the code is" },
      { path: "architecture/accounts", title: "Accounts", about: "Signing up, signing in, and what stops someone else from doing it for you" },
      { path: "architecture/notifications", title: "Notifications", about: "Who hears about what, and what happens when an email does not arrive" },
      { path: "architecture/request-lifecycle", title: "Life of a change", about: "What happens between a click and a saved change" },
      { path: "architecture/rules-engine", title: "Rules engine", about: "How evidence becomes a status, a finding and a next step" },
      { path: "architecture/reading", title: "Reading documents", about: "What the model is asked, and how its answer is checked" },
      { path: "architecture/learning", title: "Learning from corrections", about: "How a person's note reaches the AI on the next page like that one, and what it is worth" },
      { path: "architecture/feed", title: "Directory and claims", about: "What follows from a decision, and how two other systems hear of it" },
      { path: "architecture/data-model", title: "Data model", about: "Tables, how they relate, and what the database refuses" },
      { path: "architecture/security", title: "Security and privacy", about: "Threats, controls, and what is not protected yet" },
      { path: "architecture/failures", title: "When something fails", about: "A source is down, two people act at once, a deploy breaks" },
    ],
  },
  {
    title: "Version 2",
    pages: [
      { path: "version-2/design", title: "Version 2 design", about: "Accounts, a guided application, signing, live reading and notifications" },
      { path: "version-2/costs", title: "What it costs to run", about: "The bill if all of Oklahoma joined, and where each number comes from" },
    ],
  },
  {
    title: "Engineering",
    pages: [
      { path: "decisions", title: "Decisions", about: "What was chosen, what it costs, and what was left out" },
      { path: "engineering/testing", title: "Testing", about: "What is tested, and how we know the tests can fail" },
      { path: "engineering/agent-log", title: "Working with an AI agent", about: "Mistakes made while building, and what caught them" },
      { path: "engineering/deploying", title: "Deploying", about: "How a change goes live, and how to take it back" },
    ],
  },
  {
    title: "Reference",
    pages: [
      { path: "reference/rules", title: "Credentialing rules", about: "Every rule with its source, and what could not be confirmed" },
      { path: "reference/proof", title: "Proof for each rule", about: "What the app does about each rule, and how we know it still works" },
      { path: "reference/commands", title: "Commands", about: "Every change a person can make, and when it is refused" },
      { path: "reference/license", title: "License", about: "What you may and may not do with this work" },
    ],
  },
  {
    title: "Releases",
    pages: [
      { path: "changelog", title: "Changelog", about: "What changed in each version, and how it was checked" },
      { path: "deployments", title: "Deployments", about: "Every production release, recorded by the system itself", live: true },
      { path: "roadmap", title: "Roadmap", about: "What comes next, in order" },
    ],
  },
];

export const DOC_PAGES = DOCS.flatMap((group) => group.pages);
export const docHref = (path: string) => (path === "index" ? "/docs" : `/docs/${path}`);
export const REPOSITORY = "https://github.com/LEOyrh/advantage-provider-desk";
