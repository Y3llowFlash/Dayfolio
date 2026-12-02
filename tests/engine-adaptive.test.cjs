const {test} = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../engine.js');

const date = engine.addDays(engine.today(), 1);
const after = days => engine.addDays(date, days);
function task(id, requiredEnergy, fields = {}) {
  return {id, title:id, date, area:'Studio', priority:'medium', duration:10, mental:2, creative:2, done:false,
    ...(requiredEnergy === null ? {} : {requiredEnergy}), ...fields};
}
function board(tasks) {
  return {version:1, tasks, goals:[], checkins:{}, settings:{available:240,recovery:20,offDates:[],daysOff:[],futureEnergyPercent:100}};
}

test('exact inclusive thresholds, independent minutes, and reversible previews across the dial', () => {
  const levels = [0,15,40,50,85,100];
  const state = board(levels.map(v => task('threshold-' + v,v)));
  const original = structuredClone(state);
  for (const pct of [...levels,...levels.toReversed()]) {
    const p = engine.preview(state,date,pct);
    assert.deepEqual(p.recommended,levels.filter(v => v <= pct).map(v => 'threshold-' + v));
    assert.deepEqual(p.moves.map(m => m.id),levels.filter(v => v > pct).map(v => 'threshold-' + v));
    assert.equal(p.capacity.minutes,220);
  }
  assert.deepEqual(state,original);
});

test('legacy check-ins and tasks remain intact until an explicit confirmation', () => {
  const s = board([task('old',null)]);
  delete s.settings.futureEnergyPercent;
  assert.equal(engine.energyPercent(s,date),70);
  for (const [old,pct] of [[1,0],[2,25],[3,50],[4,75],[5,100]]) {
    s.checkins[date] = {energy:old,note:'keep'};
    assert.equal(engine.energyPercent(s,date),pct);
  }
  const rest = engine.preview(s,date,0);
  assert.equal(rest.manual[0].id,'old');
  assert.deepEqual(rest.moves,[]);
  assert.deepEqual(engine.preview(s,date,1).recommended,['old']);
  const saved = engine.confirmPreview(s,rest,[]);
  assert.deepEqual(saved.checkins[date],{energy:5,note:'keep',energyPercent:0});
  assert.equal(engine.energyPercent(saved,date),0);
  assert.equal(engine.requiredEnergy(saved.tasks[0]),null);
});

test('fixed appointments and urgent deadlines reserve minutes and stay visible at rest', () => {
  const s = board([task('appointment',100,{fixed:true,duration:90}), task('due',99,{due:date,duration:60}),
    task('fits',0,{duration:70}),task('overflow',0,{duration:1}),task('not mine',0,{assignee:'Colleague'}),task('done',0,{done:true})]);
  const p = engine.preview(s,date,0);
  assert.deepEqual(p.fixed,['appointment']);
  assert.deepEqual(p.urgent,['due']);
  assert.deepEqual(p.recommended,['fits']);
  assert.deepEqual(p.moves.map(m => m.id),['overflow']);
  assert.equal(p.warnings.length,2);
});

test('balanced destinations account for existing work, recorded energy, days off and exact deadlines', () => {
  const s = board([task('one',60), task('two',60),task('three',60),task('cannot fit',85,{due:after(2)}),
    task('prior appointment',0,{date:after(2),fixed:true,duration:120})]);
  s.settings.futureEnergyPercent=60;
  s.settings.offDates=[after(1)];
  s.checkins[after(3)]={energyPercent:0};
  const p=engine.preview(s,date,15);
  assert.deepEqual(p.moves.map(m=>m.to),[after(4),after(5),after(6)]);
  assert.deepEqual(p.manual.map(m=>m.id),['cannot fit']);
  assert.deepEqual(p.moves.map(m=>m.from),[date,date,date]);
});

test('explicit lower-effort choices reserve spare time and are independent from approving movements', () => {
  const lighter={title:'Write notes',duration:10,requiredEnergy:0};
  const s=board([task('one',90,{projectId:'p',lighter}),task('two',90,{lighter}),task('occupied',0,{fixed:true,duration:205})]);
  const p=engine.preview(s,date,0);
  assert.deepEqual(p.lighter,[{id:'one',...lighter}]);
  const unchanged=engine.confirmPreview(s,p,[],[]);
  assert.equal(unchanged.tasks.length,3);
  const saved=engine.confirmPreview(s,p,['two'],['one']);
  assert.equal(saved.tasks.find(t=>t.id==='one').date,date);
  assert.notEqual(saved.tasks.find(t=>t.id==='two').date,date);
  const small=saved.tasks.find(t=>t.lighterFor==='one');
  assert.equal(small.title,lighter.title);
  assert.equal(small.projectId,'p');
  assert.equal(small.lighterDate,date);
  assert.ok(!small.done && !saved.tasks[0].done);
  small.done=true;
  assert.equal(saved.tasks[0].done,false);
  assert.ok(!engine.preview(saved,date,0).lighter.some(o=>o.id==='one'));
  assert.throws(()=>engine.confirmPreview(saved,p,['two'],['one']));
  s.settings.offDates=[date];
  assert.deepEqual(engine.preview(s,date,0).lighter,[]);
});

test('stale selections, duplicate requests, and invalid percentages reject without mutating inputs', () => {
  const s=board([task('one',60),task('two',60)]);
  const p=engine.preview(s,date,50);
  const baseline=structuredClone(s);
  for(const ids of [['one','one'],['unknown']]) assert.throws(()=>engine.confirmPreview(s,p,ids));
  assert.throws(()=>engine.confirmPreview(s,p,[],['one']));
  for(const pct of [NaN,101,-1,12.5]) assert.throws(()=>engine.preview(s,date,pct));
  assert.deepEqual(s,baseline);
  s.tasks[0].fixed=true;
  assert.throws(()=>engine.confirmPreview(s,p,['one']));
  assert.equal(s.tasks[0].date,date);
  assert.deepEqual(s.checkins,{});
});
