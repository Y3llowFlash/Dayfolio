(() => {
  'use strict';

  const maxBytes = 10 * 1024 * 1024;
  const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
  const text = (value, limit) => typeof value === 'string' && value.length <= limit;
  const named = (value, limit) => text(value, limit) && value.trim().length > 0;
  const optional = (value, test) => value === undefined || test(value);
  const level = value => integer(value, 1, 5);
  const percent = value => integer(value, 0, 100);
  const minutes = value => integer(value, 0, 1440);
  const sample = value => optional(value.sample, v => typeof v === 'boolean');

  function date(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
    const day = new Date(value + 'T12:00:00Z');
    return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value;
  }

  const optionalDate = value => optional(value, v => v === '' || date(v));

  function namedItem(item) {
    return record(item) && named(item.id, 256) && named(item.title, 240) &&
      named(item.area, 120) && sample(item);
  }

  function uniqueItems(items, test) {
    if (!Array.isArray(items)) return false;
    const seen = new Set();
    return items.every(item => {
      if (!test(item) || seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }

  function checkin(item) {
    return record(item) && sample(item) && optional(item.energyPercent, percent) && ['energy', 'mental', 'creative'].every(k => optional(item[k], level)) &&
      ['available', 'recovery'].every(k => optional(item[k], minutes)) &&
      optional(item.note, value => text(value, 1500));
  }

  // Backups are plain JSON. Keep extra metadata round-trippable while avoiding
  // inherited properties and keys that could alter ordinary object merges.
  function safeTree(value, depth = 0) {
    if (depth > 64) return false;
    if (value === null || typeof value !== 'object') return true;
    if (!Array.isArray(value) && ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return false;
    return Object.keys(value).every(key => key !== '__proto__' && key !== 'constructor' &&
      key !== 'prototype' && safeTree(value[key], depth + 1));
  }

  const days = values => Array.isArray(values) && values.every(n=>integer(n,0,6)) && new Set(values).size === values.length;
  function validSeries(series, tasks, validTask) {
    const rules = globalThis.FolioRecurrence || (typeof require === 'function' && require('./recurrence.js'));
    if (!rules || !Array.isArray(series)) return false;
    const seen = new Set(tasks.map(t=>t.id));
    function take(id) {
      if (!named(id,256) || seen.has(id)) return false;
      seen.add(id);
      return true;
    }
    for (const s of series) {
      if (!validTask(s) || !take(s.id) || s.id.length > 200 || s.done || !date(s.date) ||
          !record(s.repeat) || typeof s.repeat.frequency !== 'string' || !Object.hasOwn(rules.frequencies,s.repeat.frequency)) return false;
      const r = s.repeat;
      if (r.until !== undefined && (!date(r.until) || r.until < s.date)) return false;
      if (r.frequency === 'weekdays') {
        if (!days(r.weekdays) || !r.weekdays.length) return false;
        const first = new Date(s.date + 'T00:00:00Z').getUTCDay();
        const delay = Math.min(...r.weekdays.map(n=>(n+7-first)%7));
        if (Date.parse(s.date)+delay*86400000 > Date.parse(r.until || '9999-12-31')) return false;
      } else if (r.weekdays !== undefined) return false;
      const original = key => date(key) && rules.matches(s,key);
      if (!optional(s.sourceIds, map => record(map) && Object.entries(map).every(([key,id])=>original(key) && take(id)))) return false;
      if (!optional(s.exceptions, map => record(map) && Object.entries(map).every(([key,e])=>
        original(key) && record(e) && optional(e.date,date) && optional(e.done,v=>typeof v==='boolean') &&
        optional(e.skipped,v=>typeof v==='boolean') && !(e.skipped && e.done) &&
        optional(e.anchor,v=>['','show','reach','build'].includes(v)) && optional(e.title,v=>named(v,240)) &&
        optional(e.cycleId,v=>named(v,256)) && optional(e.proposedTarget,date)))) return false;
    }
    // Reserve generated IDs without expanding unbounded series.
    const byId = new Map(series.map(s=>[s.id,s]));
    for (const id of seen) {
      const match = /^repeat:([\s\S]+):(\d{4}-\d{2}-\d{2})$/.exec(id);
      const s = match && byId.get(match[1]);
      if (s && date(match[2]) && rules.matches(s,match[2]) && !s.sourceIds?.[match[2]]) return false;
    }
    return true;
  }

  function validate(data) {
    if (!record(data) || !safeTree(data) || data.version !== 1 || !sample(data) ||
        !optional(data.theme, v => v === 'dark' || v === 'sepia') ||
        !record(data.settings) || !record(data.checkins)) return false;
    const s = data.settings;
    if (!optional(s.futureEnergyPercent, percent) || !minutes(s.available) || !minutes(s.recovery) ||
        !Array.isArray(s.daysOff) || !s.daysOff.every(v => integer(v, 0, 6)) ||
        !optional(s.areaDaysOff, map=>record(map) && Object.entries(map).every(([area,list])=>named(area,120) && days(list))) ||
        !Array.isArray(s.offDates) || !s.offDates.every(date) ||
        !Object.entries(data.checkins).every(([key, value]) => date(key) && checkin(value))) return false;
    const projects = data.projects === undefined ? [] : data.projects;
    if (!uniqueItems(projects, namedItem)) return false;
    const projectAreas = new Map(projects.map(p => [p.id, p.area]));
    const baseItem = item => namedItem(item) && optionalDate(item.due) &&
      optional(item.projectId, id => id === '' || projectAreas.get(id) === item.area);
    if (!uniqueItems(data.goals, baseItem)) return false;
    const goalIds = new Set(data.goals.map(g => g.id));
    const validTask = t => baseItem(t) && optionalDate(t.date) &&
      optional(t.requiredEnergy, percent) && optional(t.fixed, flag => typeof flag === 'boolean') &&
      (!t.fixed || date(t.date)) && optional(t.appointmentTime, time => t.fixed === true && typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time)) &&
      optional(t.lighter, l => record(l) && named(l.title, 240) && integer(l.duration, 1, 1440) && percent(l.requiredEnergy)) &&
      optional(t.lighterFor, id => named(id, 256)) && optional(t.lighterDate, date) &&
      integer(t.duration, 1, 1440) && level(t.mental) && level(t.creative) &&
      ['high', 'medium', 'low'].includes(t.priority) && typeof t.done === 'boolean' &&
      optional(t.assignee, v => text(v, 120)) && optional(t.anchor, v => ['', 'show', 'reach', 'build'].includes(v)) &&
      optional(t.goalId, v => v === '' || goalIds.has(v));
    if (!uniqueItems(data.tasks,validTask) || data.projectedRecurrences !== undefined) return false;
    if (data.series === undefined) return true;
    return !data.tasks.some(t=>t.seriesId && t.occurrenceDate) && validSeries(data.series,data.tasks,validTask);
  }

  function dataPanel() {
    return `<section class="fs" aria-labelledby="backup-heading"><div class="fs-heading"><h2 id="backup-heading">Local backup</h2></div>
      <div class="card fs-settings"><p>Your planner is saved in this browser on this device. Download a backup to keep a separate copy or move your planner to another browser.</p>
      <div class="fs-actions"><button type="button" class="btn" id="folio-export">Download backup</button>
      <button type="button" class="btn" id="folio-import">Restore backup</button></div>
      <input type="file" id="folio-backup-file" accept=".json,application/json" hidden></div></section>`;
  }

  function exportFile(c) {
    const file = new Blob([JSON.stringify(c.workspace || c.state)], {type: 'application/json'});
    const link = document.createElement('a');
    const url = URL.createObjectURL(file);
    link.href = url;
    link.download = 'dayfolio-backup-' + c.today() + '.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function counts(data) {
    const count = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
    return [count(data.tasks.length, 'task'), count(data.goals.length, 'goal'), count(data.projects?.length || 0, 'project'),
      count(Object.keys(data.checkins).length, 'check-in'),
      ...(data.series?.length ? [data.series.length + ' recurring series'] : [])].join(', ');
  }

  function bind(c) {
    const input = document.getElementById('folio-backup-file');
    if (!input) return;
    document.getElementById('folio-export').onclick = () => exportFile(c);
    document.getElementById('folio-import').onclick = () => input.click();
    input.onchange = async () => {
      const file = input.files[0];
      input.value = '';
      if (!file) return;
      if (file.size > maxBytes) return c.toast('Choose a Dayfolio backup smaller than 10 MB.');
      let data;
      try {
        data = JSON.parse(await file.text());
      } catch {
        return c.toast('This file could not be read as a JSON backup.');
      }
      if (!validate(data)) return c.toast('This file is not a valid Dayfolio version 1 backup.');
      if (!input.isConnected) return;
      c.modal('Restore this backup?', `<p><strong>${c.esc(file.name)}</strong> contains ${counts(data)}.</p>
        <p>Your current planner contains ${counts(c.workspace || c.state)}. Restoring will replace its tasks, recurring series, goals, projects, check-ins and preferences with the contents of this file.</p>
        <div class="form-actions"><button class="btn" type="button" id="folio-restore-cancel" autofocus>Cancel</button>
        <button class="btn btn-primary" type="button" id="folio-restore-confirm">Replace planner</button></div>`);
      document.getElementById('folio-restore-cancel').onclick = () => c.closeModal();
      document.getElementById('folio-restore-confirm').onclick = () => {
        if (c.replaceState(data) === false) return;
        c.closeModal();
        c.toast('Backup restored.');
      };
    };
  }

  globalThis.FolioData = {validate, counts, dataPanel, bind};
})();
