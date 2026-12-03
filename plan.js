(() => {
  'use strict';
  let period = 'week';
  const modes = [['single','Day'], ['week','Week'], ['month','Month']];
  const local = day => new Date(day+'T12:00:00');
  const iso = date => [String(date.getFullYear()).padStart(4,'0'), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-');
  const weekStart = (c,day) => c.addDays(day,-((local(day).getDay()+6)%7));
  const brief = (c,day) => c.formatDate(day,{day:'numeric',month:'short'});
  const full = (c,day) => c.formatDate(day,{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  const count = (n,word) => n+' '+word+(n===1?'':'s');
  const dayLabel = status => status.off ? 'Day off' : status.partial ? 'Some areas off' : '';
  function repeatLabel(c,t) {
    if (!t.seriesId || !t.occurrenceDate) return '';
    return t.date===t.occurrenceDate ? '↻ Repeats' :
      '↻ Originally '+c.formatDate(t.occurrenceDate,{day:'numeric',month:'short',year:'numeric'});
  }
  function compass(){
    return '<svg class="wa-rose" viewBox="0 0 120 120" aria-hidden="true" fill="none" stroke="currentColor" stroke-width=".75"><circle cx="60" cy="60" r="44" stroke-dasharray="1 3"/><circle cx="60" cy="60" r="36"/><circle cx="60" cy="60" r="31"/><path d="M7 60h106M60 5v110M23 23l74 74M23 97l74-74" opacity=".6"/><path d="M60 10l6 43 30 7-30 7-6 43-6-43-30-7 30-7z"/><path d="M60 10v50l6-7zM96 60H60l6 7zM60 110V60l-6 7zM24 60h36l-6-7z" fill="currentColor"/><circle cx="60" cy="60" r="3" fill="currentColor"/></svg>';
  }
  function taskButton(c,t,proposed=false,blocked=false){
    const klass = 'wa-task'+(proposed?' wa-ghost':'')+(t.done?' wa-finished':'');
    const mark = proposed?'↳':t.done?'✓':t.due && t.due<=c.today()?'✦':'·';
    const repeat=repeatLabel(c,t), conflict=blocked?'Day off for '+t.area:'';
    const label = [proposed?'Proposed move':'Edit task', t.title,t.area,repeat,conflict,t.assignee?'Assigned to '+t.assignee:'',count(t.duration,'minute'),t.done?'Completed':''].filter(Boolean).join(', ');
    return `<button type="button" class="${klass}" data-task="${c.esc(t.id)}" aria-label="${c.esc(label)}">
      <span class="wa-mark" aria-hidden="true">${mark}</span><span>${c.esc(t.title)}${repeat?'<small> · '+c.esc(repeat)+'</small>':''}${t.fixed?'<small> · Fixed'+(t.appointmentTime?' '+c.esc(t.appointmentTime):'')+'</small>':''}${proposed?'<small> · From '+(c.date===c.today()?'today':c.esc(brief(c,c.date)))+'</small>':''}${t.assignee?'<small> · '+c.esc(t.assignee)+'</small>':''}${conflict?'<small class="wa-conflict"> · '+c.esc(conflict)+'</small>':''}</span>
      <small>${Number(t.duration)}m</small></button>`;
  }
  function dayInfo(c,day,planning,p){
    const outgoing=new Set(p.moves.filter(m=>m.from===day).map(m=>m.id));
    const tasks=c.state.tasks.filter(t=>t.date===day && !outgoing.has(t.id));
    const arrivals=p.moves.filter(m=>m.to===day).map(m=>c.state.tasks.find(t=>t.id===m.id)).filter(Boolean);
    return {day,tasks,arrivals,capacity:c.engine.dayStatus(planning,day,[...tasks,...arrivals])};
  }
  function dayRow(c,day,index,planning,p){
    const {tasks,capacity,arrivals}=dayInfo(c,day,planning,p),selected=day===c.date;
    const off=capacity.off;
    const minutes=[...tasks,...arrivals].reduce((sum,t)=>sum+(t.done||String(t.assignee||'').trim()?0:t.duration),0);
    const loadLabel=minutes+' minutes planned of '+capacity.minutes+' minutes capacity';
    const fill=capacity.minutes?Math.min(100,Math.round(100*minutes/capacity.minutes)):minutes?100:0;
    const status=dayLabel(capacity), blocked=new Set(capacity.blocked);
    const label=[full(c,day),count(tasks.length,'task'),loadLabel,status,blocked.size?count(blocked.size,'day-off conflict'):'',arrivals.length?count(arrivals.length,'proposed move'):''].filter(Boolean).join(', ');
    return `<div class="wa-row ${selected?'wa-selected':''} ${off?'fs-off':''}" style="--at-col:${index+1}">
      <button type="button" class="wa-date ${off?'fs-off':''}" data-fs="day" data-date="${day}" aria-label="${c.esc(label)}" aria-pressed="${selected}">
        <span>${day.slice(-2)}</span><small>${c.formatDate(day,{weekday:'short'})}</small>
        <span class="wa-load ${minutes>capacity.minutes||blocked.size?'wa-over':''}" title="${loadLabel}" aria-hidden="true"><i style="--fill:${fill}%"></i><b>${off&&!minutes?'Off':minutes+'m'}</b></span></button>
      <div class="wa-entries">${status?'<span class="wa-rest">'+status+'</span>':''}
        ${tasks.map(t=>taskButton(c,t,false,blocked.has(t.id))).join('')}${arrivals.map(t=>taskButton(c,t,true)).join('')}
        ${!off&&!tasks.length&&!arrivals.length?'<span class="wa-rest">Open day</span>':''}</div></div>`;
  }
  function month(c,planning,p){
    const first=c.date.slice(0,7)+'-01', start=weekStart(c,first),date=local(first);
    date.setMonth(date.getMonth()+1,0);
    const numDays=date.getDate();
    const n=Math.ceil((((local(first).getDay()+6)%7)+numDays)/7)*7;
    const cells=Array.from({length:n},(_,i)=>{
      const day=c.addDays(start,i);
      if(!day)return '<span aria-hidden="true"></span>';
      const {tasks,capacity,arrivals}=dayInfo(c,day,planning,p);
      const {off,blocked}=capacity;
      const meta=[count(tasks.length,'task'),dayLabel(capacity),blocked.length?count(blocked.length,'day-off conflict'):'',arrivals.length?count(arrivals.length,'proposed move'):''].filter(Boolean).join(', ');
      return `<button class="wa-cell ${day===c.date?'wa-selected':''} ${off?'fs-off':''} ${day.slice(0,7)!==first.slice(0,7)?'wa-out':''}" data-fs="day" data-date="${day}" aria-label="${c.esc(full(c,day)+', '+meta)}" aria-pressed="${day===c.date}">
        <span>${Number(day.slice(-2))}${blocked.length?'<small class="wa-conflict" aria-hidden="true"> !</small>':''}</span><small>${tasks.length?count(tasks.length,'task'):off?'Off':''}</small>
        ${arrivals.length?'<small class="wa-pencil">↳ +'+arrivals.length+'</small>':''}</button>`;
    }).join('');
    return '<div class="wa-month">'+['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(v=>'<span class="wa-letter">'+v+'</span>').join('')+cells+'</div>';
  }
  function notes(c,planning,p){
    const {dayStatus,workload}=c.engine,cap=dayStatus(planning,c.date),load=workload(planning,c.date),selected=c.preview.energyPercent;
    const recorded=c.state.checkins[c.date];
    const energyStatus=c.quickEnergy!==null?'Preview':recorded?.energyPercent!=null || recorded?.energy!=null?'Recorded':'Assumed';
    const today=c.date===c.today(),tasks=c.state.tasks.filter(t=>t.date===c.date);
    const actions=tasks.map(t=>{
      const detail=[t.area,repeatLabel(c,t),cap.blocked.includes(t.id)?'Day off for '+t.area:'',t.assignee?'Assigned to '+t.assignee:'',t.due?'Due '+brief(c,t.due):''].filter(Boolean).join(' · ');
      return `<li><button type="button" class="wa-check" data-done="${c.esc(t.id)}" aria-pressed="${!!t.done}" aria-label="${c.esc((t.done?'Reopen ':'Complete ')+t.title)}">${t.done?'✓':''}</button>
        <button class="wa-action ${t.done?'wa-finished':''}" data-task="${c.esc(t.id)}"><span>${c.esc(t.title)}</span><small>${c.esc(detail)}</small></button>
        <small>${Number(t.duration)}m</small>${!t.done&&!t.assignee?'<button class="wa-focus" data-focus-task="'+c.esc(t.id)+'" title="Open Focus" aria-label="'+c.esc('Focus on '+t.title)+'">↗</button>':''}</li>`;
    }).join('');
    const moves=p.moves.map(m=>{
      const t=c.state.tasks.find(task=>task.id===m.id);
      return t?'<li>'+c.esc(t.title)+' <span>→ '+brief(c,m.to)+'</span></li>':'';
    }).join('');
    return `<aside class="wa-notes">
      <div class="wa-notehead"><span class="wa-label">Day notes</span><span>${c.formatDate(c.date,{weekday:'short',day:'numeric',month:'short'})}</span></div>
      <h3>Energy check-in</h3><div class="wa-energyword"><span>${c.energyLabel(selected)} · ${selected}%</span><small>${energyStatus}</small></div>
      <label class="wa-energy-control">Preview energy
        <input id="plan-energy" type="range" min="0" max="100" value="${selected}" aria-valuetext="${selected}%">
      </label>
      <p class="wa-budget"><strong>${load.minutes} min</strong> planned · <strong>${cap.minutes} min</strong> capacity</p>
      <p class="wa-minor">${dayLabel(cap)?dayLabel(cap)+' · ':''}${cap.available} min available · ${cap.recovery} min recovery</p>
      <button id="open-checkin" class="wa-link">${c.state.checkins[c.date]?'Edit check-in':'Record check-in'}</button>
      ${moves?'<details class="wa-proposal"><summary>'+count(p.moves.length,'proposed move')+'</summary><ul>'+moves+'</ul></details>':''}
      <button id="review-plan" class="wa-review">Review redistribution <span>↗</span></button>
      <div class="wa-actionhead"><h4>${today?'Today’s actions':'Selected day’s actions'}</h4><button data-action="new-task" aria-label="Add task" title="Add task">+</button></div>
      ${actions?'<ul class="wa-agenda">'+actions+'</ul>':'<p class="wa-minor">No tasks scheduled.</p>'}
      <nav class="wa-links" aria-label="Related views"><button data-nav="daily">Open Today ↗</button><button data-nav="tasks">All tasks ↗</button><button data-nav="goals">Goals ↗</button><button data-nav="projects">Projects ↗</button></nav>
    </aside>`;
  }
  function adjacent(c,step){
    if(period==='month'){
      const date=local(c.date);date.setDate(1);date.setMonth(date.getMonth()+step);
      return date.getFullYear()>=1 && date.getFullYear()<=9999 ? iso(date) : null;
    }
    const next=c.addDays(c.date,step*(period==='week'?7:1));
    if(next || period!=='week')return next;
    const boundary=step>0?c.engine.maxDate:c.engine.minDate;
    return weekStart(c,c.date)===weekStart(c,boundary)?null:boundary;
  }
  function screen(c){
    const planning=c.planningState||c.state,p=c.quickEnergy===null?{...c.preview,moves:[]}:c.preview,start=weekStart(c,c.date);
    const dates=period==='single'?[c.date]:Array.from({length:7},(_,i)=>c.addDays(start,i)).filter(Boolean);
    const date=local(c.date),thurs=c.addDays(start,3);
    const jan=Date.parse(thurs.slice(0,4)+'-01-01'),dt=Date.parse(thurs);
    const weekNo=Math.ceil(((dt-jan)/86400000+1)/7);
    const range=period==='week'?brief(c,start)+' — '+brief(c,dates[dates.length-1]):period==='month'?c.formatDate(c.date,{month:'long',year:'numeric'}):c.formatDate(c.date,{weekday:'long',day:'numeric',month:'short'});
    const periodName=modes.find(([value])=>value===period)[1].toLowerCase();
    return `<section class="wa-plan"><div class="wa-intro"><div><p class="wa-label">${period==='week'?'Week '+weekNo+' / Weekly planner':period==='month'?'Monthly planner':'Daily planner'}</p>
      <div class="wa-period"><h1>${c.formatDate(c.date,{month:'long'})}</h1><span>${date.getFullYear()}</span></div></div>${compass()}
      <div class="wa-switch" role="group" aria-label="Calendar view">${modes.map(([v,l])=>'<button data-fs="'+v+'" aria-pressed="'+(period===v)+'">'+l+'</button>').join('')}</div></div>
      <div class="wa-spread"><div class="wa-ledger"><div class="wa-ledgerhead"><h2>${range}</h2><div class="wa-arrows">
      <button data-fs="today">Today</button><button data-fs="prev" ${adjacent(c,-1)?'':'disabled'} aria-label="Previous ${periodName}">‹</button><button data-fs="next" ${adjacent(c,1)?'':'disabled'} aria-label="Next ${periodName}">›</button></div></div>
      ${period==='month'?month(c,planning,p):'<div class="wa-days wa-'+period+'">'+dates.map((d,i)=>dayRow(c,d,i,planning,p)).join('')+'</div>'}
      ${p.moves.length?'<p class="wa-legend"><span>┄</span> Pencilled entries move after confirmation.</p>':''}
      </div>${notes(c,planning,p)}</div></section>`;
  }
  function bind(c){
    const root=document.querySelector('.wa-plan');if(!root)return;
    const input=root.querySelector('#plan-energy');
    input.oninput=()=>{root.querySelector('.wa-energyword span').textContent=c.energyLabel(Number(input.value))+' · '+input.value+'%';};
    input.onchange=()=>{c.previewEnergy(Number(input.value));document.getElementById('plan-energy')?.focus({preventScroll:true});};
    root.onclick=e=>{
      const b=e.target.closest('button');if(!b)return;
      const a=b.dataset.fs;if(!a)return;
      if(modes.some(([v])=>v===a))period=a;
      else if(a==='day')c.setDate(b.dataset.date);
      else if(a==='today')c.setDate(c.today());
      else if(a==='next'||a==='prev'){
        const next=adjacent(c,a==='next'?1:-1);if(!next)return;
        c.setDate(next);
      }
      c.render();
      document.querySelector('.wa-plan [data-fs="'+a+'"]'+(a==='day'?'[data-date="'+b.dataset.date+'"]':''))?.focus({preventScroll:true});
    };
  }
  globalThis.FolioPlan={reset:()=>{period="week";},screen,bind};
})();
