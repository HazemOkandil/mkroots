// Dependency-free integration test of the real authenticated HTTP dispatcher, using synthetic streams.
// Run: node tests/performance.test.cjs. No network or real company data needed.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const Module=require('node:module');
const {Readable}=require('node:stream');
const {EventEmitter}=require('node:events');
const root=path.resolve(__dirname,'..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'roots-kpi-'));
process.env.DATA_DIR=dir;process.env.DENTFLOW_TEST='1';process.argv.push('--demo');
const filename=path.join(root,'server.js');
const source=fs.readFileSync(filename,'utf8').replace('server.listen(PORT, HOST, () => {','if (false) server.listen(PORT, HOST, () => {');
const mod=new Module(filename,module);mod.filename=filename;mod.paths=module.paths;
mod._compile(source+'\nmodule.exports={server,q,db,COOKIE};',filename);
const {server,q,db,COOKIE}=mod.exports;
const month=new Date().toISOString().slice(0,7);
const users=q.all('SELECT id,email,department_id,role FROM users');
const person=email=>users.find(u=>u.email.startsWith(email+'@'));
const admin=person('admin'),ceo=person('ceo'),designer=person('designer'),marketing=person('marketing'),reception=person('reception');
for(const u of users){q.run('UPDATE users SET must_change_password=0 WHERE id=?',u.id);q.run('INSERT INTO sessions(token,user_id,expires_at,last_seen) VALUES(?,?,?,?)','test-'+u.id,u.id,'2099-01-01T00:00:00.000Z',new Date().toISOString());}
function req(method,url,u,body){
  return new Promise((resolve,reject)=>{
    const r=Readable.from(body===undefined?[]:[Buffer.from(JSON.stringify(body))]);
    Object.assign(r,{method,url,headers:u?{cookie:COOKIE+'=test-'+u.id}: {},socket:{remoteAddress:'127.0.0.1'},complete:true});
    const s=new EventEmitter();s.setHeader=()=>{};s.writeHead=(status)=>{s.status=status;s.headersSent=true;};s.end=data=>resolve({status:s.status,body:JSON.parse(data)});s.destroy=reject;
    server.emit('request',r,s);
  });
}
(async()=>{
  const endpoint='/api/performance?month='+month;
  assert.equal((await req('GET',endpoint)).status,401);
  assert.equal((await req('GET',endpoint,designer)).status,403);
  assert.equal((await req('GET',endpoint,ceo)).status,200);
  assert.equal((await req('GET',endpoint,admin)).status,200);
  assert.equal((await req('PATCH','/api/performance-access',ceo,{user_ids:[marketing.id]})).status,403);
  assert.equal((await req('PATCH','/api/performance-access',admin,{user_ids:[marketing.id,marketing.id]})).status,400);
  assert.equal((await req('PATCH','/api/performance-access',admin,{user_ids:[marketing.id]})).status,200);
  assert.equal((await req('GET',endpoint,marketing)).status,200);
  assert.equal((await req('GET','/api/me',marketing)).body.user.sees_performance,true);
  const post=await req('POST','/api/requests',designer,{title:'Test request',to_department_id:marketing.department_id});
  assert.equal(post.status,200);
  assert.equal((await req('POST','/api/escalations',designer,{title:'Test problem'})).status,200);
  const log=await req('POST','/api/logs',reception,{kind:'visit',subject:'Synthetic visit'});
  assert.equal(log.status,200);
  assert.equal((await req('DELETE','/api/logs/'+log.body.id,reception)).status,200);
  assert.equal((await req('DELETE','/api/logs/999999',reception)).status,404);
  const detail=await req('GET','/api/performance/'+designer.id+'?month='+month,ceo);
  assert.equal(detail.status,200);
  assert.equal(detail.body.evidence.requests.open,1);
  assert.equal(detail.body.evidence.problems.open,1);
  assert.equal(detail.body.evidence.actions.request_sent,1);
  assert.equal(detail.body.evidence.actions.work_post,undefined);
  assert.equal((await req('GET','/api/performance/'+reception.id+'?month='+month,ceo)).body.evidence.actions.work_delete,1);
  const review={month,delivery:80,quality:90,timeliness:70,role_objective:100,objective:'Complete agreed design deliverables',evidence:'Verified test evidence',bonus_note:'Review recommendation'};
  assert.equal((await req('POST','/api/performance/'+marketing.id+'/reviews',marketing,review)).status,403);
  assert.equal((await req('POST','/api/performance/'+designer.id+'/reviews',designer,review)).status,403);
  assert.equal((await req('POST','/api/performance/'+designer.id+'/reviews',ceo,{...review,delivery:101})).status,400);
  const scored=await req('POST','/api/performance/'+designer.id+'/reviews',ceo,review);
  assert.equal(scored.status,200);assert.equal(scored.body.score,84);
  const reviewed=await req('GET','/api/performance/'+designer.id+'?month='+month,admin);
  assert.equal(reviewed.body.reviews[0].snapshot.actions.request_sent,1);
  assert.equal(reviewed.body.reviews[0].score,84);
  // a granted account sees counts and scores, never activity details, and cannot score the coordinator or CEO
  const limited=(await req('GET','/api/performance/'+designer.id+'?month='+month,marketing)).body;
  assert.equal(limited.show_activity,false);assert.deepEqual(limited.activity,[]);assert.equal(limited.next_offset,null);
  assert.equal(limited.evidence.actions.request_sent,1);assert.equal(limited.reviews[0].score,84);assert.equal(limited.can_review,true);
  assert.equal(reviewed.body.show_activity,true);assert.ok(reviewed.body.activity.length>0);
  for(const boss of [admin,ceo]){
    assert.equal((await req('GET','/api/performance/'+boss.id+'?month='+month,marketing)).body.can_review,false);
    assert.equal((await req('POST','/api/performance/'+boss.id+'/reviews',marketing,review)).status,403);
  }
  assert.equal((await req('POST','/api/performance/'+designer.id+'/reviews',marketing,review)).status,200);
  assert.equal((await req('POST','/api/performance/'+ceo.id+'/reviews',admin,review)).status,200);
  assert.equal((await req('PATCH','/api/performance-access',admin,{user_ids:[]})).status,200);
  assert.equal((await req('GET',endpoint,marketing)).status,403);
  assert.equal((await req('GET','/api/performance?month=invalid',ceo)).status,400);
  console.log('PASS: authenticated API, grants/revocation, activity capture, validation, weighted review and evidence snapshot');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{db.close();fs.rmSync(dir,{recursive:true,force:true});});
