# Support

## Trusted Contacts

**Support › Trusted Contacts** holds up to three people (a name and a cell number) you might text
when a wave is big. Contacts and settings belong to your account; nobody else sees them.

Turn on **Offer it as a break** (off by default) and, once you have a contact, the break **Reach
out to a trusted contact** is offered under every swell, in "I can't decide" and in "I'm about to
capsize". While it is offered, the built-in **Text or call someone you trust** break steps aside.
**Pre-populate the message** (also off by default) fills in the text for you; you can still edit it.

### What happens on each device

crest sends nothing. Tapping **Text** opens your own texting app through an `sms:` link, and only
you can press Send.

| Device | What to expect |
| --- | --- |
| iPhone, iPad, Android | Opens the texting app with the number (and message). |
| Mac | May open Messages. Copy buttons are there too. |
| Windows, Linux | Usually nothing opens: copy the number and message to your phone. |

Copy buttons need `https` (or `localhost`); on plain `http` the numbers can still be selected.

## Returning notes

"What might help next time?" is asked after you ride a wave out (leaving the page saves it) and after
a slip. The newest three notes of a swell that are not hidden come back under **From last time**,
above its breaks. A wave with no swell asks for one next to the note; without one the note is only
on **Support › Returning Notes**, where every note can be edited, hidden or deleted. Notes belong to
your account and never appear in stats, history, exports or notifications.

## For operators

- The app reports how crest runs (`GET /api/v1/deployment`). It is detected; set
  `CREST_DEPLOYMENT_TYPE` to `container` or `native` to say so yourself.
- **Backups of the database hold contacts** (names, numbers and the message) **and returning
  notes**. Guard them.
