# Dayfolio design review

The Daily Almanac should answer two morning questions at a glance. What fits today? Where would the rest go if I confirm? This review follows those decisions from the public landing page through the Week Atlas, Reading Room and Projects.

[Open the design preview](https://dayfolio--phase-2e-x874sa7a.web.app/) · [Try the fictional workspace](https://dayfolio--phase-2e-x874sa7a.web.app/demo/)

## Prioritized audit

Three GPT-6.2 Astra agents contributed interaction and performance analysis, a productivity review, and independent design critique. The pre-edit walkthrough used the deployed landing page and guest planner. It included creating and editing fictional work, completing a task, trying low energy, approving and cancelling moves, planning a week, switching sections and themes, and finding work among eleven projects. These were expert walkthroughs using student, creative and multi-project scenarios. The measurements describe the runs below.

| Priority | Direct observation on the live release | Design judgment and resulting change |
| --- | --- | --- |
| 1 | At 15% energy, 295 workable minutes competed with 25 recommended minutes. On the 390 px phone layout the weekly board started at y=979, below Confirm. | Give suggested work the stronger type. Show time available after recovery as a budget, distinguish fixed and due work, and list destinations and counts before approval. A saved week can now preview moves at its existing energy. |
| 2 | Reversing the dial repeatedly produced 69 concurrent animations on desktop and 67 on mobile. At 390 px, the confirmation area shifted 18 px and the week heading shifted 32 px. | Keep numerical feedback immediate. Reuse the same task cards, measure their positions together, and cancel each superseded animation. Reserve space for changing summaries and destinations. |
| 3 | Adding a task presented eight inputs, four more disclosure headings and a Save button around y=764 on mobile. | Start with title, date, duration and energy. Area, priority, appointments, links, lighter alternatives and assignment remain in Task options. Editing exposes the existing configuration, and invalid fields open their containing disclosures. |
| 4 | In an eight-move review, the optional lighter action and approval controls fell below the initial viewport. The dark dialog's close button had an accessible name and an empty visible face. | Put protected deadlines and optional work ahead of the move list. Keep the action row within reach while the choices scroll. Show a visible close glyph and include newly created lighter tasks in the final confirmation. |
| 5 | The Week Atlas displayed mostly date numbers for unselected days on mobile. Projects offered a picker with 16 names in the multi-project scenario. Focus hid the selected task's energy requirement in its details. | Show planned minutes and a capacity bar for each week day. Show personal and delegated open counts alongside project names, scheduled dates on their task lists, and energy or appointment time at the point of execution. |
| 6 | The landing slider repeated the chosen percentage as its threshold. Trying the sample and opening the demo were separate actions. Theme changes also rebuilt the current view. | Give the sample a task, a duration and a route into that day's guest preview. Keep navigation and the open view mounted across theme changes. |

**Speculative opportunities deferred.** Search across projects may become valuable with a much larger catalog. Eleven projects exposed a need for workload context first. The evidence also supported keeping Goals and the Reading Room's editorial structure. No new productivity score, streak or scheduling rule was needed.

## Motion and accessibility

The dial, eligibility count and accessible value update together on input. A card moving to a new day travels from its current on-screen position for 230 ms. Reversing the dial redirects that card mid-flight. The remaining-work list reveals as a group over 170 ms. Derived values and confirmation are immediately available during both transitions.

At reduced motion, the planner applies the new value and placement immediately. The date labels, incoming status, planned minutes and destination summary communicate what changed without movement. Keyboard users can preview at the saved energy, review move selections and return to the control that opened a dialog. Theme switching preserves the open view and its scrollable regions.

## Independent critique and refinements

The reviewer tested the first candidate separately from the implementers. A second pass reproduced the findings against the revised interface.

| First-pass finding | What the reviewer verified afterward |
| --- | --- |
| Selecting a lighter action left it out of the confirmation text. | The eight-move example changed to “Confirm 15% · 8 moves + 1 new task.” |
| A proposed eighth day fell outside the captioned range. The initial board also showed saved dates beside a possible-moves summary. | The caption included the final rendered Thursday. “Saved dates” and “Preview dates” distinguished the views, and the preview could open at the saved 50%. |
| Two demo entry links discarded the landing slider setting. | All four links carried 15% into the demo. Cancelling restored the sample's saved 50%. |
| An action extended 3 px past a 320 px viewport. | The full document fit at 320 px and the actions remained reachable. |
| The 16-option project picker lacked workload context. | The picker distinguished seven open personal tasks, delegated work and empty projects. Desktop matched the mobile labels. |

A final typography pass addressed the reviewer's remaining concern about the size of the 295-minute budget. The budget now follows its label in body type, while suggested minutes lead the recommendation line.

## Before and after

The images use the same fictional field-guide workspace and matching viewport sizes. The low-energy and dark examples use 15%. The videos show the same sequence of changes on the week board. They are short captures of rendered frames and are useful for comparing placement, labels and direction. Timing was measured separately in Chrome.

| Workflow | Live baseline | Design preview |
| --- | --- | --- |
| Desktop morning, saved at 50% | [Today](media/before/desktop-today.png) | [Today](media/after/desktop-today.png) |
| Mobile low-energy morning | [15% day](media/before/mobile-low.png) | [15% day](media/after/mobile-low.png) |
| Desktop weekly redistribution | [Week](media/before/desktop-week.png) | [Week](media/after/desktop-week.png) |
| Dark mobile review | [Review](media/before/mobile-review.png) | [Review](media/after/mobile-review.png) |
| Dark mobile Today | [Today](media/before/mobile-dark.png) | [Today](media/after/mobile-dark.png) |
| Weekly redistribution, 100% → 15% → 40% → 85% | [Play recording](media/before/weekly-preview.webm) | [Play recording](media/after/weekly-preview.webm) |

## Verification

- **Final independent verdict.** The reviewer cleared the candidate for user preview. At 0%, the final rendered screen led with “Room to rest” and “No flexible work fits.” At 15%, “25 min suggested” was prominent, with “Time budget 295 min” in smaller supporting type. Both fit the 390 px screen width.
- **Scheduling and storage.** All 48 Node tests passed. The standalone browser workflow passed task editing, completion, check-in, protected deadlines and move approval with zero external HTTP requests. Upgrading a workspace from the prior release passed three-view edits, project linking, deletion, backup download and restore.
- **Layout and input.** Actual Chrome passed 56 view, theme and width combinations at 320, 390, 768 and 1280 px. Additional checks exercised 1440 px desktop, touch-emulated dragging and tapping, keyboard controls, interrupted movement, palette contrast and reduced motion. Cancelling restored dates and 50% energy. Confirming 40% moved six sample tasks. Partial approval kept unchecked tasks on their saved dates.
- **Safari.** Actual macOS Safari 27.2 exercised desktop and 390 px layouts, both themes, the landing handoff, eight-day previews, cancellation, partial confirmation, task editing, focus return, project counts and guest reload. Previewing made zero workspace storage writes in the Safari check.
- **Accounts and isolation.** Both Auth and Firestore emulator tests and the two-profile Chrome account workflow passed. Tests covered Google sign-in through the emulator, owner-only access, versioned writes, cross-device updates, remote invalidation of an open review, offline conflict recovery, legacy import, account switching, guest separation and deletion. Account data and the scheduling engine kept their existing format.
- **Hosted preview.** The Firebase preview channel serves only the fictional planner. Its policy blocks network connections from the document, and the account bundle is excluded. The application code, routes and fonts are checked against the published channel. The pre-design recovery tag is `phase-2e-pre-design` at `6b52ccf`. The candidate branch is `phase-2e-design-preview`.

**Limits.** Mobile layout and input checks used desktop browsers with narrow viewports and Chrome touch emulation. A physical phone, a screen reader listening session, and reduced motion in Safari at the operating-system level remain unverified. The full week board still requires vertical scrolling on a 390 px phone. The summary above Confirm gives the destinations before that scroll. No signed-in production workspace was used for testing.

## Interaction measurements

The comparison used Chrome 158, the same fictional data, bundled fonts and a short repeated sequence of keyboard-driven dial changes. Each pair below shows production followed by the preview. Handler time measures the synchronous cost of a change. The next animation-frame callback includes waiting for the display refresh. These short samples measure this workflow on this Mac.

| Measurement | Desktop, 1440 × 900 | Mobile layout, 390 × 844 | Mobile layout, 4× CPU slowdown |
| --- | --- | --- | --- |
| Median input handler | 2.8 → 1.7 ms | 3.1 → 1.1 ms | 8.6 → 5.0 ms |
| 95th-percentile input handler | 3.3 → 2.6 ms | 3.5 → 1.7 ms | 11.5 → 7.7 ms |
| Peak simultaneous animations | 69 → 14 | 67 → 5 | 67 → 5 |
| 95th-percentile next frame | 17.6 → 17.7 ms | 17.1 → 17.6 ms | 17.6 → 17.6 ms |

On mobile, the confirmation area settled at y=682, the week heading at y=788 and the board at y=910. All three held their position through the input sequence. On production the same controls moved by 18, 32 and 18 px respectively. The measured gain was in input processing and visual stability. Frame timing stayed close to one refresh interval.
