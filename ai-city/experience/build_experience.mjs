import fs from 'node:fs';
import GroupCore from './group_core.cjs';
import {metadata,homeMeta,homeMarkup,ORIGIN} from './seo.mjs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL,fileURLToPath} from 'node:url';
const dir=path.dirname(fileURLToPath(import.meta.url));
const [sourceRoot=path.join(dir,'../web'),output=path.join(dir,'preview.html'),pinnedFile=path.join(dir,'edition.json')]=process.argv.slice(2);
function renderPreview(bundle,output){
const template=fs.readFileSync(path.join(dir,'template.html'),'utf8'),js=['group_core.cjs','city_core.cjs','group_ui.js','journal.js','city_ui.js','experience.js'].map(f=>fs.readFileSync(path.join(dir,f),'utf8')).join('\n');
const html=template.replace('__SEO_META__',()=>metadata(homeMeta)).replace('__STATIC_HOME__',()=>homeMarkup(bundle)).replace('__BUNDLE__',JSON.stringify(bundle).replace(/</g,'\\u003c')).replace('__SCRIPT__',()=>js).replaceAll('__PUBLIC_ORIGIN__',ORIGIN);
if(html.includes('__BUNDLE__')||html.includes('__SCRIPT__')||html.includes('__SEO_META__')||html.includes('__STATIC_HOME__'))throw Error('치환 실패');
fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output+'.tmp',html);fs.renameSync(output+'.tmp',output);
console.log('Saved',output,Buffer.byteLength(html));
}
if(sourceRoot==='--pinned'){
 const edition=JSON.parse(fs.readFileSync(pinnedFile,'utf8'));
 if(edition.schema!==2||!Array.isArray(edition.regions)||!edition.regions.some(r=>!r.unavailable)||[...edition.regions.filter(r=>!r.unavailable),...(edition.challenges??[])].some(r=>!GroupCore.validSelectionPolicy(r)))throw Error('유효한 스냅샷 없음');
 renderPreview(edition,output);
 process.exit(0);
}
const {buildPool,validateStoredRegion,validLocation}=await import(pathToFileURL(path.resolve(sourceRoot,'sim.mjs')));
const read=name=>JSON.parse(fs.readFileSync(path.join(sourceRoot,'data',name+'.json'),'utf8'));
const catalog=read('regions'),locations=read('locations'),comparisons=read('comparisons');
const cleanName=s=>String(s).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const distance=(a,b)=>111195*Math.hypot(a.lat-b.lat,(a.lon-b.lon)*Math.cos((a.lat+b.lat)/2*Math.PI/180));
const enc=s=>JSON.stringify(s);
function canonical(s){return createHash('sha256').update(enc(s)).digest('hex').slice(0,12).toUpperCase();}
const titles=[
 ['meet','친구와의 약속','약속 시간까지 10분!','친구와 {region}에서 만나기로 했어요. 시간이 촉박한 상황에서 이동 거리와 리뷰를 보고 세 후보 중 골라주세요.'],
 ['alone','혼자 보내는 오후','시간 여유가 생긴 오후','혼자 여유롭게 쉬고 싶어요. 이동 거리에 조금 여유가 있으니 리뷰의 평점과 평가 수까지 고려해 골라주세요.'],
 ['date','데이트','처음 가보는 골목에서 데이트','둘 다 처음 방문하는 골목이에요. 이동 부담과 리뷰의 신뢰도를 함께 고려해 두 사람이 만족할 곳을 골라주세요.']
];
const challenges=[];
const ratingFile=path.join(dir,'review_ratings.json');
const ratings=new Map();
if(fs.existsSync(ratingFile)){
 const data=JSON.parse(fs.readFileSync(ratingFile,'utf8'));
 if(data.schema!==1||data.provider!=='다이닝코드'||!Array.isArray(data.entries))throw Error('리뷰 자료 형식 오류');
 for(const v of data.entries){
  if(!v.shopId||ratings.has(v.shopId)||!Number.isFinite(v.rating)||v.rating<1||v.rating>5||!Number.isInteger(v.count)||v.count<1||!/^\d{4}-\d{2}-\d{2}$/.test(v.checkedOn)||new URL(v.sourceUrl).origin!=='https://www.diningcode.com')throw Error('리뷰 자료 검증 실패');
  ratings.set(v.shopId,v);
 }
}
function reviewFor(s){
 const v=ratings.get(s.id);
 if(!v||cleanName(v.name)!==cleanName(s.name)||cleanName(v.address)!==cleanName(s.location.address))return null;
 return {provider:'다이닝코드',rating:v.rating,count:v.count,sourceUrl:v.sourceUrl,checkedOn:v.checkedOn};
}
function anchorOf(group){return {lat:group.reduce((a,s)=>a+s.location.lat,0)/3,lon:group.reduce((a,s)=>a+s.location.lon,0)/3}}
const roundedDistance=(a,b)=>Math.round(distance(a,b)/10)*10;
function makeRegion(r){
 validateStoredRegion(r);const pool=buildPool(r,locations,comparisons,'expanded');
 const usedNames=new Set(),usedAddresses=new Set();
 const located=pool.shops.filter(s=>s.mentions!==null&&s.observation==='measured'&&validLocation(s.location)).filter(s=>{
   let name=cleanName(s.name),address=cleanName(s.location.address);
   // Exact same address is not enough to prove separate premises. Keep one candidate for this experiment.
   if(usedNames.has(name)||usedAddresses.has(address))return false;usedNames.add(name);usedAddresses.add(address);return true;
 });
 const available=located.length;
 let n=Math.min(3,Math.floor(available/3));
 if(n<1)return {id:r.id,name:r.name,unavailable:true,reason:'위치와 언급을 함께 검증한 후보가 3곳 미만입니다.'};
 const ranked=[...located].sort((a,b)=>b.mentions-a.mentions||a.id.localeCompare(b.id));
 const sample=(xs,cap)=>xs.length<=cap?xs:Array.from({length:cap},(_,i)=>xs[Math.round(i*(xs.length-1)/(cap-1))]);
 const primary=sample(ranked.filter(s=>s.group==='primary'&&GroupCore.isStrongAI(s.mentions,r.trials)),24);
 const others=sample(ranked.filter(s=>GroupCore.isWeakComparison(s.mentions,r.trials)),64);
 const trioKey=g=>g.map(x=>x.id).sort().join('|');
 const triples=[];
 for(const h of primary)for(let i=0;i<others.length;i++)for(let j=i+1;j<others.length;j++){
  const m=others[i],l=others[j];
  if(m.id===h.id||l.id===h.id||!GroupCore.strongContrast(h.mentions,m.mentions,r.trials)||!GroupCore.strongContrast(h.mentions,l.mentions,r.trials))continue;
  const g=[h,m,l],a=anchorOf(g),dist=g.map(s=>roundedDistance(a,s.location));
  if(dist[0]<=Math.min(dist[1],dist[2]))continue;
  const outside=[m,l].filter(s=>s.group==='comparison').length;
  const missing=g.filter(s=>!reviewFor(s)).length;
  const cost=distance(h.location,m.location)+distance(h.location,l.location)+distance(m.location,l.location)+(2-outside)*850+missing*1200;
  triples.push({g,key:trioKey(g),cost});
 }
 const usedTrios=new Set(),usage=new Map(),setKeys=new Set();
 let last=new Set();
 function pick(){
  const scored=triples.filter(t=>!usedTrios.has(t.key)).map(t=>({...t,score:t.cost+t.g.reduce((a,x)=>a+1800*(usage.get(x.id)||0)+(last.has(x.id)?2400:0),0)})).sort((a,b)=>a.score-b.score||a.key.localeCompare(b.key));
  // Explore disjoint trios in score order rather than getting stuck with
  // the same union of stores. Bounded work for future expanded datasets.
  let visits=0;const budget=100000,chosen=[],busy=new Set();
  function search(start){
   if(chosen.length===n){
    const key=[...busy].sort().join('|');
    if(available>n*3&&setKeys.has(key))return null;
    setKeys.add(key);return [...chosen];
   }
   if(scored.length-start<n-chosen.length)return null;
   for(let i=start;i<scored.length&&visits<budget;i++){
    visits++;const t=scored[i];if(t.g.some(x=>busy.has(x.id)))continue;
    chosen.push(t);t.g.forEach(x=>busy.add(x.id));
    const result=search(i+1);if(result)return result;
    chosen.pop();t.g.forEach(x=>busy.delete(x.id));
   }
   return null;
  }
  return search(0);
 }
 function remember(picked){
  last=new Set(picked.flatMap(t=>t.g.map(x=>x.id)));
  last.forEach(id=>usage.set(id,(usage.get(id)||0)+1));
  picked.forEach(t=>usedTrios.add(t.key));
 }
 let picked;
 while(n>0&&!(picked=pick()))n--;
 if(!picked)return {id:r.id,name:r.name,unavailable:true,reason:'AI 언급 비율과 거리의 차이가 충분한 후보 조합이 부족합니다.'};
 function makeEntry(best){
 const selected=best.flat(),unique=new Set(selected.map(s=>s.id));if(unique.size!==n*3)throw Error('후보 중복');
 const ordered=[...selected].sort((a,b)=>a.id.localeCompare(b.id)); // Stable order, not ranked display.
 const models=r.models.filter(m=>m.trials>0).map(m=>({id:m.id,name:m.name,trials:m.trials}));
 if(models.reduce((a,m)=>a+m.trials,0)!==r.trials)throw Error('분모 불일치');
 const shops=ordered.map((s,i)=>({id:i,genrankId:s.id,name:s.name,mentions:s.mentions,group:s.group,lat:s.location.lat,lon:s.location.lon,address:s.location.address,addressUrl:s.location.address_url,coordinateUrl:s.location.coordinate_url,modelMentions:models.map(m=>s.model_mentions[m.id]??0),review:reviewFor(s)}));
 const index=new Map(shops.map(s=>[s.genrankId,s.id]));
 const rounds=best.map((group,i)=>{
   const [id,label,title,question]=titles[i],anchor=anchorOf(group);
   const options=group.map(s=>index.get(s.id)).sort((a,b)=>canonical([r.id,r.week,id,shops[a].genrankId]).localeCompare(canonical([r.id,r.week,id,shops[b].genrankId])));
   return {id,label,title:title.replace('{region}',r.name),question:question.replace('{region}',r.name),focus:['distance','review','balance'][i],anchor,options,aiOption:index.get(group[0].id),distance:options.map(id=>roundedDistance(anchor,shops[id]))};
 });
 const entry={protocol:"ai-distance-review-v1",selectionPolicy:GroupCore.CONTRAST_POLICY,id:r.id,name:r.name,week:r.week,from_week:r.from_week,source_url:r.source_url,question_url:r.question_url,trials:r.trials,models,shops,rounds,eligible:available,measuredComparison:located.filter(s=>s.group==='comparison').length,selectionComparison:shops.filter(s=>s.group==='comparison').length};
 if(!GroupCore.validSelectionPolicy(entry))throw Error("추천 대비 조건 검증 실패");
 // Observation index is extra journal evidence, not a change to room identity.
 entry.edition=canonical(entry);
 if(Array.isArray(r.observed_entities)){
   const seen=new Set(),observations=[];
   for(const s of r.observed_entities){
     if(!s||typeof s.id!=="string"||!s.id||seen.has(s.id)||!Number.isInteger(s.mentions)||s.mentions<0||s.mentions>r.trials)throw Error("전체 관측 매장 검증 실패");
     seen.add(s.id);observations.push({id:s.id,mentions:s.mentions});
   }
   // Incomplete observations are allowed only if all experiment candidates agree.
   if(shops.every(s=>observations.some(o=>o.id===s.genrankId&&o.mentions===s.mentions)))entry.observations=observations.sort((a,b)=>a.id.localeCompare(b.id));
 }
 return entry;
 }
 const base=makeEntry(picked.map(t=>t.g));
 remember(picked);
 for(let k=2;k<=8;k++){
  picked=pick();if(!picked)break;
  const entry=makeEntry(picked.map(t=>t.g));
  if(entry.edition===base.edition||challenges.some(c=>c.edition===entry.edition))break;
  entry.datasetEdition=base.edition;entry.challengeNumber=k;
  challenges.push(entry);remember(picked);
 }
 return base;
}
const regions=catalog.regions.map(r=>{try{return makeRegion(r)}catch(e){console.error('지역 제외:',r.id,e.message);return {id:r.id,name:r.name,unavailable:true,reason:'데이터 검증에 실패했습니다.'}}});
if(!regions.some(r=>!r.unavailable))throw Error('실험에 사용할 유효한 지역 없음 — 이전 파일을 유지하세요.');
const bundle={schema:2,regions,challenges:challenges.filter(c=>regions.some(r=>!r.unavailable&&r.id===c.id&&r.edition===c.datasetEdition))};
for(const r of regions)console.log(r.name,r.unavailable?r.reason:`${r.shops.length}곳(상위 밖 ${r.selectionComparison}곳), ${r.rounds.length}회, ${r.edition}`,r.rounds?.map(g=>g.options.map(i=>r.shops[i].name+' ('+r.shops[i].mentions+')').join(' / ')));
for(const r of regions.filter(x=>!x.unavailable))console.log(r.name, "조합 수",1+bundle.challenges.filter(c=>c.id===r.id).length);
renderPreview(bundle,output);
fs.writeFileSync(path.join(dir,'edition.json'),JSON.stringify(bundle,null,2)+'\n');

