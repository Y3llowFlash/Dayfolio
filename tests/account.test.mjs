import test from 'node:test';
import assert from 'node:assert/strict';
import {startAccount, DayfolioOnline as online} from '../web/account.mjs';

const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const workspace = label => ({version:1, label});
const snapshot = (version, label) => ({version, workspace:workspace(label)});
function harness() {
  class Element {
    children = [];
    dataset = {};
    setAttribute() {}
    contains(node) { return node === this || this.children.some(el => el.contains(node)); }
    focus() { document.activeElement = this; }
    all() { return this.children.flatMap(el => [el, ...el.all()]); }
    append(el) { this.children.push(el); }
    replaceChildren() { this.children = []; }
  }
  const panel = new Element(), planner = new Element();
  globalThis.document = {
    getElementById: id => id.endsWith('account') ? panel : planner,
    createElement: () => new Element()
  };
  globalThis.window = new EventTarget();
  Object.defineProperty(globalThis, 'navigator', {configurable:true,value:{onLine:true}});
  globalThis.confirm = () => true;
  globalThis.localStorage = {getItem() { throw Error('Unexpected legacy read'); }};
  const pending = [], watchers = [], writes = [];
  let auth;
  const client = {
    onUserChanged(fn) { auth = fn; return () => {}; },
    readWorkspace(uid) { return new Promise(resolve => pending.push({uid,resolve})); },
    watchWorkspace(uid, next) { watchers.push(next); return () => {}; },
    async saveWorkspace(uid, version, data) { writes.push({uid, version, data}); return {version:version+1,workspace:data}; }
  };
  startAccount({client, empty:() => workspace('empty'), validate:v => typeof v.label === 'string', legacyKey:'legacy'});
  return {client,panel,planner,pending,watchers,writes,auth,click(label) { return panel.all().find(el => el.textContent === label).onclick(); }};
}

test('account changes lock the planner and ignore previous reads and watchers', async () => {
  const h = harness();
  assert.equal(h.planner.hidden,true);
  h.auth({uid:'a'}); h.auth({uid:'b'});
  h.pending[1].resolve(snapshot(1,'B')); await settle();
  h.pending[0].resolve(snapshot(9,'A')); await settle();
  assert.equal(online.initial().label,'B');
  h.auth(null);
  h.watchers[0](snapshot(10,'late'));
  assert.equal(online.initial(),null);
  assert.equal(h.planner.hidden,true);
});

test('concurrent edits require a choice and save against the selected version', async () => {
  const h = harness();
  h.auth({uid:'a'}); h.pending[0].resolve(snapshot(3,'start')); await settle();
  online.save(workspace('mine'));
  h.watchers[0](snapshot(4,'theirs'));
  assert.equal(online.initial().label,'mine');
  assert.ok(h.panel.all().some(el => el.textContent === 'Export unsaved copy'));
  h.click('Keep my edits');
  await new Promise(resolve => setTimeout(resolve,400));
  assert.deepEqual(h.writes,[{uid:'a',version:4,data:workspace('mine')}]);
  online.save(workspace('later'));
  h.watchers[0](snapshot(6,'remote'));
  h.click('Use cloud copy');
  assert.equal(online.initial().label,'remote');
});

test('legacy data is read only on request and requires destination confirmation', async () => {
  const h = harness();
  let reads = 0, prompt = '';
  globalThis.localStorage = {getItem() { ++reads; return JSON.stringify(workspace('import')); }};
  h.auth({uid:'a',email:'a@example.test'}); h.pending[0].resolve(snapshot(2,'original')); await settle();
  assert.equal(reads,0);
  globalThis.confirm = message => { prompt = message; return false; };
  h.click('Import from this browser');
  assert.equal(reads,1); assert.match(prompt,/a@example.test/);
  assert.equal(online.initial().label,'original');
  globalThis.confirm = () => true;
  h.click('Import from this browser');
  assert.equal(online.initial().label,'import');
  h.auth(null);
});

test('watch notifications during a write preserve edits made while saving', async () => {
  const h = harness();
  h.auth({uid:'a'}); h.pending[0].resolve(snapshot(3,'start')); await settle();
  let finish;
  h.client.saveWorkspace = () => new Promise(resolve => { finish = resolve; });
  online.save(workspace('first'));
  await new Promise(resolve => setTimeout(resolve,400));
  h.watchers[0](snapshot(4,'first'));
  online.save(workspace('second'));
  h.watchers[0](snapshot(5,'third'));
  finish(snapshot(4,'first')); await settle();
  assert.equal(online.initial().label,'second');
  assert.ok(h.panel.all().some(el => el.textContent === 'Keep my edits'));
  h.auth(null);
});

