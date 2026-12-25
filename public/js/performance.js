/* Private management performance dashboard. Activity counts are evidence, never automatic ratings. */
import { S,VIEWS,FORM,api,hashQuery,go,reload,toast } from './core.js';
import { esc,ROLE,ACTION,fmtDayTime } from './format.js';

const monthNow=()=>new Date().toISOString().slice(0,7);
const query=()=>new URLSearchParams(hashQuery());
const total=o=>Object.values(o).reduce((a,b)=>a+b,0);
const action=(e,key)=>e.actions[key]||0;
const label=k=>ACTION[k]||k.replace(/_/g,' ');
const ratingFields=[['delivery','Delivery / agreed output',30],['quality','Quality / accuracy',30],['timeliness','Timeliness / deadlines',25],['role_objective','Role-specific objective',15]];
const status=r=>r?'<strong>'+r.score+'/100</strong>':'<span class="muted">Not reviewed</span>';
const hash=(month,id='',offset=0,dep='')=>'#/performance'+(id?'/'+id:'')+'?month='+encodeURIComponent(month)+(offset?'&offset='+offset:'')+(dep?'&department='+encodeURIComponent(dep):'');
const roleHint=p=>{
  const m=(p.modules||'').split(',');
  const hints=[];
  if(m.includes('tasks')) hints.push('verified deliverables and rework');
  if(m.includes('levels')) hints.push('milestones achieved against agreed site dates');
  if(m.includes('accounting')) hints.push('accurate reconciliations, verified entries and cost controls');
  if(m.includes('marketing')) hints.push('approved campaigns, content quality and agreed publishing dates');
  if(m.includes('log')) hints.push('qualified follow-ups, calls and visits');
  if(p.role==='lead') hints.push('team delivery, coaching and escalation follow-through');
  return hints.length?hints.join('; '):'agreed role deliverables, service quality and collaboration';
};
const stat=(name,value)=>'<div class="perf-stat"><span class="muted small">'+esc(name)+'</span><strong>'+esc(String(value))+'</strong></div>';
const evidence=e=>'<div class="perf-stats">'+[
  ['Submissions created',total(e.submissions)],['Verified submissions',e.submissions.verified],['Returned submissions',e.submissions.returned],['Verification rate (reviewed submissions)',e.submissions.verified+e.submissions.returned?Math.round(100*e.submissions.verified/(e.submissions.verified+e.submissions.returned))+'%':'N/A'],
  ['Requests sent',total(e.requests)],['Requests marked done by employee',action(e,'request_done')],['Problems reported',total(e.problems)],
  ['Problems resolved by employee',action(e,'problem_resolved')],['Progress updates',action(e,'progress_updated')],['Project sign-ons',e.projects],
  ['Journal drafts created',total(e.journals)],['Posted journals (of drafts created)',e.journals.posted],['Journal posting rate',total(e.journals)?Math.round(100*e.journals.posted/total(e.journals))+'%':'N/A'],['Calls & visits',e.calls],
  ['Media uploads',e.media],['Reviews performed',action(e,'submission_verified')+action(e,'submission_returned')+action(e,'entry_posted')+action(e,'shot_approved')+action(e,'shot_reshoot')],
  ['Recorded actions',total(e.actions)]
].map(([n,v])=>stat(n,v)).join('')+'</div>';
const filters=(month,department,people,id)=>'<form data-form="perf-filter" class="perf-filters"><input type="hidden" name="person" value="'+esc(String(id||''))+'"><label>Review month (UTC)<input type="month" required name="month" value="'+esc(month)+'" max="'+monthNow()+'"></label>'+
  (!id?'<label>Department<select name="department"><option value="">All departments</option>'+[...new Map(people.map(p=>[String(p.department_id||'none'),p.department_name||'Management / unassigned']))].map(([key,name])=>'<option value="'+esc(key)+'" '+(department===key?'selected':'')+'>'+esc(name)+'</option>').join('')+'</select></label>':'')+'<button type="submit" class="btn">Apply filters</button></form>';
