# Recruiting

This page describes how network recruiting staff find a provider, invite them, and see who needs a follow-up call.

To try it, choose to invite a provider on the home page. You act as Tessa Boone, provider recruiting. Choose **Invite a sample doctor** to invite a fictional doctor.

## From a name to a signed application

```mermaid
%% Staff look up a provider by name or number in the national registry and invite them. The app creates a link and a message, and staff send it themselves. The provider opens the link, creates an account and finds the first answers filled in. While the provider continues, staff see which part is next. When the application is signed, it goes to credentialing, and staff see only that it was sent.
flowchart TD
  L[Look up a provider<br/>in the registry] --> I[Invite them]
  I --> M[A link and a message,<br/>to send yourself]
  M --> O[They open it,<br/>and press Start]
  O --> A[Their application, with name<br/>and number filled in]
  A --> S[They sign]
  S --> C[Credentialing<br/>takes over]
  A -. which part is next .-> W[Your list]
  S -. sent .-> W
```

## Looking someone up

Type a last name or an NPI number. You can add a first name and a city to narrow the search. The results come from the real [NPI registry](applying.md#npi-registry-lookup), for people with a practice in Oklahoma.

- **Doctors and nurse practitioners are listed first**, because the application is for them. Other professions are shown without a button, because an invitation would lead them to a form that does not fit. The app decides by the registry's code for each profession, since many people leave out the letters after their name.
- **The search also finds former names**, which the registry keeps. These results are marked as former names, and people who use the name now are listed first.
- **People the plan already knows are marked**, either as invited before or as having a file here.

## Inviting them

The app creates a link and a message with it. You copy the message into your own email or a text. The app does not send anything for you, so the provider receives the invitation from someone they can call back.

The link is shown once. The database keeps only a hash of it, so a working link cannot be taken from the database. The code in the link comes after a `#`, a part that browsers do not send to the server, so it is not in the host's request log either.

If a link gets lost, create a new one, and the old one stops working. You can do the same if the link reached the wrong person and they already started with it. The invitation then belongs to the person who starts with the new link, and the list shows that person's progress.

Someone can also open an invitation while only [looking around](../architecture/accounts.md#looking-around). The list shows their progress in the same way. When their account is deleted a day later, the list shows them as not started again, and the link can be used again.

The provider sees who invited them, what is filled in already and how long it takes. **Nothing starts until they press the button.** Mail filters open every link to look for viruses, and this must not be recorded as a doctor who has started.

The provider then creates an account. The first answers are already there: name, NPI number, profession, specialty and city. If they had started an application before, nothing they typed is replaced.

## Follow-up list

The list has three groups. The first group is the work for today.

| Group | Who is in it |
|---|---|
| Follow up first | Providers with no progress for seven days. The list suggests what to offer, such as going through the work history on the phone |
| In progress | Providers who made progress in the last week. No action is needed |
| Sent | Providers who have signed, and whose application is with credentialing |

You also get a [notice](../architecture/notifications.md) when someone you invited sends their application, and when it is decided.

## People on a roster

When a hospital or medical group [sends its roster](organizations.md), some of the doctors on it may not have applied. They appear in a separate section of your page, with where they work and a button to invite them. You get a notice when a new roster adds more of them.

## What you do not see

**Answers.** The list says which part comes next: number, details, place, work history, questions, signature. For the yes-or-no questions it does not say which one is next, because if someone stops at the question about felonies, that alone reveals something about them. The record of a provider's progress has no column for an answer, and the database refuses to store which question they are at.

Two smaller details would also reveal answers. If someone goes back and changes a no to a yes, they have to add an explanation, so that question is unfinished again. The list does not show this as a step back, because you could guess the yes from it. The list also shows only the day of the last progress. With exact times, you could count the answers as they are saved and work out which question the provider is at.

**Files.** Recruiters have an interest in seeing their providers approved. This role therefore cannot open a file, review anything or decide anything. Each command enforces this on the server.

**Declines.** When an application is decided, the list says so and adds that credentialing gives the provider the result. The text is the same for an approval and a decline. If the list showed approved providers as "in the network", you could tell that the others were declined. By law a decline is sent by the plan in writing, with its reasons.

The invitation explains the same limits to the provider before they start.

## What is kept

The app stores the name, number, profession, specialty and city from the public registry, who invited the provider and when, and their progress. Each invitation and each new link is an entry in the [log](../reference/commands.md#what-is-logged). When a provider deletes their account, the record of what they did with the invitation is deleted too.

A workspace can check the registry 60 times and have 40 invitations. Resetting the demo does not reset the number of registry checks. This is enough for a demo, but too little to copy the registry through this site.

## Not built yet

- A check of the federal exclusion list before you invite someone. The list is public, and checking it first would avoid an awkward call.
- Sending the message from the app, and reminders.
- Several recruiters, each with a list of their own. The demo has one.
- Invitations for hospitals and other facilities.
