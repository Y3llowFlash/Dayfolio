(function () {
  "use strict";

  const minDate = "0001-01-01";
  const maxDate = "9999-12-31";
  const horizon = 28;
  const ranks = { high: 3, medium: 2, low: 1 };

  function iso(day) {
    return [String(day.getFullYear()).padStart(4, "0"), String(day.getMonth() + 1).padStart(2, "0"), String(day.getDate()).padStart(2, "0")].join("-");
  }

  function today() {
    return iso(new Date());
  }

  function localDay(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const day = new Date(value + "T12:00:00");
    return value >= minDate && value <= maxDate && iso(day) === value ? day : null;
  }

  function addDays(date, n) {
    const day = localDay(date);
    if (!day || !Number.isInteger(n)) throw new RangeError("Expected a calendar date and a whole number of days.");
    day.setDate(day.getDate() + n);
    const year = day.getFullYear();
    return year >= 1 && year <= 9999 ? iso(day) : null;
  }

  function level(value) {
    return Math.min(5, Math.max(1, Number(value) || 1));
  }

  function weekdaysOff(settings, area) {
    const overrides = settings.areaDaysOff || {};
    if (area && Object.hasOwn(overrides, area) && Array.isArray(overrides[area])) return overrides[area];
    return area === "Personal" ? [] : settings.daysOff || [];
  }

  const recurrence = () => globalThis.FolioRecurrence || require("./recurrence.js");

  function projectDay(state, date) {
    if (state.projectedRecurrences || !state.series?.length) return state;
    return recurrence().project(state, date, date);
  }

  function projectPlanningWindow(state, date, actualDay) {
    if (state.projectedRecurrences || !state.series?.length) return state;
    const from = date < actualDay ? actualDay : date;
    const projected = recurrence().project(state, from, addDays(from, horizon) || maxDate);
    // A review of a past day needs its entries and the next 28 candidate
    // days only, even when the selected date is years in the past.
    if (date < actualDay) {
      projected.tasks.push(...recurrence().expand(state, date, date));
    }
    return projected;
  }

  // Area rules gate access to a single daily time budget. A specific date
  // off always closes the entire day, including areas with no weekly days off.
  function capacity(state, date, area) {
    const day = localDay(date);
    if (!day) throw new RangeError("Expected a calendar date.");
    const settings = state.settings || {};
    const entry = state.checkins?.[date] || {};
    const available = Math.max(0, entry.available ?? settings.available ?? 240);
    const recovery = Math.max(0, entry.recovery ?? settings.recovery ?? 30);
    const weekday = day.getDay();
    const closed = (settings.offDates || []).includes(date);
    let off = closed || weekdaysOff(settings, area).includes(weekday);
    if (area === undefined && off && !closed) {
      // The calendar shows the shared budget when an allowed area uses it.
      const tasks = projectDay(state, date).tasks || [];
      off = !tasks.some(t => t.date === date && !t.skipped && !t.assignee?.trim() &&
        !weekdaysOff(settings, t.area).includes(weekday));
    }
    const minutes = off ? 0 : Math.max(0, available - recovery);
    return { minutes, mental: level(entry.mental ?? 5), creative: level(entry.creative ?? 5), off, recovery, available };
  }

  function personal(task) {
    return !task.done && !task.skipped && !String(task.assignee || "").trim();
  }

  function dayStatus(state, date, tasks) {
    const dayTasks = tasks ?? projectDay(state, date).tasks.filter(t => t.date === date);
    const cap = capacity(state, date, "");
    const blocked = [];
    let allowed = false;
    for (const task of dayTasks) {
      if (task.skipped || task.assignee?.trim()) continue;
      if (!capacity(state, date, task.area).off) allowed = true;
      else if (!task.done) blocked.push(task.id);
    }
    const partial = (cap.off && allowed) || (!cap.off && blocked.length > 0);
    if (allowed && cap.off) {
      cap.off = false;
      cap.minutes = Math.max(0, cap.available - cap.recovery);
    }
    return {...cap, blocked, partial};
  }

  function workload(state, date) {
    const load = { minutes: 0, count: 0, mental: 0, creative: 0 };
    for (const task of projectDay(state, date).tasks) {
      if (!personal(task) || task.date !== date) continue;
      load.minutes += task.duration;
      load.count++;
      load.mental = Math.max(load.mental, task.mental);
      load.creative = Math.max(load.creative, task.creative);
    }
    return load;
  }

  function schedulingWindow(task, goals) {
    const taskDue = localDay(task.due) ? task.due : "";
    const goal = goals.get(task.goalId);
    const goalDue = goal && localDay(goal.due) ? goal.due : "";
    const goalFirst = goalDue && (!taskDue || goalDue < taskDue);
    const due = goalFirst ? goalDue : taskDue;
    const bound = goalFirst ? "goal target date (" + goalDue + ")" : "deadline";
    return { task, due, bound };
  }

  function prefers(a, b) {
    return ranks[b.task.priority] - ranks[a.task.priority] ||
      (a.due || "9999-12-31").localeCompare(b.due || "9999-12-31") ||
      Number(Boolean(b.task.anchor)) - Number(Boolean(a.task.anchor));
  }

  function energyPercent(state, date) {
    const entry = state.checkins?.[date] || {};
    return entry.energyPercent ?? (entry.energy == null ? state.settings?.futureEnergyPercent ?? 70 : (level(entry.energy) - 1) * 25);
  }

  function requiredEnergy(task) {
    return Number.isInteger(task.requiredEnergy) ? task.requiredEnergy : null;
  }

  function preview(state, date, percent = energyPercent(state, date)) {
    if (!Number.isInteger(percent) || percent < 0 || percent > 100) throw new RangeError("Invalid energy percentage.");
    const actualDay = today();
    state = projectPlanningWindow(state, date, actualDay);
    const cap = capacity(state, date);
    const result = {date, energyPercent:percent, capacity:cap, recommended:[], fixed:[], urgent:[], eligibleUrgent:[], lighter:[], manual:[], moves:[], warnings:[]};
    const goals = new Map((state.goals || []).map(g => [g.id, g]));
    const tasks = state.tasks.filter(t => personal(t) && t.date === date).map(t => schedulingWindow(t, goals)).sort(prefers);
    const flexible = [], excluded = [];
    let used = tasks.reduce((total,{task})=>total+(task.fixed?task.duration:0),0);
    for (const item of tasks) {
      const {task, due, bound} = item;
      if (due && due < actualDay) result.warnings.push(task.title + " is overdue against its " + bound + ".");
      if (due && capacity(state, due, task.area).off) result.warnings.push(task.title + " has a " + bound + " on a day off.");
      if (!task.fixed && (!due || due > date)) { flexible.push(item); continue; }
      (task.fixed ? result.fixed : result.urgent).push(task.id);
      if (!task.fixed) used += task.duration;
      const threshold = requiredEnergy(task);
      if (capacity(state, date, task.area).off || used > cap.minutes || threshold > percent || (!task.fixed && percent === 0 && threshold === null) ||
          task.mental > cap.mental || task.creative > cap.creative) {
        result.warnings.push(task.title + " needs a manual decision to protect its " + (task.fixed ? "fixed appointment" : bound) + ".");
      } else if (!task.fixed && date >= actualDay) result.eligibleUrgent.push(task.id);
    }
    const future = new Map();
    function dayLoad(day) {
      if (!future.has(day)) future.set(day, {used:0, series:new Set(), energy:energyPercent(state, day)});
      return future.get(day);
    }
    const acceptedLights = new Set();
    for (const task of state.tasks) {
      if (task.lighterDate === date) acceptedLights.add(task.lighterFor);
      if (!task.date || task.skipped) continue;
      const entry = dayLoad(task.date);
      if (personal(task)) entry.used += task.duration;
      if (task.seriesId) entry.series.add(task.seriesId);
    }
    function destination(item) {
      const {task, due} = item;
      let day = date < actualDay ? actualDay : addDays(date, 1);
      for (let i = 0; i < horizon && day && (!due || day <= due);) {
        let best = null, score = Infinity;
        for (let j = 0; j < 7 && day && (!due || day <= due); j++, i++, day = addDays(day, 1)) {
          const next = dayLoad(day);
          const limit = capacity(state, day, task.area);
          if (limit.off || next.series.has(task.seriesId) || next.used + task.duration > limit.minutes || task.mental > limit.mental ||
              task.creative > limit.creative || requiredEnergy(task) > next.energy || (!next.energy && requiredEnergy(task) === null)) continue;
          const ratio = (next.used + task.duration) / limit.minutes;
          if (ratio < score) { best = day; score = ratio; }
        }
        if (best) {
          future.get(best).used += task.duration;
          if (task.seriesId) future.get(best).series.add(task.seriesId);
          return best;
        }
      }
      return null;
    }
    for (const item of flexible) {
      const {task, due, bound} = item;
      const requirement = requiredEnergy(task);
      let reason = "";
      if (date < actualDay) reason = "Unfinished work from an earlier day.";
      else if (capacity(state, date, task.area).off) reason = "This is a day off for " + task.area + ".";
      else if (!percent && requirement === null) {
        reason = "Energy requirement unspecified on a rest day.";
        result.manual.push({id:task.id, reason});
        excluded.push(task);
        continue;
      } else if (requirement > percent) reason = "Requires " + requirement + "% energy.";
      else if (task.mental > cap.mental || task.creative > cap.creative) reason = "Exceeds mental or creative capacity.";
      else if (used + task.duration > cap.minutes) reason = "Exceeds available work time.";
      if (!reason) {
        result.recommended.push(task.id);
        used += task.duration;
        continue;
      }
      excluded.push(task);
      const to = destination(item);
      if (to) result.moves.push({id:task.id, from:date, to, reason});
      else {
        const message = task.title + " has no fitting day within the next 28 days" + (due ? " on or before its " + bound : "") + ".";
        result.manual.push({id:task.id, reason:reason + " " + message});
        result.warnings.push(message);
      }
    }
    if (!cap.off && date >= actualDay) for (const task of excluded) {
      const light = task.lighter;
      if (!light || capacity(state, date, task.area).off || acceptedLights.has(task.id) || light.requiredEnergy > percent || light.duration + used > cap.minutes) continue;
      result.lighter.push({id:task.id,title:light.title,duration:light.duration,requiredEnergy:light.requiredEnergy});
      used += light.duration;
    }
    return result;
  }

  function propose(state, date) {
    const {moves, warnings} = preview(state, date);
    return {moves, warnings};
  }

  function confirmPreview(state, proposal, selectedIds = [], lightIds = []) {
    const fresh = preview(state, proposal.date, proposal.energyPercent);
    if (JSON.stringify(proposal) !== JSON.stringify(fresh)) throw Error("The schedule changed. Review a fresh preview.");
    const moves = new Map(fresh.moves.map(m => [m.id,m]));
    const lights = new Map(fresh.lighter.map(l => [l.id,l]));
    for (const [selection, available] of [[selectedIds,moves],[lightIds,lights]]) {
      if (new Set(selection).size !== selection.length || selection.some(id => !available.has(id))) throw Error("Invalid or stale selection.");
    }
    const projected = projectDay(state, proposal.date);
    const next = structuredClone(projected);
    const day = next.checkins[proposal.date] ||= {};
    day.energyPercent = proposal.energyPercent;
    const tasks = new Map(next.tasks.map(t => [t.id,t]));
    for (const id of selectedIds) tasks.get(id).date = moves.get(id).to;
    for (const id of lightIds) {
      const parent = tasks.get(id), light = lights.get(id);
      next.tasks.push({id:globalThis.crypto.randomUUID(), date:proposal.date, title:light.title, duration:light.duration,
        requiredEnergy:light.requiredEnergy, area:parent.area, projectId:parent.projectId || "", mental:1, creative:1,
        priority:parent.priority, anchor:"", goalId:"", assignee:"", due:"", done:false, lighterFor:id, lighterDate:proposal.date});
    }
    return projected === state ? next : recurrence().compact(next);
  }

  function applyProposal(state, date, selectedMoves) {
    const valid = new Map(propose(state, date).moves.map(m => [m.id, m]));
    const projected = projectDay(state, date);
    const applied = [], skipped = [];
    for (const choice of selectedMoves || []) {
      const m = valid.get(choice?.id);
      if (!m || m.from !== choice.from || m.to !== choice.to) {
        skipped.push(choice?.id);
        continue;
      }
      projected.tasks.find(t => t.id === m.id).date = m.to;
      valid.delete(m.id);
      applied.push(m.id);
    }
    if (applied.length && projected !== state) Object.assign(state, recurrence().compact(projected));
    return { applied, skipped };
  }

  const api = { minDate, maxDate, isDate: value => Boolean(localDay(value)), today, addDays, capacity, dayStatus, workload, energyPercent, requiredEnergy, preview, confirmPreview, propose, applyProposal };
  globalThis.FolioEngine = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
