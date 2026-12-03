/* Run with Node 20+ and a local Chromium browser. Set CHROME_PATH to override detection. */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { once } = require('node:events');

const storageKey = 'dayfolio.workspace.v1';
const input = process.argv[2];
if (!input) throw new Error('Usage: node tests/browser.cjs <planner HTML file or URL>');
const url = /^https?:\/\/|^file:\/\//.test(input) ? input : pathToFileURL(resolve(input)).href;

async function run() {
  const executable = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    join(process.env.PROGRAMFILES || '', 'Google/Chrome/Application/chrome.exe')].find(p => p && existsSync(p));
  if (!executable) throw new Error('Set CHROME_PATH to a Chromium executable.');
  const profile = mkdtempSync(join(tmpdir(), 'dayfolio-test-'));
  const chrome = spawn(executable, ['--headless=new', '--disable-gpu', '--disable-extensions', '--disable-background-networking',
    '--no-first-run', '--no-default-browser-check', '--remote-debugging-pipe', '--user-data-dir=' + profile],
    { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  const closed = once(chrome, 'close').catch(() => {});
  let pending = new Map(), seq = 0, buffer = '', sessionId, stderr = '';
  const pageErrors = [];
  const externalRequests = [];
  chrome.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-1500); });
  function send(method, params = {}, session = sessionId) {
    const id = ++seq;
    return new Promise((fulfill, reject) => {
      const timer = setTimeout(() => { pending.delete(id); reject(new Error(method + ' timed out. ' + stderr)); }, 10000);
      pending.set(id, { resolve: v => { clearTimeout(timer); fulfill(v); }, reject: e => { clearTimeout(timer); reject(e); } });
      chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId: session }) + '\0');
    });
  }
  chrome.stdio[3].on('error', () => {});
  chrome.on('close', () => { for (const call of pending.values()) call.reject(new Error('Chrome closed. ' + stderr)); pending.clear(); });
  chrome.stdio[4].setEncoding('utf8');
  chrome.stdio[4].on('data', chunk => {
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf('\0')) !== -1) {
      const msg = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      if (msg.method === 'Network.requestWillBeSent' && /^https?:/.test(msg.params.request.url)) externalRequests.push(msg.params.request.url);
      if (msg.method === 'Runtime.exceptionThrown') pageErrors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
      const call = pending.get(msg.id);
      if (call) {
        pending.delete(msg.id);
        if (msg.error) call.reject(new Error(msg.error.message)); else call.resolve(msg.result);
      }
    }
  });
  async function evaluate(fn, ...args) {
    const result = await send('Runtime.evaluate', { expression: '(' + fn.toString() + ')(...' + JSON.stringify(args) + ')',
      returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.result.description || result.exceptionDetails.text);
    return result.result.value;
  }
  async function waitFor(selector) {
    for (let i = 0; i < 80; i++) {
      if (await evaluate(s => !!document.querySelector(s), selector)) return;
      await new Promise(r => setTimeout(r, 75));
    }
    throw new Error('Missing ' + selector + '. ' + pageErrors.join('\n'));
  }
  async function click(selector) {
    await waitFor(selector);
    await evaluate(s => document.querySelector(s).click(), selector);
  }
  const nav = name => click('[data-nav="' + name + '"]');
  const act = name => click('[data-fs="' + name + '"]');
  const state = () => evaluate(key => JSON.parse(localStorage.getItem(key)), storageKey);
  async function fill(form, values) {
    await waitFor(form);
    await evaluate((selector, values) => {
      const form = document.querySelector(selector);
      for (const [name, value] of Object.entries(values)) {
        const control = form.elements.namedItem(name);
        if (!control) throw new Error('Missing field ' + name);
        if (control instanceof RadioNodeList) control.value = String(value);
        else if (control.type === 'checkbox') control.checked = !!value;
        else control.value = String(value);
        const element = control instanceof RadioNodeList ? Array.from(control).find(c => c.checked) : control;
        element?.dispatchEvent(new Event('input', { bubbles: true }));
        element?.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }, form, values);
  }
  async function save(form) {
    await evaluate(s => {
      const f = document.querySelector(s);
      if (!f.checkValidity()) throw new Error(Array.from(f.elements).filter(x => x.validity && !x.validity.valid).map(x => x.name).join(', ') + ' invalid');
      f.requestSubmit();
    }, form);
  }
  async function reload() {
    await send('Page.navigate', { url: 'about:blank' });
    await send('Page.navigate', { url });
    await waitFor('#main-nav [data-nav="focus"]');
  }
  try {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    sessionId = (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
    await send('Page.enable');
    await send('Network.enable');
    await send('Runtime.enable');
    await reload();
    if (process.argv[3]) {
      const directory = resolve(process.argv[3]);
      mkdirSync(directory, { recursive: true });
      await waitFor('#open-checkin');
      for (const [name, width, height] of [['desktop', 1440, 1000], ['mobile', 390, 844]]) {
        await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: name === 'mobile' });
        await evaluate(async () => {
          await document.fonts.ready;
          await new Promise(requestAnimationFrame);
        });
        const screenshot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
        writeFileSync(join(directory, name + '.png'), Buffer.from(screenshot.data, 'base64'));
      }
      await send('Emulation.clearDeviceMetricsOverride');
    }
    await nav('goals');
    await act('new-goal');
    const due = await evaluate(() => FolioEngine.addDays(FolioEngine.today(), 10));
    await fill('#fs-editor', { title: 'Smoke goal', due });
    await save('#fs-editor');
    const goal = (await state()).goals.find(g => g.title === 'Smoke goal');
    assert.ok(goal);

    await nav('tasks');
    await act('new-task');
    await fill('#fs-editor', { title: 'Smoke task', assignee: 'Smoke teammate', goalId: goal.id, duration: 40 });
    await save('#fs-editor');
    const task = (await state()).tasks.find(t => t.title === 'Smoke task');
    assert.equal(task.goalId, goal.id);
    assert.equal(task.assignee, 'Smoke teammate');
    const taskAction = name => click('[data-fs="' + name + '"][data-id="' + task.id + '"]');
    await taskAction('edit-task');
    await fill('#fs-editor', { title: 'Edited smoke task', assignee: '' });
    await save('#fs-editor');
    await taskAction('toggle');
    await nav('goals');
    assert.match(await evaluate(id => document.querySelector('[data-id="' + id + '"]').closest('article').textContent, goal.id), /1 of 1 tasks complete/);
    await reload();
    assert.equal((await state()).tasks.find(t => t.id === task.id).done, true);

    await nav('planner');
    const dates = () => evaluate(() => Array.from(document.querySelectorAll('[data-fs="day"]'), e => e.dataset.date));
    assert.equal((await dates()).length, 7);
    await act('month');
    const month = await dates();
    assert.ok(month.length >= 28);
    await act('next');
    assert.notEqual((await dates())[0], month[0]);
    await act('today');
    await act('week');
    await nav('settings');
    await evaluate(() => {
      const box = document.querySelector('#fs-settings [name="daysOff"][value="4"]');
      box.checked = true;
    });
    await save('#fs-settings');
    assert.ok((await state()).settings.daysOff.includes(4));
    await nav('planner');
    // A weekday with a Personal entry remains usable for that area only.
    assert.ok(await evaluate(key => {
      const day=[...document.querySelectorAll('.wa-date')].find(e=>new Date(e.dataset.date+'T12:00:00').getDay()===4);
      const model=JSON.parse(localStorage.getItem(key));
      const personal=model.tasks.some(t=>t.date===day.dataset.date && t.area==='Personal' && !t.assignee);
      return FolioEngine.capacity(model,day.dataset.date,'Work').minutes===0 &&
        (personal ? day.getAttribute('aria-label').includes('Some areas off') : day.classList.contains('fs-off'));
    },storageKey));

    await nav('tasks');
    await evaluate(() => {
      const filter = document.querySelector('[data-filter="status"]');
      filter.value = 'all';
      filter.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await taskAction('edit-task');
    await evaluate(() => { window.confirm = () => true; });
    await act('remove');
    assert.ok(!(await state()).tasks.some(t => t.id === task.id));

    const theme = () => evaluate(() => document.documentElement.dataset.theme);
    const initialTheme = await theme();
    await evaluate(()=>{
      window.listBeforeTheme=document.querySelector('#workspace').firstElementChild;
      window.navBeforeTheme=document.querySelector('#main-nav').firstElementChild;
    });
    await click('#theme-toggle');
    const changedTheme = await theme();
    assert.notEqual(changedTheme, initialTheme);
    assert.ok(await evaluate(()=>window.listBeforeTheme===document.querySelector('#workspace').firstElementChild &&
      window.navBeforeTheme===document.querySelector('#main-nav').firstElementChild), 'Theme changes should preserve the open view and navigation');
    await reload();
    assert.equal(await theme(), changedTheme);
    await testAnchorsAndSamples();
    await testCheckinAndMoves();
    await testLighterAndAppointment();
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    for (const view of ['daily', 'planner', 'focus', 'goals', 'projects', 'tasks', 'settings']) {
      await nav(view);
      assert.ok(await evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && window.innerWidth <= 391), 'Horizontal overflow or missing mobile viewport on ' + view);
    }
    await testRecurrence();
    assert.deepEqual(pageErrors, []);
    if (url.startsWith('file:')) assert.deepEqual(externalRequests, [], 'Unexpected outbound requests');
    console.log('Passed task editing, delegation, goals, calendar, days off, persistence, check-in, move approval, anchors, sample removal, recurring tasks, area overrides and mobile layout.');
    if (url.startsWith('file:')) console.log('No external HTTP requests observed.');
  } finally {
    if (chrome.exitCode === null && !chrome.signalCode) chrome.kill('SIGTERM');
    await closed;
    rmSync(profile, { recursive: true, force: true, maxRetries: 4 });
  }

  async function testAnchorsAndSamples() {
    // Use the settings screen to guarantee a working day on every test date.
    await nav('settings');
    await evaluate(() => {
      for (const box of document.querySelectorAll('#fs-settings [name="daysOff"]')) box.checked = false;
    });
    await save('#fs-settings');
    await nav('daily');
    const original = await state();
    const displayedCapacity = () => evaluate(() => document.querySelector('.at-capacity .ledger-num').textContent);
    const initialCapacity = await displayedCapacity();
    await evaluate(() => document.getElementById('today-energy').dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true})));
    assert.equal(await displayedCapacity(), initialCapacity, 'Energy changes eligibility independently of time');
    assert.equal(await evaluate(() => document.querySelector('.check-card .state-label').textContent), 'Preview');
    await click('#open-checkin');
    await click('#checkin-form [data-dismiss]');
    assert.deepEqual(await state(), original);
    await reload();
    assert.equal(await displayedCapacity(), initialCapacity);
    await click('#open-checkin');
    await fill('#checkin-form', { energyPercent: 50, available: 200, recovery: 25 });
    await save('#checkin-form');
    await evaluate(()=>{ for(const input of document.querySelectorAll('#proposal-form input[name="moves"]'))input.checked=false; });
    await save('#proposal-form');

    const date = await evaluate(() => FolioEngine.today());
    const candidate = original.tasks.find(t => t.date === date && !t.anchor && !t.done);
    assert.ok(candidate, 'Expected an unanchored example task for today');
    await click('[data-anchor="show"]');
    await click('[data-action="link-anchor"]');
    await fill('#anchor-form', { task: candidate.id });
    await save('#anchor-form');
    assert.equal((await state()).tasks.find(t => t.id === candidate.id).anchor, 'show');
    await click('[data-anchor="show"]');
    await click('#popup [data-done="' + candidate.id + '"]');
    await click('#close-modal');
    const completion = () => evaluate(() => document.querySelector('.anchor-card .state-label').textContent);
    assert.equal(await completion(), '1 of 3');
    await click('[data-anchor="reach"]');
    await click('[data-action="new-anchor"]');
    const personalGoal = original.goals.find(g => g.title === 'Smoke goal');
    await fill('#fs-editor', { title: 'Personal anchor', goalId: personalGoal.id });
    await save('#fs-editor');
    const personal = (await state()).tasks.find(t => t.title === 'Personal anchor');
    assert.equal(personal.anchor, 'reach');
    await click('[data-anchor="reach"]');
    await click('#popup [data-done="' + personal.id + '"]');
    await click('#close-modal');
    assert.equal(await completion(), '2 of 3');
    const build = original.tasks.find(t => t.date === date && t.anchor === 'build');
    await click('[data-anchor="build"]');
    await click('#popup [data-done="' + build.id + '"]');
    await click('#close-modal');
    assert.equal(await completion(), '3 of 3');

    const before = await state();
    assert.ok(before.tasks.some(t => t.sample) && before.goals.some(g => g.sample));
    await click('#sample-action');
    await click('#popup [data-dismiss]');
    assert.deepEqual(await state(), before);
    await click('#sample-action');
    await click('#remove-examples');
    await reload();
    const after = await state();
    assert.deepEqual(after.tasks, before.tasks.filter(t => !t.sample));
    assert.deepEqual(after.goals, before.goals.filter(g => !g.sample));
    assert.deepEqual(after.checkins, before.checkins);
    assert.ok(after.checkins[date]);
    assert.equal(after.sample, false);
  }

  async function testLighterAndAppointment() {
    const originalId = 'browser-fixture-0';
    const original = (await state()).tasks.find(t => t.id === originalId);
    const edit = id => click('[data-fs="edit-task"][data-id="' + id + '"]');
    await nav('tasks');
    await edit(originalId);
    await fill('#fs-editor', {requiredEnergy:0});
    await save('#fs-editor');
    assert.equal((await state()).tasks.find(t => t.id === originalId).requiredEnergy, 0);
    await edit(originalId);
    await fill('#fs-editor', {requiredEnergy:65, lighterTitle:'Review one note', lighterDuration:5, lighterEnergy:0});
    await save('#fs-editor');
    const configured = (await state()).tasks.find(t => t.id === originalId);
    assert.equal(configured.requiredEnergy,65);
    assert.deepEqual(configured.lighter,{title:'Review one note',duration:5,requiredEnergy:0});

    await act('new-task');
    await fill('#fs-editor',{title:'Print studio visit',date:original.date,duration:20,fixed:true,appointmentTime:'10:00'});
    await save('#fs-editor');
    const appointment = (await state()).tasks.find(t=>t.title==='Print studio visit');
    assert.equal(appointment.fixed,true);
    assert.equal(appointment.appointmentTime,'10:00');
    await edit(appointment.id);
    await fill('#fs-editor',{appointmentTime:'10:30'});
    await save('#fs-editor');
    const before = await state();
    await nav('daily');
    await evaluate(()=>document.getElementById('today-energy').dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true})));
    const card = id => evaluate(id=>{
      const el=document.querySelector('.at-card[data-task="'+id+'"]');
      return {day:el.closest('[data-column]').dataset.column,incoming:el.classList.contains('at-incoming'),text:el.textContent};
    },id);
    const fixed = await card(appointment.id);
    assert.equal(fixed.day, original.date);
    assert.equal(fixed.incoming,false);
    assert.match(fixed.text,/10:30/);
    assert.equal((await card(originalId)).incoming,true);
    assert.deepEqual(await state(),before);
    await click('#review-plan');
    await click('#proposal-form input[name="lighter"]');
    assert.match(await evaluate(()=>document.querySelector('#confirm-moves').textContent), /1 new task/);
    await save('#proposal-form');
    const saved = await state();
    assert.equal(saved.checkins[original.date].energyPercent,0);
    const parent = saved.tasks.find(t=>t.id===originalId);
    const child = saved.tasks.find(t=>t.lighterFor===originalId);
    assert.ok(parent.date>original.date);
    assert.equal(child.title,'Review one note');
    assert.equal(child.requiredEnergy,0);
    assert.equal(child.date,original.date);
    assert.equal(child.done,false);
    assert.deepEqual(saved.tasks.find(t=>t.id===appointment.id),before.tasks.find(t=>t.id===appointment.id));
    await nav('tasks');
    await click('[data-fs="toggle"][data-id="'+child.id+'"]');
    const completed = await state();
    assert.equal(completed.tasks.find(t=>t.id===child.id).done,true);
    assert.equal(completed.tasks.find(t=>t.id===originalId).done,false);
  }

  async function testRecurrence() {
    const date = await evaluate(key=>{
      const model=JSON.parse(localStorage.getItem(key));
      model.tasks=[]; model.checkins={};
      model.settings={available:420,recovery:60,daysOff:[0,6],offDates:[]};
      localStorage.setItem(key,JSON.stringify(model));
      return FolioEngine.today();
    },storageKey);
    await reload();
    await nav('tasks');
    const next = await evaluate(d=>FolioEngine.addDays(d,1),date);
    const weekday = await evaluate(d=>new Date(d+'T12:00:00').getDay(),date);
    const fits = () => evaluate(()=>{
      const dialog=document.querySelector('dialog[open]');
      return document.documentElement.scrollWidth<=innerWidth+1 && (!dialog || dialog.scrollWidth<=dialog.clientWidth+1);
    });
    for(const [frequency,width] of [['weekly',320],['weekdays',390],['biweekly',768],['daily',1360]]){
      await send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:width<600});
      await act('new-task');
      await fill('#fs-editor',{title:'Test '+frequency,frequency,date,area:'Personal',requiredEnergy:65});
      if(frequency==='weekdays'){
        await save('#fs-editor');
        assert.match(await evaluate(()=>document.querySelector('#fs-editor [role=alert]').textContent),/weekday/);
        await click('[name=weekday][value="'+weekday+'"]');
      }
      assert.ok(await fits(),'Repeat editor fits '+width);
      await save('#fs-editor');
      assert.equal((await state()).series.at(-1).repeat.frequency,frequency);
      assert.equal((await state()).tasks.length,0);
    }
    await send('Emulation.setDeviceMetricsOverride',{width:320,height:680,deviceScaleFactor:1,mobile:true});
    await click('#theme-toggle');
    const original=await state();
    const id='repeat:'+original.series[0].id+':'+date;
    const edit=()=>click('[data-fs=edit-task][data-id="'+id+'"]');
    await click('[data-fs=toggle][data-id="'+id+'"]');
    assert.deepEqual((await state()).series[0].exceptions,{[date]:{done:true}});
    await nav('planner');
    await click('.wa-agenda [data-done="'+id+'"]');
    assert.deepEqual(await state(),original);
    await nav('tasks');
    await edit();
    assert.ok(await fits(),'Occurrence controls fit narrow screens');
    await fill('#occurrence-editor',{date:next});
    await save('#occurrence-editor');
    const moved=await state();
    assert.deepEqual(moved.series[0].exceptions,{[date]:{date:next}});
    assert.equal(moved.series[0].date,date);
    await reload();
    await nav('planner');
    await act('single');
    await act('next');
    await click('.wa-agenda [data-task="'+id+'"]');
    await click('#occurrence-editor [data-fs=skip]');
    assert.deepEqual((await state()).series[0].exceptions,{[date]:{date:next,skipped:true}});
    await nav('tasks');
    await act('restore-skip');
    assert.deepEqual(await state(),moved);
    await edit();
    await click('#occurrence-editor [data-fs=series]');
    await fill('#fs-editor',{title:'Edited series'});
    await save('#fs-editor');
    assert.deepEqual((await state()).series[0],{...moved.series[0],title:'Edited series'});
    await nav('settings');
    await evaluate(()=>{
      const group=[...document.querySelectorAll('.area-schedule')].find(el=>el.querySelector('summary').textContent.startsWith('Personal'));
      group.open=true;
      group.querySelector('label input').click();
      group.querySelector('.fs-days input[value="6"]').click();
    });
    assert.ok(await fits(),'Area settings fit narrow screens');
    await save('#fs-settings');
    assert.deepEqual((await state()).settings.areaDaysOff.Personal,[6]);
    await nav('daily');
    const before=await state();
    await evaluate(()=>document.getElementById('today-energy').dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true})));
    await click('#review-plan');
    assert.deepEqual(await state(),before);
    await save('#proposal-form');
    const after=await state();
    assert.equal(after.tasks.length,0);
    assert.ok(after.series[1].exceptions[date].date>date);
    assert.equal(after.series[3].exceptions,undefined,'Daily tasks cannot be stacked by redistribution');
    assert.ok(await evaluate(key=>FolioData.validate(JSON.parse(localStorage.getItem(key))),storageKey));
  }

  async function testCheckinAndMoves() {
    await nav('daily');
    // Keep the fixture local to this temporary profile and anchor it to the current day.
    const date = await evaluate(key => {
      const model = JSON.parse(localStorage.getItem(key));
      const date = FolioEngine.today();
      model.settings.daysOff = [];
      model.settings.offDates = [];
      model.settings.available = 180;
      model.settings.recovery = 0;
      model.checkins[date] = { energy: 5, mental: 5, creative: 5, available: 180, recovery: 0, note: '' };
      model.tasks = ['First', 'Second'].map((title, i) => ({ id: 'browser-fixture-' + i, title, date, duration: 60,
        due: '', priority: i ? 'low' : 'high', mental: 2, creative: 2, anchor: '', done: false, assignee: '', area: 'Personal', goalId: '' }));
      localStorage.setItem(key, JSON.stringify(model));
      return date;
    }, storageKey);
    await reload();
    await nav('daily');
    await click('#open-checkin');
    const original = await state();
    await fill('#checkin-form', { available: 60, recovery: 0, energyPercent: 100, mental: 5, creative: 5 });
    assert.deepEqual((await state()).tasks, original.tasks);
    assert.deepEqual((await state()).checkins[date], original.checkins[date]);
    await save('#checkin-form');
    assert.deepEqual(await state(),original,'Reviewing a proposed check-in must not persist it');
    await waitFor('#proposal-form');
    assert.deepEqual((await state()).tasks, original.tasks);
    await click('#close-modal');
    assert.deepEqual((await state()).tasks, original.tasks);
    await click('#review-plan');
    await waitFor('#proposal-form');
    await evaluate(() => {
      const input = document.querySelector('#proposal-form input[type="checkbox"]');
      if (!input) throw new Error('No suggested move to review');
      if (!input.checked) input.click();
    });
    await save('#proposal-form');
    const after = await state();
    assert.equal(after.checkins[date].available,60);
    assert.equal(after.checkins[date].energyPercent,100);
    assert.equal(after.tasks[0].date, date);
    assert.ok(after.tasks[1].date > date);
  }
}
run().catch(error => { console.error(error.stack); process.exitCode = 1; });
