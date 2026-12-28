import assert from 'node:assert/strict';
import test from 'node:test';
import {once} from 'node:events';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import path from 'node:path';
import {createRoomServer} from './server.mjs';
import core from './group_core.cjs';
const regions=JSON.parse(readFileSync(new URL('test-fixtures/edition.json',import.meta.url),'utf8')).regions;
const first=regions[0],second=regions[1],old={...first,edition:'ABCDEF123456'};
const records=(r,change=false)=>r.rounds.map(x=>({before:x.options[0],after:x.options[change?1:0]}));
async function open(opts={}){
 const s=createRoomServer({editionPath:new URL("test-fixtures/edition.json",import.meta.url),enableRateLimit:false,...opts});s.listen(0,'127.0.0.1');await once(s,'listening');
 const base='http://127.0.0.1:'+s.address().port;
 const request=async(endpoint,method='GET',body,token)=>{
  const headers={};if(body!==undefined)headers['Content-Type']='application/json';if(token)headers.Authorization='Bearer '+token;
  const res=await fetch(base+endpoint,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
  return{status:res.status,data:await res.json()};
 };
 return {request,close:()=>new Promise((resolve,reject)=>s.close(e=>e?reject(e):resolve()))};
}
async function create(c,r=first){
 const {status,data}=await c.request('/api/rooms','POST',{regionId:r.id,edition:r.edition,consent:true});
 assert.equal(status,201);return {r,code:data.room.code,token:data.token};
}
const route=(room,action='')=>'/api/rooms/'+room.code+(action?'/'+action:'');
const get=(c,room,token=room.token)=>c.request(route(room),'GET',undefined,token);
const opt=(c,room,token,optIn,edition=room.r.edition)=>c.request(route(room,'community'),'POST',{edition,optIn},token);
async function join(c,room){
 const a=await c.request(route(room,'join'),'POST',{edition:room.r.edition,consent:true});
 assert.equal(a.status,201);return a.data.token;
}
async function submit(c,room,token,change=false){
 const a=await c.request(route(room,'submit'),'POST',{edition:room.r.edition,records:records(room.r,change)},token);
 assert.equal(a.status,200);return a.data;
}
async function fill(c,room,n,{change=false,optIn=true}={}){
 const tokens=[];
 for(let i=0;i<n;i++){const token=i===0?room.token:await join(c,room);await submit(c,room,token,change);if(optIn)assert.equal((await opt(c,room,token,true)).status,200);tokens.push(token)}
 return tokens;
}
test('consent, threshold, same region and edition, own-room exclusion, withdrawal, deletion',async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'rr-community-')),editionPath=path.join(dir,'edition.json');
 writeFileSync(editionPath,JSON.stringify({regions:[...regions,old]}));
 const c=await open({editionPath});
 try{
  const a=await create(c),otherA=await join(c,a);
  assert.equal((await opt(c,a,a.token,true)).status,409);
  await submit(c,a,a.token,true);
  assert.equal((await opt(c,a,a.token,'true')).status,400);
  assert.equal((await opt(c,a,a.token,true,old.edition)).status,409);
  assert.equal((await opt(c,a,a.token,true)).data.community.status,'waiting_room');
  await submit(c,a,otherA);
  assert.equal((await get(c,a)).data.community.status,'waiting');
  const b=await create(c),d=await create(c),e=await create(c);
  await fill(c,b,4,{change:true});await fill(c,d,3);const et=await fill(c,e,2);
  // Other regions and other editions, and unconsented records never count.
  await fill(c,await create(c,second),2);await fill(c,await create(c,old),2);
  const unconsented=await join(c,b);await submit(c,b,unconsented,true);
  let waiting=(await get(c,a)).data.community;
  assert.equal(waiting.status,'waiting');assert.equal(waiting.rates,undefined);assert.equal(waiting.records,undefined);
  const tenth=await join(c,e);await submit(c,e,tenth);assert.equal((await opt(c,e,tenth,true)).status,200);
  const ready=(await get(c,a)).data.community;
  assert.equal(ready.status,'ready');assert.equal(ready.records,10);assert.equal(ready.rooms,3);
  assert.equal(ready.rates.changed,40);
  assert.deepEqual(ready.rates,core.communityRates(first,[...Array.from({length:4},()=>records(first,true)),...Array.from({length:6},()=>records(first))]));
  assert.deepEqual(Object.keys(ready).sort(),['minimumRecords','minimumRooms','rates','records','rooms','status'].sort());
  assert.equal((await get(c,a,otherA)).data.community.status,'not_opted_in');
  assert.ok(!('community' in (await c.request(route(a))).data));
  assert.equal((await opt(c,a,'f'.repeat(64),true)).status,401);
  assert.equal((await opt(c,e,tenth,false)).status,200);
  assert.equal((await get(c,a)).data.community.status,'waiting');
  await opt(c,e,tenth,true);await opt(c,e,tenth,true);
  assert.equal((await get(c,a)).data.community.records,10);
  await opt(c,a,a.token,false);
  assert.equal((await get(c,a)).data.community.status,'not_opted_in');
  assert.equal((await get(c,a)).data.aggregate.members,2);
  await opt(c,a,a.token,true);
  await c.request(route(e,'member'),'DELETE',undefined,et[0]);
  assert.equal((await get(c,a)).data.community.status,'waiting');
 }finally{await c.close();rmSync(dir,{recursive:true,force:true})}
});
test('minimum room threshold independent of record count',async()=>{
 const c=await open();
 try{const a=await create(c);await fill(c,a,2);await fill(c,await create(c),5);await fill(c,await create(c),5);assert.equal((await get(c,a)).data.community.status,'waiting');await fill(c,await create(c),1);assert.equal((await get(c,a)).data.community.status,'ready')}finally{await c.close()}
});
test('migration from v0.4 preserves old records without automatic consent',async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'rr-migrate-')),database=path.join(dir,'db.sqlite');
 const db=new DatabaseSync(database);db.exec('CREATE TABLE rooms(code TEXT PRIMARY KEY,region_id TEXT NOT NULL,edition TEXT NOT NULL,snapshot TEXT NOT NULL,created INTEGER NOT NULL,expires INTEGER NOT NULL); CREATE TABLE members(token_hash TEXT PRIMARY KEY,room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,joined INTEGER NOT NULL,submission TEXT,submitted INTEGER);');
 const {createHash}=await import('node:crypto'),token='a'.repeat(64),now=100000,code='AAAABBBBCCCC';
 db.prepare('INSERT INTO rooms VALUES(?,?,?,?,?,?)').run(code,first.id,first.edition,JSON.stringify(first),now,now+100000);
 db.prepare('INSERT INTO members VALUES(?,?,?,?,?)').run(createHash('sha256').update(token).digest('hex'),code,now,JSON.stringify(records(first)),now);db.close();
 const c=await open({database,clock:()=>now});
 try{const a=await get(c,{code,token});assert.equal(a.status,200);assert.equal(a.data.submitted,true);assert.equal(a.data.communityOptIn,false);assert.equal(a.data.community.status,'not_opted_in')}finally{await c.close();rmSync(dir,{recursive:true,force:true})}
});
test('comparison supports more than a single room limit and matches exact aggregate rates',()=>{
 for(const r of regions.filter(r=>!r.unavailable)){
  const a=Array.from({length:51},(_,i)=>records(r,i%2===0));assert.equal(core.communityRates(r,a).changed,50);
  const sample=a.slice(0,50);assert.deepEqual(core.communityRates(r,sample),core.ratesFromSummary(core.summarize(r,core.aggregate(r,sample)),5));
 }
 assert.throws(()=>core.communityRates(first,[[]]));
});

test('alternate challenge rooms accept only matching edition; community excludes other combinations',async()=>{
 const bundle=JSON.parse(readFileSync(new URL('test-fixtures/edition.json',import.meta.url),'utf8'));
 const alt=bundle.challenges?.find(c=>c.id===first.id);if(!alt)return;
 const c=await open();
 try{
  const a=await create(c,alt);await fill(c,a,2);
  assert.equal((await get(c,a)).data.region.edition,alt.edition);
  assert.equal((await c.request(route(a,'submit'),'POST',{edition:first.edition,records:records(first)},a.token)).status,409);
  await fill(c,await create(c,first),4);await fill(c,await create(c,first),3);await fill(c,await create(c,first),3);
  assert.equal((await get(c,a)).data.community.status,'waiting');
  await fill(c,await create(c,alt),4);await fill(c,await create(c,alt),3);await fill(c,await create(c,alt),3);
  const result=(await get(c,a)).data.community;assert.equal(result.status,'ready');assert.equal(result.records,10);assert.equal(result.rooms,3);
 }finally{await c.close()}
});