test('offline edits stay in memory and reconnect reads the server before writing', async () => {
  const h = harness();
  h.auth({uid:'a'}); h.pending[0].resolve(snapshot(2,'original')); await settle();
  navigator.onLine = false;
  window.dispatchEvent(new Event('offline'));
  online.save(workspace('offline'));
  await new Promise(resolve => setTimeout(resolve,400));
  assert.equal(h.writes.length,0);
  navigator.onLine = true;
  window.dispatchEvent(new Event('online'));
  h.pending[1].resolve(snapshot(3,'changed elsewhere')); await settle();
  assert.ok(h.panel.all().some(el => el.textContent === 'Keep my edits'));
  assert.equal(online.initial().label,'offline');
  h.auth(null);
});

test('canceled deletion verification retains pending edits and the account menu across renders', async () => {
  const h = harness();
  h.auth({uid:'a'}); h.pending[0].resolve(snapshot(1,'original')); await settle();
  const menu = h.panel.all().find(el => el.className === 'account-menu');
  menu.open = true;
  h.panel.all().find(el => el.textContent === 'Export backup').focus();
  online.save(workspace('pending'));
  assert.equal(document.activeElement.textContent,'Export unsaved copy');
  assert.equal(h.panel.all().find(el => el.className === 'account-menu').open,true);
  h.client.reauthenticate = async () => { throw Error('Popup closed'); };
  let removed = false;
  h.client.deleteAccount = async () => { removed = true; };
  await h.click('Delete account');
  assert.equal(removed,false);
  assert.equal(online.initial().label,'pending');
  assert.equal(h.planner.inert,false);
  h.auth(null);
});

test('oversized files are rejected before reading', async () => {
  const h = harness();
  h.auth({uid:'a'}); h.pending[0].resolve(snapshot(1,'original')); await settle();
  const make = document.createElement;
  let input, message = '', read = false;
  document.createElement = tag => {
    if (tag !== 'input') return make(tag);
    input = {click() {}, files:[{size:10*1024*1024+1, text:async () => { read = true; }}]};
    return input;
  };
  globalThis.alert = text => { message = text; };
  h.click('Import backup'); await input.onchange();
  assert.equal(read,false); assert.match(message,/10 MiB/);
  assert.equal(online.initial().label,'original');
});

test('plan confirmation compares the base and submits check-in and selected dates in a single guarded save', async () => {
  const h = harness();
  h.auth({uid:'a'}); h.pending[0].resolve(snapshot(2,'original')); await settle();
  const base = online.initial();
  const next = {...base, checkins:{today:{energyPercent:40}}, tasks:[{id:'move',date:'tomorrow'},{id:'keep',date:'today'}]};
  assert.equal(online.savePlan(workspace('outdated'),next),false);
  assert.equal(online.savePlan(base,next),true);
  assert.equal(online.savePlan(base,next),false);
  await new Promise(resolve => setTimeout(resolve,400));
  assert.deepEqual(h.writes,[{uid:'a',version:2,data:next}]);
  h.auth(null);
  assert.equal(online.savePlan(next,base),false);
});

test('offline plan conflict preserves an export and requires reviewing the newer schedule', async () => {
  const h = harness();
  h.auth({uid:'a'}); h.pending[0].resolve(snapshot(1,'original')); await settle();
  navigator.onLine = false;
  assert.equal(online.savePlan(online.initial(),workspace('local plan')),true);
  navigator.onLine = true;
  window.dispatchEvent(new Event('online'));
  h.pending[1].resolve(snapshot(2,'concurrent change')); await settle();
  assert.ok(h.panel.all().some(el => el.textContent === 'Export unsaved copy'));
  assert.ok(!h.panel.all().some(el => el.textContent === 'Keep my edits'));
  assert.equal(online.savePlan(online.initial(),workspace('another plan')),false);
  h.click('Use cloud copy');
  assert.equal(online.initial().label,'concurrent change');
  assert.equal(h.writes.length,0);
  assert.equal(online.savePlan(online.initial(),workspace('reviewed again')),true);
  await new Promise(resolve => setTimeout(resolve,400));
  assert.deepEqual(h.writes,[{uid:'a',version:2,data:workspace('reviewed again')}]);
  h.auth(null);
});

test('rejected transaction cannot replay a plan or edits based on that plan over a newer revision', async () => {
  const h=harness();
  h.auth({uid:'a'}); h.pending[0].resolve(snapshot(3,'initial')); await settle();
  let rejectWrite;
  h.client.saveWorkspace = () => new Promise((_,reject) => { rejectWrite=reject; });
  assert.equal(online.savePlan(online.initial(),workspace('confirmed plan')),true);
  await new Promise(resolve => setTimeout(resolve,400));
  online.save(workspace('confirmed plan and ordinary edit'));
  rejectWrite(Object.assign(new Error('stale'),{code:'cloud/conflict'}));
  await settle();
  h.pending[1].resolve(snapshot(4,'remote')); await settle();
  assert.ok(!h.panel.all().some(el => el.textContent === 'Keep my edits'));
  h.click('Use cloud copy');
  assert.equal(online.initial().label,'remote');
  h.auth(null);
});
