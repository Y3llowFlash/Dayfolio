# Dayfolio

Dayfolio supports a portable planner and a private, synchronized web workspace.

## Online workspace

Open **Your workspace** and sign in with Google. A new account opens an empty planner. Changes sync between signed-in devices. If two devices save competing edits, you can export the unsynced copy. A conflicting adaptive plan requires reviewing the latest cloud schedule again. Offline changes stay in the open tab until the connection returns. Sign out from the account controls when using a shared computer.

For a planner opened as a local HTML file, open the original file in the same browser, go to **Settings → Local backup → Download backup**, then choose **Import backup** in the signed-in workspace. Review the destination before confirming. **Import from this browser** works for legacy data on the same web origin. The original local workspace remains available.

## Portable planner

Open **Dayfolio.html** to use the standalone planner. It works offline and includes its fonts. Reopen it at the same path in the same browser profile to keep using your saved workspace.

## Using the planner

- **Today** shows a 0–100% energy dial. Drag, tap, or use the arrow keys to see eligible actions and preview the week's individual task cards. Use **Check-in details** for mental and creative capacity, available time, recovery, or a note. **Confirm** applies the displayed energy and proposed moves. **Review individually** lets you keep selected dates and opt into a configured lighter action. **Cancel preview** restores the confirmed board.
- **Plan** shows the selected week, month, or day. Select a date to read its tasks and energy notes. Proposed arrivals use a dashed outline. Open **Review redistribution**, read the reasons and destinations, select the moves you want, and confirm. Only confirmed moves change task dates.
- **Focus** opens a single unfinished personal task. Choose the focus control beside a task to work on it, or use **Choose another task** in the reading room. **Mark complete** updates the original task, its linked goal, and its daily anchor.
- **Goals** shows target dates and progress from linked tasks. Expand a goal to view its tasks or add linked work directly.
- **Projects** groups tasks and goals within Mathgician, ITPEC, University, Content, and Personal. Named projects are optional. Existing work without a project appears under **Unfiled work** in its area. Deleting a project returns its entries to that area.
- **All tasks**, available from Plan and the footer, includes unscheduled work and filters for area, ownership, completion, and schedule. Flexible tasks can have a minimum energy percentage, separate mental and creative demands, duration, priority, deadline, project, goal, assignee and anchor. A fixed appointment keeps its date and can include a start time.
- **Settings**, in the top bar, holds default time budgets, recovery, recurring and specific days off, and backup tools. The theme button switches between sepia and dark. **Start fresh** in the footer removes the example content after confirmation.

The daily anchors are **Show up**, **Reach out**, and **Build**. Open one in Today to link an existing task for that day or create a task. Completing a linked task marks that anchor complete for the day.

## Recurring tasks

Choose **Repeat** in the task editor for daily, selected weekdays, weekly or every 14 days. The scheduled date starts the rule. An optional last date is inclusive. Weekly and fortnightly rules follow the starting weekday. A task deadline stays the same number of calendar days from each original occurrence.

Select an occurrence to reschedule, complete or skip just that date. Open **All tasks → Recurring tasks** to manage a whole series or restore a skip. A manual move onto a second occurrence shows a warning and keeps both distinct. Redistribution avoids that collision automatically. Editing the series checks that every existing exception and source ID still has a valid original date.

**Plan** can show any month. **All tasks**, **Goals** and **Projects** include occurrences in the selected month alongside all ordinary tasks. Past occurrences stay on their calendar pages without adding an unlimited backlog to Today.

New workspaces keep Saturday and Sunday free for business. In **Settings → Days off by area**, choose an area and check the days it should exclude. Personal defaults to all seven days available. Specific dates off apply to every area. Eligible areas share the same available minutes after recovery.

## Scheduling

The time budget is available minutes minus recovery. Dayfolio checks energy eligibility separately, protects appointments and deadlines, and balances proposed moves against work already on future days. Settings includes the default energy assumption for dates without a recorded level. The initial assumption is 70%. Further details, including the five-level migration and rest-day behavior, are in the [adaptive planning design](docs/adaptive-energy.md).

## Existing workspaces and backups

