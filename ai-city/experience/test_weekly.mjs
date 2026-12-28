import assert from 'node:assert/strict';
import test from 'node:test';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createRoomServer} from './server.mjs';
import CityCore from './city_core.cjs';
const bundle=JSON.parse(readFileSync(new URL('test-fixtures/edition.json',import.meta.url),'utf8')),base=bundle.regions[0],other=bundle.regions[1],variant=bundle.challenges.find(r=>r.id===base.id);
const token=i=>i.toString(16).padStart(64,'0'),hash=s=>createHash('sha256').update(s).digest('hex');
const choices=(r,kind='ai')=>r.rounds.map(q=>{const nearest=q.options[q.distance.indexOf(Math.min(...q.distance))];return{before:nearest,after:kind==='ai'?q.aiOption:nearest}});
const body=(r,kind)=>({regionId:r.id,edition:r.edition,consent:true,records:choices(r,kind)});
const route=r=>'/api/city?regionId='+r.id+'&datasetEdition='+(r.datasetEdition??r.edition);
const hist=r=>'/api/city/history?regionId='+r.id;
async function open(opts={}){
 const server=createRoomServer({editionPath:new URL("test-fixtures/edition.json",import.meta.url),enableRateLimit:false,...opts});server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
 return{request:async(p,method='GET',data,auth)=>{const headers={};if(data!==undefined)headers['Content-Type']='application/json';if(auth)headers.Authorization='Bearer '+auth;const response=await fetch(origin+p,{method,headers,body:data===undefined?undefined:JSON.stringify(data)});return{status:response.status,data:await response.json()}},close:()=>new Promise(r=>server.close(r))};
}
const ms=s=>Date.parse(s);
test('KST week boundaries, year rollover and retention window',()=>{
 const end=ms('2026-12-27T23:59:59.999+09:00'),start=end+1;
 assert.equal(CityCore.weekStart(end),'2026-12-21');assert.equal(CityCore.weekStart(start),'2026-12-28');
 assert.equal(CityCore.weekStart(ms('2027-01-01T12:00:00+09:00')),'2026-12-28');
 assert.equal(CityCore.weekStart(ms('2027-01-04T00:00:00+09:00')),'2027-01-04');
 assert.equal(CityCore.weekEpoch('2026-12-28'),start);
 assert.ok(!CityCore.validWeek('2026-12-29'));assert.ok(!CityCore.validWeek('2026-02-30'));assert.ok(!CityCore.validWeek('2026-1-2'));
 assert.equal(CityCore.retainedWeeks(start).length,5);assert.equal(CityCore.retainedWeeks(start+3*CityCore.DAY).length,4);
});
test('weekly first-submission key, previous-week metrics, withdrawal and region isolation',async()=>{
 let now=ms('2026-12-27T23:59:59.999+09:00');const c=await open({clock:()=>now});
 try{
  for(let i=1;i<=10;i++)assert.equal((await c.request('/api/city','POST',body(base,'same'),token(i))).status,200);
  assert.equal((await c.request('/api/city','POST',body(variant,'ai'),token(1))).data.error,'CITY_ALREADY_SUBMITTED');
  let h=(await c.request(hist(base))).data;assert.equal(h.currentWeek,'2026-12-21');assert.equal(h.weeks[0].studies[0].factors.ai.after,0);
  now++;assert.equal((await c.request(route(base),'GET',undefined,token(1))).data.submitted,false);
  assert.equal((await c.request(route(base))).data.status,'waiting');
  for(let i=1;i<=9;i++)assert.equal((await c.request('/api/city','POST',body(base,'ai'),token(i))).status,200);
  h=(await c.request(hist(base))).data;assert.equal(h.weeks[0].status,'waiting');assert.equal(h.weeks[0].studies.length,0);assert.equal(h.weeks[1].studies[0].records,10);
  await c.request('/api/city','POST',body(base,'ai'),token(10));h=(await c.request(hist(base))).data;
  assert.equal(h.currentWeek,'2026-12-28');assert.equal(h.weeks[0].studies[0].records,10);assert.equal(h.weeks[0].studies[0].factors.ai.after,100);
  assert.equal(h.weeks[0].studies[0].studyId,h.weeks[1].studies[0].studyId);assert.equal(h.weeks[1].studies[0].factors.ai.after,0);
  assert.ok((await c.request(hist(other))).data.weeks.every(w=>w.status==='waiting'));assert.equal((await c.request('/api/city/history?regionId=unknown')).status,404);
  const pub=JSON.stringify(h);assert.ok(!pub.includes('token_hash')&&!pub.includes('submission')&&!pub.includes(token(1)));
  await c.request('/api/city','DELETE',undefined,token(1));h=(await c.request(hist(base))).data;assert.ok(h.weeks.slice(0,2).every(w=>w.status==='waiting'));
 }finally{await c.close()}
});
test('archive catalog through changed deployment, separate same-week revisions and omit partially expired week',async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'rr-weekly-')),database=path.join(dir,'db.sqlite'),editionPath=path.join(dir,'edition.json');let now=ms('2026-12-21T00:00:00+09:00'),c=await open({database,clock:()=>now});
 try{
  // Old week includes records near both week boundaries.
  for(let i=1;i<=10;i++)await c.request('/api/city','POST',body(base,'same'),token(i));
  now+=6*CityCore.DAY;
  for(let i=11;i<=20;i++)await c.request('/api/city','POST',body(base,'same'),token(i));
  const oldId=(await c.request(hist(base))).data.weeks[0].studies[0].studyId;
  writeFileSync(editionPath,JSON.stringify({...bundle,challenges:bundle.challenges.filter(r=>r.edition!==variant.edition)}));
  await c.close();c=null;c=await open({database,editionPath,clock:()=>now});
  assert.equal((await c.request(route(base))).data.status,'waiting');
  for(let i=1;i<=10;i++)await c.request('/api/city','POST',body(base,'ai'),token(i));
  let h=(await c.request(hist(base))).data;assert.equal(h.weeks[0].studies.length,2);
  const original=h.weeks[0].studies.find(x=>x.studyId===oldId),revision=h.weeks[0].studies.find(x=>x.studyId!==oldId);
  assert.equal(original.records,20);assert.equal(revision.records,10);assert.equal(original.factors.ai.after,0);assert.equal(revision.factors.ai.after,100);
  now=ms('2026-12-28T00:00:00+09:00');
  assert.equal((await c.request(hist(base))).data.weeks[1].studies.length,2);
  // On Jan 21, Dec 21 is partially expired; Dec 27 rows still exist but the week is hidden rather than reporting a biased partial total.
  now=ms('2027-01-21T00:00:00+09:00');h=(await c.request(hist(base))).data;assert.ok(!h.weeks.some(w=>w.weekStart==='2026-12-21'));
  const db=new DatabaseSync(database);assert.ok(db.prepare('SELECT COUNT(*) n FROM city_choices').get().n>0);db.close();
  now=ms('2027-02-01T00:00:00+09:00');assert.ok((await c.request(hist(base))).data.weeks.every(w=>w.status==='waiting'));
 }finally{if(c)await c.close();rmSync(dir,{recursive:true,force:true})}
});
test('migrate exact v0.8 schema and preserve consent, expiry and week; unknown old catalog not fabricated',async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'rr-weekly-migrate-')),database=path.join(dir,'db.sqlite');let now=ms('2026-12-27T13:00:00+09:00'),c;
 try{
  const db=new DatabaseSync(database);db.exec('CREATE TABLE city_choices(token_hash TEXT NOT NULL, study_id TEXT NOT NULL, edition TEXT NOT NULL, submission TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL, PRIMARY KEY(token_hash,study_id)); CREATE INDEX city_study ON city_choices(study_id); CREATE INDEX city_expiry ON city_choices(expires);');
  const set=[base,...bundle.challenges.filter(r=>r.id===base.id)],studyId=hash(JSON.stringify([base.id,base.edition,...set.map(r=>r.edition).sort()]));
  const add=db.prepare('INSERT INTO city_choices VALUES(?,?,?,?,?,?)');for(let i=1;i<=10;i++)add.run(hash(token(i)),studyId,base.edition,JSON.stringify(choices(base,'same')),now-3600000,now-3600000+30*CityCore.DAY);
  for(let i=11;i<=20;i++)add.run(hash(token(i)),'f'.repeat(64),base.edition,JSON.stringify(choices(base,'same')),now,now+30*CityCore.DAY);
  db.close();c=await open({database,clock:()=>now});
  assert.equal((await c.request(route(base),'GET',undefined,token(1))).data.submitted,true);
  let h=(await c.request(hist(base))).data;assert.equal(h.weeks[0].studies.length,1);assert.equal(h.weeks[0].studies[0].records,10);
  now=ms('2026-12-28T00:00:00+09:00');assert.equal((await c.request(route(base),'GET',undefined,token(1))).data.submitted,false);
  assert.equal((await c.request(hist(base))).data.weeks[1].studies[0].records,10);
  await c.request('/api/city','DELETE',undefined,token(1));assert.equal((await c.request(hist(base))).data.weeks[1].status,'waiting');
 }finally{if(c)await c.close();rmSync(dir,{recursive:true,force:true})}
});
