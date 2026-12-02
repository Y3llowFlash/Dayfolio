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

  function validate(data) {
    if (!record(data) || !safeTree(data) || data.version !== 1 || !sample(data) ||
        !optional(data.theme, v => v === 'dark' || v === 'sepia') ||
        !record(data.settings) || !record(data.checkins)) return false;
    const s = data.settings;
    if (!optional(s.futureEnergyPercent, percent) || !minutes(s.available) || !minutes(s.recovery) ||
        !Array.isArray(s.daysOff) || !s.daysOff.every(v => integer(v, 0, 6)) ||
        !Array.isArray(s.offDates) || !s.offDates.every(date) ||
        !Object.entries(data.checkins).every(([key, value]) => date(key) && checkin(value))) return false;
    const projects = data.projects === undefined ? [] : data.projects;
    if (!uniqueItems(projects, namedItem)) return false;
    const projectAreas = new Map(projects.map(p => [p.id, p.area]));
    const baseItem = item => namedItem(item) && optionalDate(item.due) &&
      optional(item.projectId, id => id === '' || projectAreas.get(id) === item.area);
    if (!uniqueItems(data.goals, baseItem)) return false;
    const goalIds = new Set(data.goals.map(g => g.id));
    return uniqueItems(data.tasks, t => baseItem(t) && optionalDate(t.date) &&
      optional(t.requiredEnergy, percent) && optional(t.fixed, flag => typeof flag === 'boolean') &&
      (!t.fixed || date(t.date)) && optional(t.appointmentTime, time => t.fixed === true && typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time)) &&
      optional(t.lighter, l => record(l) && named(l.title, 240) && integer(l.duration, 1, 1440) && percent(l.requiredEnergy)) &&
      optional(t.lighterFor, id => named(id, 256)) && optional(t.lighterDate, date) &&
      integer(t.duration, 1, 1440) && level(t.mental) && level(t.creative) &&
      ['high', 'medium', 'low'].includes(t.priority) && typeof t.done === 'boolean' &&
      optional(t.assignee, v => text(v, 120)) && optional(t.anchor, v => ['', 'show', 'reach', 'build'].includes(v)) &&
      optional(t.goalId, v => v === '' || goalIds.has(v)));
  }

  function dataPanel() {
    return `<section class="fs" aria-labelledby="backup-heading"><div class="fs-heading"><h2 id="backup-heading">Local backup</h2></div>
      <div class="card fs-settings"><p>Your planner is saved in this browser on this device. Download a backup to keep a separate copy or move your planner to another browser.</p>
      <div class="fs-actions"><button type="button" class="btn" id="folio-export">Download backup</button>
      <button type="button" class="btn" id="folio-import">Restore backup</button></div>
      <input type="file" id="folio-backup-file" accept=".json,application/json" hidden></div></section>`;
  }

  function exportFile(c) {
    const file = new Blob([JSON.stringify(c.state)], {type: 'application/json'});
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
      count(Object.keys(data.checkins).length, 'check-in')].join(', ');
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
        <p>Your current planner contains ${counts(c.state)}. Restoring will replace its tasks, goals, projects, check-ins and preferences with the contents of this file.</p>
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

  globalThis.FolioData = {validate, dataPanel, bind};
})();