Dayfolio uses the original version-one browser storage key and accepts previous JSON backups. Opening an existing workspace preserves the saved records. No task is converted on opening a backup. Optional `series` stores task templates, rules, original date to source ID mappings and exceptions. Generated occurrences are never saved as additional tasks. The weekly overrides in `settings.areaDaysOff` use Sunday as day zero. Older clients cannot display recurring entries, so use the updated client on each device. Project information is added when used. Older workspaces can include custom areas.

In **Settings → Local backup**, choose **Download backup** to save your data as JSON. A restore previews its contents and asks for confirmation before replacing the current workspace. Use a JSON backup to move between browsers, devices, or file locations. A storage warning indicates that edits are being held in memory.

The separate previous-version ZIP contains the original application, its source, and file restoration instructions. Personal records live in browser storage or your exported JSON backup.

## Review-only conversion

Run the following with the matching local review files. The tool checks the calendar and targets against the backup, builds a candidate in memory, and checks each source ID and all fields after expansion. It has no save or import action. Keep personal fixtures outside this repository and the Hosting build.

    node tools/propose-routines.cjs /path/to/Dayfolio-review.json /path/to/Dayfolio-review.html

The five routine definitions continue past the review window. Five fortnightly stage definitions cover the six proposed video cycles and stop at the last reviewed publication. The original preparation dates remain per-cycle exceptions. Exercise weekdays, weekly review day, publication dates and time splits still require review. Before any live replacement, reconcile fresh exports from both planners and obtain separate approval.

## Visual references

Dayfolio uses an original layout and interactions informed by the public energy planner and the ITPEC textbook. The three views share typography, paper and ink colors, and navigation. The Latin subsets of Newsreader and IBM Plex Sans are bundled under the SIL Open Font License. The portable file embeds both licenses, and the source includes copies under **assets/fonts**. [Muse demo](https://planner.museofficielle.co.uk/my-energy?demo=1&embed=1) · [ITPEC Textbook](https://itpectextbook.com/)

## Build and test

Open **index.html** alongside the source files for development. To build the portable file and test it, run these commands in the extracted source directory using Node 24.

    node build.mjs Dayfolio.html
    node --test tests/*.test.cjs
    node tests/browser.cjs Dayfolio.html
    node tests/screen-matrix.cjs Dayfolio.html

The browser tests use a temporary Chrome or Chromium profile. Set CHROME_PATH to the browser executable if needed. The screen matrix accepts a screenshot output directory as its second argument. To test the same-path upgrade, give the upgrade test the previous HTML from the checkpoint and the new portable HTML. It runs the upgrade on temporary copies.

    node tests/upgrade-browser.cjs path/to/previous/Dayfolio.html Dayfolio.html

## Online development

Use Node 24 and the Firebase CLI. Install the locked dependencies with lifecycle scripts disabled. The browser bundle reads the selected app’s public configuration from Firebase Hosting and verifies its project and app identifiers.

    npm ci --ignore-scripts
    npm test
    npm run build
    npm run test:rules

The rules tests need Java 21 or newer on PATH. They use the Auth and Firestore emulators with synthetic identities in `demo-dayfolio`. The emulator build (`node build-web.mjs --emulator`) writes to `dist-emulator/` and runs only on localhost. Production assets are generated separately in `dist/`.

The cloud document contains a version and a JSON workspace of up to 900,000 bytes. Firestore transactions reject conflicting versions. Workspace contents stay in page memory on the client. Deleting an account removes its workspace contents and sign-in identity. A UID-keyed deletion marker rejects delayed writes from previously signed-in devices.

## Hosting and release verification

The Firebase Hosting site `dayfolio` belongs to project `dayfolio-ad355`. Its default Standard Firestore database uses the US multi-region `nam5`. The root page links to the guest demo at `/demo/`, the private planner at `/app/` and the privacy notice at `/privacy/`. The guest planner uses fictional data and resets on reload. The build copies an explicit list of public assets into `dist/`.

    npm run test:online
    firebase deploy --project dayfolio-ad355 --only firestore:rules,hosting
    npm run verify:release

The browser test opens two temporary Chrome profiles against the Auth and Firestore emulators. The release check verifies the live public routes, fonts, assets, response headers, Firebase configuration and denial of an anonymous workspace read. The checkpoints are tagged `phase-2.0-baseline`, `phase-2a-motion`, `phase-2b-firebase` and `phase-2c-release`.
