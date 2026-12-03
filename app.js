(() => {
  'use strict';
  const engine = globalThis.FolioEngine;
  const recurrence = globalThis.FolioRecurrence;
  const sections = globalThis.FolioSections;
  const dataTools = globalThis.FolioData;
  const key = 'dayfolio.workspace.v1';
  const mode = document.documentElement.dataset.mode || 'standalone';
  const standalone = mode === 'standalone', account = mode === 'account', guest = mode === 'demo';
  if (!standalone && !account && !guest) return;
  const examples = standalone ? globalThis.DayfolioStandalone : globalThis.DayfolioDemo;
  const areas = account ? ['Work', 'Learning', 'Home', 'Community', 'Personal'] : examples.areas;
  const colors = ['area-violet','area-gold','area-blue','area-clay','area-green'];
  const sessionHistory = new Map();
  const views = {daily:'Today', planner:'Plan', focus:'Focus', goals:'Goals', projects:'Projects', tasks:'All tasks', settings:'Settings'};
  const primaryViews = ['daily','planner','focus','goals','projects'];
  const routes = {daily:'today',planner:'plan'};
  function currentRoute(){
    const route=location.hash.slice(1);
    if(route==='today')return 'daily';
    if(route==='plan')return 'planner';
    return Object.hasOwn(views,route)?route:'daily';
  }
  const energyLabel = percent => ['Rest','Low','Balanced','Energized','Full'][Math.max(0, Math.ceil(percent / 20) - 1)];
  const anchors = {
    show:{label:'Show up', help:'Share something with your audience.', icon:'sunrise', color:'area-gold'},
    reach:{label:'Reach out', help:'Make time for a conversation.', icon:'message', color:'area-green'},
    build:{label:'Build', help:'Move a project forward.', icon:'hammer', color:'area-violet'}
  };
  const shapes = {
    daily:'<path d="M3 6.5c3.2-.8 6.3-.1 9 2 2.7-2.1 5.8-2.8 9-2v13c-3.3-.7-6.6 0-9 2-2.4-2-5.7-2.7-9-2zM12 8.5v13"/><path d="M6 10.1c1.2 0 2.1.2 3.2.7m5.6 0c1-.5 2-.7 3.2-.7"/>',
    planner:'<rect x="3.5" y="5" width="17" height="16" rx="2"/><path d="M7.5 3v4M16.5 3v4M4 10h16M8 14h2m3 0h2"/>',
    tasks:'<rect x="3" y="4" width="4" height="4" rx="1"/><path d="M11 6h10M11 12h10M11 18h10m-7-4"/><rect x="3" y="10" width="4" height="4" rx="1"/><rect x="3" y="16" width="4" height="4" rx="1"/>',
    goals:'<circle cx="11" cy="13" r="8.1"/><circle cx="11" cy="13" r="4.2"/><path d="m11 13 9-9m-.4-2v3h3"/>',
    settings:'<path d="m10 3-.7 2.1-2.1 1-2.1-.4-1.9 3.2 1.4 1.7v2.8l-1.4 1.7 1.9 3.2 2.1-.4 2.1 1 .7 2.1h4l.7-2.1 2.1-1 2.1.4 1.9-3.2-1.4-1.7v-2.8l1.4-1.7-1.9-3.2-2.1.4-2.1-1L14 3z"/><circle cx="12" cy="12" r="2.8"/>',
    moon:'<path d="M20.5 14.6A8.9 8.9 0 0 1 9.4 3.5a8.9 8.9 0 1 0 11.1 11.1Z"/>',
    sun:'<circle cx="12" cy="12" r="4.2"/><path d="M12 1.8v2.5m0 15.4v2.5M1.8 12h2.5m15.4 0h2.5M4.8 4.8l1.8 1.8m10.8 10.8 1.8 1.8m0-14.4-1.8 1.8M6.6 17.4l-1.8 1.8"/>',
    rain:'<path d="M6 14.5a4.4 4.4 0 0 1-.7-8.7 5.5 5.5 0 0 1 10.4-.5A4.7 4.7 0 1 1 18 14.5H6Zm1.7 3-1.2 2m6-2-1.2 2m6-2-1.2 2"/>',
    cloud:'<path d="M6.2 17.5a4.8 4.8 0 0 1-.8-9.5 6.1 6.1 0 0 1 11.2-1A5.3 5.3 0 1 1 18 17.5Z"/>',
    partly:'<path d="M15.1 3.5V2m5.3 4.1 1.3-.9M12 5a4.6 4.6 0 0 1 7.4 5.7m2.4 1.2H23M7.2 19a4.2 4.2 0 0 1-1-8.3 5.3 5.3 0 0 1 9.7 1.1 3.8 3.8 0 1 1 1 7.2Z"/>',
    sunrise:'<path d="M3 16h18M5.5 19h13M7 13a5 5 0 0 1 10 0M12 2v3M4.2 5.5l2.1 2.1m13.5-2.1-2.1 2.1M2 11.6l2.6.4m17.4-.4-2.6.4"/>',
    ledger:'<path d="M6 3.5h12.5a1 1 0 0 1 1 1v16H6a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2ZM7.5 4v16M10.5 8h5.5M10.5 11h4M4 17.5h3"/>',
    stack:'<path d="m12 2.8 9 4.7-9 4.7-9-4.7 9-4.7ZM3 12l9 4.7 9-4.7M3 16.5l9 4.7 9-4.7"/>',
    anchor:'<circle cx="12" cy="5.6" r="2.2"/><path d="M12 8v12m-4.4-9.6h8.8M3.5 14.5l1 3 2.6-1.2m13.4-1.8-1 3-2.6-1.2M4.4 16.3c.9 3.3 4.5 4.2 7.6 5.2 3.1-1 6.7-1.9 7.6-5.2"/>',
    message:'<path d="M20 12.8a2.4 2.4 0 0 1-2.4 2.4h-8L5 18.5v-3.3H4.8a2 2 0 0 1-2-2V5.8a2 2 0 0 1 2-2h12.8a2.4 2.4 0 0 1 2.4 2.4v6.6ZM7 8h8M7 11h5"/>',
    hammer:'<path d="m5 18.8 8.6-8.6 2.1 2.1-8.6 8.6-2.1-2.1ZM9.6 6.2c3.2-3.4 6.4-3.7 8.8-1.4l2.1 2.1-2.3 2.3-1.5-.3-2 2-2.1-2.1 1-1.7c-1.2-.8-2.5-1-4-.9Z"/>',
    clock:'<circle cx="12" cy="12" r="8.8"/><path d="M12 6.4V12l3.4 2.2"/>',
    leaf:'<path d="M4 19c2-5 7-8 12-11M6.1 16.5C3.2 8 12 4.8 20.6 4 20.2 12.5 16 19.8 7.4 17.6"/>',
    split:'<path d="M5 19v-2.4c0-3.7 3-5.6 6-7.2l6.3-3.6M14 4.7l4.7.1-.9 4.4M5 5v2.1c0 2 .8 3.6 2.4 4.8M13.2 14l5.4 4M15 19h4v-4"/>',
    plus:'<path d="M12 5v14M5 12h14"/>', down:'<path d="m6 9 6 6 6-6"/>', right:'<path d="m9 5 7 7-7 7"/>',left:'<path d="m15 5-7 7 7 7"/>',check:'<path d="m4.5 12 4.5 4.5L19.5 6"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',edit:'<path d="m4 20 4.4-.9L20 7.5 16.5 4 4.9 15.6 4 20Zm10.6-14 3.5 3.5"/>',
    flag:'<path d="M5 21V3.5c5-2.8 8.6 3.1 14 .4v10c-5.4 2.7-9-3.2-14-.4"/>'
  };
  function icons(name, size=18) {
    return '<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">'+(shapes[name]||'')+'</svg>';
  }
  const esc = value => String(value??'').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const uid = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
  const formatDate = (iso, options) => new Intl.DateTimeFormat('en-GB', options).format(new Date(iso+'T12:00:00'));
  const briefDate = iso => formatDate(iso,{weekday:'short',day:'numeric',month:'short'});
  const areaClass = area => colors[areas.indexOf(area)] || '';
  const duration = n => n>=60 ? Math.floor(n/60)+'h'+(n%60?' '+n%60+'m':'') : n+'m';
  const $ = (selector,root=document) => root.querySelector(selector);
  let storedRaw=null, storageProblem='',readonly=false;
  let state = guest ? examples.create(engine) : null;
  if (standalone) try {
    storedRaw=localStorage.getItem(key);
    if(storedRaw===null)state=examples.create(engine);
    else{
      const saved=JSON.parse(storedRaw);
      if(!dataTools.validate(saved))throw Error('Unreadable workspace');
      state=saved;
    }
  }catch{
    readonly=true;
    storageProblem=storedRaw===null
      ? 'Browser storage is unavailable. Changes are held in memory. Export a backup before closing.'
      : 'This browser’s saved planner could not be read. Its data is preserved. Restore a valid backup in Settings to resume saving.';
    state=examples.create(engine);
    if(storedRaw!==null){state.tasks=[];state.goals=[];state.projects=[];state.sample=false;}
  }
  let view=currentRoute(), focusId=null;
  let date=engine.today(), quickEnergy=null, noticeTimer, returnFocus=null;
  let checkinDraft=null, lastConfirmedState=null;
  function clearPreview(){
    quickEnergy=null;
    checkinDraft=null;
  }
  function toast(message){
    $('#notice').textContent=readonly && /saved|completed|reopened|moved|deleted|linked|removed/i.test(message)
      ? message+' Changes are held in memory.'
      : message;
    clearTimeout(noticeTimer);
    noticeTimer=setTimeout(()=>$('#notice').textContent='',4200);
  }
  function closeModal(){const dlg=$('#popup');if(dlg.open)dlg.close();}
  function modal(title,html){
    const dlg=$('#popup');
    $('#modal-title').textContent=title;
    $('#modal-body').innerHTML=html;
    if(!dlg.open){
      returnFocus={node:document.activeElement,view};
      dlg.showModal();
    }
    dlg.scrollTop=0;
    (dlg.querySelector('#proposal-form') ? $('#modal-title') :
      dlg.querySelector('input:not([type=checkbox]),select,textarea')||$('#close-modal')).focus({preventScroll:true});
  }
  $('#popup').addEventListener('close',()=>{
    if($('#popup').open)return;
    const opener=returnFocus;
    returnFocus=null;
    if(!state || opener?.view!==view)return;
    let target=opener.node;
    if(!target?.isConnected || target===document.body){
      const action=target?.dataset.action;
      target=target?.id ? document.getElementById(target.id) : null;
      if(!target && action)target=$('#workspace [data-action="'+CSS.escape(action)+'"]');
      if(!target || target.disabled)target=$('#workspace');
    }
    target.focus({preventScroll:true});
  });
  function save(){
    lastConfirmedState=null;
    if (guest) return true;
    if (account) return state && globalThis.DayfolioOnline.save(state);
    if(readonly)return;
    try{
      const latest=localStorage.getItem(key);
      if(latest!==storedRaw){
        const fresh=latest&&JSON.parse(latest);
        if(!fresh||!dataTools.validate(fresh))throw new Error('Storage changed');
        storedRaw=latest;state=fresh;clearPreview();closeModal();render();
        toast('Another tab updated the planner. Review the latest version and retry your edit.');
        throw new Error('Workspace changed in another tab');
      }
      const next=JSON.stringify(state);localStorage.setItem(key,next);storedRaw=next;
    }catch(error){
      if(error.message==='Workspace changed in another tab')throw error;
      readonly=true;storageProblem='This browser could not save changes. Export a backup before closing.';
    }
  }
  if(standalone&&storedRaw===null&&!readonly)save();
  function setDate(next){
    if(!engine.isDate(next))return;
    if(next!==date){date=next;clearPreview();lastConfirmedState=null;focusId=null;}
  }
  function routeSnapshot() {
    if (!account) return {dayfolio:true,date,focusId};
    const entry = uid();
    sessionHistory.set(entry, {date,focusId});
    return {dayfolio:true,entry};
  }
  function readRoute() {
    return account ? sessionHistory.get(history.state?.entry) : history.state;
  }
  function navigate(to){
    if(!Object.hasOwn(views,to))return;
    const hash='#'+(routes[to]||to);
    const routeState=routeSnapshot();
    if(location.hash!==hash)history.pushState(routeState,'',hash);
    else history.replaceState(routeState,'',hash);
    view=to;closeModal();render();
    window.scrollTo(0,0);
    $('#workspace').focus({preventScroll:true});
  }
  function setDaily(d){setDate(d);navigate('daily');}
  function openPlan(d){setDate(d);navigate('planner');}
  function visibleState(){
    // Calendars include neighboring days. List views count the selected month,
    // so open-ended routines never inflate project totals indefinitely.
    if (!state.series?.length) return state;
    if (['tasks','projects','goals'].includes(view)) {
      const start=date.slice(0,7)+'-01';
      const end=new Date(start+'T00:00:00Z');
      end.setUTCMonth(end.getUTCMonth()+1,0);
      return recurrence.project(state,start,end.toISOString().slice(0,10));
    }
    const end=engine.addDays(date,41)||engine.maxDate;
    const page=recurrence.project(state,engine.addDays(date,-41)||engine.minDate,end);
    const today=engine.today(), horizon=engine.addDays(today,28)||engine.maxDate;
    if(date<today && end<horizon)page.tasks.push(...recurrence.expand(state,end<today?today:engine.addDays(end,1),horizon));
    return page;
  }
  function saveView(page){
    // Theme changes deliberately leave the mounted view and its handlers intact.
    if(page!==state && Object.hasOwn(state,'theme'))page.theme=state.theme;
    state=recurrence.compact(page);
    return save();
  }
  function saveSeries(next){
    if(!dataTools.validate(next))return false;
    const previous=state;
    state=next;
    if(save()!==false)return true;
    state=previous;
    return false;
  }
  function openFocus(id){
    const task=visibleState().tasks.find(t=>t.id===id);
    if(!task)return;
    if(task.date)setDate(task.date);
    focusId=id;navigate('focus');
  }
  function checkinValues(){
    return {mental:5,creative:5,available:state.settings.available,recovery:state.settings.recovery,
      note:'',...state.checkins[date],...checkinDraft,energyPercent:quickEnergy ?? engine.energyPercent(state,date)};
  }
  function planningState(){
    if (!checkinDraft) return state;
    return {...state,checkins:{...state.checkins,[date]:checkinValues()}};
  }
  function previewEnergy(value){
    if(value === null){cancelPreview();return;}
    if(!Number.isInteger(value) || value < 0 || value > 100 || quickEnergy === value)return;
    quickEnergy=value;
    if(view==='daily')globalThis.FolioToday.update(ctx());
    else render();
  }
  function cancelPreview(){
    if(quickEnergy===null && !checkinDraft)return;
    clearPreview();closeModal();
    if(view==='daily')globalThis.FolioToday.update(ctx());
    else render();
    toast('Preview cancelled. Your confirmed schedule is restored.');
  }
  function replaceState(next){
    if (!standalone) return false;
    try{
      const latest=localStorage.getItem(key);
      if(latest!==storedRaw){toast('Your planner changed in another tab. Reopen the backup and review it again.');return false;}
      const serialized=JSON.stringify(next);
      localStorage.setItem(key,serialized);
      state=next;storedRaw=serialized;clearPreview();focusId=null;readonly=false;storageProblem='';closeModal();render();return true;
    }catch{
      toast('This browser could not store the backup. Your current planner is still open.');return false;
    }
  }
  function ctx(){
    const page=visibleState();
    const availableAreas=[...new Set([...areas,...[...state.tasks,...(state.series||[]),...state.goals,...(state.projects||[])].map(item=>item.area)])];
    const planning=planningState(), percent=quickEnergy ?? engine.energyPercent(state,date);
    let preview;
    return {state:page,workspace:state,date,engine,areas:availableAreas,esc,icons,uid,areaClass,formatDate,addDays:engine.addDays,today:engine.today,
      setDate,setDaily,navigate,save:()=>saveView(page),saveSeries,render,toast,modal,closeModal,replaceState,quickEnergy,planningState:planning,energyLabel,
      rangeNote:state.series?.length?'<p class="fs-field-note repeat-window">Recurring work is shown for '+formatDate(date,{month:'long',year:'numeric'})+'. Choose another month in Plan.</p>':'',
      get preview(){return preview ??= engine.preview(planning,date,percent);},
      justConfirmed:quickEnergy===null && lastConfirmedState===state,
      review,cancelPreview,confirmEnergy,
      previewEnergy,focusId,openFocus,setFocus(id){focusId=id;render();},openPlan,anchors,duration,taskRow,
      openTask:(id,preset)=>sections.taskForm(ctx(),id,preset),openGoal:(id,preset)=>sections.goalForm(ctx(),id,preset)};
  }
  function taskRow(t){
    const dueInfo=t.due?(t.due<engine.today()?'Overdue':t.due===engine.today()?'Due today':'Due '+formatDate(t.due,{day:'numeric',month:'short'})):'';
    return '<div class="agenda-row '+(t.done?'complete':'')+'"><button type="button" data-done="'+esc(t.id)+'" class="tick" aria-pressed="'+!!t.done+'" aria-label="'+esc((t.done?'Reopen ':'Complete ')+t.title)+'">'+(t.done?icons('check',15):'')+'</button>'+
      '<button type="button" class="agenda-task" data-task="'+esc(t.id)+'"><span><span class="task-title">'+esc(t.title)+'</span><span class="agenda-meta"><span class="area-tag '+areaClass(t.area)+'">'+esc(t.area)+'</span>'+
      '<span class="meta-item">'+icons('clock',12)+t.duration+' min</span>'+(t.occurrenceDate?'<span>Repeats</span>':'')+(dueInfo&&!t.done?'<span class="meta-item due">'+icons('flag',12)+dueInfo+'</span>':'')+(t.assignee?'<span>Assigned to '+esc(t.assignee)+'</span>':'')+'</span></span><span class="row-chevron">'+icons('right',14)+'</span></button></div>';
  }
  function checkin(){
    const rec=checkinValues();
    const select=(key,label,options)=>'<label class="field"><span>'+label+'</span><select required name="'+key+'">'+options.map((s,i)=>'<option value="'+(i+1)+'" '+(rec[key]===i+1?'selected':'')+'>'+(i+1)+' · '+s+'</option>').join('')+'</select></label>';
    const number=(key,label)=>'<label class="field"><span>'+label+'</span><input required type="number" min="0" max="1440" step="1" name="'+key+'" value="'+rec[key]+'"></label>';
    modal('Energy check-in','<p class="dialog-intro">'+briefDate(date)+' · Set the time and energy you can give this day.</p><form id="checkin-form"><div class="form-grid">'+
      '<div class="field full">'+'<label class="field"><span>Overall energy (%)</span><input required type="number" name="energyPercent" min="0" max="100" step="1" value="'+rec.energyPercent+'"></label>'+'</div>'+
      select('mental','Mental capacity',['Very low','Low','Moderate','High','Very high'])+
      select('creative','Creative capacity',['Very low','Low','Moderate','High','Very high'])+
      number('available','Available time (minutes)')+number('recovery','Reserved recovery (minutes)')+
      '<label class="field full"><span>Daily note (optional)</span><textarea rows="2" maxlength="1500" name="note">'+esc(rec.note)+'</textarea></label></div>'+
      '<p class="form-note" id="capacity-preview" aria-live="polite"></p><div class="form-actions"><button type="button" class="btn" data-dismiss>Cancel</button><button class="btn btn-primary">Preview check-in</button></div></form>');
    const form=$('#checkin-form');
    const values=()=>{
      const v=Object.fromEntries(new FormData(form));
      for(const k of ['energyPercent','mental','creative','available','recovery'])v[k]=Number(v[k]);
      return v;
    };
    const preview=()=>{
      const value=values();
      const trial={...state,checkins:{...state.checkins,[date]:value}};
      const cap=engine.dayStatus(trial,date);
      $('#capacity-preview').textContent=cap.off?'No time available for scheduled work in these areas.':duration(cap.minutes)+' after recovery.'+(cap.partial?' Area days off apply.':'')+(cap.blocked.length?' '+cap.blocked.length+' outside area availability.':'');
    };
    preview();form.oninput=preview;
    form.onsubmit=e=>{
      e.preventDefault();
      if(!form.isConnected || !$('#popup').open)return;
      checkinDraft=values();quickEnergy=checkinDraft.energyPercent;
      closeModal();render();review();
    };
  }
  function finishPlan(proposal,base,moveIds,lightIds){
    if(base!==state || date!==proposal.date)return;
    let next;
    try { next=engine.confirmPreview(planningState(),proposal,moveIds,lightIds); }
    catch { closeModal();clearPreview();render();toast('Your schedule changed. Review the latest plan before confirming.');return; }
    if(JSON.stringify(base)===JSON.stringify(next)){
      clearPreview();closeModal();render();toast('This plan is already confirmed.');return;
    }
    if(account && !globalThis.DayfolioOnline.savePlan(base,next)){
      clearPreview();closeModal();render();toast('Your workspace changed. Review the latest cloud copy first.');return;
    }
    state=next;
    if(standalone)save();
    lastConfirmedState=next;
    clearPreview();closeModal();render();
    const changes=moveIds.length+' '+(moveIds.length===1?'task moved':'tasks moved');
    toast(proposal.energyPercent+'% confirmed · '+changes+(lightIds.length?' · '+lightIds.length+' lighter actions added':'')+'.');
  }
  function confirmEnergy(){
    if(quickEnergy===null && lastConfirmedState===state)return;
    const proposal=ctx().preview;
    finishPlan(proposal,state,proposal.moves.map(m=>m.id),[]);
  }
  function review(){
    const base=state, proposal=ctx().preview;
    const {moves,warnings,lighter}=proposal;
    const tasks=new Map(visibleState().tasks.map(t=>[t.id,t]));
    const rows=moves.map((m,i)=>{
      const task=tasks.get(m.id);
      const anchorNote=task.anchor?' This moves a '+anchors[task.anchor].label+' anchor.':'';
      return '<label class="review-row"><input type="checkbox" name="moves" value="'+i+'" checked><span><strong>'+esc(task.title)+'</strong><span class="review-dates">'+esc(briefDate(m.from))+icons('right',12)+esc(briefDate(m.to))+'</span><small>'+esc(m.reason)+' '+task.duration+' min.'+esc(anchorNote)+'</small></span></label>';
    }).join('');
    const small=lighter.map((l,i)=>'<label class="review-row"><input type="checkbox" name="lighter" value="'+i+'"><span><strong>'+esc(l.title)+'</strong><small>'+l.duration+' min · '+l.requiredEnergy+'% energy · Alternative to '+esc(tasks.get(l.id).title)+'</small></span></label>').join('');
    const alternatives=small ? '<section class="review-alternatives"><h3>Optional lighter actions</h3><p class="dialog-intro">Add a small task for today. The original stays open.</p>'+small+'</section>' : '';
    const decisions=warnings.length ? '<section><h3>Needs your decision</h3><ul class="warn-list">'+warnings.map(w=>'<li>'+esc(w)+'</li>').join('')+'</ul></section>' : '';
    modal('Review your '+proposal.energyPercent+'% plan','<p class="dialog-intro">'+
      (moves.length?'Select the moves to make. Unchecked tasks keep their confirmed dates.':'Your check-in can be confirmed without moving any tasks.')+
      '</p><form id="proposal-form"><div class="review-choices">'+decisions+alternatives+
      (rows?'<section><h3>Proposed moves</h3>'+rows+'</section>':'')+'</div>'+
      '<div class="form-actions"><button type="button" class="btn" data-action="discard-review">Cancel</button><button type="submit" class="btn btn-primary" id="confirm-moves">Confirm</button></div></form>');
    const form=$('#proposal-form');
    const ids=(name,list)=>new FormData(form).getAll(name).map(index=>list[Number(index)].id);
    const setCount=()=>{
      const n=ids('moves',moves).length;
      const added=ids('lighter',lighter).length;
      const changes=[n+' '+(n===1?'move':'moves')];
      if(added)changes.push(added+' new '+(added===1?'task':'tasks'));
      $('#confirm-moves').textContent='Confirm '+proposal.energyPercent+'% · '+changes.join(' + ');
    };
    setCount();form.onchange=setCount;
    let submitted=false;
    form.onsubmit=e=>{
      e.preventDefault();
      if(submitted || !form.isConnected || !$('#popup').open)return;
      submitted=true;
      finishPlan(proposal,base,ids('moves',moves),ids('lighter',lighter));
    };
  }
  function openAnchor(id){
    const a=anchors[id];if(!a)return;
    const linked=visibleState().tasks.filter(t=>t.date===date&&t.anchor===id);
    modal(a.label,'<p class="dialog-intro">'+a.help+' '+esc(briefDate(date))+'.</p>'+
      (linked.length?'<div class="agenda-list">'+linked.map(taskRow).join('')+'</div>':'<p class="empty">Choose a task for this anchor.</p>')+
      '<div class="form-actions"><button type="button" class="btn" data-action="link-anchor" data-key="'+id+'">Link existing task</button><button type="button" class="btn btn-primary" data-action="new-anchor" data-key="'+id+'">'+icons('plus',15)+'Add anchor task</button></div>');
  }
  function linkAnchor(id){
    const page=visibleState();
    const choices=page.tasks.filter(t=>t.date===date&&!t.anchor);
    modal('Link a task to '+anchors[id].label,
      choices.length?'<form id="anchor-form"><label class="field"><span>Unanchored task on '+briefDate(date)+'</span><select name="task">'+choices.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.title)+'</option>').join('')+'</select></label><div class="form-actions"><button type="button" data-dismiss class="btn">Cancel</button><button class="btn btn-primary">Link task</button></div></form>':
      '<p class="dialog-intro">Every scheduled task already has an anchor, or this day has no tasks yet.</p><button class="btn btn-primary" type="button" data-action="new-anchor" data-key="'+id+'">Add anchor task</button>');
    const f=$('#anchor-form');if(f)f.onsubmit=e=>{e.preventDefault();choices.find(t=>t.id===f.elements.task.value).anchor=id;saveView(page);closeModal();render();toast('Anchor linked.');};
  }
  function openDate(){
    modal('Choose a day','<form id="pick-date"><label class="field"><span>Planner date</span><input required name="date" type="date" min="0001-01-01" max="9999-12-31" value="'+date+'"></label><div class="form-actions"><button type="button" class="btn" id="goto-today">Today</button><button class="btn btn-primary">Open day</button></div></form>');
    $('#goto-today').onclick=()=>setDaily(engine.today());
    $('#pick-date').onsubmit=e=>{e.preventDefault();setDaily(e.currentTarget.elements.date.value);};
  }
  function fresh(){
    const examples=[...state.tasks,...(state.series||[])].filter(t=>t.sample).length, goals=state.goals.filter(t=>t.sample).length;
    modal('Remove the example pages?','<p>This removes '+examples+' example tasks and '+goals+' example goals, plus any example projects. This includes your edits to those examples. Your own entries and check-ins are kept.</p><div class="form-actions"><button class="btn" type="button" data-dismiss>Cancel</button><button class="btn btn-primary" type="button" id="remove-examples">Remove examples</button></div>');
    $('#remove-examples').onclick=()=>{
      const removed=new Set(state.goals.filter(g=>g.sample).map(g=>g.id));
      state.tasks=state.tasks.filter(t=>!t.sample);state.goals=state.goals.filter(g=>!g.sample);
      if(state.series)state.series=state.series.filter(t=>!t.sample);
      [...state.tasks,...(state.series||[])].forEach(t=>{if(removed.has(t.goalId))t.goalId='';});
      const exampleProjects=new Set((state.projects||[]).filter(p=>p.sample).map(p=>p.id));
      if(state.projects)state.projects=state.projects.filter(p=>!p.sample);
      for(const item of [...state.tasks,...(state.series||[]),...state.goals])if(exampleProjects.has(item.projectId))item.projectId='';
      state.sample=false;save();closeModal();render();toast('Example pages removed.');
    };
  }
  function carryover(){
    if(date!==engine.today())return '';
    const old=state.tasks.filter(t=>t.date&&t.date<date&&!t.done&&!t.assignee);
    if(!old.length)return '';
    return '<aside class="carryover"><span>'+icons('flag',16)+old.length+' unfinished '+(old.length===1?'task on an earlier page':'tasks on earlier pages')+'</span><button class="text-button" data-action="carryover">Review earlier work</button></aside>';
  }
  function earlier(){
    const old=state.tasks.filter(t=>t.date&&t.date<date&&!t.done&&!t.assignee).sort((a,b)=>a.date.localeCompare(b.date));
    modal('Earlier work', '<p class="dialog-intro">Open an earlier day to review its remaining tasks and possible moves.</p>'+
      [...new Set(old.map(t=>t.date))].map(day=>'<button type="button" class="prior-day" data-day="'+day+'"><strong>'+briefDate(day)+'</strong><span>'+esc(old.filter(t=>t.date===day).map(t=>t.title).join(' · '))+'</span>'+icons('right',14)+'</button>').join(''));
  }
  function applyTheme(){
    const dark=state.theme==='dark';
    document.documentElement.dataset.theme=dark?'dark':'sepia';
    const theme=$('#theme-toggle'), label=dark?'Use sepia mode':'Use dark mode';
    if(theme.title!==label){
      theme.innerHTML=icons(dark?'sun':'moon',19);
      theme.setAttribute('aria-label',label);
      theme.title=label;
    }
    $('meta[name="theme-color"]').content=dark?'#1d1d1a':'#f8f1e6';
  }
  function render(){
    const motionBefore=FolioMotion.snapshot();
    const context=ctx();
    const prior=readRoute();
    if(!prior || prior.date!==date || prior.focusId!==focusId){
      history.replaceState(routeSnapshot(),'');
    }
    applyTheme();
    document.title='Dayfolio · '+views[view];
    const settings=$('[data-nav=settings]');
    if(!settings.firstChild)settings.innerHTML=icons('settings',19);
    if(view==='settings')settings.setAttribute('aria-current','page');else settings.removeAttribute('aria-current');
    const nav=$('#main-nav');
    if(!nav.firstChild)nav.innerHTML=primaryViews.map(id=>'<button type="button" class="nav-item" data-nav="'+id+'">'+views[id]+'</button>').join('');
    for(const item of nav.children){
      if(view===item.dataset.nav)item.setAttribute('aria-current','page');
      else item.removeAttribute('aria-current');
    }
    const modules={daily:globalThis.FolioToday,planner:globalThis.FolioPlan,focus:globalThis.FolioFocus,projects:globalThis.FolioProjects};
    const module=modules[view];
    const page=module?module.screen(context):sections[view](context);
    $('#workspace').dataset.view=view;
    $('#workspace').innerHTML=(readonly?'<p class="storage-error" role="alert">'+esc(storageProblem)+'</p>':'')+page+
      (view==='daily'?carryover():'')+(standalone&&view==='settings'?dataTools.dataPanel(context):'');
    if(module)module.bind(context);else sections.bind(context);
    if(standalone&&view==='settings')dataTools.bind(context);
    $('#save-status').textContent=guest?'Temporary demo':account?'Account workspace':readonly?'In memory only':'Saved on this device';
    $('#sample-action').hidden=account || (!guest && !state.sample);
    if (guest) $('#sample-action').textContent='Reset demo';
    FolioMotion.finish(motionBefore);
  }
  function eventClick(e){
    if (!state) return;
    const b=e.target.closest('button');if(!b)return;
    if(b.dataset.nav){
      if(b.dataset.nav==='daily'&&b.closest('.mast'))setDate(engine.today());
      navigate(b.dataset.nav);return;
    }
    if(b.dataset.focusTask){openFocus(b.dataset.focusTask);return;}
    if(b.dataset.planDate){openPlan(b.dataset.planDate);return;}
    if(b.hasAttribute('data-dismiss')||b.id==='close-modal'){closeModal();return;}
    if(b.dataset.day){setDaily(b.dataset.day);return;}
    if(b.dataset.done){
      const page=visibleState(),task=page.tasks.find(t=>t.id===b.dataset.done);if(!task)return;
      task.done=!task.done;if(task.done&&focusId===task.id)focusId=null;saveView(page);const inDialog=$('#popup').open;
      render();if(inDialog&&task.anchor)openAnchor(task.anchor);
      toast(task.done?'Task completed.':'Task reopened.');return;
    }
    if(b.dataset.task){sections.taskForm(ctx(),b.dataset.task);return;}
    if(b.dataset.anchor){openAnchor(b.dataset.anchor);return;}
    if(b.id==='open-checkin'){checkin();return;}
    if(b.id==='review-plan'){review();return;}
    if(b.id==='sample-action'){
      if (guest) {
        modal('Reset the demo?', '<p>Restore the fictional workspace and discard your demo edits.</p><div class="form-actions"><button class="btn" data-dismiss>Cancel</button><button class="btn btn-primary" id="reset-demo">Reset demo</button></div>');
        $('#reset-demo').onclick=()=>{resetPlanner();state=examples.create(engine);render();toast('Demo reset.');};
      } else if (standalone) fresh();
      return;
    }
    if(b.id==='theme-toggle'){
      const confirmed=lastConfirmedState===state;
      state.theme=state.theme==='dark'?'sepia':'dark';
      save();
      if(confirmed)lastConfirmedState=state;
      if(readonly)render();
      else applyTheme();
      return;
    }
    const action=b.dataset.action;
    if(action==='confirm-energy'){confirmEnergy();return;}
    if(action==='cancel-energy' || action==='discard-review'){closeModal();cancelPreview();return;}
    if(action==='date')openDate();
    if(action==='new-task')sections.taskForm(ctx());
    if(action==='carryover')earlier();
    if(action==='link-anchor')linkAnchor(b.dataset.key);
    if(action==='new-anchor'){sections.taskForm(ctx());$('#fs-editor').elements.anchor.value=b.dataset.key;}
    if(action==='capacity-help')modal('How capacity works','<p class="dialog-intro">Available minutes minus reserved recovery set your time budget. Fixed commitments and urgent deadlines reserve their time first.</p><p class="dialog-intro">An energy requirement sets the minimum percentage for a task. Mental and creative demands are checked separately. Days without a recorded energy use the planning assumption in Settings. Areas share one time budget. Personal routines can continue on weekly days off unless you change their area settings. Specific dates off apply to every area.</p><p class="dialog-intro">Only unfinished tasks assigned to you count toward planned work. Review redistribution to see which tasks can fit another day.</p><div class="form-actions"><button type="button" class="btn btn-primary" data-dismiss>Done</button></div>');
  }
  document.addEventListener('click',eventClick);
  $('.skip').addEventListener('click',e=>{e.preventDefault();$('#workspace').focus();});
  $('#popup').addEventListener('click',e=>{if(e.target!==$('#popup'))return;const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeModal();});
  window.addEventListener('hashchange',()=>{
    if(!state || location.hash==='#workspace')return;
    const snapshot=readRoute();
    if(snapshot && /^\d{4}-\d{2}-\d{2}$/.test(snapshot.date))setDate(snapshot.date);
    focusId=snapshot?.focusId||null;
    view=currentRoute();closeModal();render();window.scrollTo(0,0);
  });
  if (standalone) window.addEventListener('storage',e=>{
    if(e.key!==key||e.newValue===storedRaw||!e.newValue)return;
    try{
      const latest=JSON.parse(e.newValue);
      if(dataTools.validate(latest)){state=latest;storedRaw=e.newValue;clearPreview();closeModal();render();toast('Planner updated from another tab.');}
    }catch{/* Ignore a malformed external write. */}
  });
  function resetPlanner() {
    state=null;
    returnFocus=null;
    closeModal();
    clearTimeout(noticeTimer);
    for (const selector of ['#modal-title','#modal-body','#notice','#workspace','#main-nav','#save-status']) {
      $(selector).replaceChildren();
    }
    $('#workspace').removeAttribute('data-view');
    $('#sample-action').hidden=true;
    document.documentElement.dataset.theme='sepia';
    document.title='Dayfolio';
    lastConfirmedState=null;clearPreview();
    sessionHistory.clear();
    history.replaceState(null,'',location.pathname+location.search);
    quickEnergy=null;
    focusId=null;
    date=engine.today();
    view='daily';
    sections.reset();
    globalThis.FolioProjects.reset();
    globalThis.FolioPlan.reset();
    globalThis.FolioToday.reset();
  }
  if (account) {
    globalThis.DayfolioOnline.subscribe(next=>{
      if (!next) { resetPlanner(); return; }
      const interrupted=quickEnergy!==null || $('#proposal-form')!==null;
      returnFocus=null;
      closeModal();
      $('#modal-body').replaceChildren();
      $('#modal-title').replaceChildren();
      state=next;
      clearPreview();
      if (!visibleState().tasks.some(task=>task.id===focusId)) focusId=null;
      render();
      if(interrupted)toast('Another device updated your workspace. Review a fresh energy preview.');
    });
  } else {
    const startingEnergy=guest && /^#energy=(100|[1-9]?\d)$/.exec(location.hash);
    if(startingEnergy){
      quickEnergy=Number(startingEnergy[1]);
      history.replaceState(null,'',location.pathname+location.search);
    }
    render();
  }
})();
