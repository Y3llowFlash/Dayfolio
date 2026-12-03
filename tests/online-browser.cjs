// Build dist-emulator and start demo-dayfolio Auth and Firestore emulators first.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { existsSync } = require('node:fs');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { createServer } = require('node:http');
const { tmpdir } = require('node:os');
const { extname, join, resolve, sep } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { test } = require('node:test');
const recurringWorkspace = require('./cloud-series.cjs');

const directory = resolve(process.argv[2] || 'dist-emulator');
const legacyKey = 'dayfolio.workspace.v1';

async function until(description, probe, timeout = 18000) {
  const end = Date.now() + timeout;
  do {
    const value = await probe();
    if (value) return value;
    await delay(80);
  } while (Date.now() < end);
  throw Error('Timed out waiting for ' + description);
}

async function host(t) {
  await readFile(join(directory, 'app', 'index.html'));
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.json': 'application/json' };
  const server = createServer(async (req, res) => {
    let path = new URL(req.url, 'http://localhost').pathname;
    if (path.endsWith('/')) path += 'index.html';
    const file = resolve(directory, '.' + path);
    if (!file.startsWith(directory + sep)) { res.writeHead(403).end(); return; }
    try {
      const bytes = await readFile(file);
      res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' }).end(bytes);
    } catch { res.writeHead(404).end(); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  return 'http://127.0.0.1:' + server.address().port;
}

async function device(t) {
  const executable = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/chromium', '/usr/bin/google-chrome'].find(path => path && existsSync(path));
  assert.ok(executable, 'Set CHROME_PATH to a Chromium executable.');
  const profile = await mkdtemp(join(tmpdir(), 'dayfolio-online-test-'));
  const chrome = spawn(executable, ['--headless=new', '--no-first-run', '--disable-background-networking',
    '--disable-popup-blocking', '--remote-debugging-port=0', '--user-data-dir=' + profile,
    '--host-resolver-rules=MAP identitytoolkit.googleapis.com ~NOTFOUND, MAP firestore.googleapis.com ~NOTFOUND, MAP securetoken.googleapis.com ~NOTFOUND, MAP *.firebaseapp.com ~NOTFOUND, MAP accounts.google.com ~NOTFOUND',
    'about:blank'], { stdio: 'ignore' });
  const closed = once(chrome, 'close');
  const sockets = [];
  t.after(async () => {
    for (const socket of sockets) socket.close();
    chrome.kill();
    await closed;
    await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  });
  const port = await until('Chrome DevTools', async () => {
    try { return (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; }
    catch { return false; }
  });
  async function attach(predicate) {
    const target = await until('browser page or local Auth popup', async () =>
      (await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()).find(predicate));
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    sockets.push(ws);
    const pending = new Map();
    let sequence = 0;
    ws.onmessage = ({data}) => {
      const msg = JSON.parse(data);
      const callback = pending.get(msg.id);
      if (callback) { pending.delete(msg.id); callback(msg); }
    };
    await once(ws, 'open');
    async function send(method, params = {}) {
      const id = ++sequence;
      return new Promise((done, fail) => {
        const timer = setTimeout(() => { pending.delete(id); fail(Error(method + ' timed out')); }, 10000);
        pending.set(id, reply => {
          clearTimeout(timer);
          if (reply.error) fail(Error(reply.error.message)); else done(reply.result);
        });
        ws.send(JSON.stringify({ id, method, params }));
      });
    }
    async function evalPage(fn, ...args) {
      const result = await send('Runtime.evaluate', {
        expression: '(' + fn.toString() + ')(...' + JSON.stringify(args) + ')',
        returnByValue: true, userGesture: true, awaitPromise: true
      });
      if (result.exceptionDetails) throw Error(result.result.description);
      return result.result.value;
    }
    const element = s => evalPage(s => !!document.querySelector(s), s);
    const click = async s => {
      await until(s, () => element(s));
      await evalPage(s => document.querySelector(s).click(), s);
    };
    const button = async label => {
      await until('button ' + label, () => evalPage(label => {
        const b = [...document.querySelectorAll('button')].find(b => b.textContent === label && !b.disabled);
        if (!b) return false;
        const menu = b.closest('details');
        if (menu && !menu.open) menu.querySelector('summary').click();
        b.click();
        return true;
      }, label));
    };
    const text = () => evalPage(() => document.body.innerText);
    const contains = label => until(label, async () => (await text()).includes(label));
    async function setOffline(offline) {
      await send('Network.enable');
      await send('Network.emulateNetworkConditions', {offline,latency:0,downloadThroughput:-1,uploadThroughput:-1});
    }
    return { evalPage, click, button, contains, text, setOffline, navigate: url => send('Page.navigate', { url }) };
  }
  const page = await attach(t => t.type === 'page' && t.url === 'about:blank');
  async function chooseGoogle(email) {
    const popup = await attach(t => t.type === 'page' && t.url.startsWith('http://127.0.0.1:9099/emulator/auth/handler'));
    await popup.contains('Add new account');
    await until('Auth emulator popup and SDK relay ready', () => popup.evalPage(() =>
      document.readyState === 'complete' && window.opener && Array.from({length: window.opener.length}, (_, i) => window.opener.frames[i]).some(frame => {
        try { return frame.location.pathname === '/emulator/auth/iframe' && !!frame.gapi?.iframes; }
        catch { return false; }
      })));
    await popup.evalPage(email => {
      const existing = [...document.querySelectorAll('.js-reuse-account')].find(el => el.innerText.includes(email));
      if (existing) { existing.click(); return; }
      document.querySelector('#add-account-button').click();
      const input = document.querySelector('#email-input');
      input.value = email;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('#main-form').requestSubmit();
    }, email);
  }
  return { ...page, chooseGoogle };
}

test('hosted Google sign-in, device sync, switching, legacy import and deletion', { timeout: 180000 }, async t => {
  const origin = await host(t);
  const alice = await device(t), tablet = await device(t);
  const id = randomUUID();
  const address = role => role + '-' + id + '@example.invalid';
  const legacy = JSON.stringify({
    version: 1, settings: {available: 240, recovery: 30, daysOff: [], offDates: []}, checkins: {},
    tasks: [], goals: [{id: 'legacy-1', title: 'Legacy browser goal', area: 'Personal'}]
  });
  const title = 'A task shared across two devices ' + id;
  async function signIn(page, email) {
    await page.button('Sign in with Google');
    await page.chooseGoogle(email);
    await page.contains(email);
    await page.contains('Up to date');
  }
  async function tasks(page) { await page.click('[data-nav="tasks"]'); }
  async function addTask(page, title, requiredEnergy = 60) {
    await page.click('[data-fs="new-task"]');
    await page.evalPage((title, requirement) => {
      const form = document.querySelector('#fs-editor');
      form.elements.title.value = title;
      form.elements.requiredEnergy.value = requirement;
      if (!form.checkValidity()) throw Error('Invalid test task');
      form.requestSubmit();
    }, title, requiredEnergy);
  }
  await alice.navigate(origin + '/');
  await alice.click('a[href="/privacy/"]');
  await alice.contains('Privacy');
  await alice.navigate(origin + '/app/');
  await alice.contains('Sign in with Google');
  await alice.evalPage((key, raw) => localStorage.setItem(key, raw), legacyKey, legacy);
  await alice.navigate(origin + '/app/');
  await alice.contains('Sign in with Google');
  await signIn(alice, address('alice'));
  await alice.click('[data-nav="goals"]');
  assert.ok(!(await alice.text()).includes('Legacy browser goal'));
  await tasks(alice);
  await addTask(alice, title);
  await alice.contains(title);
  await alice.contains('Up to date');
  await tablet.navigate(origin + '/app/');
  await signIn(tablet, address('alice'));
  await tasks(tablet);
  await tablet.contains(title);
  await addTask(tablet, 'Second device live update');
  await alice.contains('Second device live update');
  // Query only this synthetic account's emulator document to count committed revisions.
  const uid = await alice.evalPage(() => {
    const key = Object.keys(sessionStorage).find(key => key.startsWith('firebase:authUser:'));
    return JSON.parse(sessionStorage.getItem(key)).uid;
  });
  const record = async () => {
    const url = 'http://127.0.0.1:' + Number(process.env.DAYFOLIO_TEST_FIRESTORE_PORT || 8080) + '/v1/projects/demo-dayfolio/databases/(default)/documents/workspaces/' + encodeURIComponent(uid);
    const response = await fetch(url,{headers:{Authorization:'Bearer owner'}});
    assert.equal(response.status,200);
    const {fields} = await response.json();
    return {version:Number(fields.version.integerValue),workspace:JSON.parse(fields.payload.stringValue)};
  };
  async function previewRest() {
    await alice.evalPage(() => document.querySelector('#today-energy').dispatchEvent(
      new KeyboardEvent('keydown',{key:'Home',bubbles:true})));
    await until('0% energy preview', () => alice.evalPage(() => document.querySelector('#today-energy').getAttribute('aria-valuenow') === '0'));
  }
  await alice.click('[data-nav="daily"]');
  const before = await record();
  await previewRest();
  await alice.click('[data-action="cancel-energy"]');
  await delay(450);
  assert.deepEqual(await record(),before);
  await previewRest();
  await alice.click('#review-plan');
  await until('review open', () => alice.evalPage(() => !!document.querySelector('#popup[open] #proposal-form')));
  await addTask(tablet,'Cross-device edit during preview');
  await until('remote edit invalidated open review', () => alice.evalPage(() => !document.querySelector('#popup[open] #proposal-form')));
  const updated = await record();
  assert.equal(updated.version,before.version+1);
  assert.deepEqual(updated.workspace.checkins,before.workspace.checkins);
  await previewRest();
  await alice.click('#review-plan');
  await alice.evalPage(() => {
    const choices = [...document.querySelectorAll('#proposal-form input[name="moves"]')];
    if (choices.length < 2) throw Error('Expected at least two proposed moves');
    for (const box of choices.slice(1)) box.click();
    const button = document.querySelector('#confirm-moves');
    button.click();
    button.click();
  });
  await until('atomic energy write',async () => (await record()).version > updated.version);
  await alice.contains('Up to date');
  await delay(450);
  const committed = await record();
  assert.equal(committed.version,updated.version+1);
  const priorDates = new Map(updated.workspace.tasks.map(task => [task.id,task.date]));
  assert.equal(committed.workspace.tasks.filter(task => task.date !== priorDates.get(task.id)).length,1);
  assert.ok(Object.values(committed.workspace.checkins).some(entry => entry.energyPercent === 0));
  await alice.setOffline(true);
  await alice.contains('Offline');
  await alice.evalPage(() => document.querySelector('#today-energy').dispatchEvent(
    new KeyboardEvent('keydown',{key:'End',bubbles:true})));
  await alice.click('[data-action="confirm-energy"]');
  await alice.contains('Offline · edits in memory only');
  await addTask(tablet,'Concurrent change while first device offline');
  const newer = await until('second device committed',async () => {
    const snapshot = await record();
    return snapshot.version > committed.version && snapshot;
  });
  await alice.setOffline(false);
  await alice.contains('Open the cloud copy and review your plan again.');
  assert.ok(!(await alice.text()).includes('Keep my edits'));
  await alice.evalPage(() => { window.confirm = () => true; });
  await alice.button('Use cloud copy');
  await alice.contains('Up to date');
  await delay(450);
  assert.deepEqual(await record(),newer);
  // A single synthetic recurrence is visible on the second device. Complete it
  // offline in the actual task list, reconnect and check the persisted payload.
  const today = await alice.evalPage(() => FolioEngine.today());
  const {series} = recurringWorkspace(today);
  const planned = {...newer.workspace, series};
  assert.equal(await alice.evalPage(value => DayfolioOnline.save(value), planned),true);
  await tablet.contains('Water the garden');
  await alice.contains('Up to date');
  assert.deepEqual((await record()).workspace,planned);
  await tablet.setOffline(true);
  await tablet.contains('Offline');
  await tablet.click('[data-fs="toggle"][data-id="original-watering-task"]');
  await tablet.contains('Offline · edits in memory only');
  assert.deepEqual((await record()).workspace,planned);
  await tablet.setOffline(false);
  await tablet.contains('Up to date');
  await until('offline occurrence reached the other device', () => alice.evalPage(
    date => DayfolioOnline.initial().series[0].exceptions?.[date]?.done, today));
  await delay(450);
  const synced = await record();
  assert.equal(synced.version,newer.version+2);
  assert.deepEqual(synced.workspace.tasks,planned.tasks);
  assert.equal(synced.workspace.series.length,1);
  assert.deepEqual(synced.workspace.series[0].sourceIds,series[0].sourceIds);
  assert.deepEqual(synced.workspace.series[0].repeat,series[0].repeat);
  assert.deepEqual(Object.keys(synced.workspace.series[0].exceptions),[today]);
  assert.equal(synced.workspace.series[0].exceptions[today].done,true);
  assert.equal(synced.workspace.series[0].done,false);
  assert.equal(await alice.evalPage(key => localStorage.getItem(key), legacyKey), legacy);
  await alice.navigate(origin + '/');
  await until('interactive landing energy picker', () => alice.evalPage(() =>
    document.getElementById('energy')?.hasAttribute('aria-valuetext')));
  await alice.evalPage(()=>{
    const slider=document.getElementById('energy');
    slider.value='15';
    slider.dispatchEvent(new Event('input',{bubbles:true}));
  });
  assert.ok(await alice.evalPage(()=>[...document.querySelectorAll('a[href^="/demo/"]')].every(link=>link.hash==='#energy=15')));
  await alice.click('[data-demo-entry]');
  await alice.contains('Fictional workspace');
  assert.equal(await alice.evalPage(()=>document.getElementById('today-energy').getAttribute('aria-valuenow')),'15');
  await alice.click('[data-action="cancel-energy"]');
  assert.equal(await alice.evalPage(()=>document.getElementById('today-energy').getAttribute('aria-valuenow')),'50');
  await tasks(alice);
  await alice.contains('Letter the herb markers');
  assert.ok(!(await alice.text()).includes(title));
  await addTask(alice, 'Guest-only throwaway task');
  await alice.contains('Guest-only throwaway task');
  await alice.navigate(origin + '/demo/');
  await alice.contains('Fictional workspace');
  await tasks(alice);
  assert.ok(!(await alice.text()).includes('Guest-only throwaway task'));
  await alice.navigate(origin + '/app/');
  await alice.contains(address('alice'));
  await tasks(alice);
  await alice.contains(title);
  assert.ok(!(await alice.text()).includes('Guest-only throwaway task'));
  assert.equal(await alice.evalPage(key => localStorage.getItem(key), legacyKey), legacy);
  await alice.button('Switch account');
  await alice.contains('Sign in with Google');
  assert.ok(!(await alice.text()).includes(title));
  await signIn(alice, address('bob'));
  await tasks(alice);
  assert.ok(!(await alice.text()).includes(title));
  await alice.evalPage(() => { window.confirm = () => true; });
  await alice.button('Import from this browser');
  await alice.click('[data-nav="goals"]');
  await alice.contains('Legacy browser goal');
  await alice.contains('Up to date');
  await tablet.click('[data-nav="goals"]');
  assert.ok(!(await tablet.text()).includes('Legacy browser goal'));
  await alice.button('Delete account');
  await alice.chooseGoogle(address('bob'));
  await alice.contains('Sign in with Google');
  assert.ok(!(await alice.text()).includes('Legacy browser goal'));
  await tasks(tablet);
  await tablet.contains(title);
  await tablet.button('Sign out');
  await tablet.contains('Sign in with Google');
});
