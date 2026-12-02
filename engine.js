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

  function capacity(state, date) {
    const day = localDay(date);
    if (!day) throw new RangeError("Expected a calendar date.");
    const settings = state.settings || {};
    const entry = state.checkins?.[date] || {};
    const available = Math.max(0, entry.available ?? settings.available ?? 240);
    const recovery = Math.max(0, entry.recovery ?? settings.recovery ?? 30);
    const off = (settings.daysOff || []).includes(day.getDay()) || (settings.offDates || []).includes(date);
    const energy = level(entry.energy ?? 5);
    const minutes = off ? 0 : Math.floor(Math.max(0, available - recovery) * (5 + energy) / 10);
    return { minutes, mental: level(entry.mental ?? 5), creative: level(entry.creative ?? 5), off, recovery, available };
  }

  function personal(task) {
    return !task.done && !String(task.assignee || "").trim();
  }

  function workload(state, date) {
    const load = { minutes: 0, count: 0, mental: 0, creative: 0 };
    for (const task of state.tasks) {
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

  function propose(state, date) {
    const cap = capacity(state, date);
    const moves = [], warnings = [];
    const actualDay = today();
    const goals = new Map((state.goals || []).map(goal => [goal.id, goal]));
    const tasks = state.tasks.filter(t => t.date === date && personal(t)).map(t => schedulingWindow(t, goals));
    const protectedTasks = tasks.filter(t => t.due && t.due <= date);
    const otherTasks = tasks.filter(t => !t.due || t.due > date).sort(prefers);
    let used = 0;
    for (const { task, due, bound } of tasks) {
      if (due && due < actualDay) warnings.push(task.title + " is overdue against its " + bound + ".");
      if (due && capacity(state, due).off) warnings.push(task.title + " has a " + bound + " on a day off.");
    }
    for (const { task: t, due, bound } of protectedTasks) {
      used += t.duration;
      if (due < date && due >= actualDay) warnings.push(t.title + " is scheduled after its " + bound + ".");
      if (cap.off || used > cap.minutes || t.mental > cap.mental || t.creative > cap.creative)
        warnings.push(t.title + " needs a manual decision to protect its " + bound + ".");
    }
    const future = new Map();
    for (const { task: t, due, bound } of otherTasks) {
      const demanding = t.mental > cap.mental || t.creative > cap.creative;
      if (date >= actualDay && !cap.off && !demanding && used + t.duration <= cap.minutes) {
        used += t.duration;
        continue;
      }
      const first = date < actualDay ? actualDay : addDays(date, 1);
      let target = first;
      let fit = false;
      for (let i = 0; target && i < horizon && (!due || target <= due); i++, target = addDays(target, 1)) {
        if (!future.has(target)) future.set(target, { cap: capacity(state, target), load: workload(state, target) });
        const next = future.get(target);
        if (!next.cap.off && next.load.minutes + t.duration <= next.cap.minutes &&
            Math.max(next.load.mental, t.mental) <= next.cap.mental &&
            Math.max(next.load.creative, t.creative) <= next.cap.creative) {
          next.load.minutes += t.duration;
          fit = true;
          break;
        }
      }
      if (fit) {
        const reason = date < actualDay ? "Unfinished work from an earlier day." : cap.off ? "This is a day off." :
          demanding ? "The task exceeds this day’s mental or creative capacity." : "The task exceeds the available work time.";
        moves.push({ id: t.id, from: date, to: target, reason });
      } else {
        used += t.duration;
        warnings.push(t.title + " has no fitting day within the next 28 days" + (due ? " on or before its " + bound : "") + ".");
      }
    }
    return { moves, warnings };
  }

  function applyProposal(state, date, selectedMoves) {
    const valid = new Map(propose(state, date).moves.map(m => [m.id, m]));
    const applied = [], skipped = [];
    for (const choice of selectedMoves || []) {
      const m = valid.get(choice?.id);
      if (!m || m.from !== choice.from || m.to !== choice.to) {
        skipped.push(choice?.id);
        continue;
      }
      state.tasks.find(t => t.id === m.id).date = m.to;
      valid.delete(m.id);
      applied.push(m.id);
    }
    return { applied, skipped };
  }

  const api = { minDate, maxDate, isDate: value => Boolean(localDay(value)), today, addDays, capacity, workload, propose, applyProposal };
  globalThis.FolioEngine = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
