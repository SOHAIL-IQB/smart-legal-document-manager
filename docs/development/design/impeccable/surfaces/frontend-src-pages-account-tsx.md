---
version: 1
slug: "frontend-src-pages-account-tsx"
primary_target: "frontend/src/pages/Account.tsx"
related_targets: ["frontend/src/pages/Notifications.tsx","frontend/src/pages/NotFound.tsx","frontend/src/app/Inbox.tsx"]
---

# Notifications, the account page and the 404

**Scope and mode:**
- The inbox: a popover from the header's Notifications tag, and `/notifications`.
- `/account`.
- The page for an unknown address.

All three are Operate (the 404 is a short way back), in the established Folding Sequence world
(`DESIGN.md`).

**Audience and job:**
- **Inbox:** a member sees what changed on documents they belong to (a saved version, being
  shared, a role change, being removed, a deleted document) and goes straight to it.
- **Account:** they see who they are, download everything the app holds about them, or delete
  their account.
- **404:** a lost visitor gets back.

**Content (the API's, never invented):**
- **Notifications:** the API's own message, actor, time, document and version, and read or unread.
  The unread count comes from `/notifications/unread-count`. "Mark read" and "Mark all read".
- **Account:**
  - the profile (name, email, member since);
  - the export: a JSON download of the profile, memberships, the versions you wrote, your activity
    and your notifications;
  - deletion: the password again; 403 wrong password, 429 too many tries; 409 when you are the
    last owner of documents others still use, with those documents listed.
- **Demo accounts:** there is no password to delete one; the whole workspace is deleted when it
  expires.

**Constraints:**
- WCAG 2.2 AA:
  - unread is shown by weight, a mark and words, never colour alone;
  - the popover is a Radix popover, its trigger names the unread count, and the count is announced
    politely when it changes;
  - deletion is behind a labelled password field, its consequences stated before the button.
- Small text never on vermilion. Desktop and phone.
- Notifications are the user's own; the API decides what they say.

## Direction contract

THESIS: The inbox is a strip of the register, not a feed. Each notice is one ruled line that leads
to the fold it is about. The account page is the sheet's underside: who you are, what is kept, and
the one irreversible act set apart.

OWN-WORLD:
- DESIGN.md's tokens, washi slips, crease-ruled lists and ruled fields.
- Unread notices are written at 500 with a small turned vermilion corner before them and the word
  "Unread" for screen readers; read ones are sumi-soft.
- The popover is a washi slip under the Notifications tag, whose unread count sits in a small
  vermilion-ink square.
- On the account page, deletion is the last section, edged by the dashed withdrawn line form: what
  is gone stays on the record.

STORY: A member sees "Notifications 2" in the header, opens it, reads "Chloe Martin saved version 5
of the agreement", follows it straight to version 5, and the count drops. On the account page they
download their data, and if they delete their account, the page tells them exactly what happens
first.

FIRST VIEWPORT:
- **`/notifications`:** the band with "Notifications." and a "Mark all read" tag, then All and
  Unread tabs and the first ruled notices.
- **`/account`:** the band with "Account." and the person's name as a washi label, then three
  ruled sections on cream: You, Your data, Delete your account.
- **404:** the band with the wordmark and "No such page.", then a short note and the ways back.
- **Phones:** the same, stacked.

FORM: seed: none (pinned). The world is pinned by the approved Phase 9 spec ("the approved Folding
Sequence world", docs/specs/phase-9-frontend-build.md) and recorded in DESIGN.md. The owner chose
"Popover and page" on 2026-11-30.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
