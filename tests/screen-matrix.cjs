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
              const scrollers=[];
              for(let parent=e.parentElement;parent && parent!==document.body;parent=parent.parentElement) {
                const style=getComputedStyle(parent);
                if(![style.overflowX,style.overflowY].some(v=>['auto','scroll'].includes(v)))continue;
                const box=parent.getBoundingClientRect(),child=e.getBoundingClientRect();
                const cx=child.x+child.width/2,cy=child.y+child.height/2;
                const dx=cx<box.left||cx>box.right ? cx-(box.left+box.width/2) : 0;
                const dy=cy<box.top||cy>box.bottom ? cy-(box.top+box.height/2) : 0;
                if(dx||dy){scrollers.push([parent,parent.scrollLeft,parent.scrollTop]);parent.scrollBy(dx,dy);}
              }
              const visible=e.getBoundingClientRect(),x=visible.x+visible.width/2,y=visible.y+visible.height/2;
              if (x>0 && x<innerWidth && y>0 && y<innerHeight) {
                const hit=document.elementFromPoint(x,y);
                if(hit&&!e.contains(hit)&&!hit.contains(e))
                  problems.push('obscured '+(e.getAttribute('aria-label')||e.innerText||e.id||e.name).slice(0,48)+' by '+hit.tagName+'.'+hit.className);
              }
              for(const [parent,x,y] of scrollers.reverse()) parent.scrollTo(x,y);
            }
            return problems;
          });
          issues.push(...results.map(s=>[width,theme,view,s].join(' ')));
          if (screenshots && [390,1280].includes(width) && ['daily','planner','focus'].includes(view)) {
            await evaluate(async()=>{
              await Promise.allSettled(document.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished));
            });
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
      await testDialFocus();
    }
    await testMotionPreferences();
    await testMobileTaskControls();
    await testDatesAndPreview();
    await testRedistribution();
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

  async function testDialFocus() {
    await nav('daily');
    const point = async fraction => evaluate(fraction => {
      const dial = document.querySelector('#today-energy');
      dial.scrollIntoView({block:'center',behavior:'instant'});
      const r = dial.getBoundingClientRect();
      return {x:r.left+r.width*fraction,y:r.top+r.height*.57};
    },fraction);
    const mouse = (type,position) => send('Input.dispatchMouseEvent',{type,...position,button:'left',
      buttons:type==='mouseReleased'?0:1,clickCount:1});
    const touch = (type,position) => send('Input.dispatchTouchEvent',{type,
      touchPoints:position?[{...position,id:1}]:[]});
    async function key(key,code,modifiers=0) {
      for(const type of ['keyDown','keyUp']) await send('Input.dispatchKeyEvent',
        {type,key,code:key,windowsVirtualKeyCode:code,modifiers});
    }
    async function check(expectedKeyboard, step) {
      const result = await evaluate(async () => {
        const dial = document.querySelector('#today-energy');
        const arc = dial.querySelector('.at-focus-arc');
        if(arc) await Promise.allSettled(arc.getAnimations().map(effect=>effect.finished));
        const css = arc && getComputedStyle(arc);
        const outline = getComputedStyle(dial);
        return {focused:document.activeElement===dial,outline:outline.outlineStyle!=='none' && parseFloat(outline.outlineWidth)>0,
          opacity:css ? Number(css.opacity) : null,drawn:!!css && css.display!=='none' && css.visibility==='visible' &&
            css.stroke!=='none' && parseFloat(css.strokeWidth)>0 && arc.getBoundingClientRect().width>0};
      });
      assert.deepEqual(result,{focused:true,outline:false,opacity:expectedKeyboard?1:0,drawn:true},step);
    }
    const left=await point(.22), right=await point(.78);
    await mouse('mousePressed',left); await mouse('mouseReleased',left);
    await check(false,'mouse click');
    await key('Tab',9); await key('Tab',9,8);
    await check(true,'keyboard Tab re-entry');
    await mouse('mousePressed',left); await mouse('mouseMoved',right); await mouse('mouseReleased',right);
    await check(false,'mouse drag on keyboard-focused dial');
    await key('ArrowLeft',37);
    await check(true,'keyboard arrow on pointer-focused dial');
    await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await send('Emulation.setTouchEmulationEnabled',{enabled:true});
    const start=await point(.25), end=await point(.76);
    await touch('touchStart',start); await touch('touchEnd');
    await check(false,'touch tap on keyboard-focused dial');
    await key('ArrowRight',39);
    await check(true,'keyboard arrow after touch');
    await touch('touchStart',start); await touch('touchMove',end); await touch('touchEnd');
    await check(false,'touch drag after keyboard input');
    await send('Emulation.setTouchEmulationEnabled',{enabled:false});
    await send('Emulation.setDeviceMetricsOverride',{width:1280,height:850,deviceScaleFactor:1,mobile:false});
  }

  async function testMotionPreferences() {
    for (const reduced of [false, true]) {
      await send('Emulation.setEmulatedMedia', {features:[
        {name:'prefers-reduced-motion', value:reduced?'reduce':'no-preference'}
      ]});
      await nav('daily');
      const result = await evaluate(() => {
        const dial=document.querySelector('#today-energy');
        const firstCard=document.querySelector('.at-card');
        for (const key of ['Home','End','PageDown','ArrowLeft']) {
          dial.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true}));
        }
        const needle=dial.querySelector('.at-needle');
        document.querySelector('[data-action="date"]').click();
        const dialog=document.querySelector('dialog');
        const result={
          level:dial.getAttribute('aria-valuenow'),
          stable:dial===document.querySelector('#today-energy') && firstCard.isConnected,
          needle:getComputedStyle(needle).transitionDuration !== '0s',
          dialog:getComputedStyle(dialog).animationName !== 'none'
        };
        dialog.close();
        return result;
      });
      assert.deepEqual(result, {level:'89', stable:true, needle:!reduced, dialog:!reduced});
    }
    await send('Emulation.setEmulatedMedia', {features:[]});
  }

  async function testMobileTaskControls() {
    await send('Emulation.setDeviceMetricsOverride', {width:390,height:844,deviceScaleFactor:1,mobile:true});
    await send('Emulation.setTouchEmulationEnabled', {enabled:true});
    await nav('daily');
    await evaluate(()=>document.querySelector('#today-energy').scrollIntoView({block:'center'}));
    const drag=await evaluate(()=>{
      const r=document.getElementById('today-energy').getBoundingClientRect();
      return {x:r.left+.1*r.width,y:r.top+.65*r.height,end:r.left+.9*r.width};
    });
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:drag.x,y:drag.y}]});
    await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:drag.end,y:drag.y}]});
    await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    assert.equal(await evaluate(()=>document.querySelector('#today-energy').ariaValueNow),'100');
    const compact=await evaluate(()=>{
      const el=document.querySelector('.at-board-energy input');
      el.scrollIntoView({block:'center'});
      const rect=el.getBoundingClientRect();
      return {x:rect.x+rect.width*.5,y:rect.y+rect.height*.5};
    });
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[compact]});
    await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    assert(Math.abs(Number(await evaluate(()=>document.querySelector('#today-energy').ariaValueNow))-50)<=1);
    await click('[data-action="cancel-energy"]');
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
    await evaluate(async()=>{await new Promise(requestAnimationFrame);document.getElementById('today-energy').focus();});
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Home'});
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowRight'});
    assert.equal(await evaluate(()=>document.getElementById('today-energy').getAttribute('aria-valuenow')),'1');
    const [x1,x2,y]=await evaluate(()=>{const r=document.getElementById('today-energy').getBoundingClientRect();return [r.left+.1*r.width,r.left+.9*r.width,r.top+.68*r.height];});
    await send('Input.dispatchMouseEvent',{type:'mousePressed',x:x1,y,button:'left',buttons:1,clickCount:1});
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:x2,y,buttons:1});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:x2,y,button:'left',buttons:0,clickCount:1});
    assert.equal(await evaluate(()=>document.getElementById('today-energy').getAttribute('aria-valuenow')),'100');
    await nav('planner');
    await nav('focus');
    assert.match(await evaluate(()=>document.querySelector('.fr-pace summary').innerText),/Preview.*100%/);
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

  async function testRedistribution() {
    await evaluate(key=>{
      const model=JSON.parse(localStorage.getItem(key)),date=FolioEngine.today();
      const task={area:'Studio',date,due:'',mental:1,creative:1,priority:'medium',done:false,duration:20};
      model.settings={available:120,recovery:0,daysOff:[],offDates:Array.from({length:6},(_,i)=>FolioEngine.addDays(date,i+1)),futureEnergyPercent:100};
      model.checkins={[date]:{available:120,recovery:0,energyPercent:40,mental:5,creative:5}};
      model.tasks=[{...task,id:'simple',title:'Simple',requiredEnergy:15},{...task,id:'deep',title:'Deep',requiredEnergy:85},
        {...task,id:'fixed',title:'Appointment',fixed:true,appointmentTime:'09:00'}];
      localStorage.setItem(key,JSON.stringify(model));
    },storageKey);
    await send('Page.navigate',{url:'about:blank'});await send('Page.navigate',{url});await waitFor('.at-card');
    await send('Emulation.setDeviceMetricsOverride',{width:320,height:844,deviceScaleFactor:1,mobile:true});
    await click('[data-preview-board]');
    assert(await evaluate(()=>[...document.querySelectorAll('.at-review button')].every(b=>{
      const r=b.getBoundingClientRect();return r.left>=0 && r.right<=document.documentElement.clientWidth;
    })), 'Every mobile review button fits within the 320px content viewport');
    await click('[data-action="cancel-energy"]');
    await send('Emulation.setDeviceMetricsOverride',{width:1280,height:850,deviceScaleFactor:1,mobile:false});
    const result=await evaluate(key=>{
      const $=s=>document.querySelector(s),dial=$('#today-energy');
      const deep=$('.at-card[data-task="deep"]'),fixed=$('.at-card[data-task="fixed"]');
      const today=FolioEngine.today(),saved=localStorage.getItem(key);
      function set(n) {
        for (const key of ['Home',...Array(Math.floor(n/10)).fill('PageUp'),...Array(n%10).fill('ArrowRight')])
          dial.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true}));
      }
      const toggle=$('[data-preview-board]');
      const wasSaved=!toggle.hidden && $('[data-board-state]').textContent==='Saved dates' && !$('.at-incoming');
      toggle.click();
      const lastDay=FolioEngine.addDays(today,7);
      const lastLabel=new Intl.DateTimeFormat('en-GB',{weekday:'short',day:'numeric',month:'short'}).format(new Date(lastDay+'T12:00:00'));
      const sameEnergyPreview=dial.ariaValueNow==='40' && !!$('.at-incoming') &&
        $('[data-board-state]').textContent==='Preview dates' && $('[data-range]').textContent.endsWith(lastLabel);
      $('[data-action="cancel-energy"]').click();
      const cases=[];
      for (const n of [0,15,40,50,85,100,40]) {
        set(n);
        cases.push([Number(dial.ariaValueNow),!!$('[data-action-task="simple"]'),!!$('[data-action-task="deep"]'),
          deep.closest('[data-column]')?.dataset.column!==today, fixed.closest('[data-column]').dataset.column===today]);
      }
      const animated=deep.getAnimations().length>0;
      const report=$('[data-destinations]').textContent;
      const initialHeight=$('.at-week').getBoundingClientRect().top;
      const startY=$('[data-action="confirm-energy"]').getBoundingClientRect().top;
      for(const key of ['End','Home','End','Home','End','Home'])
        dial.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true}));
      const stack=[deep,$('[data-energy-label]'),$('[data-recommendations]')].map(node=>
        node.getAnimations().filter(effect=>!(effect instanceof CSSTransition)).length);
      const stableLayout=Math.abs($('.at-week').getBoundingClientRect().top-initialHeight)<=1 &&
        Math.abs($('[data-action="confirm-energy"]').getBoundingClientRect().top-startY)<=1;
      $('[data-action="cancel-energy"]').click();
      return {cases,wasSaved,sameEnergyPreview,animated,stack,report,stableLayout,cancelled:deep.closest('[data-column]').dataset.column===today,
        stable:deep===$('.at-card[data-task="deep"]') && dial===$('#today-energy'), untouched:localStorage.getItem(key)===saved,
        unique:new Set([...document.querySelectorAll('.at-card')].map(e=>e.dataset.task)).size===document.querySelectorAll('.at-card').length};
    },storageKey);
    assert.deepEqual(result.cases,[0,15,40,50,85,100,40].map(n=>[n,n>=15,n>=85,n<85,true]));
    assert(result.wasSaved && result.sameEnergyPreview,'Saved dates and unchanged-energy previews must be distinct, with the full range');
    assert(result.stack.every(count=>count<=1),'Interrupted animations must not accumulate on a node');
    assert.match(result.report,/\+1/);
    assert(result.stableLayout,'The live week and confirmation should stay in place');
    assert(result.animated && result.cancelled && result.stable && result.untouched && result.unique);
    const interruption=await evaluate(async()=>{
      const dial=document.querySelector('#today-energy'),card=document.querySelector('.at-card[data-task="deep"]');
      document.querySelector('.at-board-scroll').scrollIntoView({block:'center'});
      const press=key=>dial.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true}));
      press('Home');
      await new Promise(r=>setTimeout(r,60));
      const measure=fn=>{
        const from=card.getBoundingClientRect();fn();
        const to=card.getBoundingClientRect();
        return Math.hypot(to.left-from.left,to.top-from.top);
      };
      const regrab=measure(()=>press('End'));
      await new Promise(r=>setTimeout(r,40));
      press('Home');
      await new Promise(r=>setTimeout(r,40));
      const cancel=measure(()=>document.querySelector('[data-action="cancel-energy"]').click());
      return {regrab,cancel,percent:dial.ariaValueNow,label:document.querySelector('[data-board-state]').textContent};
    });
    assert(interruption.regrab<2 && interruption.cancel<2,'Redirecting a moving card should preserve its current screen position: '+JSON.stringify(interruption));
    assert.equal(interruption.percent,'40');
    assert.equal(interruption.label,'Saved dates');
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
