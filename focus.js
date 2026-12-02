(() => {
  'use strict';

  const anchors = { show: 'Show up', reach: 'Reach out', build: 'Build' };
  const energyNames = ['Depleted', 'Low', 'Steady', 'Energized', 'Full'];
  const priority = { high: 0, medium: 1, low: 2 };
  const brief = { day: 'numeric', month: 'short' };
  const long = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };

  const actionable = t => !t.done && !String(t.assignee || '').trim();

  function effectiveDue(t, goals) {
    const goalDue = goals.get(t.goalId)?.due;
    return goalDue && (!t.due || goalDue < t.due) ? goalDue : t.due || '';
  }

  function readingOrder(tasks, cap, date, goals) {
    const pressure = t => effectiveDue(t,goals) && effectiveDue(t,goals) <= date ? 0 : 1;
    const effort = t => Number(t.mental > cap.mental || t.creative > cap.creative || t.duration > cap.minutes);
    return tasks.filter(actionable).sort((a, b) =>
      pressure(a) - pressure(b) || effort(a) - effort(b) ||
      priority[a.priority] - priority[b.priority] ||
      (effectiveDue(a,goals) || '9999-12-31').localeCompare(effectiveDue(b,goals) || '9999-12-31') ||
      Number(Boolean(b.anchor)) - Number(Boolean(a.anchor)) || a.duration - b.duration);
  }

  function due(c, t) {
    if (!t.due) return '';
    const when = c.formatDate(t.due, brief);
    if (!t.done && t.due < c.engine.today()) return 'Overdue · ' + when;
    return t.due === c.engine.today() ? 'Due today' : 'Due ' + when;
  }

  function taskButton(c, t, inner, cls = '') {
    return '<button type="button" class="' + cls + '" data-focus-task="' + c.esc(t.id) + '">' + inner + '</button>';
  }

  function rail(c, entries) {
    const marked = entries.filter(t => t.anchor);
    return '<aside class="fr-rail" aria-label="Reading contents"><span class="fr-eyebrow">Contents</span><p class="fr-weekday">' +
      c.formatDate(c.date, { weekday: 'long' }) + '</p><p class="fr-muted">' + c.formatDate(c.date, { day: 'numeric', month: 'long', year: 'numeric' }) +
      '</p><nav class="fr-nav" aria-label="Reading navigation"><span aria-current="page">Focus</span><button data-nav="daily">Today</button><button data-nav="planner">Plan</button></nav>' +
      (marked.length ? '<span class="fr-eyebrow">Bookmarked anchors</span>' + marked.map(t => {
        if (actionable(t)) return taskButton(c,t,'<small>'+anchors[t.anchor]+'</small>'+c.esc(t.title),'fr-bookmark');
        const status = t.done ? 'Completed' : 'Assigned to '+t.assignee;
        return '<button type="button" class="fr-bookmark" data-task="'+c.esc(t.id)+'"><small>'+anchors[t.anchor]+' · '+c.esc(status)+'</small>'+c.esc(t.title)+'</button>';
      }).join('') : '') + '</aside>';
  }

  function facts(c, t) {
    const goal = c.state.goals.find(g => g.id === t.goalId);
    const entries = [
      ['Scheduled', t.date ? c.formatDate(t.date, long) : 'Unscheduled'],
      ['Deadline', t.due ? c.formatDate(t.due, long) : 'No deadline'],
      ['Priority', t.priority[0].toUpperCase() + t.priority.slice(1)],
      ['Mental effort', t.mental + ' of 5'], ['Creative effort', t.creative + ' of 5']
    ];
    if (goal) {
      entries.push(['Linked goal', goal.title]);
      if (goal.due) entries.push(['Goal target', c.formatDate(goal.due, long)]);
    }
    if (t.anchor) entries.push(['Anchor', anchors[t.anchor]]);
    if (t.assignee) entries.push(['Assigned to', t.assignee]);
    return '<details class="fr-facts"><summary>Task details</summary><dl>' + entries.map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+c.esc(v)+'</dd></div>').join('')+
      '</dl><button type="button" class="fr-link" data-task="'+c.esc(t.id)+'">Edit task →</button></details>';
  }

  function current(c, t, goals) {
    const label = t.done ? 'Completed' : t.assignee ? 'Delegated' : 'In focus';
    const boundary = effectiveDue(t,goals);
    const goalFirst = boundary && boundary !== t.due;
    const annotation = goalFirst ? 'Goal target · ' + c.formatDate(boundary,brief) : due(c,t);
    return '<section class="fr-current"><p class="fr-eyebrow">'+label+(t.anchor?' &nbsp; / &nbsp; '+anchors[t.anchor]:'')+'</p><h1>'+c.esc(t.title)+
      '</h1><p class="fr-meta"><span>'+c.esc(t.area)+'</span><span>'+t.duration+' min</span>'+
      (annotation?'<span class="fr-due">'+c.esc(annotation)+'</span>':'')+(!t.date?'<span>Unscheduled</span>':t.date!==c.date?'<span>Scheduled '+c.formatDate(t.date,brief)+'</span>':'')+
      (t.assignee?'<span>Assigned to '+c.esc(t.assignee)+'</span>':'')+'</p><div class="fr-actions"><button type="button" class="fr-complete" data-done="'+c.esc(t.id)+'">'+
      (t.done?'Reopen task':'Mark complete')+'</button></div>'+facts(c,t)+'</section>';
  }

  function pace(c, cap, energy, planned) {
    const saved = c.state.checkins[c.date];
    const draft = c.quickEnergy != null && c.quickEnergy !== saved?.energy;
    const diff = planned-cap.minutes;
    return '<details class="fr-pace"><summary><span>Energy &amp; pace</span><small>'+(draft?'Preview · ':saved?'':'Default · ')+energyNames[energy-1]+' · '+cap.minutes+' min capacity</small></summary><div class="fr-pace-content">'+
      '<div class="fr-levels" role="group" aria-label="Preview energy level">'+energyNames.map((name,i)=>'<button type="button" data-fr-energy="'+(i+1)+'" aria-pressed="'+(i+1===energy)+'" aria-label="'+name+', '+(i+1)+' of 5" title="'+name+'">'+(i+1)+'</button>').join('')+'</div>'+
      '<p>'+planned+' min planned · '+Math.abs(diff)+' min '+(diff>0?'over capacity':'free')+' · '+cap.recovery+' min recovery</p>'+
      '<div class="fr-tools"><button id="open-checkin" type="button">Open check-in</button><button id="review-plan" type="button">'+(draft?'Save check-in to review':'Review moves')+'</button><button type="button" data-nav="planner">Open Plan →</button></div></div></details>';
  }

  function screen(c) {
    const planning = typeof c.planningState === 'function' ? c.planningState() : c.planningState || c.state;
    const cap = c.engine.capacity(planning,c.date), load = c.engine.workload(planning,c.date);
    const energy = c.quickEnergy ?? planning.checkins[c.date]?.energy ?? 5;
    const entries = c.state.tasks.filter(t => t.date === c.date);
    const goals = new Map(c.state.goals.map(g => [g.id,g]));
    const choices = readingOrder(entries,cap,c.date,goals);
    const chosen = c.state.tasks.find(t => t.id === c.focusId && actionable(t)) || choices[0];
    const other = choices.filter(t => t.id!==chosen?.id);
    const more = other.length ? '<section class="fr-more"><h2>On the same page</h2><details><summary>Choose another task <span>'+other.length+'</span></summary><div>'+
      other.map(t=>taskButton(c,t,'<span>'+c.esc(t.title)+'</span><small>'+t.duration+' min &nbsp; →</small>','fr-row')).join('')+'</div></details></section>' : '';
    return '<div class="fr-layout">'+rail(c,entries)+'<article class="fr-page"><div class="fr-running"><span class="fr-eyebrow">Reading room</span><span>'+c.formatDate(c.date,long)+
      '</span></div>'+(chosen?current(c,chosen,goals):'<section class="fr-current"><span class="fr-eyebrow">'+(cap.off?'Day off':'Open day')+'</span><h1>A clear page.</h1><p class="fr-empty">'+
      (entries.length?'There are no unfinished personal tasks for this date.':'There are no tasks scheduled for this date.')+'</p><button type="button" class="fr-link" data-nav="planner">Open Plan →</button></section>')+
      pace(c,cap,energy,load.minutes)+more+'<div class="fr-ornament" aria-hidden="true">❧</div></article></div>';
  }

  function bind(c) {
    document.querySelectorAll('[data-fr-energy]').forEach(b => {
      b.onclick=()=>{
        c.previewEnergy(Number(b.dataset.frEnergy));
        const disclosure=document.querySelector('.fr-pace');
        if (disclosure) {
          disclosure.open=true;
          disclosure.querySelector('[data-fr-energy="'+b.dataset.frEnergy+'"]')?.focus({preventScroll:true});
        }
      };
    });
  }

  globalThis.FolioFocus={screen,bind};
})();
