import assert from 'node:assert/strict';
import test from 'node:test';
import {once} from 'node:events';
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createRoomServer} from './server.mjs';
import CityCore from './city_core.cjs';
const bundle=JSON.parse(readFileSync(new URL('test-fixtures/edition.json',import.meta.url),'utf8')),base=bundle.regions[0],other=bundle.regions[1],variant=bundle.challenges.find(r=>r.id===base.id);
const sets=[base,...bundle.challenges.filter(r=>r.id===base.id)];
const token=i=>i.toString(16).padStart(64,'0');
const choices=(r,kind='ai')=>r.rounds.map(q=>{const nearest=q.options[q.distance.indexOf(Math.min(...q.distance))];return{before:nearest,after:kind==='ai'?q.aiOption:nearest}});
const body=(r,records=choices(r))=>({regionId:r.id,edition:r.edition,consent:true,records});
const route=r=>'/api/city?regionId='+r.id+'&datasetEdition='+(r.datasetEdition??r.edition);
async function open(opts={}){
 const server=createRoomServer({editionPath:new URL("test-fixtures/edition.json",import.meta.url),enableRateLimit:false,...opts});server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
 return{request:async(p,method='GET',data,auth)=>{const headers={};if(data!==undefined)headers['Content-Type']='application/json';if(auth)headers.Authorization='Bearer '+auth;const response=await fetch(origin+p,{method,headers,body:data===undefined?undefined:JSON.stringify(data)});return{status:response.status,data:await response.json()}},close:()=>new Promise(r=>server.close(r))};
}
const entry=(r,kind)=>({edition:r.edition,records:choices(r,kind)});
test('exposure-normalized pooled city conserves decisions and excludes low exposure shops',()=>{
 const records=[...Array.from({length:10},()=>entry(base,'ai')),...Array.from({length:5},()=>entry(variant,'same'))];
 const s=CityCore.summarize(sets,records);assert.equal(s.records,15);assert.equal(s.combinations,2);assert.equal(s.decisions,45);
 assert.equal(s.factors.ai.before,0);assert.equal(s.factors.ai.after,65);assert.equal(s.factors.nearest.before,100);assert.equal(s.factors.nearest.after,35);assert.equal(s.changed,65);
 const manual=new Map();
 for(const e of records){const r=sets.find(r=>r.edition===e.edition);e.records.forEach((v,i)=>{for(const id of r.rounds[i].options){const shop=r.shops[id],x=manual.get(shop.genrankId)||{exposures:0,before:0,after:0};x.exposures++;x.before+=+(id===v.before);x.after+=+(id===v.after);manual.set(shop.genrankId,x)}})}
 for(const x of s.shops){const v=manual.get(x.id);assert.equal(x.exposures,v.exposures);assert.ok(x.exposures>=10);assert.equal(x.before,Math.round(v.before/v.exposures*20)*5);assert.equal(x.after,Math.round(v.after/v.exposures*20)*5)}
 assert.equal(s.shops.length,[...manual.values()].filter(x=>x.exposures>=10).length);assert.equal(s.hiddenShops,[...manual.values()].filter(x=>x.exposures<10).length);
 const waiting=CityCore.summarize(sets,records.slice(0,9));assert.deepEqual(waiting,{minimumRecords:10,minimumExposures:10,status:'waiting'});
 assert.throws(()=>CityCore.summarize(sets,[entry(other,'ai')]),/INVALID_CITY_RECORD/);
 assert.ok(s.distance.after>s.distance.before);
});
test('explicit opt-in, one first result across variants, threshold, region isolation, withdrawal',async()=>{
 const c=await open();try{
  assert.deepEqual((await c.request(route(base))).data,{regionId:base.id,datasetEdition:base.edition,weekStart:CityCore.weekStart(Date.now()),retentionDays:30,submitted:false,minimumRecords:10,minimumExposures:10,status:'waiting'});
  assert.equal((await c.request('/api/city','POST',body(base),undefined)).status,401);
  assert.equal((await c.request('/api/city','POST',{...body(base),consent:false},token(1))).status,400);
  assert.equal((await c.request('/api/city','POST',{...body(base),edition:'000000000000'},token(1))).status,409);
  assert.equal((await c.request('/api/city','POST',body(base,[{before:999,after:0}]),token(1))).status,400);
  for(let i=1;i<=9;i++){
   const a=await c.request('/api/city','POST',body(i<=5?base:variant),token(i));assert.equal(a.status,200);assert.equal(a.data.status,'waiting');assert.equal(a.data.submitted,true);
  }
  assert.equal((await c.request('/api/city','POST',body(base),token(1))).status,200);
  assert.equal((await c.request('/api/city','POST',body(variant),token(1))).data.error,'CITY_ALREADY_SUBMITTED');
  assert.equal((await c.request('/api/city','POST',body(other),token(1))).status,200);
  assert.equal((await c.request(route(base))).data.status,'waiting');assert.equal((await c.request(route(other))).data.status,'waiting');
  const result=await c.request('/api/city','POST',body(variant),token(10));assert.equal(result.data.status,'ready');assert.equal(result.data.records,10);assert.equal(result.data.decisions,30);assert.equal(result.data.combinations,2);assert.equal(result.data.factors.ai.after,100);
  const pub=(await c.request(route(base))).data;assert.equal(pub.submitted,false);assert.equal(pub.records,10);assert.ok(!JSON.stringify(pub).includes(token(1)));assert.equal((await c.request(route(base),'GET',undefined,token(1))).data.submitted,true);
  assert.equal((await c.request('/api/city','DELETE',undefined,token(1))).data.withdrawn,true);assert.equal((await c.request(route(base))).data.status,'waiting');assert.equal((await c.request(route(other),'GET',undefined,token(1))).data.submitted,false);
  assert.equal((await c.request(route(base),'GET',undefined,token(1))).data.submitted,false);
 }finally{await c.close()}
});
test('room submissions remain separately consented and do not enter public city',async()=>{
 const c=await open();try{
  const room=await c.request('/api/rooms','POST',{regionId:base.id,edition:base.edition,consent:true});
  const code=room.data.room.code,auth=room.data.token;
  assert.equal((await c.request('/api/rooms/'+code+'/submit','POST',{edition:base.edition,records:choices(base)},auth)).status,200);
  assert.equal((await c.request('/api/rooms/'+code+'/community','POST',{edition:base.edition,optIn:true},auth)).status,200);
  for(let i=1;i<=9;i++)await c.request('/api/city','POST',body(base),token(i));
  assert.equal((await c.request(route(base))).data.status,'waiting');
 }finally{await c.close()}
});
test('persist across restart, catalog revision isolation, deletion and expiry',async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'rr-city-')),database=path.join(dir,'db.sqlite'),editionPath=path.join(dir,'edition.json');let now=1000000,c=await open({database,clock:()=>now});
 try{
  for(let i=1;i<=10;i++)await c.request('/api/city','POST',body(base),token(i));
  await c.close();c=null;c=await open({database,clock:()=>now});
  assert.equal((await c.request(route(base))).data.records,10);
  // Same base, altered rotation catalog. The old study must not be mixed in.
  const changed={...bundle,challenges:bundle.challenges.filter(r=>r.edition!==variant.edition)};writeFileSync(editionPath,JSON.stringify(changed));
  await c.close();c=null;c=await open({database,editionPath,clock:()=>now});
  assert.equal((await c.request(route(base))).data.status,'waiting');
  assert.equal((await c.request('/api/city','POST',body(base),token(1))).status,200);
  await c.request('/api/city','DELETE',undefined,token(1));
  await c.close();c=null;c=await open({database,clock:()=>now});
  assert.equal((await c.request(route(base))).data.status,'waiting');assert.equal((await c.request(route(base),'GET',undefined,token(1))).data.submitted,false);
  assert.equal((await c.request('/api/city','POST',body(base),token(1))).data.records,10);
  now+=30*24*3600*1000+1;assert.equal((await c.request(route(base))).data.status,'waiting');assert.equal((await c.request(route(base),'GET',undefined,token(1))).data.submitted,false);
 }finally{if(c)await c.close();rmSync(dir,{recursive:true,force:true})}
});
