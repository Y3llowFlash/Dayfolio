(() => {
  'use strict';

  // Dates are local calendar labels. Count calendar days in UTC so a 23 or 25
  // hour day cannot change the weekday or phase of a fortnightly rule.
  const dayNumber = iso => Date.parse(iso + 'T00:00:00Z') / 86400000;
  function calendarDay(n) {
    if (n < -719162 || n > 2932896 || !Number.isInteger(n)) return null;
    return new Date(n * 86400000).toISOString().slice(0,10);
  }
  const weekday = n => ((n + 4) % 7 + 7) % 7;
  const frequencies = {daily:'Daily', weekdays:'Selected weekdays', weekly:'Weekly', biweekly:'Every 14 days'};

  function matches(series, date) {
    const {repeat, date:start} = series;
    if (date < start || (repeat.until && date > repeat.until)) return false;
    const n = dayNumber(date);
    switch (repeat.frequency) {
      case 'daily': return true;
      case 'weekdays': return repeat.weekdays.includes(weekday(n));
      case 'weekly': return (n - dayNumber(start)) % 7 === 0;
      case 'biweekly': return (n - dayNumber(start)) % 14 === 0;
      default: return false;
    }
  }

  function occurrence(series, original) {
    const {repeat, exceptions, sourceIds, ...task} = series;
    const edit = exceptions?.[original] || {};
    task.id = sourceIds?.[original] || 'repeat:' + series.id + ':' + original;
    task.seriesId = series.id;
    task.occurrenceDate = original;
    task.date = edit.date || original;
    if (task.due) task.due = calendarDay(dayNumber(original) + dayNumber(task.due) - dayNumber(series.date)) || '';
    for (const field of ['done','anchor','title','cycleId','proposedTarget']) {
      if (Object.hasOwn(edit, field)) task[field] = edit[field];
    }
    return task;
  }

  // One pass by original date, plus moves into the range from outside it.
  // A moved occurrence keeps its identity even when it lands on another repeat.
  function expand(state, from, to) {
    const out = [];
    for (const series of state.series || []) {
      const end = dayNumber(series.repeat.until && series.repeat.until < to ? series.repeat.until : to);
      const start = Math.max(dayNumber(from), dayNumber(series.date));
      function add(original) {
        const edit = series.exceptions?.[original];
        const target = edit?.date || original;
        if (!edit?.skipped && target >= from && target <= to) out.push(occurrence(series, original));
      }
      for (let i = start; i <= end; i++) {
        const date = calendarDay(i);
        if (matches(series,date)) add(date);
      }
      for (const [date,edit] of Object.entries(series.exceptions || {})) {
        if (edit.date && (date < from || date > to) && matches(series,date)) add(date);
      }
    }
    return out;
  }

  function project(state, from, to) {
    if (state.projectedRecurrences || !state.series?.length) return state;
    return {...state, projectedRecurrences:true, tasks:[...state.tasks,...expand(state,from,to)]};
  }

  function change(series, original, values) {
    if (!matches(series,original)) throw Error('Occurrence is outside the series.');
    const edit = {...series.exceptions?.[original]};
    for (const key of ['date','done','anchor','skipped']) {
      if (!Object.hasOwn(values,key)) continue;
      const initial = key === 'date' ? original : key === 'skipped' ? false : series[key];
      if (values[key] === initial) delete edit[key];
      else edit[key] = values[key];
    }
    if (edit.skipped) delete edit.done;
    if (Object.keys(edit).length) (series.exceptions ||= {})[original] = edit;
    else if (series.exceptions) {
      delete series.exceptions[original];
      if (!Object.keys(series.exceptions).length) delete series.exceptions;
    }
  }

  // Only changed dates, check marks and anchors persist. Generated rows must
  // never be sent to Firestore, stored in the browser or written into a backup.
  function compact(state) {
    if (!state.projectedRecurrences) return state;
    const {projectedRecurrences, ...result} = state;
    const definitions = new Map(state.series.map(s=>[s.id,s]));
    result.tasks = state.tasks.filter(task => {
      if (!task.occurrenceDate || !task.seriesId) return true;
      const series = definitions.get(task.seriesId);
      if (series) {
        const previous = occurrence(series,task.occurrenceDate);
        const changes = {};
        for (const key of ['date','done','anchor']) if (task[key] !== previous[key]) changes[key] = task[key];
        if (Object.keys(changes).length) change(series,task.occurrenceDate,changes);
      }
      return false;
    });
    return result;
  }

  const api = {frequencies,matches,occurrence,expand,project,compact,change};
  globalThis.FolioRecurrence = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
