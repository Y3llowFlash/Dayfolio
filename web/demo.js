(() => {
  'use strict';
  const areas = ['Studio', 'Garden', 'Learning', 'Community', 'Personal'];
  function create(engine) {
    const today = engine.today();
    const after = days => engine.addDays(today, days);
    const projects = [
      {id:'press', title:'The pocket field guide', area:'Studio'},
      {id:'beds', title:'Courtyard planting', area:'Garden'},
      {id:'exchange', title:'Neighbourhood seed swap', area:'Community'}
    ];
    const goals = [
      {id:'proof', title:'Print a proof of the field guide', area:'Studio', projectId:'press', due:after(8)},
      {id:'sow', title:'Plant the first herb bed', area:'Garden', projectId:'beds', due:after(6)},
      {id:'swap', title:'Host a seed swap', area:'Community', projectId:'exchange', due:after(14)}
    ];
    function task(id, title, area, duration, details = {}) {
      return {id, title, area, duration, date:today, due:'', priority:'medium', mental:2, creative:2,
        anchor:'', assignee:'', goalId:'', projectId:'', done:false, ...details};
    }
    const tasks = [
      task('ink','Ink two field guide illustrations','Studio',45,{goalId:'proof',projectId:'press',priority:'high',anchor:'build',creative:3}),
      task('labels','Letter the herb markers','Garden',30,{goalId:'sow',projectId:'beds'}),
      task('invite','Draft the seed swap invitation','Community',40,{goalId:'swap',projectId:'exchange',creative:4,anchor:'reach'}),
      task('walk','Take the river path home','Personal',20,{priority:'low',mental:1,creative:1}),
      task('proofs','Choose paper for the proof','Studio',20,{goalId:'proof',projectId:'press',date:after(1)}),
      task('lesson','Practise a blind contour drawing','Learning',25,{date:after(2),creative:3})
    ];
    return {version:1, theme:'sepia', projects, goals, tasks,
      checkins:{[today]:{energy:3,mental:3,creative:3,available:150,recovery:30}},
      settings:{available:180,recovery:30,daysOff:[],offDates:[]}};
  }
  globalThis.DayfolioDemo = {areas, create};
  function banner() {
    if (document.getElementById('guest-banner')) return;
    const bar = document.createElement('aside');
    bar.id = 'guest-banner';
    bar.setAttribute('aria-label','Guest demo');
    const text = document.createElement('span');
    text.textContent = 'Guest demo · Fictional workspace. Changes reset on reload.';
    const link = document.createElement('a');
    link.href = '/app/';
    link.textContent = 'Open your workspace';
    bar.append(text,link);
    const mast = document.querySelector('.mast');
    if (mast) mast.before(bar);
    else document.body.prepend(bar);
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', banner, {once:true});
    else banner();
  }
})();
