(() => {
  'use strict';

  const levels = ['Depleted', 'Low', 'Steady', 'Energized', 'Full'];
  const priorityRank = {high: 0, medium: 1, low: 2};
  const point = (angle, radius) => {
    const radians = angle * Math.PI / 180;
    return [200 + Math.cos(radians) * radius, 174 - Math.sin(radians) * radius];
  };
  const coordinates = (angle, radius) => point(angle, radius).map(n => n.toFixed(2)).join(' ');
  const arc = radius => 'M ' + coordinates(165, radius) + ' A ' + radius + ' ' + radius + ' 0 0 1 ' + coordinates(15, radius);
  const shortDay = (c, date) => c.formatDate(date, {weekday:'short', day:'numeric', month:'short'});

  function gauge(value) {
    let ticks = '', buttons = '';
    for (let i = 0; i <= 40; i++) {
      const major = i % 10 === 0, angle = 165 - i * 3.75;
      ticks += '<path d="M ' + coordinates(angle, 135) + ' L ' + coordinates(angle, major ? 151 : i % 5 === 0 ? 146 : 142) +
        '" stroke-width="' + (major ? 1.8 : .8) + '" opacity="' + (major ? 1 : .65) + '"/>';
      if (major) {
        const [x, y] = point(angle, 163), level = i / 10 + 1;
        buttons += '<button type="button" tabindex="-1" aria-hidden="true" class="at-mark" data-energy="' + level +
          '" style="left:' + x / 4 + '%;top:' + y / 2.05 + '%">' + level + '</button>';
      }
    }
    let marker = '';
    if (value) {
      const angle = 165 - (value - 1) * 37.5, [x, y] = point(angle, 132);
      marker = '<path d="M ' + coordinates(angle, 117) + ' L ' + coordinates(angle, 152) + '" stroke-width="3"/>' +
        '<circle cx="' + x + '" cy="' + y + '" r="5" fill="var(--paper)" stroke-width="2"/>';
    }
    return '<div class="at-gauge' + (value ? '' : ' at-unset') + '" id="today-energy" tabindex="0" role="slider" aria-label="Energy level" aria-valuemin="1" aria-valuemax="5" aria-valuenow="' +
      (value || 3) + '" aria-valuetext="' + (value ? value + ' of 5, ' + levels[value - 1] : 'Not set. Choose a level from 1 to 5.') + '">' +
      '<svg aria-hidden="true" viewBox="0 0 400 205"><g fill="none" stroke="var(--line)"><path d="' + arc(132) + '"/><path d="' + arc(126) + '"/></g>' +
      '<g fill="none" stroke="currentColor">' + ticks + '<g class="at-needle">' + marker + '</g>'  + '</g></svg>' + buttons +
      '<span class="at-reading" aria-hidden="true"><b class="ledger-num">' + (value ? value + '<small> / 5</small>' : 'Set energy') + '</b><span>' +
      (value ? levels[value - 1] : 'Choose a mark') + '</span></span></div>';
  }

  function taskLine(c, t, proposed) {
    const id = c.esc(t.id), due = t.due && (t.due < c.today() ? 'Overdue · ' + shortDay(c, t.due) :
      t.due === c.today() ? 'Due today' : 'Due ' + shortDay(c, t.due));
    const meta = [t.area, t.priority.charAt(0).toUpperCase() + t.priority.slice(1) + ' priority'];
    if (t.assignee?.trim()) meta.push('Assigned to ' + t.assignee);
    if (t.done) meta.push('Completed');
    return '<div class="at-task' + (t.done ? ' at-done' : '') + '">' +
      '<button type="button" class="at-check" data-done="' + id + '" aria-pressed="' + t.done + '" aria-label="' +
      c.esc((t.done ? 'Reopen ' : 'Complete ') + t.title) + '"><span>' + (t.done ? '✓' : '') + '</span></button>' +
      '<button type="button" class="at-task-main" data-task="' + id + '"><span class="at-task-title">' + c.esc(t.title) + '</span>' +
      '<span class="at-meta">' + c.esc(meta.join(' · ')) + (due && !t.done ? ' · <em>' + c.esc(due) + '</em>' : '') + '</span>' +
      (proposed ? '<span class="at-proposed">Proposed → ' + c.esc(shortDay(c, proposed.to)) + '</span>' : '') + '</button>' +
      '<span class="at-time">' + t.duration + ' min</span>' +
      (!t.done && !t.assignee?.trim() ? '<button type="button" class="at-focus" title="Open in Focus" aria-label="' + c.esc('Focus on ' + t.title) +
      '" data-focus-task="' + id + '">' + c.icons('goals', 16) + '</button>' : '') + '</div>';
  }

  function week(c, proposal, byId) {
    const weekday = new Date(c.date + 'T12:00:00').getDay();
    const offset = (weekday + 6) % 7;
    const days = Array.from({length:7}, (_, i) => c.addDays(c.date, i - offset))
      .filter(Boolean);
    const start = days[0], end = days[days.length - 1];
    let cells = '';
    for (const day of days) {
      const entries = c.state.tasks.filter(t => t.date === day);
      const incoming = proposal.moves.filter(m => m.to === day);
      const off = c.engine.capacity(c.planningState, day).off;
      cells += '<button type="button" class="at-day' + (day === c.date ? ' at-selected' : '') + '" data-plan-date="' + day +
        '" aria-label="' + c.esc('Open Plan for ' + shortDay(c, day) + ', ' + entries.length + ' scheduled, ' + incoming.length + ' proposed' + (off ? ', day off' : '')) + '">' +
        '<span class="at-day-heading"><strong>' + Number(day.slice(8)) + '</strong><small>' + c.esc(c.formatDate(day, {weekday:'short'})) + '</small></span>' +
        (entries.length ? '<span class="at-count">' + entries.length + (entries.length === 1 ? ' task' : ' tasks') + '</span>' : '') +
        (off ? '<span class="at-count">Day off</span>' : '') +
        (entries.length ? '<span class="at-week-task">' + (entries[0].done ? '✓ ' : '') + c.esc(entries[0].title) + '</span>' : '') +
        (incoming.length ? '<span class="at-arrival"><span>Proposed · ' + c.esc(byId.get(incoming[0].id).title) +
          (incoming.length > 1 ? ' (+' + (incoming.length - 1) + ')' : '') + '</span><b>+' + incoming.length + '</b></span>' : '') + '</button>';
    }
    return '<section class="at-week" aria-label="Week at a glance"><div class="at-head"><h2>' +
      c.esc(c.formatDate(start, {day:'numeric', month:'short'}) + ' – ' + c.formatDate(end, {day:'numeric', month:'short'})) +
      '</h2><button type="button" class="at-link" data-plan-date="' + c.date + '">Open Plan →</button></div><div class="at-days">' + cells + '</div></section>';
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
    const recorded = c.state.checkins[c.date], value = c.quickEnergy ?? recorded?.energy;
    const draft = c.quickEnergy != null && c.quickEnergy !== recorded?.energy;
    const cap = c.engine.capacity(c.planningState, c.date), load = c.engine.workload(c.state, c.date);
    const proposal = c.engine.propose(c.planningState, c.date);
    const byId = new Map(c.state.tasks.map(t => [t.id, t]));
    const moves = new Map(proposal.moves.map(m => [m.id, m]));
    const remaining = load.minutes - proposal.moves.reduce((sum, m) => sum + byId.get(m.id).duration, 0);
    const tasks = c.state.tasks.filter(t => t.date === c.date).sort((a,b) => Number(a.done) - Number(b.done) ||
      Number(Boolean(b.due && b.due <= c.date)) - Number(Boolean(a.due && a.due <= c.date)) || priorityRank[a.priority] - priorityRank[b.priority]);
    const heading = c.formatDate(c.date, {weekday:'long', day:'numeric', month:'long'});
    const here = c.date === c.today();
    const count = moves.size, warn = proposal.warnings.length;
    const reviewText = count ? count + ' proposed ' + (count === 1 ? 'move' : 'moves') + ' · ' + remaining + ' min stay' :
      warn ? 'Some tasks need a scheduling decision.' : load.minutes ? 'No moves proposed.' : 'No personal work scheduled.';
    return '<div class="at-today"><header class="at-date"><div><span class="at-kicker">Daily almanac</span><h1><button type="button" data-action="date" aria-label="' +
      c.esc('Change selected date, ' + heading) + '">' + c.esc(heading) + c.icons('down', 17) + '</button></h1></div><i>' + c.date.slice(0,4) + '</i></header>' +
      '<div class="at-spread"><section class="at-energy check-card"><div class="at-head"><h2>' + (here ? 'Today’s energy' : 'Daily energy') +
      '</h2><span class="state-label">' + (draft ? 'Unsaved' : recorded?.energy ? 'Recorded' : 'Not recorded') + '</span></div>' +
      gauge(value) + '<div class="at-capacity"><div><b class="ledger-num">' + cap.minutes + ' min</b> <span>' +
      (cap.off ? 'day off' : draft ? 'preview capacity' : value ? 'workable' : 'default capacity') + '</span></div><small>' +
      cap.available + ' min available<br>' + cap.recovery + ' min reserved for recovery</small></div><div class="at-check-actions">' +
      '<button type="button" class="at-link" id="open-checkin">' + (draft ? 'Save check-in' : recorded ? 'Edit check-in' : 'Record check-in') +
      '</button><button type="button" class="at-help" data-action="capacity-help">How capacity works</button></div></section>' +
      '<section class="at-commit"><div class="at-head"><h2>' + (here ? 'Today’s commitments' : 'Day’s commitments') + '</h2>' +
      '<button type="button" class="at-add" data-action="new-task">+ Add task</button></div><p class="at-load">' +
      load.minutes + ' min planned · ' + tasks.length + (tasks.length === 1 ? ' task' : ' tasks') + '</p>' +
      (tasks.length ? tasks.map(t => taskLine(c, t, moves.get(t.id))).join('') : '<p class="at-empty">This day is open.</p>') +
      '<div class="at-review"><span>' + reviewText + '</span><button type="button" id="review-plan">' +
      (draft ? 'Save check-in to review' : count ? 'Review ' + (count === 1 ? 'move' : 'moves') + ' →' : 'Review plan →') + '</button></div></section></div>' +
      week(c, proposal, byId) + anchors(c, tasks) + '</div>';
  }

  function bind(c) {
    const dial = document.getElementById('today-energy');
    if (!dial) return;
    const current = c.quickEnergy ?? c.state.checkins[c.date]?.energy;
    function preview(value) {
      c.previewEnergy(value);
      document.getElementById('today-energy')?.focus({preventScroll:true});
    }
    dial.onkeydown = event => {
      const level = current ?? 3;
      const keys = {Home:1, End:5, ArrowRight:Math.min(5, level + 1), ArrowUp:Math.min(5, level + 1),
        ArrowLeft:Math.max(1, level - 1), ArrowDown:Math.max(1, level - 1)};
      if (Object.hasOwn(keys, event.key)) { event.preventDefault(); preview(keys[event.key]); }
    };
    dial.onclick = e => {
      const mark = e.target.closest('[data-energy]');
      if (mark) { e.stopPropagation(); preview(Number(mark.dataset.energy)); }
    };
    dial.onpointerdown = event => {
      if (!event.isPrimary || event.button !== 0) return;
      event.preventDefault();
      const rect = dial.getBoundingClientRect(), id = event.pointerId;
      let previous;
      function slide(e) {
        if (e.pointerId !== id || !document.getElementById('today-energy')) return;
        const x = (e.clientX - rect.left) * 400 / rect.width - 200;
        const y = 174 - (e.clientY - rect.top) * 205 / rect.height;
        const angle = Math.max(15, Math.min(165, Math.atan2(Math.max(0, y), x) * 180 / Math.PI));
        const next = 1 + Math.round((165 - angle) / 37.5);
        if (previous !== next) { previous = next; preview(next); }
      }
      function finish(e) {
        if (e.pointerId !== undefined && e.pointerId !== id) return;
        window.removeEventListener('pointermove', slide);
        window.removeEventListener('pointerup', finish);
        window.removeEventListener('pointercancel', finish);
        window.removeEventListener('blur', finish);
      }
      window.addEventListener('pointermove', slide);
      window.addEventListener('pointerup', finish);
      window.addEventListener('pointercancel', finish);
      window.addEventListener('blur', finish);
      slide(event);
    };
  }

  globalThis.FolioToday = {screen, bind};
})();
