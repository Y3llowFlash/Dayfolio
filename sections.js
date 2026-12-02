(() => {
  'use strict';
  const defaults = { area: '', status: 'open', owner: 'all', schedule: 'all' };
  const weekdays = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const anchors = {show: 'Show up', reach: 'Reach out', build: 'Build'};
  const parse = d => new Date(d + 'T12:00:00');
  const opt = (c, value, label, selected) => '<option value="'+c.esc(String(value))+'"'+(String(value)===String(selected)?' selected':'')+'>'+c.esc(label)+'</option>';
  const btn = (act,label,cls='btn',attrs='') => '<button type="button" class="'+cls+'" data-fs="'+act+'" '+attrs+'>'+label+'</button>';
  const ui = {...defaults};
  const attr = (c,id) => 'data-id="'+c.esc(String(id))+'"';
  const head = (title,action='') => '<div class="page-title fs-heading"><h1>'+title+'</h1>'+action+'</div>';
  const field = (label,control) => '<label class="field"><span>'+label+'</span>'+control+'</label>';
  const tag = (c,a) => '<span class="area-tag '+c.esc(c.areaClass(a))+'">'+c.esc(a)+'</span>';
  const shortDate = (c, date) => c.formatDate(date, {month: 'short', day: 'numeric'});
  const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');

  function deadline(c, due, completed) {
    if (!c.engine.isDate(due)) return '';
    const days = Math.round((parse(due) - parse(c.today())) / 86400000);
    const label = completed ? '' : days < 0 ? plural(-days, 'day') + ' overdue'
      : days === 0 ? 'due today' : plural(days, 'day') + ' left';
    return '<span class="' + (days < 0 && !completed ? 'fs-overdue' : '') + '">Due ' +
      c.esc(shortDate(c, due)) + (label ? ' · ' + label : '') + '</span>';
  }

  function areas(c) {
    const records = [...c.state.tasks,...c.state.goals,...(c.state.projects || [])];
    return [...new Set([...c.areas,...records.map(item=>item.area).filter(Boolean)])];
  }
  const runnable = t => !t.done && !String(t.assignee||'').trim();
  function focusButton(c,t) {
    return runnable(t)?'<button type="button" class="fs-focus text-button" data-focus-task="'+c.esc(t.id)+'" aria-label="'+c.esc('Focus on '+t.title)+'">Focus</button>':'';
  }
  function taskRow(c,t) {
    const meta = [
      t.date ? 'Planned ' + shortDate(c,t.date) : 'Unscheduled',
      t.duration ? t.duration+' min' : '',
      t.priority ? t.priority.charAt(0).toUpperCase()+t.priority.slice(1)+' priority' : '',
      t.assignee ? 'Assigned to '+t.assignee : ''
    ].filter(Boolean).map(x=>c.esc(x)).join(' · ');
    return `<div class="fs-row">
      <button type="button" data-fs="toggle" ${attr(c,t.id)} class="fs-check"
        aria-label="${c.esc((t.done?'Reopen ':'Complete ')+t.title)}" aria-pressed="${!!t.done}">${t.done?'✓':''}</button>
      <button type="button" data-fs="edit-task" ${attr(c,t.id)} class="fs-entry">
        <strong class="${t.done?'fs-done':''}">${c.esc(t.title)}</strong>
        <small>${meta}</small>${t.due?'<small>'+deadline(c,t.due,t.done)+'</small>':''}
      </button>${tag(c,t.area)}${focusButton(c,t)}
    </div>`;
  }

  function tasks(c) {
    const rows = c.state.tasks.filter(t => {
      if (ui.schedule==='unscheduled' && t.date) return false;
      if (ui.area && t.area !== ui.area) return false;
      if (ui.owner === 'delegated' && !t.assignee?.trim()) return false;
      if (ui.owner === 'mine' && t.assignee?.trim()) return false;
      return ui.status==='all' || Boolean(t.done)===(ui.status==='done');
    }).sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999'));
    function filter(label, key, options) {
      return field(label, '<select data-filter="'+key+'">'+options.map(([value,name])=>opt(c,value,name,ui[key])).join('')+'</select>');
    }
    return `<section class="fs">
      ${head('Tasks',btn('new-task','Add task','btn btn-primary'))}
      <div class="card"><div class="fs-tools">
        ${filter('Area','area',[['','All areas'],...areas(c).map(a=>[a,a])])}
        ${filter('Status','status',[['open','Open'],['done','Completed'],['all','All tasks']])}
        ${filter('Schedule','schedule',[['all','All dates'],['unscheduled','Unscheduled']])}
        ${filter('Assignment','owner',[['all','Everyone'],['mine','My tasks'],['delegated','Delegated']])}
      </div>${rows.map(t=>taskRow(c,t)).join('') || '<p class="fs-empty">No tasks match these filters.</p>'}</div>
    </section>`;
  }

  function goals(c) {
    const cards = c.state.goals.map(g => {
      const linked = c.state.tasks.filter(t=>t.goalId===g.id);
      const done = linked.filter(t=>t.done).length;
      return `<article class="fs-goal fs-goal-ledger">
        ${tag(c,g.area)}<h3>${c.esc(g.title)}</h3>
        <small>${deadline(c,g.due,linked.length>0 && done===linked.length) || 'No deadline'}</small>
        <progress value="${done}" max="${linked.length||1}" aria-label="Goal completion"></progress>
        <div class="fs-tools"><span>${done} of ${linked.length} tasks complete</span>
        ${btn('edit-goal','Edit goal','btn btn-quiet',attr(c,g.id))}</div>
        ${linked.length?'<details class="fs-goal-links"><summary>Linked tasks</summary>'+linked.map(t=>taskRow(c,t)).join('')+'</details>':''}
        ${btn('linked-task','Add linked task','text-button',attr(c,g.id))}
      </article>`;
    });
    return `<section class="fs">
      ${head('Goals',btn('new-goal','Add goal','btn btn-primary'))}
      <div class="fs-goals">${cards.join('') || '<div class="card fs-empty">Add a goal, then link tasks to track your progress.</div>'}</div>
    </section>`;
  }
  function settings(c) {
    const s=c.state.settings;
    return '<section class="fs">'+head('Preferences')+'<form id="fs-settings" class="card fs-settings"><h3>Daily capacity</h3><div class="form-grid">'+field('Available minutes',num('available',s.available,0,1440))+field('Recovery minutes',num('recovery',s.recovery,0,1440))+field('Assumed future energy (%)',num('futureEnergyPercent',s.futureEnergyPercent??70,0,100))+'<p class="fs-field-note">Used when planning ahead on days without an energy check-in.</p>'+'</div><h3>Recurring days off</h3><div class="fs-days">'+weekdays.map((w,i)=>'<label><input type="checkbox" name="daysOff" value="'+i+'" '+((s.daysOff||[]).includes(i)?'checked':'')+'> '+w+'</label>').join('')+'</div><h3>Specific days off</h3>'+field('Dates (one per line)','<textarea name="offDates" rows="3" placeholder="YYYY-MM-DD">'+c.esc((s.offDates||[]).join('\n'))+'</textarea>')+'<div class="form-actions"><button class="btn btn-primary">Save preferences</button></div></form></section>';
  }
  function num(name,value,min,max) {return '<input type="number" required name="'+name+'" min="'+min+'" max="'+max+'" value="'+Number(value)+'">';}
  function editor(c,id,isGoal,preset={}) {
    const collection = isGoal ? c.state.goals : c.state.tasks;
    const old = collection.find(record=>record.id===id);
    const projects = c.state.projects || [];
    const suggestedProject = projects.find(p=>p.id===preset.projectId);
    const suggestedGoal = c.state.goals.find(g=>g.id===preset.goalId);
    const item = old || {
      area:preset.area || suggestedProject?.area || suggestedGoal?.area || c.areas[0],
      projectId:preset.projectId || '', goalId:preset.goalId || '', anchor:preset.anchor || '',
      date:c.date, due:isGoal?c.date:'', duration:30, priority:'medium', mental:3, creative:3
    };
    const kind = isGoal ? 'goal' : 'task';
    function input(key,type,extra='') {
      const range=type==='date'?'min="0001-01-01" max="9999-12-31"':'';
      return '<input name="'+key+'" type="'+type+'" '+range+' '+extra+' value="'+c.esc(String(item[key]??''))+'">';
    }
    function select(key,pairs) {
      return '<select name="'+key+'">'+pairs.map(([v,l])=>opt(c,v,l,item[key]||'')).join('')+'</select>';
    }
    function projectOptions(area,selected) {
      return opt(c,'','No project',selected)+projects.filter(p=>p.area===area).map(p=>opt(c,p.id,p.title,selected)).join('');
    }
    const projectField=field('Project','<select name="projectId">'+projectOptions(item.area,item.projectId)+'</select>');
    const title=field('Title',input('title','text','required maxlength="240"'));
    const area=field('Area',select('area',areas(c).map(a=>[a,a])));
    const due=field('Due date',input('due','date',isGoal?'required':''));
    const goalFields='<div class="form-grid">'+area+due+projectField+'</div>';
    const taskFields='<div class="form-grid fs-capture">'+
      field('Scheduled date',input('date','date'))+
      field('Duration (minutes)',num('duration',item.duration??30,1,1440))+
      field('Required energy (%)',input('requiredEnergy','number','min="0" max="100" placeholder="No minimum"'))+
      '</div><details class="fs-form-group fs-options" '+(old?'open':'')+'><summary>Task options</summary><div class="form-grid">'+area+due+
      field('Priority',select('priority',[['low','Low'],['medium','Medium'],['high','High']]))+
      '<label class="fs-completed"><input name="done" type="checkbox" '+(item.done?'checked':'')+'> Completed</label></div>'+
      '<details class="fs-form-group" '+(item.fixed?'open':'')+'><summary>Appointment</summary><div class="form-grid">'+
      '<label class="fs-completed"><input type="checkbox" name="fixed" '+(item.fixed?'checked':'')+'> Fixed appointment</label>'+
      field('Start time (optional)',input('appointmentTime','time'))+'</div><p class="fs-field-note">A fixed appointment stays on its scheduled date and reserves its duration.</p></details>'+
      '<details class="fs-form-group" '+(item.lighter?'open':'')+'><summary>Lighter version</summary><div class="form-grid">'+
      field('Small action','<input name="lighterTitle" maxlength="240" value="'+c.esc(item.lighter?.title??'')+'">')+
      field('Minutes','<input name="lighterDuration" type="number" min="1" max="1440" value="'+(item.lighter?.duration??'')+'">')+
      field('Required energy (%)','<input name="lighterEnergy" type="number" min="0" max="100" value="'+(item.lighter?.requiredEnergy??'')+'">')+
      '</div><p class="fs-field-note">An approved small action is a separate task. Completing it leaves the original open.</p></details>'+
      '<details class="fs-form-group"><summary>Energy demands</summary><div class="form-grid">'+
      field('Mental demand (1–5)',num('mental',item.mental??3,1,5))+
      field('Creative demand (1–5)',num('creative',item.creative??3,1,5))+'</div></details>'+
      '<details class="fs-form-group"><summary>Project, goal &amp; assignment</summary><div class="form-grid">'+projectField+
      field('Linked goal',select('goalId',[['','No goal'],...c.state.goals.map(g=>[g.id,g.title])]))+
      field('Anchor',select('anchor',[['','No anchor'],...Object.entries(anchors)]))+
      field('Assign to',input('assignee','text','maxlength="120"'))+'</div></details></details>';
    const focus = old && !isGoal && runnable(old)
      ? '<button class="text-button fs-save-focus" type="submit" name="next" value="focus">Save &amp; focus</button>' : '';
    c.modal((old?'Edit ':'Add ')+kind,'<form id="fs-editor">'+title+(isGoal?goalFields:taskFields)+
      '<div class="form-actions">'+(old?btn('remove','Delete','btn btn-quiet'):'')+btn('cancel','Cancel')+
      '<button class="btn btn-primary" type="submit">Save '+kind+'</button>'+focus+'</div></form>');
    const f=document.getElementById('fs-editor');
    function syncTaskFields() {
      if (isGoal) return;
      const fields = f.elements;
      fields.date.required = fields.fixed.checked;
      fields.appointmentTime.disabled = !fields.fixed.checked;
      const hasLighter = Boolean(fields.lighterTitle.value.trim() || fields.lighterDuration.value || fields.lighterEnergy.value);
      for (const name of ['lighterTitle','lighterDuration','lighterEnergy']) fields[name].required = hasLighter;
    }
    syncTaskFields();
    f.addEventListener('invalid', e => { for(let el=e.target.parentElement;el!==f;el=el.parentElement) if(el.tagName==='DETAILS')el.open=true; },true);
    f.elements.area.onchange=()=>{
      f.elements.projectId.innerHTML=projectOptions(f.elements.area.value,f.elements.projectId.value);
    };
    f.oninput=()=>{
      syncTaskFields();
      if(!isGoal)f.elements.lighterTitle.setCustomValidity('');
      f.elements.title.setCustomValidity('');
      if(f.querySelector('.fs-save-focus'))f.querySelector('.fs-save-focus').disabled=f.elements.done.checked||Boolean(f.elements.assignee.value.trim());
    };
    f.querySelector('[data-fs="cancel"]').onclick=()=>c.closeModal();
    if(old)f.querySelector('[data-fs="remove"]').onclick=()=>{
      if(!window.confirm('Delete this '+kind+'?'+(isGoal?' Linked tasks will stay in your list.':'')))return;
      collection.splice(collection.indexOf(old),1);
      if(isGoal)c.state.tasks.forEach(t=>{if(t.goalId===id)t.goalId='';});
      finish(c,isGoal?'Goal deleted':'Task deleted');
    };
    f.onsubmit=e=>{
      e.preventDefault();
      const data=Object.fromEntries(new FormData(f));
      data.title=data.title.trim();
      if(!data.title){
        f.elements.title.setCustomValidity('Enter a title.');f.elements.title.reportValidity();return;
      }
      if(!projects.some(p=>p.id===data.projectId && p.area===data.area))data.projectId='';
      if(!isGoal){
        for(const k of ['duration','mental','creative'])data[k]=Number(data[k]);
        data.fixed=f.elements.fixed.checked;
        if(data.requiredEnergy === '') delete data.requiredEnergy;
        else data.requiredEnergy=Number(data.requiredEnergy);
        if(!data.fixed || !data.appointmentTime) delete data.appointmentTime;
        if(data.lighterTitle.trim()) data.lighter={...item.lighter,title:data.lighterTitle.trim(),duration:Number(data.lighterDuration),requiredEnergy:Number(data.lighterEnergy)};
        else if(f.elements.lighterTitle.required){
          f.elements.lighterTitle.setCustomValidity('Enter a title for the small action.');f.elements.lighterTitle.reportValidity();return;
        }
        for(const key of ['lighterTitle','lighterDuration','lighterEnergy']) delete data[key];
        data.done=f.elements.done.checked;data.assignee=data.assignee.trim();
        if(!c.state.goals.some(g=>g.id===data.goalId))data.goalId='';
      }
      const record=old || {id:c.uid()};
      if(!isGoal) for(const key of ['requiredEnergy','appointmentTime','lighter']) {
        if(!Object.hasOwn(data,key)) delete record[key];
      }
      Object.assign(record,data);
      if(!old)collection.push(record);
      const focusAfter=e.submitter?.value==='focus' && !isGoal && runnable(record);
      const saved=c.save();
      c.closeModal();c.render();
      if(saved!==false){c.toast(isGoal?'Goal saved':'Task saved');if(focusAfter)c.openFocus(record.id);}
    };
  }
  function finish(c,msg){c.save();c.closeModal();c.render();c.toast(msg);}
  function bind(c) {
    const el=document.querySelector('section.fs');if(!el)return;
    el.onclick=e=>{
      const b=e.target.closest('[data-fs]');if(!b)return;
      const a=b.dataset.fs,id=b.dataset.id;
      if(a==='edit-goal'||a==='new-goal'||a==='edit-task'||a==='new-task')return editor(c,id,a.endsWith('goal'));
      if(a==='linked-task'){
        const g=c.state.goals.find(goal=>goal.id===id);
        if(g)return editor(c,undefined,false,{goalId:g.id,area:g.area,projectId:g.projectId});
      }
      if(a==='toggle'){const t=c.state.tasks.find(x=>x.id===id);if(t){t.done=!t.done;c.save();}return c.render();}
    };
    el.onchange=e=>{const k=e.target.dataset.filter;if(k){ui[k]=e.target.value;c.render();}};
    const f=el.querySelector('#fs-settings');
    if(f)f.onsubmit=e=>{
      e.preventDefault();const data=new FormData(f),dates=data.get('offDates').split(/[\s,]+/).filter(Boolean);
      if(dates.some(d=>!c.engine.isDate(d))){f.elements.offDates.setCustomValidity('Enter each date as YYYY-MM-DD.');f.elements.offDates.reportValidity();f.elements.offDates.oninput=()=>f.elements.offDates.setCustomValidity('');return;}
      Object.assign(c.state.settings,{daysOff:data.getAll('daysOff').map(Number),offDates:[...new Set(dates)].sort(),available:Number(data.get('available')),recovery:Number(data.get('recovery')),futureEnergyPercent:Number(data.get('futureEnergyPercent'))});c.save();c.render();c.toast('Preferences saved');
    };
  }
  globalThis.FolioSections={reset:()=>Object.assign(ui,defaults),tasks,goals,settings,bind,taskForm:(c,id,preset)=>editor(c,id,false,preset),goalForm:(c,id,preset)=>editor(c,id,true,preset)};
})();
