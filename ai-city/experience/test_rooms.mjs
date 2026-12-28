import assert from 'node:assert/strict';
import test from 'node:test';
import {once} from 'node:events';
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createRoomServer} from './server.mjs';
import core from './group_core.cjs';
const here=new URL('.',import.meta.url),regions=JSON.parse(readFileSync(new URL('test-fixtures/edition.json',here),'utf8')).regions;
const first=regions[0],second=regions[1];
const before=first.rounds.map(x=>({before:x.options[0],after:x.options[0]}));
const after=first.rounds.map((x,i)=>({before:x.options[0],after:i===0?x.options[1]:x.options[0]}));
async function open(opts={}){const s=createRoomServer({editionPath:new URL("test-fixtures/edition.json",import.meta.url),enableRateLimit:false,...opts});s.listen(0,'127.0.0.1');await once(s,'listening');const base='http://127.0.0.1:'+s.address().port;return{s,request:async(endpoint,method='GET',body,token)=>{
 let headers={};if(body!==undefined)headers['Content-Type']='application/json';if(token)headers.Authorization='Bearer '+token;
 const res=await fetch(base+endpoint,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
 return{status:res.status,data:await res.json()};
 },close:()=>new Promise((resolve,reject)=>s.close(e=>e?reject(e):resolve()))}}
const create=(c,r=first)=>c.request('/api/rooms','POST',{regionId:r.id,edition:r.edition,consent:true});
test('shared room lifecycle: independent member tokens, gated aggregate, exact flows, idempotency, withdrawal',async()=>{
 const c=await open();
 try{
  const R=await create(c);assert.equal(R.status,201);const {room,token:A}=R.data,code=room.code,u='/api/rooms/'+code;
  assert.equal(room.joined,1);assert.equal(room.completed,0);assert.equal(room.aggregate,null);assert.match(A,/^[a-f0-9]{64}$/);assert.ok(!JSON.stringify(room).includes(A));
  const pub=await c.request(u);assert.equal(pub.status,200);assert.equal(pub.data.region.edition,first.edition);assert.ok(!('completed' in pub.data));assert.ok(!('aggregate' in pub.data));
  assert.equal((await c.request(u+'/join','POST',{edition:first.edition,consent:false})).status,400);
  const B=(await c.request(u+'/join','POST',{edition:first.edition,consent:true})).data.token;
  const C=(await c.request(u+'/join','POST',{edition:first.edition,consent:true})).data.token;
  assert.equal(new Set([A,B,C]).size,3);
  assert.equal((await c.request(u,'GET',undefined,A)).data.joined,3);
  assert.equal((await c.request(u+'/submit','POST',{edition:second.edition,records:before},A)).status,409);
  assert.equal((await c.request(u+'/submit','POST',{edition:first.edition,records:[]},A)).status,400);
  assert.equal((await c.request(u+'/submit','POST',{edition:first.edition,records:before},'f'.repeat(64))).status,401);
  let a=await c.request(u+'/submit','POST',{edition:first.edition,records:before},A);assert.equal(a.status,200);assert.equal(a.data.completed,1);assert.equal(a.data.aggregate,null);
  let b=await c.request(u+'/submit','POST',{edition:first.edition,records:after},B);assert.equal(b.status,200);assert.equal(b.data.completed,2);assert.deepEqual(b.data.aggregate,core.aggregate(first,[before,after]));
  const sum=core.summarize(first,b.data.aggregate);assert.equal(sum.n,first.rounds.length*2);assert.equal(sum.changed,1);assert.equal(sum.kept,sum.n-1);
  assert.equal((await c.request(u,'GET',undefined,C)).data.aggregate,null);
  assert.equal((await c.request(u+'/submit','POST',{edition:first.edition,records:after},B)).data.completed,2);
  assert.equal((await c.request(u+'/submit','POST',{edition:first.edition,records:before},B)).status,409);
  assert.deepEqual((await c.request(u,'GET',undefined,A)).data.aggregate,b.data.aggregate);
  const there=await create(c,second);assert.equal((await c.request('/api/rooms/'+there.data.room.code,'GET',undefined,A)).status,401);
  assert.equal((await c.request(u+'/member','DELETE',undefined,B)).data.withdrawn,true);
  assert.equal((await c.request(u,'GET',undefined,A)).data.completed,1);
  assert.equal((await c.request(u,'GET',undefined,A)).data.aggregate,null);
  assert.equal((await c.request(u,'GET',undefined,B)).status,401);
 }finally{await c.close()}
});
test('room snapshot survives restart and new current edition; expiration removes members',async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'rr-room-')),database=path.join(dir,'db.sqlite'),editionPath=path.join(dir,'edition.json');
 let now=100000,c=await open({database,clock:()=>now});
 try{
  const r=(await create(c)).data,u='/api/rooms/'+r.room.code;
  await c.request(u+'/submit','POST',{edition:first.edition,records:before},r.token);
  await c.close();c=null;
  const changed={schema:2,regions:regions.map(x=>({...x,edition:'A'.repeat(12)}))};writeFileSync(editionPath,JSON.stringify(changed));
  c=await open({database,editionPath,clock:()=>now});
  const old=await c.request(u,'GET',undefined,r.token);assert.equal(old.status,200);assert.equal(old.data.region.edition,first.edition);assert.equal(old.data.submitted,true);
  assert.equal((await create(c)).status,409);
  const joined=await c.request(u+'/join','POST',{edition:first.edition,consent:true});assert.equal(joined.status,201);
  const result=await c.request(u+'/submit','POST',{edition:first.edition,records:after},joined.data.token);assert.equal(result.data.aggregate.members,2);
  now+=14*24*3600*1000+1;assert.equal((await c.request(u,'GET',undefined,r.token)).status,404);
 }finally{if(c)await c.close();rmSync(dir,{recursive:true,force:true})}
});
test('room cap, malformed input, missing consent, duplicate simultaneous submits',async()=>{
 const c=await open();
 try{
  assert.equal((await c.request('/api/rooms','POST',{regionId:first.id,edition:first.edition,consent:false})).status,400);
  const r=(await create(c)).data,u='/api/rooms/'+r.room.code;
  for(let i=1;i<core.MAX_MEMBERS;i++){assert.equal((await c.request(u+'/join','POST',{edition:first.edition,consent:true})).status,201)}
  assert.equal((await c.request(u+'/join','POST',{edition:first.edition,consent:true})).status,409);
  const two=await Promise.all([c.request(u+'/submit','POST',{edition:first.edition,records:before},r.token),c.request(u+'/submit','POST',{edition:first.edition,records:after},r.token)]);
  assert.deepEqual(two.map(x=>x.status).sort(),[200,409]);
  assert.equal((await c.request(u,'GET',undefined,r.token)).data.completed,1);
  assert.equal((await c.request(u+'/submit','POST',{edition:first.edition,records:before,x:'x'.repeat(5000)},r.token)).status,413);
 }finally{await c.close()}
});
test('core rejects malformed flow and mismatched codes; all round sums conserved',()=>{
 for(const r of regions){
  const record=r.rounds.map(s=>({before:s.options[0],after:s.options[1]}));
  const code=core.encode(r,record);assert.deepEqual(core.decode(r,code),record);assert.equal(core.decode(r,code.replace(r.edition,'0'.repeat(12))),null);
  const agg=core.aggregate(r,Array.from({length:50},()=>record));
  for(let k=-1;k<r.rounds.length;k++){const s=core.summarize(r,agg,k);assert.equal(s.n,50*(k===-1?r.rounds.length:1));assert.equal(s.changed,s.n);assert.equal(s.a.reduce((a,b)=>a+b,0),s.n);assert.equal(s.b.reduce((a,b)=>a+b,0),s.n);assert.equal(s.toward+s.away+s.equal,s.changed);}
  agg.rounds[0].flow[0][0]++;assert.throws(()=>core.summarize(r,agg));
 }
});

test('server refuses weak contrast in a new policy catalog but preserves legacy protocol',async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'rr-contrast-')),editionPath=path.join(dir,'edition.json');
 const weak=JSON.parse(JSON.stringify(first));weak.edition='B'.repeat(12);
 const round=weak.rounds[0],low=round.options.find(id=>id!==round.aiOption);
 weak.shops[low].mentions=weak.shops[round.aiOption].mentions-1;
 assert.equal(core.validSelectionPolicy(weak),false);
 const legacy=JSON.parse(JSON.stringify(first));legacy.edition='C'.repeat(12);delete legacy.selectionPolicy;
 writeFileSync(editionPath,JSON.stringify({schema:2,regions:[first,weak,legacy]}));
 const c=await open({editionPath});
 try{
  assert.equal((await create(c,weak)).status,409);
  assert.equal((await create(c,first)).status,201);
  assert.equal((await create(c,legacy)).status,201);
 }finally{await c.close();rmSync(dir,{recursive:true,force:true})}
});
