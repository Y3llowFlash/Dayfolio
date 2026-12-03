'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const r = require('../recurrence.js');
require('../data.js');
const {validate} = globalThis.FolioData;

function workspace(frequency='daily') {
  return {version:1, tasks:[], projects:[], goals:[], checkins:{},
    settings:{daysOff:[0,6], offDates:[], available:420, recovery:60, areaDaysOff:{Personal:[]}},
    series:[{id:'read', date:'2028-02-27', due:'2028-02-29', title:'Read a chapter', area:'Personal',
      duration:20, done:false, priority:'medium', mental:2, creative:1, repeat:{frequency},
      sourceIds:{'2028-02-27':'legacy-id'}, metadata:{source:'reading'}}]};
}
const dates = (w,a='2028-02-25',b='2028-03-13')=>r.expand(w,a,b).map(t=>t.date);

test('four inclusive schedules keep calendar dates across leap days, spring and fall DST and year changes',()=>{
  const w=workspace(), s=w.series[0];
  s.repeat.until='2028-03-01';
  assert.deepEqual(dates(w),['2028-02-27','2028-02-28','2028-02-29','2028-03-01']);
  s.repeat={frequency:'weekly'};
  assert.deepEqual(dates(w),['2028-02-27','2028-03-05','2028-03-12']);
  s.repeat={frequency:'weekdays',weekdays:[1,3,5]};
  assert.deepEqual(dates(w),['2028-02-28','2028-03-01','2028-03-03','2028-03-06','2028-03-08','2028-03-10','2028-03-13']);
  s.repeat={frequency:'biweekly'};
  assert.deepEqual(dates(w),['2028-02-27','2028-03-12']);
  const code=`
    const r=require('./recurrence.js'), e=require('./engine.js');
    const w=${JSON.stringify(w)};
    const tasks=r.expand(w,'2028-02-01','2029-01-01');
    console.log(JSON.stringify(tasks.map((t,i)=>[t.date,t.due,e.addDays(w.series[0].date,i*14)])));
  `;
  for(const TZ of ['Asia/Yangon','America/Los_Angeles','Europe/Berlin','Pacific/Kiritimati','Pacific/Pago_Pago']){
    const values=JSON.parse(execFileSync(process.execPath,['-e',code],{cwd:require('node:path').resolve(__dirname,'..'),env:{...process.env,TZ}}));
    assert.equal(values.length,23);
    for(const [day,due,local] of values) {
      assert.equal(day,local,TZ);
      assert.equal(Date.parse(due)-Date.parse(day),172800000);
    }
    assert.deepEqual(values.at(-1),['2028-12-31','2029-01-02','2028-12-31']);
  }
});

test('a moved source row follows its original ID across windows without shifting sibling occurrences',()=>{
  const w=workspace('weekly'), s=w.series[0];
  const initial=structuredClone(s);
  r.change(s,s.date,{date:'2028-01-01',done:true});
  r.change(s,'2028-03-05',{skipped:true});
  assert.deepEqual(dates(w),['2028-03-12']);
  const [moved]=r.expand(w,'2028-01-01','2028-01-01');
  assert.equal(moved.id,'legacy-id');
  assert.equal(moved.done,true);
  assert.equal(moved.due,'2028-02-29');
  assert.equal(moved.occurrenceDate,s.date);
  r.change(s,s.date,{date:'2028-03-12'});
  const pair=r.expand(w,'2028-03-12','2028-03-12');
  assert.equal(pair.length,2);
  assert.equal(new Set(pair.map(t=>t.id)).size,2);
  assert.equal(pair.filter(t=>t.done).length,1);
  r.change(s,s.date,{date:s.date,done:false});
  r.change(s,'2028-03-05',{skipped:false});
  assert.deepEqual(s,initial);
});

test('projection is idempotent, generated rows never enter storage and metadata round trips',()=>{
  const w=workspace(), original=structuredClone(w);
  const page=r.project(w,'2028-02-27','2028-03-13');
  assert.equal(r.project(page,'2028-02-27','2028-03-13'),page);
  assert.equal(validate(page),false);
  assert.deepEqual(r.compact(page),original);
  page.tasks[1].done=true;
  page.tasks[2].anchor='build';
  const backup=JSON.parse(JSON.stringify(r.compact(page)));
  assert.ok(validate(backup));
  assert.deepEqual(backup.tasks,[]);
  assert.deepEqual(backup.series[0].exceptions,{'2028-02-28':{done:true},'2028-02-29':{anchor:'build'}});
  assert.deepEqual(backup.series[0].sourceIds,original.series[0].sourceIds);
  assert.deepEqual(backup.series[0].metadata,original.series[0].metadata);
  assert.deepEqual(r.compact(r.project(backup,'2028-02-01','2028-03-31')),backup);
});

test('legacy backups remain unchanged and invalid rules, source collisions and orphan overrides fail validation',()=>{
  const legacy=workspace();delete legacy.series;delete legacy.settings.areaDaysOff;
  const raw=JSON.stringify(legacy);
  assert.ok(validate(legacy));
  assert.equal(r.project(legacy,'2028-01-01','2028-03-31'),legacy);
  assert.equal(JSON.stringify(legacy),raw);
  for(const invalid of [
    (s,w)=>w.settings.areaDaysOff={Work:[7]}, (s,w)=>w.settings.areaDaysOff={Personal:[0,0]},
    s=>s.date='2028-02-30', s=>s.repeat.frequency='monthly', s=>s.repeat.frequency=['weekly'],
    s=>s.repeat.until='2028-01-01',s=>s.repeat={frequency:'weekdays',weekdays:[]},
    s=>s.repeat={frequency:'weekdays',weekdays:[0,0]}, s=>s.repeat={frequency:'weekdays',weekdays:[0,7]},
    s=>s.exceptions={'2028-03-01':{done:true}}, s=>s.exceptions={[s.date]:{date:'2027-02-29'}},
    s=>s.exceptions={[s.date]:{skipped:true,done:true}}, s=>s.exceptions={[s.date]:{skipped:'yes'}},
    s=>s.sourceIds['2028-03-05']='legacy-id', s=>s.sourceIds['2028-03-05']='repeat:read:2028-03-12',
    (s,w)=>w.series.push(structuredClone(s)), (s,w)=>w.tasks.push({...s,id:'legacy-id'}),
    (s,w)=>w.tasks.push({...s,id:'repeat:read:2028-03-05'}), (s,w)=>w.tasks.push(r.occurrence(s,s.date))
  ]){
    const w=workspace('weekly');invalid(w.series[0],w);
    assert.equal(validate(w),false,String(invalid));
  }
});

test('four-digit calendar limits do not wrap around or shift a series',()=>{
  const w=workspace();
  assert.deepEqual(dates(w,'9999-12-30','9999-12-31'),['9999-12-30','9999-12-31']);
  const s=w.series[0];s.date='0001-01-01';delete s.due;
  assert.deepEqual(dates(w,s.date,'0001-01-02'),['0001-01-01','0001-01-02']);
});
