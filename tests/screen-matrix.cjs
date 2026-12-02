/* Run with Node 20+ and a local Chromium browser. Set CHROME_PATH to override detection. */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { once } = require('node:events');

const storageKey = 'dayfolio.workspace.v1';
const screenshots = process.argv[3] && resolve(process.argv[3]);
const input = process.argv[2];
if (!input) throw new Error('Usage: node tests/screen-matrix.cjs <planner HTML> [screenshot directory]');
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
  try {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    sessionId = (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
    await send('Page.enable');
    await send('Network.enable');
    await send('Runtime.enable');
    await send('Page.navigate', {url});
    await waitFor('#today-energy');
    if (screenshots) mkdirSync(screenshots,{recursive:true});
    const issues = [];
    const views = ['daily','planner','focus','goals','projects','tasks','settings'];
    for (const width of [320,390,768,1280]) {
      const height = width >= 768 ? 850 : 844;
      await send('Emulation.setDeviceMetricsOverride', {width,height,deviceScaleFactor:1,mobile:width<768});
      for (const theme of ['sepia','dark']) {
        if (await evaluate(()=>document.documentElement.dataset.theme)!==theme) await click('#theme-toggle');
        for (const view of views) {
          await nav(view);
          await waitFor('#workspace[data-view="'+view+'"]');
          const results = await evaluate(async () => {
            await document.fonts.ready;
            await new Promise(requestAnimationFrame);
            const problems = [];
            const html = document.documentElement;
            if (html.scrollWidth > innerWidth + 1) problems.push('page width '+html.scrollWidth);
            for (const family of ['Newsreader','IBM Plex Sans']) {
              const entry = [...document.fonts].find(f=>f.family.replace(/["']/g,'')===family);
              if (entry?.status!=='loaded') problems.push('font '+family+' '+entry?.status);
            }
            // Detect obscured controls in the current viewport, including controls
            // inside non-scrolling parents that would escape a width-only check.
            for (const e of document.querySelectorAll('main button,header button,main summary,main input:not([type=hidden]),main select')) {
              if (e.disabled || e.closest('[hidden],details:not([open]) > :not(summary)')) continue;
              const r=e.getBoundingClientRect();
              if (!r.width || !r.height) continue;
              const x=r.x+r.width/2,y=r.y+r.height/2;
              if (x<=0 || x>=innerWidth || y<=0 || y>=innerHeight) continue;
              const hit=document.elementFromPoint(x,y);
              if (hit&&!e.contains(hit)&&!hit.contains(e))
                problems.push('obscured '+(e.getAttribute('aria-label')||e.innerText||e.id||e.name).slice(0,48)+' by '+hit.tagName+'.'+hit.className);
            }
            return problems;
          });
          issues.push(...results.map(s=>[width,theme,view,s].join(' ')));
          if (screenshots && [390,1280].includes(width) && ['daily','planner','focus'].includes(view)) {
            const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
            writeFileSync(join(screenshots,[width,theme,view].join('-')+'.png'),Buffer.from(shot.data,'base64'));
          }
        }
      }
    }
    // Assert standard text, secondary labels and primary button label contrast.
    await nav('daily');
    for (const theme of ['sepia','dark']) {
      if (await evaluate(()=>document.documentElement.dataset.theme)!==theme) await click('#theme-toggle');
      const ratios=await evaluate(()=>{
        const css=getComputedStyle(document.documentElement);
        const luminance=v=>{
          const hex=css.getPropertyValue(v).trim().slice(1);
          const rgb=[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);
          return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
        };
        return [['--ink','--paper'],['--muted','--paper'],['--button-ink','--accent']].map(([a,b])=>{
          const x=luminance(a),y=luminance(b);
          return [a+' / '+b,(Math.max(x,y)+.05)/(Math.min(x,y)+.05)];
        });
      });
      for(const [pair,ratio] of ratios) if(!(ratio>=4.5))issues.push(theme+' low contrast '+pair+' '+ratio.toFixed(2));
    }
    await testMotionPreferences();
    await testMobileTaskControls();
    await testDatesAndPreview();
    await testPartialAndImpossible();
    assert.deepEqual(pageErrors, [], 'Browser exceptions');
    if (url.startsWith('file:')) assert.deepEqual(externalRequests, [], 'Unexpected network requests');
    assert.deepEqual(issues, [], 'Responsive and accessibility findings');
    console.log('Passed 56 view/theme/width combinations, embedded fonts, control hit-testing, contrast, shared date and energy preview, draft isolation, partial confirmation and deadline protection.');
  } finally {
    if (chrome.exitCode === null && !chrome.signalCode) chrome.kill('SIGTERM');
    await closed;
    rmSync(profile,{recursive:true,force:true,maxRetries:4});
  }

  async function testMotionPreferences() {
    for (const reduced of [false, true]) {
      await send('Emulation.setEmulatedMedia', {features:[
        {name:'prefers-reduced-motion', value:reduced?'reduce':'no-preference'}
      ]});
      await nav('daily');
      const result = await evaluate(() => {
        const mark = n => document.querySelector('[data-energy="' + n + '"]').click();
        mark(2); mark(4); mark(1);
        const dial = document.querySelector('#today-energy');
        const needle = dial.querySelector('.at-needle');
        const capacity = document.querySelector('.at-capacity .ledger-num');
        document.querySelector('[data-action="date"]').click();
        const dialog = document.querySelector('dialog');
        const result = {
          level:dial.getAttribute('aria-valuenow'),
          needle:needle.getAnimations().length > 0,
          capacity:capacity.getAnimations().length > 0,
          dialog:getComputedStyle(dialog).animationName !== 'none'
        };
        dialog.close();
        return result;
      });
      assert.deepEqual(result, {level:'1', needle:!reduced, capacity:!reduced, dialog:!reduced});
    }
    await send('Emulation.setEmulatedMedia', {features:[]});
  }

  async function testMobileTaskControls() {
    await send('Emulation.setDeviceMetricsOverride', {width:390,height:844,deviceScaleFactor:1,mobile:true});
    await send('Emulation.setTouchEmulationEnabled', {enabled:true});
    await nav('daily');
    async function tap(selector) {
      const point=await evaluate(s=>{
        const e=document.querySelector(s);e.scrollIntoView({block:'center'});
        const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};
      },selector);
      await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
      await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }
    const id=await evaluate(()=>document.querySelector('.at-check').dataset.done);
    const check='[data-done="'+id+'"]', read=()=>evaluate(s=>document.querySelector(s).getAttribute('aria-pressed'),check);
    const before=await read();
    await tap(check);assert.notEqual(await read(),before);
    await tap(check);assert.equal(await read(),before);
    await tap('[data-task="'+id+'"]');await waitFor('#fs-editor');await click('#close-modal');
    await tap('[data-focus-task="'+id+'"]');await waitFor('#workspace[data-view="focus"]');
    await send('Emulation.setTouchEmulationEnabled',{enabled:false});
    await send('Emulation.setDeviceMetricsOverride',{width:1280,height:850,deviceScaleFactor:1,mobile:false});
  }

  async function testDatesAndPreview() {
    await nav('daily');
    const today=await evaluate(()=>FolioEngine.today());
    const tomorrow=await evaluate(d=>FolioEngine.addDays(d,1),today);
    await click('[data-action="date"]');
    await evaluate(d=>{const f=document.querySelector('#pick-date');f.elements.date.value=d;f.requestSubmit();},tomorrow);
    assert.equal(await evaluate(()=>document.querySelector('.at-day.at-selected').dataset.planDate),tomorrow);
    assert.match(await evaluate(()=>document.getElementById('today-energy').getAttribute('aria-valuetext')), /Not set/);
    await click('[data-energy="1"]');
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowRight'});
    assert.equal(await evaluate(()=>document.getElementById('today-energy').getAttribute('aria-valuenow')),'2');
    const [x1,x2,y]=await evaluate(()=>{const r=document.getElementById('today-energy').getBoundingClientRect();return [r.left+.14*r.width,r.left+.86*r.width,r.top+.62*r.height];});
    await send('Input.dispatchMouseEvent',{type:'mousePressed',x:x1,y,button:'left',buttons:1,clickCount:1});
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:x2,y,buttons:1});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:x2,y,button:'left',buttons:0,clickCount:1});
    assert.equal(await evaluate(()=>document.getElementById('today-energy').getAttribute('aria-valuenow')),'5');
    await nav('planner');
    assert.equal(await evaluate(()=>document.querySelector('[data-at-energy="5"]').getAttribute('aria-pressed')),'true');
    await nav('focus');
    assert.match(await evaluate(()=>document.querySelector('.fr-pace summary').innerText),/Preview.*Full/);
    assert.equal(await evaluate((key,d)=>JSON.parse(localStorage.getItem(key)).checkins[d],storageKey,tomorrow),undefined);
    await nav('daily');
    assert.equal(await evaluate(()=>document.querySelector('.at-day.at-selected').dataset.planDate),today);
    await nav('planner');
    await click('[data-fs="next"]');
    const selectedDate = await evaluate(()=>document.querySelector('[data-fs="day"][aria-pressed="true"]').dataset.date);
    await nav('daily');
    await evaluate(()=>history.back());
    await waitFor('#workspace[data-view="planner"]');
    assert.equal(await evaluate(()=>document.querySelector('[data-fs="day"][aria-pressed="true"]').dataset.date),selectedDate);
    await evaluate(()=>history.forward());
    await waitFor('#workspace[data-view="daily"]');
    assert.equal(await evaluate(()=>document.querySelector('.at-day.at-selected').dataset.planDate),today);
  }

  async function testPartialAndImpossible() {
    const today=await evaluate(key=>{
      const model=JSON.parse(localStorage.getItem(key)),date=FolioEngine.today();
      const base={area:'ITPEC',date,due:'',mental:2,creative:2,priority:'medium',anchor:'',done:false,assignee:'',goalId:'',duration:30};
      model.settings={available:120,recovery:0,offDates:[],daysOff:[]};
      model.checkins={[date]:{available:30,recovery:0,energy:5,mental:5,creative:5}};
      model.tasks=[{...base,id:'deadline',title:'Protected deadline task',duration:90,due:date},
        {...base,id:'move-a',title:'First move'},{...base,id:'move-b',title:'Second move'}];
      localStorage.setItem(key,JSON.stringify(model));
      return date;
    },storageKey);
    await send('Page.navigate',{url:'about:blank'});
    await send('Page.navigate',{url});await waitFor('#review-plan');
    await click('#review-plan');await waitFor('#proposal-form');
    const labels=await evaluate(()=>[...document.querySelectorAll('#proposal-form .review-row strong')].map(n=>n.textContent));
    assert.equal(labels.length,2);
    assert.match(await evaluate(()=>document.querySelector('.warn-list').innerText),/Protected deadline task/);
    await click('#proposal-form .review-row:nth-of-type(2) input');
    await click('#confirm-moves');
    const saved=await evaluate(key=>JSON.parse(localStorage.getItem(key)),storageKey);
    assert.equal(saved.tasks.find(t=>t.title===labels[1]).date,today);
    assert.ok(saved.tasks.find(t=>t.title===labels[0]).date>today);
    assert.equal(saved.tasks.find(t=>t.id==='deadline').date,today);
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
