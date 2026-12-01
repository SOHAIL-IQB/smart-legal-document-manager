# User Guide

Two parts:
- **[Part 1](#part-1-the-app)** is the app in a browser.
- **[Part 2](#part-2-the-api-with-curl)** is every API feature with `curl`.

Start the app with `docker compose up --build -d` (see the README) and open
<http://localhost:8080>.

## Part 1: the app

### Getting in

- **The demo:** on the landing page, the turned-back corner of the red sheet, "Open your demo
  workspace", gives you a private copy of the demo, no account needed.
  - **What's in it:** three people and four sample contracts with their history. It is yours alone,
    and deleted after 24 hours.
  - **Switching people:** the account menu (your name, top right) lets you become the workspace's
    other people, to see what each role can do.
- **Your own account:** **Create an account** with your name, email and a password of 8 characters or
  more, or **Sign in**.
- **Seeded accounts:** on the development stack, `scripts.seed` also creates `asha@demo.example`,
  `ben@demo.example` and `chloe@demo.example`, all with the password `demo password 2026`.

### Documents

![The documents list: numbered rows with each document's title, your role, versions, words and last change](docs/screenshots/documents.jpg)

- **The list:** every document you can see, newest change first.
  - Search titles and text with the search box, narrow by **Your role**, and change the order with
    **Sort by**.
  - Twenty documents a page. The address keeps your search, so Back and shared links work.
- **New document:** **Paste text** with a title, or **Upload a file** (PDF, Word `.docx` or `.txt`,
  up to 10 MB). Only the text is kept.
- **⌘K** (Ctrl+K on Windows and Linux) opens a palette from anywhere. Type part of a title, move
  with the arrow keys, and press Enter to open it.

### One document

- **The margin column** lists every version, newest first, with who saved it and why. Its line shows
  the state:
  - a single line: on the record;
  - a dashed line: withdrawn, but kept;
  - a double line: restores an earlier text.

  Choose a version to read it.
- **New version** (editors and owners) opens the current text on lined paper. Change it, add a note,
  and **Save version N**. Saving the same text saves nothing, and says so.
- **Upload version** makes a file's text the next version.
- **Restore as version N** (on an earlier version) adds its text again as a new version. Nothing is
  overwritten.
- **Withdraw version N** (owners) takes a version's text out of reading and comparing. The version
  stays on the record and in the activity log.
- **Compare** shows two versions side by side. Removed words are struck through and added words
  underlined. By default it compares the current version with the nearest earlier one whose text
  differs.
  - Choose any pair with **From** and **To**, or with the small From and To toggles in the margin.
  - Unchanged lines fold away. **Show every line** opens them.
- **Activity** lists everything that happened to the document, in sentences, and is never edited.
- **Share** (owners) adds people by email as owner, editor or viewer, changes their roles and removes
  them. Anyone else sees who has access, and can **Leave this document**. A document always keeps
  one owner.
- **Rename** changes the title.

### Notifications and your account

- **Notifications:** the bell in the header shows how many are unread. It opens your latest
  notifications.
  - Each one leads to the version it is about.
  - **Mark read** and **Mark all read** clear them.
  - The **Notifications** page lists them all, with an **Unread** filter.
- **Your account:** the account menu leads to your **Account**.
  - **Download your data** saves everything kept about you as a JSON file.
  - **Delete my account** asks for your password first. It is refused while you are the last owner
    of a document other people still use: make someone else an owner first.
  - A demo account has no delete: it is deleted with its workspace.

### With a keyboard or a screen reader

- **Moving around:** everything is reachable with Tab, and the first stop on a signed-in page is
  **Skip to the page**.
- **Focus follows what you do:** moving to another page focuses its heading, and saving or restoring
  focuses the version.
- **Messages are announced:** search results, saves and errors.
- **Dialogs** keep focus inside them, close with Escape, and give focus back to what opened them.
- **The fold column on the landing page** is a slider: arrows, Home and End.
- **Reduced motion:** with it set in your system, the landing page's folds swap directly.

## Part 2: the API with curl

This part assumes the API runs at `http://localhost:8000`, as in the README. Interactive docs are
at `http://localhost:8000/api/docs` (development only; production serves none).

The examples use bearer tokens. Browsers use the session cookie instead, and must send
`X-Requested-With: XMLHttpRequest` on requests that change data.

```bash
API=http://localhost:8000/api
```

### 1. Create two accounts

```bash
ALICE=$(curl -s -X POST $API/auth/register -H "Content-Type: application/json" \
  -d '{"name":"Alice","email":"alice@example.com","password":"correct horse battery"}' \
  | python3 -c 'import json,sys; print(json.load(sys.stdin)["access_token"])')

BOB=$(curl -s -X POST $API/auth/register -H "Content-Type: application/json" \
  -d '{"name":"Bob","email":"bob@example.com","password":"correct horse battery"}' \
  | python3 -c 'import json,sys; print(json.load(sys.stdin)["access_token"])')
```

Passwords must be 8–128 characters. Signing in later: `POST /auth/login` with
`{"email", "password"}`. Ten failed attempts for one email within 15 minutes returns `429`.

### 2. Create a document

```bash
curl -s -X POST $API/documents -H "Authorization: Bearer $ALICE" \
  -H "Content-Type: application/json" \
  -d '{"title":"Service Agreement","content":"This contract is valid for 1 year."}'
# {"document_id":1,"version":1}
```

Alice is now the document's **owner**. Bob can't see it yet; for him it returns `404`:

```bash
curl -s $API/documents/1 -H "Authorization: Bearer $BOB"
```

### 3. Share it

```bash
curl -s -X POST $API/documents/1/members -H "Authorization: Bearer $ALICE" \
  -H "Content-Type: application/json" -d '{"email":"bob@example.com","role":"editor"}'
```

Roles: `viewer` (read), `editor` (read + add versions + rename), `owner` (everything, including
sharing and deleting). Change a role with `PATCH /documents/1/members/{user_id}`; remove someone
with `DELETE /documents/1/members/{user_id}`. A document always keeps at least one owner.

### 4. Add a version

```bash
curl -s -X POST $API/documents/1/versions -H "Authorization: Bearer $BOB" \
  -H "Content-Type: application/json" \
  -d '{"content":"This contract is valid for 2 years.","change_note":"Extended the term"}'
# {"message":"Version created","document_id":1,"version":2}
```

- Identical content returns `200` with `"No changes detected"` and creates nothing.
- The editor is taken from the token, so the history can't be forged.
- `change_note` is optional (up to 500 characters).
- If the change is meaningful (not just whitespace), a notification is sent in the background.

### 5. History, one version, comparison

```bash
curl -s $API/documents/1/versions -H "Authorization: Bearer $ALICE"     # summaries, no content
curl -s $API/documents/1/versions/1 -H "Authorization: Bearer $ALICE"   # full content
curl -s "$API/documents/1/compare?v1=1&v2=2" -H "Authorization: Bearer $ALICE"
curl -s "$API/documents/1/compare?v1=1&v2=2&context=3" -H "Authorization: Bearer $ALICE"
```

The comparison returns side-by-side `rows` with word-level `old_segments` / `new_segments`
(here `"1 year"` → `"2 years"`), and `stats` such as `words_added`. `context=3` keeps three
unchanged lines around each change and collapses the rest into `skip` rows.

Each summary has the editor's name, word count, SHA-256 `content_hash`, `source`
(`manual` / `restore` / `upload`) and the change note.

### 6. Find documents

```bash
curl -s "$API/documents?q=contract&limit=10" -H "Authorization: Bearer $BOB"
curl -s "$API/documents?role=editor&sort=title&order=asc" -H "Authorization: Bearer $BOB"
```

Returns `{"items": [...], "total": N, "limit": 10, "offset": 0}`. `q` matches titles and the
latest text.

### 7. Restore an earlier version

```bash
curl -s -X POST $API/documents/1/versions/1/restore -H "Authorization: Bearer $BOB"
# {"message":"Version created","document_id":1,"version":3}
```

Restoring never rewrites history: it saves a **new** version with the old content
(`source: "restore"`, `restored_from: 1`).

### 8. Upload a file

```bash
printf 'This contract is valid for 3 years.\n' > /tmp/contract-v4.txt
curl -s -X POST $API/documents/1/versions/upload -H "Authorization: Bearer $BOB" \
  -F "file=@/tmp/contract-v4.txt" -F "change_note=Signed copy"
# {"message":"Version created","document_id":1,"version":4}
```

`POST $API/documents/upload` (fields `file` and optional `title`) creates a new document from a file.
Accepted: `.pdf`, `.docx`, `.txt` up to 10 MB. Scanned PDFs without selectable text, encrypted PDFs
and files whose contents don't match the extension are refused with a clear error.

### 9. Notifications and activity

```bash
curl -s "$API/notifications/unread-count" -H "Authorization: Bearer $ALICE"
curl -s "$API/notifications?unread_only=true" -H "Authorization: Bearer $ALICE"
curl -s -X POST "$API/notifications/read-all" -H "Authorization: Bearer $ALICE"
curl -s "$API/documents/1/activity?limit=5" -H "Authorization: Bearer $ALICE"
```

Bob's edit, restore and upload above (versions 2–4) each notified Alice; nobody is notified about
their own change. The activity log lists every change with who made it, newest first.

### 10. Rename and delete

```bash
curl -s -X PATCH $API/documents/1/title -H "Authorization: Bearer $BOB" \
  -H "Content-Type: application/json" -d '{"title":"Master Service Agreement"}'

curl -s -X DELETE $API/documents/1/versions/2 -H "Authorization: Bearer $ALICE"     # owner only
curl -s "$API/documents/1/versions?include_deleted=true" -H "Authorization: Bearer $ALICE"
curl -s -X DELETE "$API/documents/1?confirm=true" -H "Authorization: Bearer $ALICE"  # owner only
```

Deleting a version hides it but keeps it in the audit trail (`is_deleted`, `deleted_at`,
`deleted_by`). Its number is never reused. Fetching, comparing or restoring it returns `410`.
The last remaining version can't be deleted (`409`).

### 11. Export your data, or delete your account

```bash
curl -s $API/auth/me/export -H "Authorization: Bearer $BOB" -o my-data.json

curl -s -X DELETE $API/auth/me -H "Authorization: Bearer $BOB" \
  -H "Content-Type: application/json" -d '{"password":"correct horse battery"}'   # 204
```

The export covers documents you can still access. Deleting asks for your password again (`403`
if wrong, `429` after repeated failures), and is refused with `409` while you are the last owner
of a document other people use. Make someone else an owner first. Afterwards your token returns
`401`, your versions show "Deleted user" as their author, and the email address can sign up again.

### 12. A private demo workspace (no account needed)

```bash
curl -s -X POST $API/demo/workspaces -H "X-Requested-With: XMLHttpRequest"
```

You get three fresh accounts (Asha, Ben and Chloe), the four sample contracts, and a token for Asha
(also set as a cookie for browsers). The response lists the other two accounts; become one of them
to see their role:

```bash
curl -s -X POST $API/demo/workspaces/current/switch -H "Authorization: Bearer $DEMO" \
  -H "Content-Type: application/json" -d '{"user_id": <Ben's user_id>}'
```

The workspace is yours alone and lasts 24 hours. Demo accounts can't sign in with a password or
share with real accounts. One address may start 5 workspaces an hour (`429` after that).

### Errors

Every error has the same shape:

```json
{"error": {"code": "forbidden", "message": "This action needs the owner role; your role is editor."}}
```

Codes: `bad_request`, `unauthorized`, `forbidden`, `not_found`, `conflict`, `gone`, `payload_too_large`,
`unsupported_media_type`, `unreadable_file`, `validation_error`
(with `details` per field), `rate_limited`, `internal_error`.
