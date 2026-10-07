const B=(process.env.QA_BASE || 'http://127.0.0.1:8099');
const l=await fetch(B+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'admin@dentflow.local',password:'QaAdmin!2026x'})});
const c=(process.env.SESSION_COOKIE || 'dfsession') + '='+new RegExp((process.env.SESSION_COOKIE || 'dfsession') + '=([^;]*)').exec(l.headers.get('set-cookie'))[1];
const a=await (await fetch(B+'/api/acc/accounts',{headers:{cookie:c}})).json();
console.log('cost centers still listed after archive:', a.cost_centers.filter(x=>/QA-VERIFY A20/.test(x.name)).map(x=>x.id+':'+x.name).join(' | '));
const f=await (await fetch(B+'/api/fin/projects',{headers:{cookie:c}})).json();
console.log('fin/projects after archive:', f.projects.filter(x=>/QA-VERIFY A20/.test(x.doctor||'')).length);
await fetch(B+'/api/logout',{method:'POST',headers:{cookie:c}});
