/* Run with Node 20+ and a local Chromium browser. Set CHROME_PATH to override detection. */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { existsSync, mkdirSync, mkdtempSync, rmSync, copyFileSync, readFileSync, readdirSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { once } = require('node:events');

const storageKey = 'dayfolio.workspace.v1';
const [legacy, upgraded] = process.argv.slice(2);
if (!legacy || !upgraded) throw new Error('Usage: node tests/upgrade-browser.cjs old.html new.html');
for (const path of [legacy, upgraded]) if (!existsSync(path)) throw new Error('Missing HTML: ' + path);

async function run() {
  const executable = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    join(process.env.PROGRAMFILES || '', 'Google/Chrome/Application/chrome.exe')].find(p => p && existsSync(p));
  if (!executable) throw new Error('Set CHROME_PATH to a Chromium executable.');
  const profile = mkdtempSync(join(tmpdir(), 'dayfolio-test-'));
  const file = join(profile, 'dayfolio.html');
  const url = pathToFileURL(file).href;
  const downloads = join(profile, 'downloads');
  mkdirSync(downloads);
  copyFileSync(legacy, file);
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
    await waitFor('#main-nav [data-nav="goals"]');
  }
  const raw = () => evaluate(key => localStorage.getItem(key), storageKey);
  async function restore(path) {
    const { root } = await send('DOM.getDocument');
    const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: '#folio-backup-file' });
    await send('DOM.setFileInputFiles', { nodeId, files: [path] });
    await waitFor('#folio-restore-confirm');
  }
  async function exportBackup() {
    await nav('settings');
    await click('#folio-export');
    for (let attempt = 0; attempt < 80; attempt++) {
      const filename = readdirSync(downloads).find(f => f.endsWith('.json'));
      if (filename) return join(downloads, filename);
      await new Promise(r => setTimeout(r, 75));
    }
    throw new Error('Backup download did not finish.');
  }
  async function testUpgrade() {
    const { preview, serialized, today, tomorrow } = await evaluate(key => {
      const today = FolioEngine.today(), tomorrow = FolioEngine.addDays(today, 1);
      const common = { area: 'ITPEC', date: today, due: '', mental: 2, creative: 2, priority: 'medium', anchor: '',
        done: false, assignee: '', goalId: 'semester', duration: 45 };
      const fixture = { version: 1, theme: 'dark', sample: false,
        settings: { available: 80, recovery: 20, daysOff: [(new Date(today + 'T12:00:00').getDay()+3)%7], offDates: [FolioEngine.addDays(today, 9)] },
        goals: [{ id: 'semester', title: 'Complete semester revision', area: 'ITPEC', due: FolioEngine.addDays(today, 12) }],
        checkins: { [today]: { energy: 5, mental: 4, creative: 4, available: 80, recovery: 20, note: 'Leave room for the afternoon seminar.' } },
        tasks: [
          { ...common, id: 'lesson', title: 'Prepare legacy lesson', due: today, priority: 'high', anchor: 'show' },
          { ...common, id: 'drawing', title: 'Draw revision diagrams', priority: 'low', area: 'Mathgician', anchor: 'build' },
          { ...common, id: 'delegated', title: 'Proofread the course handout', anchor: 'reach', assignee: 'Mya' },
          { ...common, id: 'archive', title: 'Collect lecture notes', done: true },
          { ...common, id: 'undated', title: 'Choose a reference book', date: '' }
        ] };
      if (!FolioData.validate(fixture)) throw new Error('Legacy validator rejected the test records.');
      const serialized = JSON.stringify(fixture, null, 2);
      localStorage.setItem(key, serialized);
      return { preview: fixture, serialized, today, tomorrow };
    }, storageKey);
    await reload();
    await waitFor('[data-task="lesson"]');
    assert.equal(await raw(), serialized);
    assert.equal(await evaluate(() => document.documentElement.dataset.theme), 'dark');

    // Replace only the private copy. Its absolute URL and Chrome profile remain identical.
    await send('Page.navigate', { url: 'about:blank' });
    copyFileSync(upgraded, file);
    await reload();
    await waitFor('[data-nav="focus"]');
    assert.equal(await raw(), serialized, 'Opening the upgrade rewrote legacy bytes');
    assert.deepEqual(await state(), preview);
    await nav('focus');
    assert.match(await evaluate(() => document.querySelector('.fr-current h1').textContent), /Prepare legacy lesson/);
    await nav('planner');
    await nav('goals');
    await nav('projects');
    assert.equal(await raw(), serialized, 'Read-only navigation rewrote legacy bytes');

    // Rename in Today, check the updated title in Plan, then edit and complete from Focus.
    await nav('daily');
    await click('[data-task="lesson"]');
    await fill('#fs-editor', { title: 'Prepare revised lesson' });
    await save('#fs-editor');
    await nav('planner');
    assert.ok(await evaluate(() => document.querySelector('[data-task="lesson"]').textContent.includes('Prepare revised lesson')));
    await click('[data-focus-task="lesson"]');
    assert.equal(await evaluate(() => document.querySelector('.fr-current h1').textContent), 'Prepare revised lesson');
    await click('.fr-facts summary');
    await click('.fr-facts [data-task="lesson"]');
    await fill('#fs-editor', { duration: 55 });
    await save('#fs-editor');
    assert.equal((await state()).tasks.find(t => t.id === 'lesson').duration, 55);
    await nav('daily');
    await click('#review-plan');
    await waitFor('#proposal-form input[name="moves"]');
    assert.equal((await state()).tasks.find(t => t.id === 'drawing').date, today);
    await save('#proposal-form');
    assert.equal((await state()).tasks.find(t => t.id === 'drawing').date, tomorrow);
    await nav('planner');
    await click('[data-fs="day"][data-date="' + tomorrow + '"]');
    await click('[data-focus-task="drawing"]');
    await click('.fr-current [data-done="drawing"]');
    assert.equal((await state()).tasks.find(t => t.id === 'drawing').done, true);
    assert.doesNotMatch(await evaluate(() => document.querySelector('.fr-current h1').textContent), /Draw revision diagrams/);
    await nav('planner');
    assert.equal(await evaluate(() => document.querySelector('[data-done="drawing"]').getAttribute('aria-pressed')), 'true');
    return preview;
  }

  async function testProjectsAndBackup(preview) {
    await nav('projects');
    await click('[data-project-new]');
    await fill('#project-editor', { title: 'Course notebook', area: 'ITPEC' });
    await save('#project-editor');
    const project = (await state()).projects.find(p => p.title === 'Course notebook');
    assert.ok(project, 'Project was not created');
    const action = name => '[data-project-' + name + '="' + project.id + '"]';
    await click(action('open'));
    await click(action('edit'));
    await fill('#project-editor', { title: 'Revised course notebook' });
    await save('#project-editor');
    await nav('daily');
    await click('[data-task="lesson"]');
    await fill('#fs-editor', { projectId: project.id });
    await save('#fs-editor');
    await nav('goals');
    await click('[data-fs="edit-goal"][data-id="semester"]');
    await fill('#fs-editor', { projectId: project.id });
    await save('#fs-editor');
    let present = await state();
    assert.equal(present.tasks.find(t => t.id === 'lesson').projectId, project.id);
    assert.equal(present.goals[0].projectId, project.id);
    const confirmedDate=Object.keys(preview.checkins)[0];
    assert.deepEqual(present.checkins,{...preview.checkins,[confirmedDate]:{...preview.checkins[confirmedDate],energyPercent:100}});
    assert.deepEqual(present.settings, preview.settings);
    assert.equal(present.tasks.find(t => t.id === 'delegated').assignee, 'Mya');
    assert.deepEqual(present.tasks.map(t => t.anchor), preview.tasks.map(t => t.anchor));
    const backup = await exportBackup();
    assert.deepEqual(JSON.parse(readFileSync(backup, 'utf8')), present);

    await nav('projects');
    await click(action('open'));
    await click(action('edit'));
    await click(action('delete'));
    await click('#delete-project-confirm');
    const deleted = await state();
    assert.ok(!deleted.projects.some(p => p.id === project.id));
    assert.equal(deleted.tasks.length, present.tasks.length);
    assert.equal(deleted.goals.length, present.goals.length);
    assert.ok(!deleted.tasks.find(t => t.id === 'lesson').projectId);
    assert.ok(!deleted.goals[0].projectId);
    await nav('settings');
    await restore(backup);
    await click('#folio-restore-cancel');
    assert.deepEqual(await state(), deleted);
    await restore(backup);
    await click('#folio-restore-confirm');
    assert.deepEqual(await state(), present);
    await reload();
    assert.deepEqual(await state(), present);
  }

  async function testNavigation() {
    for (const width of [1280, 390]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: width === 390 ? 844 : 850, deviceScaleFactor: 1, mobile: width===390 });
      for (const theme of ['dark', 'sepia']) {
        if (await evaluate(() => document.documentElement.dataset.theme) !== theme) await click('#theme-toggle');
        for (const view of ['daily','planner','tasks','goals','projects','focus','settings']) {
          if (view === 'tasks') await nav('planner');
          await nav(view);
          await waitFor('#workspace[data-view="' + view + '"]');
          assert.ok(await evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && document.querySelector('#workspace').innerText.trim().length>10), 'Overflow or empty ' + view + ' at width ' + width + ' in ' + theme);
        }
      }
    }
  }

  try {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    sessionId = (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
    await send('Page.enable');
    await send('Network.enable');
    await send('Runtime.enable');
    await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
    await reload();
    const preview = await testUpgrade();
    await testProjectsAndBackup(preview);
    await testNavigation();
    assert.deepEqual(pageErrors, []);
    assert.deepEqual(externalRequests, []);
    console.log('Passed same-path legacy upgrade, three-view edits and moves, project linking and deletion, backup download and restoration, and all navigation in both themes and viewport sizes.');
  } finally {
    if (chrome.exitCode === null && !chrome.signalCode) chrome.kill('SIGTERM');
    await closed;
    rmSync(profile, { recursive: true, force: true, maxRetries: 4 });
  }
}
run().catch(error => { console.error(error.stack); process.exitCode = 1; });
