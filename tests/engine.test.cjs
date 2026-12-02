const test = require("node:test");
const assert = require("node:assert/strict");
const e = require("../engine.js");
const day = e.addDays(e.today(), 5);
const tomorrow = e.addDays(day, 1);
function task(id, extra = {}) {
  return { id, title: id, area: "Work", duration: 45, priority: "medium", date: day, mental: 3, creative: 3, anchor: "", assignee: "", done: false, ...extra };
}
function state(...tasks) {
  return { tasks, settings: { available: 75, recovery: 30, offDates: [], daysOff: [] }, checkins: {}, goals: [] };
}

test("local calendar arithmetic crosses leap days, DST changes and year boundaries", () => {
  assert.equal(e.addDays("2024-02-28", 2), "2024-03-01");
  assert.equal(e.addDays("2025-12-31", 1), "2026-01-01");
  assert.equal(e.addDays("2026-03-07", 2), "2026-03-09");
  assert.throws(() => e.addDays("2025-02-29", 1));
});

test("check-in reserves recovery, preserves usable time independently of energy, and tracks each effort limit", () => {
  const s = state();
  s.checkins[day] = { available: 105, recovery: 5, energy: 2, mental: 1, creative: 4 };
  assert.deepEqual(e.capacity(s, day), { available: 105, recovery: 5, minutes: 100, mental: 1, creative: 4, off: false });
  s.settings.offDates.push(day);
  assert.equal(e.capacity(s, day).minutes, 0);
});

test("workload counts personal unfinished tasks and peak demands", () => {
  const s = state(task("one", { mental: 5 }), task("two", { creative: 4 }), task("elsewhere", { date: tomorrow }),
    task("delegated", { assignee: "Mya" }), task("complete", { done: true }));
  assert.deepEqual(e.workload(s, day), { minutes: 90, mental: 5, creative: 4, count: 2 });
});

test("protects due work and priority, considers existing work and other proposals", () => {
  const s = state(task("low", { priority: "low" }), task("high", { priority: "high" }), task("due", { due: day }),
    task("existing", { date: tomorrow }));
  const copy = JSON.stringify(s);
  assert.deepEqual(e.propose(s, day).moves.map(m => [m.id, m.to]), [["high", e.addDays(day, 2)], ["low", e.addDays(day, 3)]]);
  assert.equal(JSON.stringify(s), copy);
});

test("daily effort, days off, duration and deadline can rule out a move", () => {
  const s = state(task("art", { due: e.addDays(day, 2), creative: 5 }));
  s.checkins[day] = { mental: 1 };
  s.checkins[tomorrow] = { creative: 2 };
  s.settings.offDates.push(e.addDays(day, 2));
  const result = e.propose(s, day);
  assert.deepEqual(result.moves, []);
  assert.ok(result.warnings.some(v => v.includes("day off")));
  assert.ok(result.warnings.some(v => v.includes("no fitting day")));
});

test("apply checks each selected move against current capacity and provenance", () => {
  const s = state(task("a"), task("b"), task("c"));
  const [b, c] = e.propose(s, day).moves;
  const result = e.applyProposal(s, day, [{ ...b, to: day }, c]);
  assert.deepEqual(result, { applied: ["c"], skipped: ["b"] });
  assert.equal(s.tasks[1].date, day);
  s.tasks[1].assignee = "Ari";
  assert.deepEqual(e.applyProposal(s, day, [b]), { applied: [], skipped: ["b"] });
});

test("past work never moves into the past and overdue deadlines stay visible", () => {
  const past = e.addDays(e.today(), -10);
  const s = state(task("catch up", { date: past }), task("late", { date: past, due: past }));
  const p = e.propose(s, past);
  assert.equal(p.moves[0].to, e.today());
  assert.ok(p.warnings.some(v => v.includes("overdue")));
});

test("weekly days off and blocked future search end without redating tasks", () => {
  const s = state(task("work"));
  s.settings.daysOff = [0, 1, 2, 3, 4, 5, 6];
  assert.deepEqual(e.propose(s, day).moves, []);
  assert.equal(s.tasks[0].date, day);
});

test("a goal-only target protects the day and orders equally important tasks", () => {
  const s = state(task("flex"), task("linked", { goalId: "g" }));
  s.goals.push({ id: "g", due: tomorrow });
  assert.deepEqual(e.propose(s, day).moves.map(m => m.id), ["flex"]);
  s.goals[0].due = day;
  s.settings.offDates.push(day);
  const result = e.propose(s, day);
  assert.deepEqual(result.moves.map(m => m.id), ["flex"]);
  assert.ok(result.warnings.some(w => w.includes("goal target date") && w.includes(day)));
});

test("the earlier goal cutoff prevents moves beyond it without rewriting either date", () => {
  const s = state(task("linked", { goalId: "g", due: e.addDays(day,4) }));
  s.goals.push({ id: "g", due: tomorrow });
  s.settings.offDates = [day,tomorrow];
  const saved = JSON.stringify(s);
  const result = e.propose(s, day);
  assert.deepEqual(result.moves, []);
  assert.ok(result.warnings.some(w => w.includes("no fitting day") && w.includes("goal target date")));
  assert.equal(JSON.stringify(s), saved);
});

test("an earlier task deadline takes precedence and invalid dates are ignored", () => {
  const s = state(task("linked", { goalId: "g", due: tomorrow }));
  s.goals.push({ id: "g", due: e.addDays(day,4) });
  s.settings.offDates = [day,tomorrow];
  const result = e.propose(s, day);
  assert.deepEqual(result.moves, []);
  assert.ok(result.warnings.every(w => !w.includes("goal target date")));
  s.tasks[0].due = "2025-02-30";
  assert.equal(e.propose(s, day).moves[0].to, e.addDays(day,2));
  s.goals[0].due = "bad";
  assert.equal(e.propose(s, day).moves[0].to, e.addDays(day,2));
});

test("an unbounded low-priority task yields its slot to a higher priority task", () => {
  const s = state(task("flex", {priority:"low"}), task("important", {priority:"high"}));
  assert.deepEqual(e.propose(s,day).moves.map(m => m.id), ["flex"]);
});

test("calendar neighbors stop at both four-digit year boundaries", () => {
  assert.equal(e.addDays(e.minDate,-1),null);
  assert.equal(e.addDays(e.maxDate,1),null);
  assert.equal(e.addDays("0004-02-28",1),"0004-02-29");
  assert.equal(e.addDays("0099-12-31",1),"0100-01-01");
  assert.equal(e.isDate("0000-01-01"),false);
  assert.equal(e.isDate("9999-12-31"),true);
  assert.equal(e.isDate("10000-01-01"),false);
});

test("work at the end of the calendar has no out-of-range proposals", () => {
  const s=state(task("last",{date:e.maxDate}));
  s.settings.offDates=[e.maxDate];
  const p=e.propose(s,e.maxDate);
  assert.deepEqual(p.moves,[]);
  assert.ok(p.warnings.some(w=>w.includes("no fitting day")));
  s.tasks[0].date=e.addDays(e.maxDate,-1);
  s.settings.offDates.push(s.tasks[0].date);
  assert.deepEqual(e.propose(s,s.tasks[0].date).moves,[]);
});
