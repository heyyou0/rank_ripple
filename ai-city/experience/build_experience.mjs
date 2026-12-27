import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL,fileURLToPath} from 'node:url';
const dir=path.dirname(fileURLToPath(import.meta.url));
const [sourceRoot=path.join(dir,'../web'),output=path.join(dir,'preview.html')]=process.argv.slice(2);
function renderPreview(bundle,output){
const template=fs.readFileSync(path.join(dir,'template.html'),'utf8'),js=['group_core.cjs','group_ui.js','experience.js'].map(f=>fs.readFileSync(path.join(dir,f),'utf8')).join('\n');
const html=template.replace('__BUNDLE__',JSON.stringify(bundle).replace(/</g,'\\u003c')).replace('__SCRIPT__',()=>js);
if(html.includes('__BUNDLE__')||html.includes('__SCRIPT__'))throw Error('치환 실패');
fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output+'.tmp',html);fs.renameSync(output+'.tmp',output);
console.log('Saved',output,Buffer.byteLength(html));
}
if(sourceRoot==='--pinned'){
 const edition=JSON.parse(fs.readFileSync(path.join(dir,'edition.json'),'utf8'));
 if(edition.schema!==2||!Array.isArray(edition.regions)||!edition.regions.some(r=>!r.unavailable))throw Error('유효한 스냅샷 없음');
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
 ['meet','친구와의 약속','친구와 {region}에서 만나요.','세 후보 중 함께 이야기하고 싶은 카페를 골라주세요.'],
 ['alone','혼자 보내는 오후','혼자만의 오후가 생겼어요.','잠시 쉬어갈 곳을 골라주세요.'],
 ['date','데이트','함께 시간을 보내고 싶어요.','함께 방문하고 싶은 카페를 골라주세요.']
];
function makeRegion(r){
 validateStoredRegion(r);const pool=buildPool(r,locations,comparisons,'expanded');
 const usedNames=new Set(),usedAddresses=new Set();
 const located=pool.shops.filter(s=>s.mentions!==null&&s.observation==='measured'&&validLocation(s.location)).filter(s=>{
   let name=cleanName(s.name),address=cleanName(s.location.address);
   // Exact same address is not enough to prove separate premises. Keep one candidate for this experiment.
   if(usedNames.has(name)||usedAddresses.has(address))return false;usedNames.add(name);usedAddresses.add(address);return true;
 });
 const available=located.length,n=Math.min(3,Math.floor(available/3));
 if(n<1) return {id:r.id,name:r.name,unavailable:true,reason:'위치와 언급을 함께 검증한 후보가 3곳 미만입니다.'};
 // Prefer measured non-top candidates, never treat unverified public businesses as zero mentions.
 const ranked=[...located].sort((a,b)=>b.mentions-a.mentions||a.id.localeCompare(b.id));
 const high=ranked.slice(0,n);const others=ranked.filter(s=>!high.includes(s));
 let low=others.filter(s=>s.group!=='primary').sort((a,b)=>a.mentions-b.mentions||a.id.localeCompare(b.id));
 if(low.length<n){for(const s of [...others].reverse())if(!low.includes(s)&&low.length<n)low.push(s)}
 let mid=others.filter(s=>!low.includes(s));
 if(mid.length<n){const spare=low.slice(n);mid.push(...spare);low=low.slice(0,n)}
 // Joint matching minimizes pairwise distance while assigning distinct high/mid/low stores to each round.
 let best=null,bestCost=Infinity;
 const recurse=(i,usedMid,usedLow,acc,cost)=>{
   if(cost>bestCost)return;
   if(i===n){if(cost<bestCost){bestCost=cost;best=acc.slice()}return}
   for(const m of mid)if(!usedMid.has(m.id))for(const l of low)if(!usedLow.has(l.id)&&l.id!==m.id){
      let h=high[i],locs=[h.location,m.location,l.location],v=distance(locs[0],locs[1])+distance(locs[0],locs[2])+distance(locs[1],locs[2]);
      usedMid.add(m.id);usedLow.add(l.id);acc.push([h,m,l]);recurse(i+1,usedMid,usedLow,acc,cost+v);acc.pop();usedMid.delete(m.id);usedLow.delete(l.id)
   }
 };
 recurse(0,new Set(),new Set(),[],0);
 if(!best)throw Error('후보 그룹 생성 실패: '+r.id);
 const selected=best.flat(),unique=new Set(selected.map(s=>s.id));if(unique.size!==n*3)throw Error('후보 중복');
 const ordered=[...selected].sort((a,b)=>a.id.localeCompare(b.id)); // Stable order, not ranked display.
 const models=r.models.filter(m=>m.trials>0).map(m=>({id:m.id,name:m.name,trials:m.trials}));
 if(models.reduce((a,m)=>a+m.trials,0)!==r.trials)throw Error('분모 불일치');
 const shops=ordered.map((s,i)=>({id:i,genrankId:s.id,name:s.name,mentions:s.mentions,group:s.group,lat:s.location.lat,lon:s.location.lon,address:s.location.address,addressUrl:s.location.address_url,coordinateUrl:s.location.coordinate_url,modelMentions:models.map(m=>s.model_mentions[m.id]??0)}));
 const index=new Map(shops.map(s=>[s.genrankId,s.id]));
 const rounds=best.map((group,i)=>{
   const [id,label,title,question]=titles[i],anchor={lat:group.reduce((a,s)=>a+s.location.lat,0)/3,lon:group.reduce((a,s)=>a+s.location.lon,0)/3};
   const options=group.map(s=>index.get(s.id)).sort((a,b)=>canonical([r.id,r.week,id,shops[a].genrankId]).localeCompare(canonical([r.id,r.week,id,shops[b].genrankId])));
   return {id,label,title:title.replace('{region}',r.name),question,anchor,options,distance:options.map(id=>Math.round(distance(anchor,shops[id])/10)*10)};
 });
 const entry={id:r.id,name:r.name,week:r.week,from_week:r.from_week,source_url:r.source_url,question_url:r.question_url,trials:r.trials,models,shops,rounds,eligible:available,measuredComparison:located.filter(s=>s.group==='comparison').length,selectionComparison:shops.filter(s=>s.group==='comparison').length};
 entry.edition=canonical(entry);return entry;
}
const regions=catalog.regions.map(r=>{try{return makeRegion(r)}catch(e){console.error('지역 제외:',r.id,e.message);return {id:r.id,name:r.name,unavailable:true,reason:'데이터 검증에 실패했습니다.'}}});
if(!regions.some(r=>!r.unavailable))throw Error('실험에 사용할 유효한 지역 없음 — 이전 파일을 유지하세요.');
const bundle={schema:2,regions};
for(const r of regions)console.log(r.name,r.unavailable?r.reason:`${r.shops.length}곳(상위 밖 ${r.selectionComparison}곳), ${r.rounds.length}회, ${r.edition}`,r.rounds?.map(g=>g.options.map(i=>r.shops[i].name+' ('+r.shops[i].mentions+')').join(' / ')));
renderPreview(bundle,output);
fs.writeFileSync(path.join(dir,'edition.json'),JSON.stringify(bundle,null,2)+'\n');

