(() => {
  'use strict';

  const point = (angle, radius) => {
    const radians = angle * Math.PI / 180;
    return [200 + Math.cos(radians) * radius, 174 - Math.sin(radians) * radius];
  };
  const coordinates = (angle, radius) => point(angle, radius).map(n => n.toFixed(2)).join(' ');
  const arc = radius => 'M ' + coordinates(165, radius) + ' A ' + radius + ' ' + radius + ' 0 0 1 ' + coordinates(15, radius);
  const shortDay = (c, date) => c.formatDate(date, {weekday:'short', day:'numeric', month:'short'});
  function repeatLabel(c,task) {
    if (!task.seriesId || !task.occurrenceDate) return '';
    return task.date === task.occurrenceDate ? '↻ Repeats' :
      '↻ Originally ' + c.formatDate(task.occurrenceDate, {day:'numeric',month:'short',year:'numeric'});
  }

  const energyLabel = n => n <= 20 ? 'Rest' : n <= 40 ? 'Low' : n <= 60 ? 'Balanced' : n <= 80 ? 'Energized' : 'Full';
  function gauge() {
    let ticks = '', labels = '';
    for (let i=0; i<=40; i++) {
      const angle=165-i*3.75, major=i%10===0;
      ticks += '<path d="M '+coordinates(angle,135)+' L '+coordinates(angle,major?151:142)+'" stroke-width="'+(major?1.8:.8)+'"/>';
      if (major) {
        const [x,y]=point(angle,163);
        labels+='<span class="at-mark" aria-hidden="true" style="left:'+x/4+'%;top:'+y/2.05+'%">'+i*2.5+'</span>';
      }
    }
    return '<div class="at-gauge" id="today-energy" tabindex="0" role="slider" aria-label="Available energy" aria-valuemin="0" aria-valuemax="100">'+
      '<svg aria-hidden="true" viewBox="0 0 400 205" fill="none"><path class="at-focus-arc" d="'+arc(122)+'"/><path d="'+arc(132)+'" stroke="var(--line)" stroke-width="3"/>'+
      '<path class="at-progress" d="'+arc(132)+'" pathLength="100" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>'+
      '<g stroke="var(--muted)">'+ticks+'</g><g class="at-needle" stroke="currentColor"><path d="M '+coordinates(165,119)+' L '+coordinates(165,144)+'" stroke-width="2"/>'+
      '<circle cx="'+point(165,132)[0]+'" cy="'+point(165,132)[1]+'" r="5" fill="var(--surface)" stroke-width="2.5"/></g></svg>'+labels+
      '<span class="at-reading" aria-hidden="true"><b class="ledger-num"><span data-percent></span><small>%</small></b><span data-energy-label></span></span></div>';
  }

  function taskLine(c, t) {
    const id = c.esc(t.id), due = t.due && (t.due < c.today() ? 'Overdue · ' + shortDay(c, t.due) :
      t.due === c.today() ? 'Due today' : 'Due ' + shortDay(c, t.due));
    const meta = [t.area, t.priority.charAt(0).toUpperCase() + t.priority.slice(1) + ' priority'];
    if (t.seriesId && t.occurrenceDate) meta.push(repeatLabel(c,t));
    if (t.assignee?.trim()) meta.push('Assigned to ' + t.assignee);
    if (t.requiredEnergy != null) meta.push(t.requiredEnergy+'% energy');
    if (t.fixed) meta.push(t.appointmentTime || 'Fixed appointment');
    if (t.done) meta.push('Completed');
    return '<div class="at-task' + (t.done ? ' at-done' : '') + '">' +
      '<button type="button" class="at-check" data-done="' + id + '" aria-pressed="' + t.done + '" aria-label="' +
      c.esc((t.done ? 'Reopen ' : 'Complete ') + t.title) + '"><span>' + (t.done ? '✓' : '') + '</span></button>' +
      '<button type="button" class="at-task-main" data-task="' + id + '"><span class="at-task-title">' + c.esc(t.title) + '</span>' +
      '<span class="at-meta">' + c.esc(meta.join(' · ')) + (due && !t.done ? ' · <em>' + c.esc(due) + '</em>' : '') + '</span>' +
      '</button>' +
      '<span class="at-time">' + t.duration + ' min</span>' +
      (!t.done && !t.assignee?.trim() ? '<button type="button" class="at-focus" title="Open in Focus" aria-label="' + c.esc('Focus on ' + t.title) +
      '" data-focus-task="' + id + '">' + c.icons('goals', 16) + '</button>' : '') + '</div>';
  }

  function anchors(c, tasks) {
    const entries = Object.entries(c.anchors);
    const count = entries.filter(([id]) => tasks.some(t => t.anchor === id && t.done)).length;
    return '<section class="at-anchors anchor-card" aria-label="Three anchors"><div class="at-head"><h2>Three anchors</h2>' +
      '<span class="state-label">' + count + ' of ' + entries.length + '</span></div><div class="at-anchor-links">' +
      entries.map(([id, a]) => {
        const linked = tasks.filter(t => t.anchor === id);
        return '<button type="button" data-anchor="' + c.esc(id) + '"><span>' + c.icons(a.icon, 16) + ' ' + c.esc(a.label) +
          '</span><small>' + (linked.some(t => t.done) ? 'Completed' : linked.length ? c.esc(linked[0].title) : 'Link a task') + '</small></button>';
      }).join('') + '</div></section>';
  }

  function screen(c) {
    const heading=c.formatDate(c.date,{weekday:'long',day:'numeric',month:'long'});
    const tasks=c.state.tasks.filter(t=>t.date===c.date);
    return '<div class="at-today"><header class="at-date"><div><span class="at-kicker">Daily almanac</span><h1><button type="button" data-action="date" aria-label="'+
      c.esc('Change selected date, '+heading)+'">'+c.esc(heading)+c.icons('down',17)+'</button></h1></div><i>'+c.date.slice(0,4)+'</i></header>'+
      '<div class="at-spread"><section class="at-energy check-card"><div class="at-head"><h2>Daily energy</h2><span class="state-label" data-energy-status></span></div>'+
      gauge()+'<div class="at-capacity"><div><span>Time budget</span> <b class="ledger-num"></b></div><small></small></div>'+
      '<div class="at-budget-track" aria-hidden="true"><i data-reserved-bar></i><i data-work-bar></i></div><div class="at-check-actions"><button class="at-link" id="open-checkin">Check-in details</button><button class="at-help" data-action="capacity-help">How capacity works</button></div></section>'+
      '<section class="at-commit"><div class="at-head"><h2 data-actions-heading></h2><button class="at-add" data-action="new-task">+ Add task</button></div>'+
      '<p class="at-load" data-work-summary><strong data-suggested-time></strong><span data-reserved-time></span></p><div class="at-action-scroll" role="region" aria-label="Actions and scheduling decisions" tabindex="0"><div data-recommendations></div><div data-other-actions></div></div>'+
      '<div class="at-review"><div class="at-impact"><span data-impact></span><span data-destinations></span></div><div><button type="button" class="btn btn-primary" data-action="confirm-energy"></button> '+
      '<button class="at-link" id="review-plan">Review options</button> <button class="at-link" data-action="cancel-energy">Cancel preview</button></div></div></section></div>'+
      '<section class="at-week" aria-label="Live weekly schedule"><div class="at-head"><div><h2>Your week</h2><p class="at-load at-week-caption"><span data-range></span> · <span data-board-state></span> <button type="button" class="at-link" data-preview-board hidden></button></p></div>'+
      '<button class="at-link" data-plan-date="'+c.date+'">Open Plan →</button></div><label class="at-board-energy">Energy <output></output><input type="range" min="0" max="100" step="1" aria-label="Preview energy for the week"></label><div class="at-board-scroll" role="region" tabindex="0" aria-label="Scrollable week"><div class="at-days"></div></div>'+
      '</section>'+anchors(c,tasks)+'</div>';
  }

  function text(node,value) {
    if (node.textContent===value) return false;
    node.textContent=value;
    return true;
  }

  function make(tag,klass) {
    const node=document.createElement(tag);
    node.className=klass;
    return node;
  }

  function column(c,date) {
    const col=make('section','at-column');
    col.dataset.column=date;
    const header=make('button','at-day'+(date===c.date?' at-selected':''));
    header.dataset.planDate=date;
    header.innerHTML='<span class="at-day-heading"><strong>'+Number(date.slice(8))+'</strong><small>'+c.esc(c.formatDate(date,{weekday:'short',month:'short'}))+'</small></span><span class="at-count"></span>';
    col.append(header,make('div','at-card-list'));
    return col;
  }

  function makeCard(c,task) {
    const card=make('button','at-card');
    card.dataset.task=task.id;
    const area=make('span','at-card-area '+c.areaClass(task.area));
    area.textContent=task.area;
    const title=make('strong','');
    title.textContent=task.title;
    const detail=make('small','at-card-detail');
    detail.textContent=[task.fixed?(task.appointmentTime||'Fixed'):'',task.duration+' min',repeatLabel(c,task),task.done?'Completed':task.assignee].filter(Boolean).join(' · ');
    const origin=make('small','at-origin');
    card.append(area,title,detail,origin);
    return card;
  }

  function place(parent,node,index) {
    if (parent.children[index]!==node) parent.insertBefore(node,parent.children[index] || null);
  }

  function board(c,ui,p) {
    const signature=JSON.stringify(p.moves.map(m=>[m.id,m.to,m.reason]));
    if (ui.boardSignature===signature) return;
    const moves=new Map(p.moves.map(m=>[m.id,m]));
    const dates=Array.from({length:7},(_,i)=>c.addDays(c.date,i)).filter(Boolean);
    for (const move of p.moves) if (!dates.includes(move.to)) dates.push(move.to);
    dates.sort();
    const byDate=new Map(dates.map(day=>[day,[]]));
    for (const task of c.state.tasks) byDate.get(moves.get(task.id)?.to || task.date)?.push(task);
    // Only animate a visible board. A dial above a mobile viewport still updates every card synchronously.
    const viewport=ui.board.parentElement.getBoundingClientRect();
    const animated=ui.boardSignature!==undefined && !matchMedia('(prefers-reduced-motion: reduce)').matches &&
      viewport.bottom>0 && viewport.top<innerHeight;
    ui.boardSignature=signature;
    const old=new Map();
    if (animated) for (const [id,card] of ui.cards) old.set(id,card.getBoundingClientRect());
    for(const card of ui.cards.values()) FolioMotion.stop(card);
    const inView=r=>r.bottom>Math.max(0,viewport.top) && r.top<Math.min(innerHeight,viewport.bottom) &&
      r.right>viewport.left && r.left<viewport.right;
    for (const [date,col] of ui.cols) if (!byDate.has(date)) {col.remove();ui.cols.delete(date);}
    dates.forEach((date,index)=>{
      let col=ui.cols.get(date);
      if (!col) {col=column(c,date);ui.cols.set(date,col);}
      place(ui.board,col,index);
      const list=col.lastElementChild, tasks=byDate.get(date);
      const status=c.engine.dayStatus(c.planningState || c.state,date,tasks);
      const blocked=new Set(status.blocked);
      const rank=t=>t.fixed?0:p.urgent.includes(t.id)?1:moves.has(t.id)?2:3;
      tasks.sort((a,b)=>rank(a)-rank(b) || (a.appointmentTime||'').localeCompare(b.appointmentTime||''));
      let incoming=0;
      tasks.forEach((task,i)=>{
        let card=ui.cards.get(task.id);
        if (!card) {card=makeCard(c,task);ui.cards.set(task.id,card);}
        const move=moves.get(task.id);
        if (move) incoming++;
        card.classList.toggle('at-incoming',Boolean(move));
        card.classList.toggle('at-fixed',Boolean(task.fixed));
        const origin=move ? (c.date===c.today()?'From today':'From '+shortDay(c,c.date)) : '';
        text(card.lastElementChild,blocked.has(task.id) ? 'Day off for '+task.area : origin);
        card.title=move?.reason || task.title;
        place(list,card,i);
      });
      const count=tasks.length+' '+(tasks.length===1?'entry':'entries');
      const tally=date===c.date && moves.size ? ' · −'+moves.size : incoming?' · +'+incoming:'';
      const summary=(status.off?'Day off · ':status.partial?'Some areas off · ':'')+count+tally;
      text(col.querySelector('.at-count'),summary);
      col.firstElementChild.setAttribute('aria-label','Open Plan for '+shortDay(c,date)+', '+summary);
    });
    for (const [id,card] of ui.cards) {
      if (!byDate.has(moves.get(id)?.to || ui.byId.get(id).date)) {card.remove();ui.cards.delete(id);}
    }
    // Read all final positions before starting transforms so one card cannot affect the next measurement.
    if (animated) {
      const shifts=[];
      for (const [id,from] of old) {
        const card=ui.cards.get(id);
        if (!card) continue;
        const to=card.getBoundingClientRect(), x=from.left-to.left, y=from.top-to.top;
        if ((inView(from)||inView(to)) && Math.abs(x)+Math.abs(y)>1) shifts.push({card,x,y});
      }
      for (const {card,x,y} of shifts) FolioMotion.animate(card,[{transform:'translate('+x+'px,'+y+'px)'},{transform:'none'}],230);

    }
    text(ui.root.querySelector('[data-range]'),shortDay(c,c.date)+' – '+shortDay(c,dates.at(-1)));
  }

  function remaining(c,ui,p) {
    const root=ui.root, target=root.querySelector('[data-other-actions]');
    const confirmed=c.state.tasks.filter(t=>t.date===c.date);
    const map=ui.byId;
    const groups=[
      ['Fixed appointments',p.fixed.map(id=>[id,''])],
      ['Deadline exceptions',p.urgent.map(id=>[id,p.manual.find(m=>m.id===id)?.reason || 'Review before postponing.'])],
      ['Needs a decision',p.manual.filter(m=>!p.urgent.includes(m.id)).map(m=>[m.id,m.reason])],
      ['Completed or delegated',confirmed.filter(t=>(t.done || t.assignee) && !p.fixed.includes(t.id)).map(t=>[t.id,''])]
    ];
    if (!ui.groups) {
      ui.groups=make('div','at-decisions');
      ui.exclusions=make('details','at-exception at-exclusions');
      ui.exclusions.append(make('summary',''),make('div',''));
      target.append(ui.groups,ui.exclusions);
      ui.exclusions.ontoggle=()=>{if(ui.exclusions.open)showReasons(c,ui);};
    }
    const groupKey=JSON.stringify([groups,p.lighter]);
    if (groupKey!==ui.otherKey) {
      ui.otherKey=groupKey;
      ui.groups.innerHTML=groups.filter(([,items])=>items.length).map(([heading,items])=>
        '<section class="at-exception"><h3>'+heading+'</h3>'+items.map(([id,note])=>taskLine(c,map.get(id))+(note?'<p>'+c.esc(note)+'</p>':'')).join('')+'</section>').join('')+
        (p.lighter.length?'<section class="at-exception"><h3>Optional lighter actions</h3>'+p.lighter.map(l=>'<p>'+c.esc(l.title)+' · '+l.duration+' min</p>').join('')+'<small>Choose these in individual review.</small></section>':'');
    }
    ui.moves=p.moves;
    ui.exclusions.hidden=!p.moves.length;
    text(ui.exclusions.firstElementChild,'Why '+p.moves.length+' '+(p.moves.length===1?'task moves':'tasks move'));
    if (ui.exclusions.open) showReasons(c,ui);
  }

  function showReasons(c,ui) {
    const key=JSON.stringify(ui.moves);
    if (key===ui.reasonsKey) return;
    ui.reasonsKey=key;
    ui.exclusions.lastElementChild.innerHTML=ui.moves.map(m=>'<p><strong>'+c.esc(ui.byId.get(m.id).title)+'</strong> · '+
      c.esc(shortDay(c,m.to))+'<br>'+c.esc(m.reason)+'</p>').join('');
  }

  let binding;
  function update(c) {
    const ui=binding;
    if (!ui || !ui.root.isConnected) return;
    const p=c.preview, root=ui.root, dial=ui.dial, n=p.energyPercent;
    const oldLabel=root.querySelector('[data-energy-label]').textContent;
    const label=energyLabel(n), draft=c.quickEnergy!=null;
    dial.setAttribute('aria-valuenow',String(n));
    dial.setAttribute('aria-valuetext',n+'%, '+label+', '+p.recommended.length+' recommended actions, '+p.moves.length+' proposed moves');
    root.querySelector('.at-needle').style.transform='rotate('+(n*1.5)+'deg)';
    root.querySelector('.at-progress').style.strokeDasharray=n+' 100';
    const compact=root.querySelector('.at-board-energy input');
    if (compact.value!==String(n)) compact.value=String(n);
    text(root.querySelector('.at-board-energy output'),n+'%');
    text(root.querySelector('[data-percent]'),String(n));
    text(root.querySelector('[data-energy-label]'),label);
    const entry=c.state.checkins[c.date];
    const recorded=entry?.energyPercent!=null || entry?.energy!=null;
    text(root.querySelector('[data-energy-status]'),draft?'Preview':recorded?'Recorded':'Planning estimate');
    const cap=p.capacity;
    text(root.querySelector('.at-capacity .ledger-num'),cap.minutes+' min');
    text(root.querySelector('.at-capacity small'),cap.available+' min available · '+cap.recovery+' min recovery');
    const count=p.recommended.length;
    text(root.querySelector('[data-actions-heading]'),count ? count+' recommended '+(count===1?'action':'actions') : 'Room to rest');
    const minutes=p.recommended.reduce((sum,id)=>sum+ui.byId.get(id).duration,0);
    const reserved=[...p.fixed,...p.urgent].reduce((sum,id)=>sum+ui.byId.get(id).duration,0);
    const protectedWork=[p.fixed.length ? p.fixed.length+' fixed' : '',p.urgent.length ? p.urgent.length+' due' : ''].filter(Boolean);
    const budget=Math.max(1,cap.minutes);
    root.querySelector('[data-reserved-bar]').style.width=Math.min(100,100*reserved/budget)+'%';
    root.querySelector('[data-work-bar]').style.width=Math.max(0,Math.min(100-100*reserved/budget,100*minutes/budget))+'%';
    text(root.querySelector('[data-suggested-time]'),count ? minutes+' min suggested' : 'No flexible work fits');
    text(root.querySelector('[data-reserved-time]'),reserved?' · '+reserved+' min reserved ('+protectedWork.join(', ')+')':'');
    const keys=JSON.stringify(p.recommended);
    if (keys!==ui.actionsKey) {
      const list=root.querySelector('[data-recommendations]'), ids=new Set(p.recommended);
      for (const row of [...list.children]) if (!ids.has(row.dataset.actionTask)) row.remove();
      p.recommended.forEach((id,i)=>{
        let row=ui.rows.get(id);
        if (!row) {
          const template=document.createElement('template');
          template.innerHTML=taskLine(c,ui.byId.get(id));
          row=template.content.firstElementChild;row.dataset.actionTask=id;ui.rows.set(id,row);
        }
        place(list,row,i);
      });
      if (ui.actionsKey!==undefined) FolioMotion.reveal(list,0,2);
      ui.actionsKey=keys;
    }
    remaining(c,ui,p);
    const moves=p.moves.length;
    const impact=c.justConfirmed ? 'Schedule confirmed' : moves ? moves+' '+(moves===1?'move':'moves')+' on confirmation' : 'Task dates stay in place';
    text(root.querySelector('[data-impact]'),impact);
    const destinations=new Map();
    for(const m of p.moves)destinations.set(m.to,(destinations.get(m.to)||0)+1);
    const itinerary=[...destinations].sort(([a],[b])=>a.localeCompare(b)).map(([date,count])=>{
      if(!ui.dayLabels.has(date))ui.dayLabels.set(date,c.formatDate(date,{weekday:'short',day:'numeric'}));
      return ui.dayLabels.get(date)+' +'+count;
    }).join(' · ');
    text(root.querySelector('[data-destinations]'),c.justConfirmed ? (moves ? 'Unapproved tasks keep their dates.' : '') : itinerary);
    text(root.querySelector('[data-board-state]'),draft?'Preview dates':'Saved dates');
    const boardButton=root.querySelector('[data-preview-board]');
    boardButton.hidden=draft || !moves;
    text(boardButton,'Preview '+moves+' '+(moves===1?'move':'moves'));
    const confirm=root.querySelector('[data-action="confirm-energy"]');
    text(confirm,(c.justConfirmed?'Confirmed ':'Confirm ')+n+'%');
    confirm.disabled=Boolean(c.justConfirmed) || (!draft && !moves && recorded);
    root.querySelector('[data-action="cancel-energy"]').hidden=!draft;
    if (oldLabel && oldLabel!==label) FolioMotion.reveal(root.querySelector('[data-energy-label]'),0,1);
    board(c,ui,draft?p:{...p,moves:[]});
  }

  function bind(c) {
    const root=document.querySelector('.at-today');
    if (!root) return;
    const dial=root.querySelector('#today-energy');
    const ui=binding={root,dial,board:root.querySelector('.at-days'),byId:new Map(c.state.tasks.map(t=>[t.id,t])),cards:new Map(),rows:new Map(),cols:new Map(),dayLabels:new Map()};
    update(c);
    const preview=n=>{
      if (binding===ui && root.isConnected) c.previewEnergy(Math.max(0,Math.min(100,n)));
    };
    root.querySelector('[data-preview-board]').onclick=()=>{
      preview(Number(dial.getAttribute('aria-valuenow')));
      if(innerWidth<=760)root.querySelector('.at-board-energy input').focus({preventScroll:true});
      else ui.board.parentElement.focus({preventScroll:true});
    };
    root.querySelector('.at-board-energy input').oninput=e=>preview(Number(e.currentTarget.value));
    dial.onblur=()=>{delete dial.dataset.focusInput;};
    dial.onkeydown=e=>{
      const n=Number(dial.getAttribute('aria-valuenow'));
      const values={Home:0,End:100,PageUp:n+10,PageDown:n-10,ArrowUp:n+1,ArrowRight:n+1,ArrowDown:n-1,ArrowLeft:n-1};
      if (Object.hasOwn(values,e.key)) {
        dial.dataset.focusInput='keyboard';
        e.preventDefault();preview(values[e.key]);
      }
    };
    let frame=0,pending=null;
    const flush=()=>{frame=0;if(pending!==null){const n=pending;pending=null;preview(n);}};
    function select(e) {
      const r=dial.getBoundingClientRect(),x=(e.clientX-r.left)*400/r.width-200,y=174-(e.clientY-r.top)*205/r.height;
      const angle=Math.atan2(Math.max(0,y),x)*180/Math.PI;
      return Math.max(0,Math.min(100,Math.round((165-angle)/1.5)));
    }
    dial.onpointerdown=e=>{
      if (!e.isPrimary || e.button!==0) return;
      // Explicit focus can retain the browser's keyboard-focus styling after a tap or drag.
      dial.dataset.focusInput='pointer';
      e.preventDefault();dial.focus({preventScroll:true});
      ui.dragging=e.pointerId;dial.setPointerCapture(e.pointerId);
      preview(select(e));
    };
    dial.onpointermove=e=>{
      if (ui.dragging!==e.pointerId) return;
      pending=select(e);
      if (!frame) frame=requestAnimationFrame(flush);
    };
    dial.onpointerup=e=>{
      if (ui.dragging!==e.pointerId) return;
      pending=select(e);cancelAnimationFrame(frame);flush();
      ui.dragging=null;
    };
    dial.onlostpointercapture=dial.onpointercancel=()=>{cancelAnimationFrame(frame);frame=0;pending=null;ui.dragging=null;};
  }
  globalThis.FolioToday={screen,bind,update,reset(){binding=null;}};
})();
