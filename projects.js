(() => {
  'use strict';

  let selection=null;
  const list=state=>state.projects||[];
  const count=(n,w)=>n+' '+w+(n===1?'':'s');
  function workloadByProject(tasks){
    const totals=new Map();
    for(const task of tasks){
      if(task.done || !task.projectId)continue;
      const workload=totals.get(task.projectId) || {personal:0, delegated:0};
      if(String(task.assignee || '').trim())workload.delegated++;
      else workload.personal++;
      totals.set(task.projectId,workload);
    }
    return totals;
  }
  function workloadLabel(workload){
    if(!workload)return '';
    return [workload.personal && count(workload.personal,'open task')+' for you',
      workload.delegated && count(workload.delegated,'delegated task')].filter(Boolean).join(' · ');
  }
  function projectButton(c,p,totals){
    const label=workloadLabel(totals.get(p.id));
    return '<button class="project-link" data-project-open="'+c.esc(p.id)+'" aria-pressed="'+(selection?.project===p.id)+'">'+c.esc(p.title)+
      (label?'<small class="project-load">'+label+'</small>':'')+'</button>';
  }

  function contents(c,area,totals){
    const projects=list(c.state).filter(p=>p.area===area);
    const unfiled=[...c.state.tasks,...c.state.goals].filter(t=>t.area===area&&!t.projectId).length;
    return '<section class="project-area"><h2>'+c.esc(area)+'</h2>'+projects.map(p=>projectButton(c,p,totals)).join('')+
      '<button class="unfiled-link" data-project-area="'+c.esc(area)+'" aria-pressed="'+(selection?.area===area&&!selection.project)+'">Unfiled work'+(unfiled?' <span>'+unfiled+'</span>':'')+'</button></section>';
  }

  function screen(c){
    const projects=list(c.state);
    const totals=workloadByProject(c.state.tasks);
    const areas=[...new Set([...c.areas,...projects.map(p=>p.area),...c.state.tasks.map(t=>t.area),...c.state.goals.map(g=>g.area)])];
    let current=projects.find(p=>p.id===selection?.project);
    if(!selection || (selection.project&&!current) || (!selection.project&&!areas.includes(selection.area))){
      current=projects[0];
      const firstArea=areas.find(a=>[...c.state.tasks,...c.state.goals].some(t=>t.area===a))||areas[0];
      selection=current?{project:current.id,area:current.area}:{area:firstArea};
    }
    const area=current?.area||selection.area;
    const belongs=item=>current?item.projectId===current.id:item.area===area&&!item.projectId;
    const tasks=c.state.tasks.filter(belongs).sort((a,b)=>Number(a.done)-Number(b.done)||(a.date||'9999').localeCompare(b.date||'9999'));
    const goals=c.state.goals.filter(belongs);
    const taskRows=tasks.map((t,i)=>{
      const previous=tasks[i-1];
      const startGroup=!previous || previous.date!==t.date || previous.done!==t.done;
      const day=t.date ? c.formatDate(t.date,{weekday:'short',day:'numeric',month:'short'}) : 'Unscheduled';
      const heading=startGroup?'<h4 class="project-task-day">'+(t.done?'Completed · ':'')+c.esc(day)+'</h4>':'';
      const time=t.fixed?'<small class="project-appointment">Fixed'+(t.appointmentTime?' · '+c.esc(t.appointmentTime):'')+'</small>':'';
      const focus=t.done||t.assignee?'':'<button class="minor-link" data-focus-task="'+c.esc(t.id)+'" aria-label="Focus on '+c.esc(t.title)+'">Focus</button>';
      return heading+'<div class="project-task">'+c.taskRow(t)+time+focus+'</div>';
    }).join('');
    const goalRows=goals.map(g=>{
      const linked=c.state.tasks.filter(t=>t.goalId===g.id);
      return '<button class="project-goal" data-project-goal="'+c.esc(g.id)+'"><strong>'+c.esc(g.title)+'</strong><span>'+linked.filter(t=>t.done).length+' of '+linked.length+' complete'+(g.due?' · Due '+c.esc(c.formatDate(g.due,{day:'numeric',month:'short',year:'numeric'})):'')+'</span></button>';
    }).join('');
    return '<section class="project-screen"><div class="page-title"><h1>Projects</h1><button class="btn btn-primary" type="button" data-project-new>New project</button></div>'+
      '<div class="project-layout"><aside class="project-index" aria-label="Projects by area"><label class="field project-mobile-select">Choose a project or area<select data-project-select>'+
      areas.map(a=>'<optgroup label="'+c.esc(a)+'">'+projects.filter(p=>p.area===a).map(p=>'<option value="p:'+c.esc(p.id)+'" '+(p.id===current?.id?'selected':'')+'>'+[c.esc(p.title),workloadLabel(totals.get(p.id))].filter(Boolean).join(' · ')+'</option>').join('')+
        '<option value="a:'+c.esc(a)+'" '+(!current&&area===a?'selected':'')+'>Unfiled · '+c.esc(a)+'</option></optgroup>').join('')+'</select></label>'+
      '<div class="project-desktop-index">'+areas.map(a=>contents(c,a,totals)).join('')+'</div></aside>'+
      '<div class="project-page"><div class="subpage-heading"><div><span class="eyebrow">'+c.esc(area)+'</span><h2>'+c.esc(current?.title||'Unfiled work')+'</h2></div>'+
      (current?'<button type="button" class="btn btn-quiet" data-project-edit="'+c.esc(current.id)+'">Edit project</button>':'')+'</div>'+
      '<div class="collection-heading"><h3>Tasks</h3><button class="minor-link" data-project-add="task">Add task</button></div>'+
      c.rangeNote+(taskRows||'<p class="collection-empty">No tasks here yet. Add one or choose this project in an existing task.</p>')+
      '<div class="collection-heading"><h3>Goals</h3><button class="minor-link" data-project-add="goal">Add goal</button></div>'+
      (goalRows||'<p class="collection-empty">No linked goals yet.</p>')+'</div></div></section>';
  }
  function editor(c,id){
    const previous=list(c.state).find(p=>p.id===id);
    const area=previous?.area||selection?.area||c.areas[0];
    const linked=previous&&[...c.workspace.tasks,...(c.workspace.series||[]),...c.state.goals].some(t=>t.projectId===id);
    const areas=[...new Set([...c.areas,area])];
    c.modal(previous?'Edit project':'New project','<form id="project-editor"><div class="form-grid">'+
      '<label class="field full">Project name<input name="title" required maxlength="240" value="'+c.esc(previous?.title||'')+'"></label>'+
      '<label class="field full">Area<select name="area" '+(linked?'disabled':'')+'>'+areas.map(a=>'<option '+(a===area?'selected':'')+'>'+c.esc(a)+'</option>').join('')+'</select></label></div>'+
      (linked?'<p class="form-note">The project and its linked work share this area.</p>':'')+'<div class="form-actions">'+
      (previous?'<button class="btn btn-quiet" type="button" data-project-delete="'+c.esc(id)+'">Delete project</button>':'')+
      '<button class="btn" type="button" data-dismiss>Cancel</button><button class="btn btn-primary">Save project</button></div></form>');
    const f=document.getElementById('project-editor');
    f.onsubmit=e=>{
      e.preventDefault();
      const title=f.elements.title.value.trim();
      if(!title){f.elements.title.setCustomValidity('Enter a project name.');f.elements.title.reportValidity();f.elements.title.oninput=()=>f.elements.title.setCustomValidity('');return;}
      const nextArea=f.elements.area.value;
      const item=previous||{id:c.uid()};
      item.title=title;item.area=nextArea;
      if(!previous)(c.state.projects??=[]).push(item);
      selection={project:item.id,area:nextArea};
      c.save();c.closeModal();c.render();c.toast('Project saved.');
    };
    if(previous)f.querySelector('[data-project-delete]').onclick=()=>{
      const tasks=[...c.workspace.tasks,...(c.workspace.series||[])].filter(t=>t.projectId===id),goals=c.state.goals.filter(g=>g.projectId===id);
      c.modal('Delete this project?','<p><strong>'+c.esc(previous.title)+'</strong> will be removed. '+count(tasks.length,'task')+' and '+count(goals.length,'goal')+' will stay in '+c.esc(area)+' under Unfiled work.</p>'+
        '<div class="form-actions"><button type="button" class="btn" data-dismiss>Cancel</button><button id="delete-project-confirm" type="button" class="btn btn-primary">Delete project</button></div>');
      document.getElementById('delete-project-confirm').onclick=()=>{
        c.state.projects=c.state.projects.filter(p=>p.id!==id);
        for(const item of [...tasks,...goals])delete item.projectId;
        selection={area};c.save();c.closeModal();c.render();c.toast('Project deleted. Linked work kept.');
      };
    };
  }
  function bind(c){
    const root=document.querySelector('.project-screen');
    const choose=(project,area)=>{
      selection=project?{project,area:list(c.state).find(p=>p.id===project)?.area}:{area};c.render();
    };
    root.onchange=e=>{if(e.target.matches('[data-project-select]')){
      const choice=e.target.value;choose(choice.startsWith('p:')?choice.slice(2):null,choice.slice(2));
    }};
    root.onclick=e=>{
      const b=e.target.closest('button');if(!b)return;
      if(b.hasAttribute('data-project-new'))return editor(c);
      if(b.dataset.projectEdit)return editor(c,b.dataset.projectEdit);
      if(b.dataset.projectOpen)return choose(b.dataset.projectOpen);
      if(b.dataset.projectArea)return choose(null,b.dataset.projectArea);
      if(b.dataset.projectGoal)return c.openGoal(b.dataset.projectGoal);
      if(b.dataset.projectAdd){
        const preset={area:selection.area,projectId:selection.project||''};
        if(b.dataset.projectAdd==='task')c.openTask(undefined,preset);else c.openGoal(undefined,preset);
      }
    };
  }
  globalThis.FolioProjects={reset:()=>{selection=null;},screen,bind};
})();
