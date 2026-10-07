const B=(process.env.QA_BASE || 'http://127.0.0.1:8099');
const l=await fetch(B+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'designer@dentflow.local',password:'demo1234'})});
const c=(process.env.SESSION_COOKIE || 'dfsession') + '='+new RegExp((process.env.SESSION_COOKIE || 'dfsession') + '=([^;]*)').exec(l.headers.get('set-cookie'))[1];
const call=async(p,b,m='POST')=>{const t0=performance.now();const r=await fetch(B+p,{method:m,headers:{cookie:c,'content-type':'application/json'},body:b?JSON.stringify(b):undefined});await r.text();return r.status+':'+Math.round(performance.now()-t0);};
const burst=Array.from({length:15},()=>call('/api/me/password',{current:'QA-VERIFY-wrong',next:'QA-VERIFY-never-set'}));
await new Promise(r=>setTimeout(r,5));const probes=[];for(let k=0;k<4;k++){probes.push(fetch(B+'/api/branding').then(async r=>{const t=performance.now();await r.text();return r.status;}));}
const t0=performance.now();const pr=await call('/api/branding',null,'GET');
const res=await Promise.all(burst);
console.log('15 concurrent wrong-current /api/me/password:',[...new Set(res.map(x=>x.split(':')[0]))].join(','),'max ms',Math.max(...res.map(x=>+x.split(':')[1])));
console.log('GET /api/branding fired during burst:',pr);
await fetch(B+'/api/logout',{method:'POST',headers:{cookie:c}});
