# Dayfolio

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
