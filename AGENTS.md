# MyTasks: notes for AI assistants (Claude, Gemini) and anyone maintaining it

MyTasks is Ahmed's personal to-do app. Structure: **Projects > Lists > Tasks**, with
subtasks, notes, a due date and a priority star. Done tasks stay in their list,
crossed out, in a "Done" section at the bottom.

## How the pieces fit

```
 Phone app (this repo, on GitHub Pages)
        │  reads and saves through
        ▼
 Apps Script web app (apps-script/Code.gs, pasted into the sheet)
        │  reads and writes
        ▼
 Google Sheet "ToDo App"   ◄── Claude or Gemini can also read and write it directly
```

- The **Google Sheet is the database**. Nothing is stored anywhere else
  (the phone keeps a copy for offline use and re-syncs).
- No login. The app talks to the script with a secret connection code kept in
  the script's Script Properties (`TOKEN`). Never write that code into this repo,
  a chat, notes or memory.

## Sheet tabs (row 1 is the header; never rename headers)

| Tab | Columns |
| --- | --- |
| Projects | ID · Name · Color (#RRGGBB) · Order |
| Lists | ID · Project ID · Name · Order |
| Tasks | ID · List ID · Title · Notes · Due · Star · Done · Done at · Order · Created |
| Subtasks | ID · Task ID · Text · Done · Order |
| Overview | Formulas only: open tasks, soonest first. **Never write here.** |
| Guide | Plain notes for Ahmed. |

Value rules (columns are formatted as plain text so values don't change):

- **ID**: any unique text of letters, digits, `-`, `_`, `.`, `:` (max 80). Never change an existing ID.
- **Due**: `YYYY-MM-DD`, or empty.
- **Star**, **Done**: `TRUE` or `FALSE`.
- **Done at**, **Created**: ISO time, e.g. `2026-12-18T17:10:00Z`. Done at is empty while not done.
- **Order**: a number; lower comes first. Empty is fine (goes last).
- A task's **List ID** must be an ID from the Lists tab. A list's **Project ID** must be an ID from Projects.

Rows typed by hand without an ID get one automatically the next time the app syncs,
and a task with no valid List ID is moved to the `inbox` list.

## Adding or changing tasks from a chat

1. Read the Lists and Projects tabs to find the list by name. If no list is named,
   use the list with ID `inbox` (named "Inbox").
2. Append one row to **Tasks**:
   `c<current epoch milliseconds>` | list ID | title | notes | due or empty | `TRUE`/`FALSE` | `FALSE` | (empty) | (empty) | created time.
3. To tick a task off: set Done to `TRUE` and Done at to the current ISO time.
   To un-tick: Done `FALSE`, Done at empty.
4. To delete a task, delete its row and the rows in **Subtasks** whose Task ID matches.
5. Subtasks: append to **Subtasks** with ID `c<epoch ms>`, the task's ID, the text, `FALSE`, an order number.

"What's due today?": tasks where Done is not `TRUE` and Due is today or earlier,
in Ahmed's time zone (Africa/Casablanca). Overdue first, starred first within each group.
The app picks up sheet changes the next time it opens or syncs.

## Voice (Gemini)

The mic in the app records until Ahmed taps stop, converts the recording to
16 kHz WAV and sends it to the script (`{t, ai: {audio, mime, text, listId}}`).
The script (`ai_` in Code.gs) sends the audio, today's date, the lists and the
tasks to Gemini, and gets back JSON: tasks to add (shown for him to check before
saving) and/or an answer to his question. The Gemini key lives only in Script
Properties (`GEMINI_KEY`, set from the sheet menu "Set up voice (AI key)").
Models are tried in order (`GEMINI_MODELS` in Code.gs, or a Script Property of
the same name to override). Typed requests go the same way.

## Changing the app

- Plain HTML, CSS and JavaScript, no build step: `index.html`, `styles.css`, `app.js`,
  `sw.js` (offline cache), `manifest.webmanifest`, `icons/`.
- After changing any app file, bump `VERSION` in `app.js` **and** `CACHE` in `sw.js`,
  so phones fetch the new files.
- The app saves changes as small operations (`add`, `set`, `del`) that it queues
  while offline. The script applies them and returns the full data.
- `setup.html` is the visual setup guide. It embeds a copy of `apps-script/Code.gs`;
  after editing the script, run `python3 tools/embed_script.py` to refresh it.

## Changing the script

1. Paste the new `apps-script/Code.gs` into Extensions > Apps Script in the sheet, and save.
2. Deploy > Manage deployments > edit (pencil) the existing web app > Version: **New version** > Deploy.
   Editing the existing deployment keeps the same web address, so phones stay connected.