VIEWS.performance=async id=>{
  if(!S.me.sees_performance) return {title:'Performance',html:'<div class="empty">Restricted to authorised management.</div>'};
  const qs=query(),month=qs.get('month')||monthNow(),department=qs.get('department')||'';
  if(id) {
    const d=await api.get('/api/performance/'+encodeURIComponent(id)+'?month='+encodeURIComponent(month)+'&offset='+encodeURIComponent(qs.get('offset')||'0'));
    const p=d.person,r=d.reviews[0],e=d.evidence,offset=Number(qs.get('offset')||0);
    return {title:esc(p.name),sub:esc((p.department_name||'Management / unassigned')+' · '+(ROLE[p.role]||p.role)),actions:'<a class="btn" href="'+hash(month)+'">All employees</a>',html:
      filters(month,'',[],id)+
      '<section class="panel perf-panel"><div class="perf-title"><h2>Monthly performance</h2>'+status(r)+'</div><p class="muted">Suggested objectives for this role: '+esc(roleHint(p))+'. Agree measurable targets before reviewing.</p>'+evidence(e)+
      '<p class="small muted">Counts are for the selected month; record statuses are their current state. Deleted items may survive only in activity. Reports of problems and requests are neutral evidence, not penalties.</p></section>'+
      '<section class="panel perf-panel"><h2>Record a performance review</h2><p class="muted">Management ratings are based on agreed role-specific targets and verified evidence, not the amount of activity. 0 = not met; 70 = meets expectations; 100 = exceptional. Record blockers and employee context. Reviews are saved as separate dated records.</p>'+
      (!d.can_review?'<p>'+(p.id===S.me.id?'You cannot rate your own performance.':'Only the coordinator or CEO can rate this account.')+'</p>':'<form class="perf-review" data-form="perf-review"><input type="hidden" name="person" value="'+p.id+'"><input type="hidden" name="month" value="'+esc(month)+'"><div class="perf-stats">'+ratingFields.map(([key,name,weight])=>'<label>'+name+' ('+weight+'%)<input required type="number" name="'+key+'" min="0" max="100" step="1" placeholder="0–100"></label>').join('')+'</div><label>Agreed targets / role-specific objective<textarea required name="objective" maxlength="2000" rows="3" placeholder="State the measurable target, due date and expected quality.">'+esc(r?.objective||'')+'</textarea></label><label>Evidence, context and feedback<textarea required name="evidence" maxlength="4000" rows="4" placeholder="Verified outcomes, delays outside the employee’s control, improvement and feedback"></textarea></label><label>Optional bonus recommendation (not payroll approval)<textarea name="bonus_note" maxlength="1000" rows="2"></textarea></label><button type="submit" class="btn primary">Save review</button></form>')+'</section>'+
      '<section class="panel perf-panel"><h2>Review history</h2>'+(d.reviews.length?d.reviews.map(x=>'<article class="perf-history"><div class="perf-title"><strong>'+x.score+'/100</strong><span class="muted small">'+esc(x.reviewer_name)+' · '+esc(fmtDayTime(x.created_at))+'</span></div><p>'+ratingFields.map(([key,name])=>esc(name)+': '+x[key]).join(' · ')+'</p><p><strong>Targets:</strong> '+esc(x.objective)+'</p><p><strong>Evidence:</strong> '+esc(x.evidence)+'</p>'+(x.bonus_note?'<p><strong>Bonus recommendation:</strong> '+esc(x.bonus_note)+'</p>':'')+'<details><summary>Evidence snapshot at review</summary>'+evidence(x.snapshot)+'</details></article>').join(''):'<p class="muted">No review recorded for this month.</p>')+'</section>'+
      '<section class="panel perf-panel"><h2>Activity breakdown</h2><div class="perf-stats">'+Object.entries(e.actions).map(([k,v])=>stat(label(k),v)).join('')+'</div>'+(d.show_activity?'<h2>Activity history</h2><div class="tbl-wrap"><table class="tbl"><thead><tr><th>When</th><th>Action</th><th>Details</th><th>Project / department</th></tr></thead><tbody>'+d.activity.map(a=>'<tr><td>'+esc(fmtDayTime(a.created_at))+'</td><td>'+esc(label(a.action))+'</td><td>'+esc(a.detail||'—')+'</td><td>'+esc([a.project_name,a.department_name].filter(Boolean).join(' · ')||'—')+'</td></tr>').join('')+'</tbody></table></div>'+(!d.activity.length?'<p class="muted">No recorded actions in this period.</p>':'')+'<div class="perf-filters">'+(offset?'<a class="btn" href="'+hash(month,id,Math.max(0,offset-100))+'">Previous</a>':'')+(d.next_offset!==null?'<a class="btn" href="'+hash(month,id,d.next_offset)+'">Next 100</a>':'')+'</div>':'<p class="muted">Activity details are visible to the coordinator and CEO only.</p>')+'</section>'};
  }
  const d=await api.get('/api/performance?month='+encodeURIComponent(month));
  const people=d.people.filter(p=>!department||String(p.department_id||'none')===department);
  const grant=d.executive_ids!==undefined?'<section class="panel perf-panel"><h2>Executive access</h2><p class="muted">The CEO and coordinator already have access. Select up to three additional active executive accounts. This grants only Performance access.</p><form data-form="perf-grants"><div class="perf-grants">'+d.people.filter(p=>p.active&&!['admin','ceo'].includes(p.role)).map(p=>'<label><input type="checkbox" name="exec" value="'+p.id+'" '+(d.executive_ids.includes(p.id)?'checked':'')+'> '+esc(p.name)+' · '+esc(p.department_name||'Unassigned')+'</label>').join('')+'</div><button type="submit" class="btn">Save executive access</button></form></section>':'';
  return {title:'Employee performance',sub:'Monthly KPI reviews and activity evidence',html:filters(month,department,d.people)+
    '<div class="perf-stats">'+stat('Employees',people.length)+stat('Reviewed',people.filter(p=>p.review).length)+stat('Not reviewed',people.filter(p=>!p.review).length)+stat('Active accounts',people.filter(p=>p.active).length)+'</div>'+
    '<section class="panel perf-panel"><h2>Employee scorecards</h2><p class="muted">Select an employee for their evidence, activity timeline and review. No score is generated until management records a review.</p><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Employee</th><th>Department</th><th>Verified work</th><th>Requests sent</th><th>Problems reported</th><th>Progress updates</th><th>KPI review</th></tr></thead><tbody>'+
    people.map(p=>'<tr><td><a href="'+hash(month,p.id)+'"><strong>'+esc(p.name)+'</strong></a><div class="small muted">'+esc(ROLE[p.role]||p.role)+(p.active?'':' · Inactive')+'</div></td><td>'+esc(p.department_name||'Unassigned')+'</td><td>'+p.evidence.submissions.verified+'</td><td>'+total(p.evidence.requests)+'</td><td>'+total(p.evidence.problems)+'</td><td>'+action(p.evidence,'progress_updated')+'</td><td>'+status(p.review)+'</td></tr>').join('')+'</tbody></table></div></section>'+grant};
};
FORM['perf-filter']=(_f,d)=>go(hash(d.month,d.person,0,d.department));
FORM['perf-grants']=async f=>{const ids=[...new FormData(f).getAll('exec')].map(Number);await api.patch('/api/performance-access',{user_ids:ids});toast('Executive access saved');await reload();};
FORM['perf-review']=async (_f,d)=>{await api.post('/api/performance/'+encodeURIComponent(d.person)+'/reviews',{month:d.month,objective:d.objective,evidence:d.evidence,bonus_note:d.bonus_note,...Object.fromEntries(ratingFields.map(([key])=>[key,Number(d[key])]))});toast('Performance review saved');await reload();};
