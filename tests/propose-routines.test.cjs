'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {propose, verifyReport} = require('../tools/propose-routines.cjs');

function fixture() {
  const date = n => new Date(Date.UTC(2028, 1, 21 + n)).toISOString().slice(0, 10);
  const task = {duration:20, done:false, mental:3, creative:3, priority:'medium', due:'', proposedDate:true};
  const tasks = [{...task, id:'unchanged', title:'Work', date:date(0), area:'Mathgician', sourceKeys:['a']}];
  for (let n = 0; n < 21; n++) {
    const routines = ['reading', 'journal', 'japanese'];
    if ([0,1,2,3,4].includes(n % 7)) routines.push('exercise');
    if (n % 7 === 6) routines.push('review');
    for (const routineId of routines) {
      tasks.push({...task, id:routineId + n, title:routineId, date:date(n), routineId,
        projectId:'personal-routines', area:'Personal', done:n === 0});
    }
  }
  for (const n of [2,16]) {
    for (const phase of ['research','script','record','edit','publish']) {
      tasks.push({...task, id:phase + n, title:'Video ' + n + ' ' + phase,
        date:date(phase === 'publish' ? n : n === 2 ? 0 : 12), due:date(n), phase,
        projectId:'personal-video', area:'Content', cycleId:'v' + n, proposedTarget:date(n)});
    }
  }
  return {
    version:1, settings:{available:420, recovery:60, daysOff:[6,0], offDates:[]}, checkins:{},
    projects:[{id:'personal-routines', title:'Routines', area:'Personal'},
      {id:'personal-video', title:'Videos', area:'Content'}],
    tasks:tasks.reverse(), goals:[{id:'g', title:'Original', due:date(3), area:'Mathgician'}],
    reviewNotes:{proposedSchedule:{start:date(0), end:date(20)}}
  };
}

test('a dry run preserves IDs, prep dates, completions, choices and unrelated data', () => {
  const original = fixture();
  const source = structuredClone(original);
  const candidate = propose(source);
  assert.deepEqual(source, original);
  assert.equal(candidate.tasks.length, 1);
  assert.deepEqual(candidate.tasks[0], source.tasks.at(-1));
  assert.deepEqual(candidate.goals, source.goals);
  assert.deepEqual(candidate.reviewNotes, source.reviewNotes);
  assert.deepEqual(candidate.settings.areaDaysOff, {Personal:[]});
  assert.equal(candidate.series.length, 10);
  assert.equal(candidate.series.filter(s => !s.repeat.until).length, 5);
  assert.deepEqual(candidate.series.find(s => s.routineId === 'exercise').repeat.weekdays, [1,2,3,4,5]);
  const {expand} = globalThis.FolioRecurrence;
  const first = expand(candidate, '2028-02-21', '2028-02-21');
  assert.equal(first.filter(t => t.done).length, 4);
  assert.equal(first.filter(t => t.cycleId === 'v2').length, 4);
  assert.equal(first.find(t => t.phase === 'research').id, 'research2');
  assert.equal(expand(candidate, '2028-03-12', '2028-03-31').some(t => t.phase), false);
  assert.deepEqual(propose(source), candidate);
  assert.throws(() => propose(candidate), /explicit review/);
});

test('a dry run rejects duplicates, irregular gaps and lossy changes', () => {
  for (const mutate of [
    d => d.tasks.push({...d.tasks[0], id:'duplicate'}),
    d => d.tasks.splice(d.tasks.findIndex(t => t.id === 'journal4'), 1),
    d => d.tasks.find(t => t.id === 'journal4').extra = {new:true},
    d => d.tasks.find(t => t.id === 'journal0').extra = {templateOnly:true},
    d => d.tasks.find(t => t.id === 'script2').proposedTarget = '2028-02-24'
  ]) {
    const source = fixture();
    mutate(source);
    assert.throws(() => propose(source));
  }
});

test('HTML report data is checked without evaluating embedded scripts', () => {
  const source = fixture();
  const days = Object.entries(Object.groupBy(source.tasks, t => t.date)).map(([date, items]) =>
    ({date, items, goals:source.goals.filter(g => g.due === date).map(g => g.title)}));
  const html = '<script>throw Error()</script>\nconst input=' + JSON.stringify({days}) + ';\n';
  verifyReport(source, html);
  source.tasks[0].duration++;
  assert.throws(() => verifyReport(source, html), /Report differs/);
});
