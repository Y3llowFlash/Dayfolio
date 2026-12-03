// Dry run only. Nothing in this module writes files or connects to a workspace.
// node tools/propose-routines.cjs /path/to/review.json /path/to/review.html
'use strict';
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
require('../recurrence.js');
require('../data.js');

function verifyReport(data, html) {
  // Read the report's data without executing the supplied HTML or scripts.
  const line = html.match(/^const input=(.+);\s*$/m);
  assert(line, 'Missing review calendar');
  const {days} = JSON.parse(line[1]);
  const rows = days.flatMap(day => day.items.map(item => [item.id, {...item, date: day.date}]));
  const calendar = new Map(rows);
  assert.equal(calendar.size, rows.length, 'Duplicate source ID in the report');
  assert.equal(calendar.size, data.tasks.length, 'Calendar size differs from backup');
  for (const task of data.tasks) {
    const item = calendar.get(task.id);
    assert(item, 'Missing task in report: ' + task.id);
    for (const key of ['title','date','area','duration','due','sourceKeys','reviewKeys','sourceRole','requiredEnergy']) {
      assert.deepEqual(item[key], task[key], 'Report differs for ' + task.id + ' / ' + key);
    }
  }
  const targets = days.flatMap(day => day.goals.map(title => [day.date, title]));
  assert.deepEqual(targets.sort(), data.goals.map(g => [g.due, g.title]).sort(), 'Goal targets differ');
}

const routineTypes = {japanese:'daily', exercise:'weekdays', reading:'daily', journal:'daily', review:'weekly'};
const phases = ['research', 'script', 'record', 'edit', 'publish'];
const byDate = (a, b) => a.date.localeCompare(b.date);

function definition(id, rows, repeat, video = false) {
  assert(rows?.length, 'Missing rows for ' + id);
  const sourceIds = {}, exceptions = {};
  const start = video ? rows[0].due : rows[0].date;
  const series = {...rows[0], id, date:start, done:false, repeat, sourceIds};
  for (const task of rows) {
    const key = video ? task.due : task.date;
    assert(!sourceIds[key], 'Duplicate source date for ' + id);
    sourceIds[key] = task.id;
    const patch = {};
    if (task.done) patch.done = true;
    if (video) {
      const {date, title, cycleId, proposedTarget} = task;
      assert.equal(proposedTarget, key, 'Ambiguous publication target');
      Object.assign(patch, {title, cycleId, proposedTarget});
      if (date !== key) patch.date = date;
    }
    if (Object.keys(patch).length) exceptions[key] = patch;
  }
  if (Object.keys(exceptions).length) series.exceptions = exceptions;
  return series;
}

function propose(data) {
  assert(globalThis.FolioData.validate(data), 'Invalid backup');
  assert(!data.series?.length, 'Only explicit review records can be converted');
  const {start, end} = data.reviewNotes.proposedSchedule;
  assert(/^\d{4}-\d\d-\d\d$/.test(start) && /^\d{4}-\d\d-\d\d$/.test(end) && start <= end, 'Invalid review dates');
  const candidate = structuredClone(data);
  const routines = new Map(), videos = new Map();
  candidate.tasks = candidate.tasks.filter(task => {
    const routine = task.projectId === 'personal-routines' && task.area === 'Personal';
    const video = task.projectId === 'personal-video' && task.area === 'Content';
    if (!routine && !video) return true;
    const group = routine ? routines : videos;
    const key = routine ? task.routineId : task.phase;
    assert(routine ? Object.hasOwn(routineTypes, key) : phases.includes(key), 'Unexpected review group');
    if (!group.has(key)) group.set(key, []);
    group.get(key).push(task);
    return false;
  });
  candidate.series = [];
  for (const [key, frequency] of Object.entries(routineTypes)) {
    const rows = routines.get(key)?.sort(byDate);
    assert(rows, 'Missing routine: ' + key);
    const repeat = {frequency};
    if (frequency === 'weekdays') {
      repeat.weekdays = [...new Set(rows.map(t => new Date(t.date + 'T12:00:00Z').getUTCDay()))].sort();
      assert.equal(repeat.weekdays.length, 5, 'Review the proposed exercise days');
    }
    candidate.series.push(definition('routine-' + key, rows, repeat));
  }

  // Publication dates provide a stable cycle key. The four preparation stages
  // can fall on irregular dates, even before the first publication.
  const targets = videos.get('publish')?.map(t => t.due).sort();
  assert(targets?.length, 'Missing publication dates');
  for (const phase of phases) {
    const rows = videos.get(phase)?.sort((a,b) => a.due.localeCompare(b.due));
    assert.deepEqual(rows?.map(t => t.due), targets, 'Incomplete video cycles');
    const repeat = {frequency:'biweekly', until:targets.at(-1)};
    candidate.series.push(definition('video-' + phase, rows, repeat, true));
  }
  candidate.settings.areaDaysOff = {...candidate.settings.areaDaysOff, Personal:[]};
  assert(globalThis.FolioData.validate(candidate), 'Proposal failed backup validation');

  // Fail closed if cadence, date overrides or template metadata would be lossy.
  const expanded = globalThis.FolioRecurrence.expand(candidate, start, end);
  const reconstructed = [...candidate.tasks, ...expanded.map(({seriesId, occurrenceDate, ...task}) => task)];
  const byId = new Map(reconstructed.map(t => [t.id, t]));
  assert.equal(byId.size, reconstructed.length, 'Duplicate ID after projection');
  assert.equal(byId.size, data.tasks.length, 'Projection count changed');
  for (const row of data.tasks) {
    const actual = byId.get(row.id);
    assert(actual, 'Missing source ID: ' + row.id);
    assert.deepEqual(actual, row, 'Source data changed for ' + row.id);
  }
  return candidate;
}

module.exports = {propose, verifyReport};
if (require.main === module) {
  const [json, html] = process.argv.slice(2);
  assert(json && html, 'Supply the review JSON and HTML paths');
  const source = JSON.parse(readFileSync(json, 'utf8'));
  verifyReport(source, readFileSync(html, 'utf8'));
  const result = propose(source);
  console.table(result.series.map(s => ({series:s.id, frequency:s.repeat.frequency,
    start:s.date, until:s.repeat.until || 'open', sourceIDs:Object.keys(s.sourceIds).length})));
  console.log('Dry run only. Matched', source.tasks.length, 'tasks and', source.goals.length,
    'goals. Exercise weekdays, weekly review day and video dates remain proposals.');
}
