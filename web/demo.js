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
      {id:'swap', title:'Send the seed swap poster to print', area:'Community', projectId:'exchange', due:today}
    ];
    function task(id, title, area, duration, details = {}) {
      return {id, title, area, duration, date:today, due:'', priority:'medium', mental:2, creative:2,
        anchor:'', assignee:'', goalId:'', projectId:'', done:false, ...details};
    }
    const tasks = [
      task('labels','Letter the herb markers','Garden',20,{requiredEnergy:40,goalId:'sow',projectId:'beds'}),
      task('ink','Ink two field guide illustrations','Studio',45,{requiredEnergy:85,goalId:'proof',projectId:'press',priority:'high',anchor:'build',creative:4,
        lighter:{title:'Sketch one leaf outline',duration:8,requiredEnergy:15}}),
      task('invite','Approve the seed swap poster','Community',15,{requiredEnergy:40,goalId:'swap',projectId:'exchange',priority:'high',anchor:'show'}),
      task('walk','Take the river path home','Personal',15,{requiredEnergy:15,priority:'low',mental:1,creative:1}),
      task('reply','Thank the seed donors','Community',10,{requiredEnergy:15,anchor:'reach',projectId:'exchange'}),
      task('proofs','Choose paper for the proof','Studio',20,{requiredEnergy:25,goalId:'proof',projectId:'press'}),
      task('map','Lay out the courtyard map','Garden',35,{requiredEnergy:60,goalId:'sow',projectId:'beds',creative:3}),
      task('notes','Sort the specimen notes','Learning',20,{requiredEnergy:50}),
      task('print','Prepare the colour separations','Studio',50,{requiredEnergy:95,goalId:'proof',projectId:'press',mental:4,
        lighter:{title:'Label the colour layers',duration:10,requiredEnergy:20}}),
      task('scan','Scan the field drawings','Studio',35,{requiredEnergy:65,projectId:'press',goalId:'proof'}),
      task('register','Register the two-colour proof','Studio',55,{requiredEnergy:100,goalId:'proof',projectId:'press',mental:5,priority:'low'}),
      task('studio-visit','Meet the printmaker','Studio',30,{fixed:true,appointmentTime:'10:30',projectId:'press'}),
      task('walkthrough','Courtyard walkthrough','Garden',45,{fixed:true,appointmentTime:'14:00',date:after(1),projectId:'beds'}),
      task('lesson','Practise a blind contour drawing','Learning',25,{requiredEnergy:50,date:after(2),creative:3}),
      task('bedsheet','Measure the raised beds','Garden',60,{requiredEnergy:60,date:after(1),goalId:'sow',projectId:'beds'}),
      task('collate','Collate the first edition','Studio',60,{requiredEnergy:75,date:after(4),goalId:'proof',projectId:'press'})
    ];
    return {version:1, theme:'sepia', projects, goals, tasks,
      checkins:{[today]:{energyPercent:50,mental:5,creative:5,available:325,recovery:30},
        [after(4)]:{energyPercent:100,mental:5,creative:5}},
      settings:{available:240,recovery:30,futureEnergyPercent:70,daysOff:[],offDates:[after(3)]}};
  }
  globalThis.DayfolioDemo = {areas, create};
  function banner() {
    if (document.getElementById('guest-banner')) return;
    const bar = document.createElement('aside');
    bar.id = 'guest-banner';
    bar.setAttribute('aria-label','Guest demo');
    const text = document.createElement('span');
    text.textContent = 'Fictional workspace · resets on reload';
    const link = document.createElement('a');
    link.href = '/app/';
    link.textContent = document.documentElement.hasAttribute('data-design-preview') ? 'About this preview' : 'Open your workspace';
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
