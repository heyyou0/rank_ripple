import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,copyFileSync,mkdirSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {randomBytes,createHash} from 'node:crypto';
const HERE=path.dirname(fileURLToPath(import.meta.url)),bundle=JSON.parse(readFileSync(path.join(HERE,'test-fixtures','edition.json'),'utf8'));
const base=bundle.regions[0],other=bundle.regions[1],variant=bundle.challenges.find(r=>r.id===base.id);
const token=()=>randomBytes(32).toString('hex');
const choices=(r,kind='ai')=>r.rounds.map(q=>{const nearest=q.options[q.distance.indexOf(Math.min(...q.distance))];return{before:nearest,after:kind==='ai'?q.aiOption:nearest}});
const body=(r,kind)=>({regionId:r.id,edition:r.edition,consent:true,records:choices(r,kind)});
const route=r=>'/api/city?regionId='+r.id+'&datasetEdition='+r.edition,history=r=>'/api/city/history?regionId='+r.id;
const url='https://rankripple.test';
const CLI=path.join(HERE,'node_modules','wrangler','bin','wrangler.js');
const sourceFiles=['worker.mjs','backend.mjs','group_core.cjs','city_core.cjs','edition.json','wrangler.toml','package.json','build_cloudflare.mjs','build_experience.mjs','seo.mjs','template.html','experience.js','group_ui.js','journal.js','city_ui.js','review_ratings.json'];
function build(root,out){
 const output=execFileSync(process.execPath,[CLI,'deploy','--dry-run','--outdir',out],{cwd:root,encoding:'utf8',env:{...process.env,WRANGLER_SEND_METRICS:'false',WRANGLER_HIDE_BANNER:'true'}});
 assert.match(output,/dry-run: exiting/);assert.match(output,/Durable Object/);
}
function runtime(root,out,db){
 return new Miniflare(convertV4MiniflareOptions({
  name:'rankripple',modules:true,modulesRoot:out,scriptPath:path.join(out,'worker.js'),
  compatibilityDate:'2026-12-17',durableObjects:{RANKRIPPLE_STORE:{className:'RankRippleStore',useSQLite:true}},
  resourcePersistencePath:db,host:'127.0.0.1',port:0,
  assets:{directory:path.join(root,'cf-public'),binding:'ASSETS',run_worker_first:['/api/*'],routerConfig:{has_user_worker:true}}
 }));
}
function client(mf){
 return async function request(p,method='GET',data,auth,extra={}){
  const headers={...extra};if(data!==undefined)headers['Content-Type']='application/json';if(auth)headers.Authorization='Bearer '+auth;
  const response=await mf.dispatchFetch(url+p,{method,headers,body:data===undefined?undefined:JSON.stringify(data),redirect:'manual'});
  assert.equal(response.headers.get('cache-control'),'no-store',p);
  return {status:response.status,data:await response.json()};
 };
}
test('Cloudflare compiled Worker + actual local workerd SQLite Durable Object: assets, API, consent, room, persistence, candidate revision, withdrawal and cache isolation',{timeout:120000},async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'rr-cf-test-')),out=path.join(dir,'build'),db=path.join(dir,'storage'),initial=path.join(dir,'initial'),revision=path.join(dir,'revision'),out2=path.join(dir,'build2');let mf;
 try{
  mkdirSync(initial);
  symlinkSync(path.join(HERE,"node_modules"),path.join(initial,"node_modules"),"junction");
  for(const f of sourceFiles)copyFileSync(path.join(HERE,f),path.join(initial,f));
  copyFileSync(path.join(HERE,'test-fixtures','edition.json'),path.join(initial,'edition.json'));
  build(initial,out);
  mf=runtime(initial,out,db);let req=client(mf);
  const html=await mf.dispatchFetch(url+'/');assert.equal(html.status,200);assert.match(html.headers.get('content-security-policy'),/frame-ancestors 'none'/);assert.equal(html.headers.get('x-content-type-options'),'nosniff');assert.equal(await html.text(),readFileSync(path.join(initial,'cf-public','index.html'),'utf8'));
  // Crawl all public URLs through the actual asset server (not a fake static router).
  const robots=await mf.dispatchFetch(url+'/robots.txt');assert.equal(robots.status,200);assert.match(await robots.text(),/Sitemap:/);
  const map=await mf.dispatchFetch(url+'/sitemap.xml');assert.equal(map.status,200);
  const pages=[...(await map.text()).matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>new URL(m[1]).pathname);
  assert.ok(pages.length>4);
  for(const p of pages){
   const response=await mf.dispatchFetch(url+p,{redirect:'manual'});assert.equal(response.status,200,p);
   const content=await response.text();assert.match(content,/<h1>/);assert.match(content,/property="og:image"/);
   const image=new URL(content.match(/property="og:image" content="([^"]+)"/)[1]).pathname;
   const graphic=await mf.dispatchFetch(url+image);assert.equal(graphic.status,200,image);assert.match(graphic.headers.get('content-type'),/image\/png/);
  }
  assert.equal((await mf.dispatchFetch(url+'/cafes/not-a-region/')).status,404);
  const release=await mf.dispatchFetch(url+'/release.json');assert.equal(release.status,200);
  const metadata=await release.json();assert.equal(metadata.editionSha256,createHash('sha256').update(readFileSync(path.join(initial,'edition.json'))).digest('hex'));
  assert.deepEqual(metadata.regions.map(r=>r.week),bundle.regions.map(r=>r.week));
  for(const p of ['/edition.json','/backend.mjs','/.env','/package.json','/worker.mjs'])assert.equal((await mf.dispatchFetch(url+p)).status,404,p);
  assert.equal((await req('/api/health')).status,200);assert.equal((await req('/api/unknown')).status,404);assert.equal((await req(route(base))).data.status,'waiting');
  assert.equal((await req('/api/city','POST',body(base))).status,401);
  assert.equal((await req('/api/city','POST',{...body(base),consent:false},token())).status,400);
  assert.equal((await req('/api/city','POST',{...body(base),pad:'x'.repeat(5000)},token())).status,413);
  const users=Array.from({length:10},token);
  for(let i=0;i<9;i++){let r=await req('/api/city','POST',body(base),users[i]);assert.equal(r.status,200);assert.equal(r.data.status,'waiting')}
  assert.equal((await req(history(base))).data.weeks[0].status,'waiting');
  const result=await req('/api/city','POST',body(base),users[9]);assert.equal(result.status,200);assert.equal(result.data.records,10);assert.equal(result.data.factors.ai.after,100);
  // Private token status must never be cached or disclosed to another visitor.
  assert.equal((await req(route(base),'GET',undefined,users[0])).data.submitted,true);
  assert.equal((await req(route(base),'GET',undefined,token())).data.submitted,false);
  assert.equal((await req(route(base))).data.submitted,false);
  assert.equal((await req('/api/city','POST',body(base),users[0])).data.records,10);
  assert.equal((await req('/api/city','POST',body(variant),users[0])).data.error,'CITY_ALREADY_SUBMITTED');
  let h=(await req(history(base))).data;assert.equal(h.weeks[0].studies[0].records,10);const oldId=h.weeks[0].studies[0].studyId;
  assert.ok((await req(history(other))).data.weeks.every(w=>w.status==='waiting'));
  const user=token(),dups=await Promise.all([req('/api/city','POST',body(base),user),req('/api/city','POST',body(base,'same'),user)]);
  assert.deepEqual(dups.map(x=>x.status).sort(),[200,409]);assert.equal((await req(route(base))).data.records,11);
  // Room records remain separate and are accessible only to authorized members after submission.
  const room=await req('/api/rooms','POST',{regionId:base.id,edition:base.edition,consent:true});assert.equal(room.status,201);
  const p='/api/rooms/'+room.data.room.code,auth=room.data.token;
  const joined=await req(p+'/join','POST',{edition:base.edition,consent:true});assert.equal(joined.status,201);
  assert.equal((await req(p+'/submit','POST',{edition:base.edition,records:choices(base)},auth)).data.aggregate,null);
  assert.equal((await req(p+'/submit','POST',{edition:base.edition,records:choices(base)},joined.data.token)).data.aggregate.members,2);
  assert.equal((await req(p,'GET',undefined,token())).status,401);assert.equal((await req(p)).data.aggregate,undefined);
  assert.equal((await req(route(base))).data.records,11);
  // Restart workerd, not just the application instance; both room and city must persist.
  await mf.dispose();mf=runtime(initial,out,db);req=client(mf);
  assert.equal((await req(route(base))).data.records,11);assert.equal((await req(p,'GET',undefined,auth)).data.aggregate.members,2);
  // Build a new catalog in isolation; retain the same worker/class name and persisted database.
  mkdirSync(revision);
  symlinkSync(path.join(HERE,"node_modules"),path.join(revision,"node_modules"),"junction");
  for(const f of sourceFiles)copyFileSync(path.join(HERE,f),path.join(revision,f));
  writeFileSync(path.join(revision,'edition.json'),JSON.stringify({...bundle,challenges:bundle.challenges.filter(r=>r.edition!==variant.edition)}));
  build(revision,out2);
  await mf.dispose();mf=runtime(revision,out2,db);req=client(mf);
  assert.equal((await req(route(base))).data.status,'waiting');
  h=(await req(history(base))).data;assert.equal(h.weeks[0].studies[0].studyId,oldId);assert.equal(h.weeks[0].studies[0].records,11);
  assert.equal((await req(p,'GET',undefined,auth)).data.aggregate.members,2);
  // Withdraw two records while history has a cached ready aggregate; it must immediately become hidden.
  await req('/api/city','DELETE',undefined,users[0]);assert.equal((await req(history(base))).data.weeks[0].studies[0].records,10);
  await req('/api/city','DELETE',undefined,users[1]);assert.equal((await req(history(base))).data.weeks[0].status,'waiting');
  assert.equal((await req(p+'/member','DELETE',undefined,auth)).data.withdrawn,true);
  assert.equal((await req(p,'GET',undefined,auth)).status,401);
  assert.equal((await req(p,'GET',undefined,joined.data.token)).data.aggregate,null);
  // Storage replay after second restart must not restore withdrawn records.
  await mf.dispose();mf=runtime(revision,out2,db);req=client(mf);assert.equal((await req(history(base))).data.weeks[0].status,'waiting');
  assert.equal((await req(p,'GET',undefined,auth)).status,401);
  // Public client-provided internal identity header cannot split write quota.
  const rates=await Promise.all(Array.from({length:36},(_,i)=>req('/api/city','POST',{consent:false},undefined,{'x-rankripple-client-ip':'10.2.0.'+i})));
  assert.equal(rates.filter(r=>r.status===429).length,1);
 }finally{if(mf)await mf.dispose();rmSync(dir,{recursive:true,force:true})}
});
