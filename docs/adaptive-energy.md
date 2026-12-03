# Adaptive energy planning

The pre-upgrade production release is tagged `phase-2d-pre-upgrade`. The browser planner, the portable HTML and the guest demo share one scheduling engine. A preview is derived from the confirmed workspace and the selected day. It never changes stored dates.

## Decisions

- Percentage and minutes answer different questions. An explicit task threshold is inclusive. Available work time is the day's minutes less reserved recovery. An area has zero flexible minutes on its days off. Eligible areas share one budget after recovery. A specific date off closes all areas. Separately recorded mental and creative limits continue to constrain their corresponding demands.
- Fixed appointments reserve time before flexible work. Due and overdue work, including inherited goal deadlines, stays visible. Work that cannot fit appears as an exception or manual decision. Completed and delegated tasks remain on the calendar and do not compete for personal recommendations. The existing model has no dependency graph.
- Among eligible flexible tasks the planner considers priority, effective deadline and anchors. Future placements consider recorded or assumed energy, remaining minutes, effort limits, commitments already on the destination and earlier proposals. It balances utilization in the earliest feasible seven-day window, with an overall 28-day search bound. A task without a safe destination stays on its confirmed date for review. The search includes recurring work already planned for each destination and avoids scheduling a second occurrence of the same series there. Confirming a move stores an exception against the original occurrence date. The Reading Room can prioritize an eligible urgent task after reserving appointment time.
- The configurable planning assumption starts at 70% when a day lacks a recorded energy value. The interface identifies an assumption separately from a check-in.
- A configured lighter alternative has its own title, duration and energy requirement. The review can create it as an independent small action. Finishing it leaves the original task open. No lighter action is required on a rest day.
- Confirmation builds a single workspace change for the check-in, selected moves and chosen lighter actions. Cancel discards the draft. Remote workspace updates invalidate an open preview. The existing Firestore compare-and-set transaction detects concurrent writes to the same workspace.

## Compatibility

The version-one backup envelope stays readable. Check-ins may have `energyPercent` (0–100); it takes precedence over the older `energy` level. The read-time conversion from levels 1 to 5 is 0%, 25%, 50%, 75% and 100%. Reading or opening an old workspace performs no migration write. Existing history and other fields survive the next explicit edit. Tasks can have an optional `requiredEnergy`. A missing value means “unspecified” and has no percentage threshold. At 0%, unassessed tasks wait for review unless the user explicitly designates a zero-energy action. No threshold is inferred from duration or old effort attributes.

## Interaction reference

The inspected Muse guest demo moved individual cards between day columns before confirmation, kept its timed appointments in place and marked confirmed arrivals. On the inspected Thursday fixture, 50% showed six recommended actions and three outgoing moves. Rest showed three lighter recommendations and six outgoing moves. At 100%, the reference also suggested bringing one task forward. The two timed appointments kept their slots. Dayfolio brings previously excluded tasks back to their confirmed day when energy rises. It leaves unrelated future commitments on their recorded dates. Dayfolio calculates placements from actual tasks and constraints.

## Release checks

In Dayfolio's fictional field-guide workspace, the confirmed day includes a printmaker appointment and a poster deadline. The starting time budget is 325 minutes, including 30 minutes of recovery. The counts below are flexible actions. The appointment and urgent deadline are displayed separately.

| Energy | Recommended actions | Proposed moves |
| --- | ---: | ---: |
| 0% | 0 | 10 |
| 15% | 2 | 8 |
| 40% | 4 | 6 |
| 50% | 5 | 5 |
| 85% | 8 | 2 |
| 100% | 9 | 1 |

Two independent Chrome profiles against the Auth and Firestore emulators verified that preview and cancellation leave the cloud revision unchanged, double submission creates one revision, and an offline conflict preserves the newer device's schedule. The responsive matrix covers both themes and reduced motion. Actual desktop Safari and Chrome were exercised at desktop and narrow viewport widths. Mobile touch was emulated in Chrome.
