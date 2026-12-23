# Recruiting

How staff who go out and build the network find a provider, invite them, and see who could use a call.

To try it, choose **Invite a provider** on the home page. You act as Tessa Boone, provider recruiting, and there is a button that invites a doctor who does not exist.

## From a name to a signed application

```mermaid
%% Staff look someone up by name or number in the national registry and invite them. The app makes a link and a message, and staff send it themselves. The provider opens the link, makes an account and finds the first answers filled in. While they go on, staff see which part is next. When the application is signed, it goes to credentialing, and staff see only that it was sent.
flowchart TD
  L[Look someone up<br/>in the registry] --> I[Invite them]
  I --> M[A link and a message,<br/>to send yourself]
  M --> O[They open it,<br/>and press Start]
  O --> A[Their application, with name<br/>and number filled in]
  A --> S[They sign]
  S --> C[Credentialing<br/>takes over]
  A -. which part is next .-> W[Your list]
  S -. sent .-> W
```

## Looking someone up

Type a last name, or an NPI number. A first name and a city narrow it down. The answers come from the real [NPI registry](applying.md#the-npi-registry-is-real), for people with a practice in Oklahoma.

- **Doctors and nurse practitioners come first.** The application is for them. Anyone else is shown, without a button, because an invitation would lead them to a form that does not fit. The registry has a code for each profession, and that decides. Many people leave out the letters after their name.
- **A former name is found too.** The registry keeps it. The page says that it was a former name, and puts the people who have the name today above it.
- **People you know already are marked**: invited before, or with a file here.

## Inviting them

The app makes a link and a message with it. You copy the message into your own email or a text. Nothing is sent for you, so the provider hears from someone they can call back.

The link is shown once. The database keeps only a hash of it, so nobody can take a working link from there. Its code comes after a `#`, which a browser keeps to itself, so it is not in the host's request log either.

If a link gets lost, make a new one, and the old one stops working. That also helps when a link reached the wrong person and they started with it. Whoever starts with the new link has the invitation from then on, and the list follows them.

Someone can also open an invitation while only [looking around](../architecture/accounts.md#looking-around). The list follows them like anyone else. When their account goes, a day later, the list says **Has not started** again and the link can be used again.

The provider sees who invited them, what is filled in already and how long it takes. **Nothing starts until they press the button.** Mail filters open every link to look for viruses, and that must not look like a doctor who has started.

Then they make an account. The first answers are there already: name, NPI number, profession, specialty and city. If they had started an application before, nothing they typed is replaced.

## Who could use a call

The list has three groups, and the first one is the work for today.

| Group | Who is in it |
|---|---|
| Call these first | Nothing has moved for seven days. The list says what to offer, such as going through the work history on the phone |
| On their way | They moved in the last week. No need to do anything |
| Sent | Signed, and with credentialing |

You also get a [notice](../architecture/notifications.md) when someone you invited sends their application, and when it is decided.

## People on a roster

When a hospital or medical group [sends its list](organizations.md), some of the doctors on it have never applied. They are on your page under **On a roster, never invited**, with where they work and a button. You get a notice when a new list brings more of them.

## What you do not see

**Never an answer.** The list says which part comes next: number, details, place, work history, questions, signature. For the yes-or-no questions it does not say which one. If someone stops at the question about felonies, that alone says something about them. The database has no column where an answer could go, and refuses the name of a question.

Two smaller things would give answers away as well. A yes needs a few words more than a no, so someone who goes back and says yes has a question open again. The list does not step back for that. And it gives days, not times. With the times, you could count the answers as they come in.

**Never a file.** Whoever recruits has a reason to want a yes. So this role opens no file, reviews nothing and decides nothing. Each command refuses it on the server.

**Never a "declined".** When an application is decided, the list says so and that credentialing gives the provider the answer. It says the same for a yes and a no. If it said "in the network" after a yes, anything else would mean a no. By law a decline comes with its reasons, in writing, from the plan.

The provider is told the same thing on the invitation, before they start.

## What is kept

The name, number, profession, specialty and city from the public registry, who invited them and when, and how far they are. Each invitation and each new link is a line in the [log](../reference/commands.md#what-is-logged). When a provider deletes their account, what they did with the invitation goes with it.

A desk can ask the registry 60 times and have 40 invitations. Starting over does not bring new questions. That is enough for a demo, and too little to copy the registry through this site.

## Not built yet

- A look at the federal exclusion list before you invite someone. It is public, and it would save an awkward call.
- Sending the message from here, and reminders.
- Several people who recruit, each with a list of their own. In the demo there is one.
- Invitations for hospitals and other facilities.
