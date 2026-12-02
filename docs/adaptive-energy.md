# Adaptive energy planning

The pre-upgrade production release is tagged `phase-2d-pre-upgrade`. The browser planner, the portable HTML and the guest demo share one scheduling engine. A preview is derived from the confirmed workspace and the selected day. It never changes stored dates.

## Decisions

- Percentage and minutes answer different questions. An explicit task threshold is inclusive. Available work time is the day's minutes less reserved recovery. Days off have zero flexible minutes. Separately recorded mental and creative limits continue to constrain their corresponding demands.
- Fixed appointments reserve time before flexible work. Due and overdue work, including inherited goal deadlines, stays visible. Work that cannot fit appears as an exception or manual decision. Completed and delegated tasks remain on the calendar and do not compete for personal recommendations. The existing model has no dependency graph.
- Among eligible flexible tasks the planner considers priority, effective deadline and anchors. Future placements consider recorded or assumed energy, remaining minutes, effort limits, commitments already on the destination and earlier proposals. It balances utilization in the earliest feasible seven-day window, with an overall 28-day search bound. A task without a safe destination stays on its confirmed date for review.
- The configurable planning assumption starts at 70% when a day lacks a recorded energy value. The interface identifies an assumption separately from a check-in.
- A configured lighter alternative has its own title, duration and energy requirement. The review can create it as an independent small action. Finishing it leaves the original task open. No lighter action is required on a rest day.
- Confirmation builds a single workspace change for the check-in, selected moves and chosen lighter actions. Cancel discards the draft. Remote workspace updates invalidate an open preview. The existing Firestore compare-and-set transaction detects concurrent writes to the same workspace.

## Compatibility

The version-one backup envelope stays readable. Check-ins may have `energyPercent` (0–100); it takes precedence over the older `energy` level. The read-time conversion from levels 1 to 5 is 0%, 25%, 50%, 75% and 100%. Reading or opening an old workspace performs no migration write. Existing history and other fields survive the next explicit edit. Tasks can have an optional `requiredEnergy`. A missing value means “unspecified” and has no percentage threshold. At 0%, unassessed tasks wait for review unless the user explicitly designates a zero-energy action. No threshold is inferred from duration or old effort attributes.

## Interaction reference

The inspected Muse guest demo moved individual cards between day columns before confirmation, kept its timed appointments in place and marked confirmed arrivals. The sampled guest fixture and destination days varied from the counts supplied in the brief. Dayfolio calculates placements from actual tasks and constraints.
