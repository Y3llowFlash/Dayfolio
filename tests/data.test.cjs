const assert = require('node:assert/strict');
const { test } = require('node:test');
require('../data.js');

const { validate } = globalThis.FolioData;
function fixture() {
  return {
    version: 1, theme: 'dark', sample: false,
    settings: {available: 240, recovery: 30, daysOff: [0, 6], offDates: ['2028-02-29']},
    checkins: {'2026-12-01': {mental: 3, note: 'Review the opening chapter.'}},
    goals: [{id: 'g', title: 'Finish book', area: 'Personal', due: '2027-01-01'}],
    tasks: [{id: 't', title: 'Read chapter', area: 'Personal', goalId: 'g', duration: 30,
      priority: 'medium', done: false, creative: 1, mental: 2}]
  };
}

test('accepts a version 1 backup with optional fields and extra JSON metadata', () => {
  const state = fixture();
  state.metadata = { source: 'Offline test' };
  assert.equal(validate(JSON.parse(JSON.stringify(state))), true);
});

test('rejects invalid references, duplicate IDs, impossible dates and invalid limits', () => {
  for (const update of [
    s => s.tasks.push(s.tasks[0]), s => s.goals.push(s.goals[0]),
    s => s.tasks[0].goalId = 'missing', s => s.tasks[0].duration = 0,
    s => s.tasks[0].mental = 6, s => s.tasks[0].done = 1,
    s => s.settings.daysOff = [7], s => s.settings.offDates = ['2027-02-29'],
    s => s.checkins['2026-12-01'].creative = '2', s => s.version = 2
  ]) {
    const state = fixture();
    update(state);
    assert.equal(validate(state), false);
  }
});

test('rejects inherited record fields and reserved keys anywhere in backup JSON', () => {
  const state = fixture();
  assert.equal(validate(Object.create(state)), false);
  for (const key of ['__proto__', 'constructor', 'prototype']) {
    state.metadata = { children: [Object.fromEntries([[key, {unexpected: true}]])] };
    assert.equal(validate(JSON.parse(JSON.stringify(state))), false);
    assert.equal({}.unexpected, undefined);
  }
});

test('legacy workspaces keep unassigned items, custom metadata and cross-area goal links', () => {
  const state = fixture();
  state.tasks[0].area = 'ITPEC';
  state.goals[0].projectId = '';
  state.tasks[0].projectId = '';
  state.tasks[0].date = '';
  state.tasks[0].extra = {note: 'Retained'};
  const original = JSON.stringify(state);
  assert.equal(validate(state), true);
  assert.equal(JSON.stringify(state), original);
  state.projects = [];
  assert.equal(validate(state), true);
});

test('tasks and goals can reference a project in their own area', () => {
  const state = fixture();
  state.projects = [{id: 'p', title: 'Reading', area: 'Personal', sample: true, metadata: {tag: 'Books'}}];
  state.tasks[0].projectId = 'p';
  state.goals[0].projectId = 'p';
  assert.equal(validate(state), true);
});

test('rejects project links to missing projects and projects in other areas', () => {
  for (const group of ['tasks', 'goals']) {
    const state = fixture();
    state[group][0].projectId = 'p';
    assert.equal(validate(state), false);
    state.projects = [{id: 'p', title: 'Research', area: 'University'}];
    assert.equal(validate(state), false);
    state[group][0].projectId = null;
    assert.equal(validate(state), false);
  }
});

test('invalid project records and duplicate project IDs are rejected', () => {
  const project = {id: 'p', title: 'Reading', area: 'Personal'};
  for (const projects of [null, {}, [null], [project, {...project, area:'ITPEC'}],
    [{...project, sample: 1}], [{...project, area: ''}], [{...project, title: '  '}]]) {
    assert.equal(validate({...fixture(), projects}), false);
  }
});

test('restore review counts projects in incoming and current planners before replacing', async t => {
  const backup = fixture();
  backup.projects = [{id:'p', title:'Reading', area:'Personal'}];
  const input = {files:[{name:'backup.json', size:512, text:async () => JSON.stringify(backup)}], isConnected:true};
  const controls = {'folio-backup-file':input};
  for (const id of ['folio-export', 'folio-import', 'folio-restore-confirm', 'folio-restore-cancel']) controls[id] = {};
  const previous = globalThis.document;
  globalThis.document = {getElementById: id => controls[id]};
  t.after(() => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  });
  let review, restored;
  globalThis.FolioData.bind({state:fixture(), esc:x=>x, modal:(_title,html)=>{review=html;},
    replaceState:s=>{restored=s;}, closeModal(){}, toast(){}});
  await input.onchange();
  assert.match(review, /contains 1 task, 1 goal, 1 project,/);
  assert.match(review, /current planner contains 1 task, 1 goal, 0 projects,/);
  assert.equal(restored, undefined);
  controls['folio-restore-confirm'].onclick();
  assert.deepEqual(restored, backup);
});

test('V2 fields round trip in a version 1 backup alongside legacy check-ins', () => {
  const state = fixture();
  state.settings.futureEnergyPercent = 0;
  Object.assign(state.checkins['2026-12-01'], {energy:3, energyPercent:0});
  Object.assign(state.tasks[0], {fixed:true, date:'2026-12-01', appointmentTime:'09:30', requiredEnergy:100,
    lighter:{title:'Read one page', duration:5, requiredEnergy:0, custom:'preserve'}});
  state.tasks.push({...state.tasks[0],id:'child',fixed:false,appointmentTime:undefined,
    lighterFor:'t',lighterDate:'2026-12-01'});
  const original = JSON.stringify(state);
  assert.equal(validate(JSON.parse(original)),true);
  assert.equal(JSON.stringify(state), original);
});

test('validates adaptive fields without assigning an energy threshold to old tasks', () => {
  const state = fixture();
  assert.equal(validate(state),true);
  assert.equal(Object.hasOwn(state.tasks[0],'requiredEnergy'),false);
  for(const update of [
    s=>s.tasks[0].requiredEnergy=null, s=>s.tasks[0].requiredEnergy=101, s=>s.settings.futureEnergyPercent=-1,
    s=>s.checkins['2026-12-01'].energyPercent=42.5, s=>s.tasks[0].fixed=true,
    s=>Object.assign(s.tasks[0],{fixed:true,date:'2027-01-01',appointmentTime:'25:00'}),
    s=>s.tasks[0].lighter={title:'',duration:1,requiredEnergy:0},
    s=>s.tasks[0].lighter={title:'Small action',duration:0,requiredEnergy:20},
    s=>s.tasks[0].lighter={title:'Small action',duration:1,requiredEnergy:'20'},
    s=>s.tasks[0].lighterDate='2027-02-29', s=>s.tasks[0].lighterFor=' '
  ]) {
    const next=fixture(); update(next); assert.equal(validate(next),false);
  }
});
