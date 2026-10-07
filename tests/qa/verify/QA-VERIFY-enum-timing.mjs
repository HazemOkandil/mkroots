const B=(process.env.QA_BASE || 'http://127.0.0.1:8099');
async function t(email){const t0=performance.now();const r=await fetch(B+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password:'QA-VERIFY-wrong'})});await r.text();return r.status+':'+Math.round(performance.now()-t0)+'ms';}
const a=[],b=[];for(let i=0;i<3;i++){a.push(await t('sales@dentflow.local'));b.push(await t('qa-verify-nobody'+i+'@dentflow.local'));}
console.log('existing user, wrong pw:',a.join(' '));console.log('unknown email:',b.join(' '));

