# Dayfolio

Dayfolio supports a portable planner and a private, synchronized web workspace.

## Online workspace

Open **Your workspace** and sign in with Google. A new account opens an empty planner. Changes sync between signed-in devices. If two devices save competing edits, export a copy if needed and choose which version to keep. Offline changes stay in the open tab until the connection returns. Sign out from the account controls when using a shared computer.

For a planner opened as a local HTML file, open the original file in the same browser, go to **Settings → Local backup → Download backup**, then choose **Import backup** in the signed-in workspace. Review the destination before confirming. **Import from this browser** works for legacy data on the same web origin. The original local workspace remains available.

## Portable planner

Open **Dayfolio.html** to use the standalone planner. It works offline and includes its fonts. Reopen it at the same path in the same browser profile to keep using your saved workspace.

## Using the planner

- **Today** opens on the current date. Tap or drag the numbered energy dial, or use its arrow keys, to preview a level. Choose **Record check-in** or **Save check-in** to set mental and creative capacity, available time, recovery, and an optional note. The date heading opens another day.
- **Plan** shows the selected week, month, or day. Select a date to read its tasks and energy notes. Proposed arrivals use a dashed outline. Open **Review redistribution**, read the reasons and destinations, select the moves you want, and confirm. Only confirmed moves change task dates.
- **Focus** opens a single unfinished personal task. Choose the focus control beside a task to work on it, or use **Choose another task** in the reading room. **Mark complete** updates the original task, its linked goal, and its daily anchor.
- **Goals** shows target dates and progress from linked tasks. Expand a goal to view its tasks or add linked work directly.
- **Projects** groups tasks and goals within Mathgician, ITPEC, University, Content, and Personal. Named projects are optional. Existing work without a project appears under **Unfiled work** in its area. Deleting a project returns its entries to that area.
- **All tasks**, available from Plan and the footer, includes unscheduled work and filters for area, ownership, completion, and schedule. A task can have a duration, priority, deadline, separate mental and creative demands, a project, a goal, an assignee, and an anchor.
- **Settings**, in the top bar, holds default time budgets, recovery, recurring and specific days off, and backup tools. The theme button switches between sepia and dark. **Start fresh** in the footer removes the example content after confirmation.

The daily anchors are **Show up**, **Reach out**, and **Build**. Open one in Today to link an existing task for that day or create a task. Completing a linked task marks that anchor complete for the day.

## Scheduling

Dayfolio reserves recovery minutes, then applies 60%, 70%, 80%, 90%, or 100% of the remaining minutes at energy levels one through five. Without a check-in, the planner uses the default time budget and assumes full energy and effort capacity. Days off have zero work capacity. Only unfinished tasks assigned to you count toward your workload. An assignee records a handoff and releases those minutes.

The scheduler protects tasks due on or before the selected day, including deadlines inherited from linked goals. It considers other work by priority, effective deadline, and anchor status. It looks up to 28 days ahead for dates with time and effort capacity before or on the deadline, taking other commitments and proposed moves into account. Earlier unfinished work can move to the current day or later. A conflict with no fitting date appears for manual review. Confirmation checks the chosen moves again.

The standalone planner uses local scheduling rules and whole-day time budgets. Its scope is personal planning on one browser and device.

## Existing workspaces and backups

Dayfolio uses the original version-one browser storage key and accepts previous JSON backups. Opening an existing workspace preserves the saved records. Project information is added when used. Older workspaces can include custom areas.

In **Settings → Local backup**, choose **Download backup** to save your data as JSON. A restore previews its contents and asks for confirmation before replacing the current workspace. Use a JSON backup to move between browsers, devices, or file locations. A storage warning indicates that edits are being held in memory.

The separate previous-version ZIP contains the original application, its source, and file restoration instructions. Personal records live in browser storage or your exported JSON backup.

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
