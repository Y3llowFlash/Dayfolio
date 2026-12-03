const {test} = require("node:test");
const assert = require("node:assert/strict");
const e = require("../engine.js");
const recurrence = require("../recurrence.js");

const today = e.today();
const saturday = e.addDays(today, 13 - new Date(today + "T12:00:00").getDay());
const friday = e.addDays(saturday, -1);
const sunday = e.addDays(saturday, 1);
const monday = e.addDays(saturday, 2);
const task = (id, area, extra = {}) => ({
  id, area, title:id, date:saturday, duration:30, priority:"medium", mental:2,
  creative:2, done:false, requiredEnergy:20, ...extra
});
const board = (...tasks) => ({
  tasks, goals:[], checkins:{},
  settings:{available:420, recovery:60, daysOff:[0,6], offDates:[]}
});

test("weekends allow Personal but flag business tasks without rewriting legacy settings", () => {
  const s = board(task("study","Personal"), task("studio","Mathgician"));
  const original = structuredClone(s);
  for (const date of [saturday, sunday]) {
    assert.equal(e.capacity(s, date, "Personal").minutes, 360);
    for (const area of ["Mathgician","ITPEC","Content","Work"]) {
      assert.equal(e.capacity(s, date, area).minutes, 0);
    }
  }
  const status = e.dayStatus(s, saturday);
  assert.equal(status.partial, true);
  assert.equal(status.minutes, 360);
  assert.deepEqual(status.blocked, ["studio"]);
  const preview = e.preview(s, saturday);
  assert.deepEqual(preview.recommended, ["study"]);
  assert.deepEqual(preview.moves.map(m => [m.id,m.to]), [["studio", monday]]);
  assert.equal(preview.capacity.minutes, 360);
  assert.deepEqual(s, original);
});

test("explicit overrides and shared recovery apply to all allowed areas, specific dates close every area", () => {
  const s = board(task("run","Personal"), task("study","Learning"), task("course","ITPEC"));
  s.settings.areaDaysOff = {Personal:[6], Learning:[], ITPEC:[0]};
  s.checkins[saturday] = {available:90, recovery:45};
  const p = e.preview(s, saturday);
  assert.deepEqual(p.recommended, ["study"]);
  assert.deepEqual(p.moves.map(m => [m.id,m.to]), [["run",sunday], ["course",monday]]);
  assert.equal(p.capacity.minutes, 45);
  s.settings.offDates = [saturday];
  assert.equal(e.capacity(s, saturday, "Learning").minutes, 0);
  assert.equal(e.capacity(s, saturday).minutes, 0);
  assert.deepEqual(e.preview(s, saturday).recommended, []);
});

test("destination eligibility depends on the moving area and consumes one shared budget", () => {
  const s = board(...["Work","Personal","Personal"].map((area,i) => task(String(i), area, {
    date:friday, duration:300
  })));
  const p = e.preview(s, friday, 0);
  assert.deepEqual(p.moves.map(m => m.to), [monday,saturday,sunday]);
  const arrival = e.dayStatus(s, saturday, [s.tasks[1]]);
  assert.equal(arrival.minutes, 360);
  assert.equal(arrival.partial, true);
  s.tasks.push(task("existing","Personal",{duration:65}));
  assert.deepEqual(e.preview(s, friday, 0).moves.map(m => m.to), [monday,sunday,e.addDays(monday, 1)]);
});

test("a Personal task does not reopen business deadlines, fixed commitments or lighter alternatives", () => {
  const lighter = {title:"Quick action", duration:10, requiredEnergy:0};
  const s = board(task("personal","Personal",{due:saturday}), task("work","Work",{due:saturday}),
    task("light","Work",{lighter}), task("fixed","Work",{fixed:true}));
  const p = e.preview(s, saturday);
  assert.deepEqual(p.eligibleUrgent, ["personal"]);
  assert.deepEqual(p.fixed, ["fixed"]);
  assert.deepEqual(p.lighter, []);
  assert.equal(p.warnings.length, 3);
  assert.ok(p.warnings.every(w => !w.includes("personal")));
  assert.ok(p.warnings.some(w => w.startsWith("work") && w.includes("day off")));
});

test("duplicate occurrences are avoided even when the destination occurrence is complete", () => {
  const fields = {seriesId:"exercise"};
  const s = board(task("first","Personal",fields), task("second","Personal",{...fields, date:sunday, done:true}),
    task("third","Personal",{...fields,date:monday}), task("skipped","Personal",{skipped:true,duration:300}));
  assert.deepEqual(e.preview(s, saturday, 0).moves.map(m => m.to), [e.addDays(monday,1)]);
  assert.equal(e.workload(s, saturday).minutes, 30);
});

test("compact planning respects future routines and records only the chosen occurrence's exception", () => {
  const s = board(task("full","Personal",{date:sunday,duration:340}));
  s.series = [
    task("weekly","Personal",{repeat:{frequency:"weekly"}, sourceIds:{[saturday]:"original"}}),
    task("reserve","Personal",{date:monday, duration:340, repeat:{frequency:"weekly"}})
  ];
  const before = structuredClone(s);
  const proposal = e.preview(s, saturday, 0);
  const destination = e.addDays(monday,1);
  assert.deepEqual(proposal.moves.map(m => [m.id,m.to]), [["original",destination]]);
  assert.equal(e.capacity(s, saturday).minutes, 360);
  assert.equal(e.workload(s, monday).minutes, 340);
  const next = e.confirmPreview(s, proposal, ["original"]);
  assert.deepEqual(s, before);
  assert.equal(next.tasks.length, 1);
  assert.equal(next.projectedRecurrences, undefined);
  assert.equal(next.series[0].date, saturday);
  assert.deepEqual(next.series[0].exceptions, {[saturday]:{date:destination}});
  assert.equal(recurrence.expand(next, destination, destination)[0].id, "original");
  assert.equal(e.workload(next, saturday).minutes, 0);
  assert.equal(e.workload(next, e.addDays(saturday,7)).minutes, 30);
  s.checkins[saturday] = {energyPercent:0};
  assert.deepEqual(e.applyProposal(s,saturday,proposal.moves), {applied:["original"],skipped:[]});
  assert.deepEqual(s, next);
});

test("past-day review uses a bounded future window and never stacks a daily series", () => {
  const s = board();
  s.series = [task("daily", "Personal", {date:e.minDate,repeat:{frequency:"daily"}})];
  const p = e.preview(s, e.minDate);
  assert.deepEqual(p.moves, []);
  assert.equal(p.manual.length, 1);
  const gap = e.addDays(today, 2);
  s.series[0].exceptions = {[gap]:{skipped:true}};
  assert.equal(e.preview(s,e.minDate).moves[0].to, gap);
  assert.deepEqual(e.preview(s,e.maxDate,0).moves, []);
});
