import assert from 'node:assert/strict';
import test from 'node:test';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createRoomServer} from './server.mjs';
import GroupCore from './group_core.cjs';
const read=f=>readFileSync(new URL(f,import.meta.url),'utf8');
const bundle=JSON.parse(read('edition.json'));
const entries=[...bundle.regions,...bundle.challenges];
test('current edition: both regions, actual measured period, independently validated candidate contrasts and preview',()=>{
 assert.equal(bundle.schema,2);
 assert.deepEqual(bundle.regions.map(r=>r.id).sort(),['seoul-gangnam','seoul-seongdong']);
 assert.equal(new Set(bundle.regions.map(r=>r.week)).size,1);
 assert.equal(new Set(entries.map(r=>r.edition)).size,entries.length);
 for(const r of entries){
  assert.ok(!r.unavailable&&GroupCore.validSelectionPolicy(r),r.id);
  assert.match(r.edition,/^[A-F0-9]{12}$/);
  assert.equal(new Date(r.week+'T00:00:00Z').getUTCDay(),0);
  assert.equal(Date.parse(r.week)-Date.parse(r.from_week),21*86400000);
  assert.ok(r.rounds.length>=1&&r.rounds.length<=3);
  assert.match(r.rounds[0].question,/시간이 촉박/);
  assert.deepEqual(r.rounds.map(x=>x.focus),["distance","review","balance"].slice(0,r.rounds.length));
  if(r.rounds.length>1)assert.match(r.rounds[1].question,/이동 거리에 조금 여유/);
  if(r.rounds.length>2)assert.match(r.rounds[2].question,/처음 방문하는 골목/);
  assert.equal(new Set(r.rounds.map(x=>x.question)).size,r.rounds.length);
  assert.equal(r.models.reduce((a,m)=>a+m.trials,0),r.trials);
  assert.ok(r.shops.every(s=>s.modelMentions.reduce((a,m)=>a+m,0)===s.mentions));
  if(r.datasetEdition){
   const base=bundle.regions.find(b=>b.id===r.id);
   assert.equal(r.datasetEdition,base.edition);assert.equal(r.week,base.week);
  }
 }
 const html=read('preview.html');
 const embedded=JSON.parse(html.match(/const BUNDLE=(.*?);\n/)[1]);
 assert.deepEqual(embedded,bundle);
 assert.doesNotMatch(html,/Experience 08\.0|프로토타입|class="prototype"/);
});
test('current edition: local server serves each region, accepts and withdraws real-format choices',async()=>{
 const server=createRoomServer({enableRateLimit:false});server.listen(0,'127.0.0.1');await once(server,'listening');
 const url='http://127.0.0.1:'+server.address().port;
 const req=async(p,method='GET',body,token)=>{
  const headers={};if(body!==undefined)headers['Content-Type']='application/json';if(token)headers.Authorization='Bearer '+token;
  const res=await fetch(url+p,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
  return {status:res.status,data:await res.json()};
 };
 try{
  for(const r of bundle.regions){
   const token=randomBytes(32).toString('hex'),p='/api/city?regionId='+r.id+'&datasetEdition='+r.edition;
   assert.equal((await req(p)).status,200);
   assert.equal((await req('/api/city/history?regionId='+r.id)).status,200);
   const records=r.rounds.map(q=>({before:q.options[0],after:q.aiOption}));
   assert.equal((await req('/api/city','POST',{regionId:r.id,edition:r.edition,consent:true,records},token)).status,200);
   assert.equal((await req(p,'GET',undefined,token)).data.submitted,true);
   assert.equal((await req('/api/city','DELETE',undefined,token)).status,200);
   assert.equal((await req(p,'GET',undefined,token)).data.submitted,false);
  }
 }finally{await new Promise(r=>server.close(r))}
});
