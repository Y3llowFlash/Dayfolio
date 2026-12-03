(() => {
  'use strict';
  const areas = ['Mathgician', 'ITPEC', 'University', 'Content', 'Personal'];
  function create(engine) {
    const day=engine.today(), plus=n=>engine.addDays(day,n);
    const goals=[
      {id:'sample-g1',title:'Release the next playable chapter',area:'Mathgician',due:plus(21),sample:true},
      {id:'sample-g2',title:'Finish the FE revision series',area:'ITPEC',due:plus(30),sample:true},
      {id:'sample-g3',title:'Submit the project proposal',area:'University',due:plus(15),sample:true}
    ];
    const task=(id,title,area,min,extra)=>({id:'sample-t'+id,title,area,date:day,due:'',duration:min,priority:'medium',mental:2,creative:2,anchor:'',done:false,assignee:'',goalId:'',sample:true,...extra});
    const tasks=[
      task(1,'Prepare the next FE lesson','ITPEC',55,{due:day,priority:'high',mental:4,anchor:'show',goalId:'sample-g2'}),
      task(2,'Sketch the next Mathgician encounter','Mathgician',75,{due:plus(5),priority:'high',creative:5,mental:3,anchor:'build',goalId:'sample-g1'}),
      task(3,'Reply to my project supervisor','University',20,{due:plus(2),anchor:'reach',goalId:'sample-g3'}),
      task(4,'Outline a short teaching reel','Content',50,{creative:4}),
      task(5,'Plan meals for the weekend','Personal',25,{priority:'low',mental:1,creative:1}),
      task(6,'Playtest the new encounter','Mathgician',65,{date:plus(2),mental:4,goalId:'sample-g1'}),
      task(7,'Review the methods chapter','University',45,{date:plus(1),goalId:'sample-g3',due:plus(7)}),
      task(8,'Take a walk by the lake','Personal',30,{date:plus(1),mental:1,creative:1}),
      task(9,'Check the rough-cut captions','Content',20,{date:plus(2),assignee:'Editor'})
    ];
    const projects=[
      {id:'sample-p1',title:'The next playable chapter',area:'Mathgician',sample:true},
      {id:'sample-p2',title:'FE revision series',area:'ITPEC',sample:true},
      {id:'sample-p3',title:'Final-year project',area:'University',sample:true}
    ];
    for(const entry of [...tasks,...goals]){
      const project=projects.find(p=>p.area===entry.area);
      if(project)entry.projectId=project.id;
    }
    return {version:1,sample:true,theme:'sepia',tasks,goals,projects,checkins:{},settings:{available:240,recovery:30,daysOff:[0,6],areaDaysOff:{Personal:[]},offDates:[]}};
  }
  globalThis.DayfolioStandalone = {areas, create};
})();
