const test = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../engine.js');
require('../focus.js');

const day = engine.today();
function task(id, extra = {}) {
  return { id, title: id, area: 'Personal', date: day, due: '', priority: 'medium', mental: 2, creative: 2,
    duration: 20, assignee: '', anchor: '', goalId: '', done: false, ...extra };
}
function context(tasks) {
  const state = { tasks, goals: [], checkins: { [day]: { energy: 3, mental: 3, creative: 3, available: 240, recovery: 30 } },
    settings: { available: 240, recovery: 30, offDates: [], daysOff: [] } };
  return { state, date: day, engine, planningState: state, quickEnergy: null, focusId: null, formatDate: d => d,
    esc: s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;') };
}
const render = c => globalThis.FolioFocus.screen(c);
const lead = c => render(c).match(/<h1>(.*?)<\/h1>/)[1];

test('automatically selects a recommended action and keeps deadline exceptions available manually', () => {
  const c = context([task('due today', { due: day, mental: 5 }), task('creative', { priority: 'high', creative: 5 }), task('reply')]);
  assert.equal(lead(c), 'reply');
  assert.match(render(c), /data-focus-task="due today"/);
  c.state.tasks[0].done = true;
  assert.equal(lead(c), 'reply');
  c.state.tasks[2].assignee = 'Mya';
  assert.equal(lead(c), 'A clear page.');
  c.focusId='creative';
  assert.equal(lead(c), 'creative');
});

test('explicit selection opens an undated personal task and shows real linked data', () => {
  const c = context([task('untimed', { date: '', title: '<reading>', goalId: 'goal', anchor: 'build' })]);
  c.state.goals.push({ id: 'goal', title: 'Chapter draft' });
  assert.equal(lead(c), 'A clear page.');
  c.focusId = 'untimed';
  const markup = render(c);
  assert.equal(lead(c), '&lt;reading>');
  for (const text of ['Unscheduled', 'Chapter draft', 'Build']) assert.ok(markup.includes(text));
  assert.equal(markup.match(/data-done=/g).length, 1);
});

test('a due task leads Focus when it fits alongside fixed appointments', () => {
  const c = context([task('appointment',{fixed:true,duration:180}),task('deadline',{due:day}),task('flexible')]);
  assert.equal(lead(c),'deadline');
  c.state.tasks[0].duration=205;
  assert.equal(lead(c),'A clear page.');
});

test('energy preview is read through shared capacity and does not mutate tasks', () => {
  const c = context([task('read')]);
  c.planningState = { ...c.state, checkins: { [day]: { ...c.state.checkins[day], energyPercent: 0 } } };
  c.quickEnergy = 0;
  const original = JSON.stringify(c.state);
  assert.match(render(c), /Preview · 0% · 210 min capacity/);
  assert.equal(JSON.stringify(c.state), original);
});

test('earlier linked goal protects work against a later task deadline and explains the choice', () => {
  const c = context([task('urgent goal', { goalId: 'chapter', due: engine.addDays(day, 10), priority: 'low', creative: 5 }), task('easy', { priority: 'high' })]);
  c.state.goals.push({ id: 'chapter', title: 'Release', due: day });
  assert.equal(lead(c), 'easy');
  c.focusId='urgent goal';
  assert.match(render(c), /Goal target · /);
  c.focusId=null;
  c.state.goals[0].due = engine.addDays(day, 12);
  assert.equal(lead(c), 'easy');
});

test('an explicitly focused task hands over after editing its assignee or completion', () => {
  const c = context([task('selected'), task('next')]);
  c.focusId = 'selected';
  assert.equal(lead(c), 'selected');
  c.state.tasks[0].assignee = 'Mya';
  assert.equal(lead(c), 'next');
  c.state.tasks[0].assignee = '';
  c.state.tasks[0].done = true;
  assert.equal(lead(c), 'next');
});

test('explicit energy requirements and mental or creative limits independently constrain recommendations', () => {
  const c = context([task('high creative', { duration: 30, priority: 'high', creative: 4 }), task('short')]);
  c.state.checkins[day].energyPercent = 15;
  c.state.tasks[0].requiredEnergy=15;
  c.state.checkins[day].creative = 5;
  assert.equal(lead(c), 'high creative');
  c.state.tasks[0].requiredEnergy=16;
  assert.equal(lead(c), 'short');
  c.state.tasks[0].requiredEnergy=15;
  c.state.checkins[day].creative = 2;
  assert.equal(lead(c), 'short');
});

test('completed and delegated anchors open the editor and explain their status', () => {
  const c = context([task('first', { anchor: 'build', done: true }), task('second', { anchor: 'reach', assignee: 'Mya' })]);
  const html = render(c);
  assert.match(html, /data-task="first"><small>Build · Completed/);
  assert.match(html, /data-task="second"><small>Reach out · Assigned to Mya/);
  assert.doesNotMatch(html, /data-focus-task=/);
});
