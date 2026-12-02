(() => {
  'use strict';

  const anchors = { show: 'Show up', reach: 'Reach out', build: 'Build' };
  const brief = { day: 'numeric', month: 'short' };
  const long = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };

  const actionable = t => !t.done && !String(t.assignee || '').trim();

  function effectiveDue(t, goals) {
    const goalDue = goals.get(t.goalId)?.due;
    return goalDue && (!t.due || goalDue < t.due) ? goalDue : t.due || '';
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
      ['Required energy', t.fixed ? 'Fixed appointment' : t.requiredEnergy == null ? 'No minimum set' : t.requiredEnergy + '%'],
      ['Mental effort', t.mental + ' of 5'], ['Creative effort', t.creative + ' of 5']
    ];
    if (t.fixed && t.appointmentTime) entries.push(['Start time', t.appointmentTime]);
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
    const demand = t.fixed ? 'Fixed appointment' + (t.appointmentTime ? ' · ' + t.appointmentTime : '') :
      t.requiredEnergy == null ? '' : t.requiredEnergy + '% energy needed';
    const annotation = goalFirst ? 'Goal target · ' + c.formatDate(boundary,brief) : due(c,t);
    return '<section class="fr-current"><p class="fr-eyebrow">'+label+(t.anchor?' &nbsp; / &nbsp; '+anchors[t.anchor]:'')+'</p><h1>'+c.esc(t.title)+
      '</h1><p class="fr-meta"><span>'+c.esc(t.area)+'</span><span>'+t.duration+' min</span>'+
      (demand?'<span>'+c.esc(demand)+'</span>':'')+(annotation?'<span class="fr-due">'+c.esc(annotation)+'</span>':'')+(!t.date?'<span>Unscheduled</span>':t.date!==c.date?'<span>Scheduled '+c.formatDate(t.date,brief)+'</span>':'')+
      (t.assignee?'<span>Assigned to '+c.esc(t.assignee)+'</span>':'')+'</p><div class="fr-actions"><button type="button" class="fr-complete" data-done="'+c.esc(t.id)+'">'+
      (t.done?'Reopen task':'Mark complete')+'</button></div>'+facts(c,t)+'</section>';
  }

  function pace(c, cap, energy, planned) {
    const saved = c.state.checkins[c.date];
    const draft = c.quickEnergy != null && c.quickEnergy !== c.engine.energyPercent(c.state,c.date);
    const diff = planned-cap.minutes;
    const origin = draft ? 'Preview · ' : saved?.energyPercent != null || saved?.energy != null ? '' : 'Assumed · ';
    return '<details class="fr-pace"><summary><span>Energy &amp; pace</span><small>'+origin+energy+'% · '+cap.minutes+' min capacity</small></summary><div class="fr-pace-content">'+
      '<label class="fr-energy-input">Preview energy (%) <input type="number" min="0" max="100" step="1" value="'+energy+'" data-fr-energy></label>'+
      '<p>'+planned+' min planned · '+Math.abs(diff)+' min '+(diff>0?'over capacity':'free')+' · '+cap.recovery+' min recovery</p>'+
      '<div class="fr-tools"><button type="button" data-nav="daily">Review energy and schedule in Today →</button><button type="button" data-nav="planner">Open Plan →</button></div></div></details>';
  }

  function screen(c) {
    const planning = typeof c.planningState === 'function' ? c.planningState() : c.planningState || c.state;
    const cap = c.engine.capacity(planning,c.date), load = c.engine.workload(planning,c.date);
    const energy = c.quickEnergy ?? c.engine.energyPercent(planning,c.date);
    const entries = c.state.tasks.filter(t => t.date === c.date);
    const goals = new Map(c.state.goals.map(g => [g.id,g]));
    const preview = c.engine.preview(planning,c.date,energy);
    const choices = entries.filter(actionable);
    const byId = new Map(choices.map(task => [task.id, task]));
    const chosen = c.state.tasks.find(t => t.id === c.focusId && actionable(t)) ||
      byId.get(preview.eligibleUrgent[0] ?? preview.recommended[0]);
    const other = choices.filter(t => t.id!==chosen?.id);
    const more = other.length ? '<section class="fr-more"><h2>On the same page</h2><details><summary>Choose another task <span>'+other.length+'</span></summary><div>'+
      other.map(t=>taskButton(c,t,'<span>'+c.esc(t.title)+'</span><small>'+t.duration+' min &nbsp; →</small>','fr-row')).join('')+'</div></details></section>' : '';
    return '<div class="fr-layout">'+rail(c,entries)+'<article class="fr-page"><div class="fr-running"><span class="fr-eyebrow">Reading room</span><span>'+c.formatDate(c.date,long)+
      '</span></div>'+(chosen?current(c,chosen,goals):'<section class="fr-current"><span class="fr-eyebrow">'+(cap.off?'Day off':'Open day')+'</span><h1>A clear page.</h1><p class="fr-empty">'+
      (choices.length?'Nothing fits the current plan. Take a break, choose a task manually, or review your appointments and deadlines in Today.':entries.length?'There are no unfinished personal tasks for this date.':'There are no tasks scheduled for this date.')+'</p><button type="button" class="fr-link" data-nav="planner">Open Plan →</button></section>')+
      pace(c,cap,energy,load.minutes)+more+'<div class="fr-ornament" aria-hidden="true">❧</div></article></div>';
  }

  function bind(c) {
    const input = document.querySelector('[data-fr-energy]');
    if(input) input.onchange = () => {
      if (!input.value || !input.reportValidity()) return;
      c.previewEnergy(Number(input.value));
      const disclosure = document.querySelector('.fr-pace');
      if(disclosure) {
        disclosure.open = true;
        disclosure.querySelector('[data-fr-energy]').focus({preventScroll:true});
      }
    };
  }

  globalThis.FolioFocus={screen,bind};
})();
