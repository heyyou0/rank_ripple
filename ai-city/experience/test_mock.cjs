const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),{createCanvas}=require('@napi-rs/canvas');
const path=require('node:path');
const html=fs.readFileSync(process.argv[2]||path.join(__dirname,'preview.html'),'utf8');
const code=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
let DOM={},classes=[],regions=[],vw=1440,canvasPaths=[];
class E{
 constructor(id='',tag='div'){this.id=id;this.tag=tag;this.attrs={};this.events={};this.dataset={};this._html='';this.textContent='';this.value='';this.children=[];this.classList={toggle:(k,on)=>this.attrs[k]=on,add:k=>this.attrs[k]=true,remove:k=>this.attrs[k]=false};if(tag==='canvas'){this.c=createCanvas(10,10);canvasPaths.push(this)}}
 set innerHTML(s){this._html=s;if(this.id==='main'){for(const k of Object.keys(DOM))if(!['main','steps','homeBtn','aboutBtn','modalRoot','toast'].includes(k))delete DOM[k];classes=[];regions=[]}
  for(const m of s.matchAll(/<(\w+)\b([^>]*\bid="([^"]+)"[^>]*)>/g)){let [,tag,attrs,id]=m,e=new E(id,tag);e.disabled=/\bdisabled\b/.test(attrs);let cl=attrs.match(/class="([^"]*)"/);if(cl)cl[1].split(/\s+/).forEach(k=>e.attrs[k]=true);let val=attrs.match(/\bvalue="([^"]*)"/);if(val)e.value=val[1];let t=s.match(new RegExp('<textarea[^>]*id="'+id+'"[^>]*>([^<]*)<'));if(t)e.value=t[1];DOM[id]=e;}
  if(this.id==='main'){for(const m of s.matchAll(/<button[^>]*class="choice[^"]*"[^>]*data-id="(\d+)"[^>]*>/g)){let e=new E('','button');e.dataset.id=m[1];e.check=new E('','span');classes.push(e)}for(const m of s.matchAll(/<button[^>]*class="region-option[^"]*"[^>]*data-region="([^"]+)"[^>]*>/g)){let e=new E('','button');e.dataset.region=m[1];regions.push(e)}}
 }
 get innerHTML(){return this._html} setAttribute(k,v){this.attrs[k]=v}
 querySelector(s){if(s==='.check')return this.check;if(s.startsWith('#'))return DOM[s.slice(1)];return null}
 querySelectorAll(s){return s==='.choice'?classes:s==='.region-option'?regions:[]}
 addEventListener(e,f){this.events[e]=f}focus(){}select(){}appendChild(e){this.children.push(e)}
 get width(){return this.c?.width}set width(v){this.c.width=v}get height(){return this.c?.height}set height(v){this.c.height=v}
 getBoundingClientRect(){let small=this.id==='cityBase'||this.id==='cityAfter';if(vw<=620&&small&&DOM[this.id==='cityBase'?'baseCityWrap':'afterCityWrap']?.attrs['off-mobile'])return{width:0,height:0};let w=vw<=420?(vw-45):(small?360:560);return{width:w,height:Math.round(w/(small?1.16:this.id==='heroCity'?1.13:1.36))}}
 getContext(t){const c=this.c.getContext(t);return new Proxy(c,{get(target,k){if(k==='ellipse')return (...args)=>{if(args[2]<0||args[3]<0)throw new Error('IndexSizeError: negative ellipse radius');return target.ellipse(...args)};if(k==='arc')return (...args)=>{if(args[2]<0)throw new Error('IndexSizeError: negative arc radius');return target.arc(...args)};const val=Reflect.get(target,k,target);return typeof val==='function'?val.bind(target):val},set(target,k,v){return Reflect.set(target,k,v,target)}})}
}
function boot(width,script=code,reduced=true,opts={}){let time=1000,frameId=0,frames=new Map();vw=width;DOM={};classes=[];regions=[];canvasPaths=[];for(const k of ['main','steps','homeBtn','aboutBtn','modalRoot','toast'])DOM[k]=new E(k);const document={querySelector:s=>DOM[s.slice(1)]||null,querySelectorAll:s=>s==='.choice'?classes:s==='.region-option'?regions:[],addEventListener(){},createElement:t=>new E('',t),execCommand:()=>true};const cx={console,document,matchMedia:()=>({matches:reduced}),ResizeObserver:class{observe(){}disconnect(){}},performance:{now:()=>time},requestAnimationFrame:fn=>{frames.set(++frameId,fn);return frameId},cancelAnimationFrame:id=>frames.delete(id),window:{devicePixelRatio:1,scrollTo(){},isSecureContext:false,location:opts.location,localStorage:opts.storage,crypto:opts.crypto},navigator:{},setTimeout:()=>0,clearTimeout:()=>{},Math,Array,Number,JSON,Set,Map,URL,AbortController,fetch:opts.fetch};vm.createContext(cx);vm.runInContext(script,cx);return{run:s=>vm.runInContext(s,cx),click:id=>(DOM[id].onclick||DOM[id].events.click)(),flush:(ms=100)=>{time+=ms;let batch=[...frames.entries()];for(let [id,f] of batch)if(frames.delete(id))f(time)},pending:()=>frames.size}}
function journey(width,region){let {run,click,flush}=boot(width);if(region===1)regions[1].onclick();assert.equal(run('edition().name'),region?'강남':'성수');assert.ok(run('edition().selectionComparison')>=0);
 
 click('start');assert.equal(DOM.next.disabled,true);assert.match(DOM.main.innerHTML,/scenario-context/);
 for(let i=0;i<3;i++){
   assert.equal(classes.length,3);assert.equal((DOM.main.innerHTML.match(/class="review-fact/g)||[]).length,3);assert.ok(!DOM.main.innerHTML.includes('role-chip'));assert.ok(!DOM.main.innerHTML.includes('model-pill'));assert.ok(!DOM.main.innerHTML.includes('/24회'));assert.ok(DOM.main.innerHTML.includes('직선거리'));assert.equal((DOM.main.innerHTML.match(/class="facts distance"/g)||[]).length,3);assert.match(DOM.main.innerHTML,/<span>직선거리<\/span><b>(약 [0-9,]+m|10m 미만)<\/b>/);assert.ok(!DOM.main.innerHTML.includes('직선거리 약</span>'));assert.equal(run('distanceLabel(100)'),'직선거리 약 100m');assert.equal(run('distanceLabel(0)'),'직선거리 10m 미만');
   const order=JSON.parse(run('JSON.stringify([...scenarios()[state.round].options].sort((a,b)=>getShops()[a].mentions-getShops()[b].mentions))'));const before=order[0],after=i===0?order[order.length-1]:before;classes.find(b=>Number(b.dataset.id)===before).onclick();assert.equal(DOM.next.disabled,false);assert.match(DOM.selectionStatus.textContent,/선택한 카페:/);click('next');assert.equal(DOM.next.disabled,true);
   assert.match(DOM.main.innerHTML,/AI 답변 언급/);assert.equal((DOM.main.innerHTML.match(/class="role-chip role-ai"/g)||[]).length,1);assert.equal((DOM.main.innerHTML.match(/class="role-chip role-other"/g)||[]).length,2);assert.match(DOM.main.innerHTML,/리뷰 평점 출처 · 다이닝코드/);assert.equal((DOM.main.innerHTML.match(/class="model-pill/g)||[]).length,3*run('edition().models.length'));assert.ok(DOM.main.innerHTML.includes('출처: GenRank.com'));
   classes.find(b=>Number(b.dataset.id)===after).onclick();click('next')
 }
 assert.equal(run('summarize(state.records).changed'),1);assert.equal(run('summarize(state.records).kept'),2);assert.equal(run('summarize(state.records).toward'),1);assert.match(DOM.main.innerHTML,/3번 중 2번은 처음 고른 카페를 유지했어요/);assert.match(DOM.main.innerHTML,/바꾼 1번의 선택은 언급이 더 많은 카페로 이동했어요/);assert.equal(run('complete()'),true);assert.ok(DOM.main.innerHTML.includes('지도 검색'));assert.equal((DOM.main.innerHTML.match(/class="round-actions"/g)||[]).length,3);
 click('viewBefore');assert.match(DOM.personalTag.textContent,/공개 전/);click('viewAfter');
 click('toLab');assert.equal(run('state.labMode'),'personal');assert.equal(run('state.lastProjection.followers'),72);assert.equal(run('state.lastProjection.changed'),24);assert.equal(run('state.lastProjection.toward'),24);assert.match(DOM.projectionOutcome.innerHTML,/24<small>/);assert.ok(DOM.cityAfter.width>10);assert.match(DOM.projectionPaths.innerHTML,/24명/);
 click('personalAll');flush();assert.equal(run('state.lastProjection.changed'),40);assert.equal(run('state.lastProjection.followers'),120);
 click('personalZero');flush();assert.equal(run('state.lastProjection.changed'),0);assert.match(DOM.projectionPaths.innerHTML,/이동하는 가상 소비자가 없습니다/);
 click('personalHalf');flush();assert.equal(run('state.lastProjection.changed'),20);assert.equal(run('state.lastProjection.followers'),60);
 click('mobileBase');assert.ok(DOM.cityBase.width>10);click('mobileAfter');click('replayLab');assert.ok(DOM.cityAfter.width>10);
 click('modeSandbox');assert.equal(run('state.labMode'),'sandbox');click('modePersonal');assert.equal(run('state.lastProjection.followers'),60);click('nextSandbox');
 assert.equal(run('state.lastLab.a.reduce((a,b)=>a+b,0)'),120);assert.equal(run('state.lastLab.b.reduce((a,b)=>a+b,0)'),120);assert.equal(run('state.lastLab.using'),72);assert.ok(DOM.cityAfter.width>10);assert.equal(DOM.cityBase.width,width<=620?10:360);
 DOM.adoption.oninput({target:{value:'0'}});flush();assert.equal(run('state.lastLab.changed'),0);
 DOM.adoption.oninput({target:{value:'100'}});flush();assert.equal(run('state.lastLab.using'),120);
 DOM.removed.onchange({target:{value:String(run('edition().rounds[0].aiOption'))}});flush();assert.ok(DOM.intervention.innerHTML.includes('어디로 이동할까'));if(run('state.lastLab.interventionMoves')>0)assert.match(DOM.intervention.innerHTML,/class="flow-arrow"/);assert.match(DOM.compareRows.innerHTML,/width:100%/);assert.match(DOM.main.innerHTML,/실제 매장 위치/);
 DOM.model.onchange({target:{value:'2'}});flush();assert.equal(run('state.lastLab.trials'),run('edition().models[2].trials'));
 DOM.scope.onchange({target:{value:'scenario'}});flush();assert.ok(run('state.lastLab.after.every((id,i)=>edition().rounds[i%countRounds()].options.includes(id))'));
 click('mobileBase');assert.ok(DOM.cityBase.width>10);click('mobileAfter');assert.ok(DOM.cityAfter.width>10);click('replayLab');assert.match(DOM.labAnimationNote.textContent,/추천 없는 도시/);
 click('resetLab');assert.equal(run('state.adoption'),60);click('rerun');flush();assert.equal(run('state.lastLab.n'),120);
 click('toShareLab');let v=DOM.myCode.value;assert.match(v,/^RR2-[0-9A-F]{12}-/);
 DOM.friendCode.value='RR2-bad-9999';click('compareFriend');assert.ok(DOM.main.innerHTML.includes('올바르지'));
 DOM.friendCode.value=v;click('compareFriend');assert.ok(DOM.main.innerHTML.includes('두 사람의 선택 변화'));assert.equal(run('state.friend.length'),3);
 // Same selections encoded for a different region or modified edition must not be accepted.
 assert.equal(run('decode('+JSON.stringify(v.replace(/RR2-[0-9A-F]{12}/,'RR2-000000000000'))+')'),null);
 click('again');assert.equal(DOM.next.disabled,true);
 console.log('PASS mock DOM '+width+'px '+(region?'강남':'성수')+' entire journey, region-scoped friend code, model/scope/zero, canvas');
}
for(const w of [1440,390,320])for(const r of [0,1])journey(w,r);
let {run}=boot(1440);let tests=0;
for(const region of [0,1])for(const model of [-1,...Array.from({length:run('VALID['+region+'].models.length')},(_,i)=>i)])for(const scope of ['city','scenario'])for(const adoption of [0,50,100])for(const removed of [-1,0,1,2,3,4,5,6,7,8]){
 const expr=`simulate(VALID[${region}],{seed:42,model:${model},adoption:${adoption},removed:${removed},scope:${JSON.stringify(scope)},personal:false},[])`;
 const r=run(expr);assert.equal(r.a.reduce((a,b)=>a+b,0),120);assert.equal(r.b.reduce((a,b)=>a+b,0),120);assert.equal(r.ref.reduce((a,b)=>a+b,0),120);
 assert.equal(JSON.stringify(r),JSON.stringify(run(expr)));
 if(adoption===0){assert.equal(r.changed,0);assert.equal(r.interventionMoves,0)}
 assert.equal(r.using,Math.round(120*adoption/100));if(removed<0)assert.equal(r.interventionMoves,0);else{
 assert.ok(r.b[removed]<=r.ref[removed]);assert.ok(r.b.every((v,j)=>j===removed||v>=r.ref[j]));
 assert.ok(r.reference.every((v,i)=>v===removed||v===r.after[i]));assert.equal(r.flows.flat().reduce((a,b)=>a+b,0),r.interventionMoves);
 }
 tests++;
}
// malformed data is rejected; optional unrelated extra regions do not poison valid regions
assert.equal(run('validate({...VALID[0],trials:0})'),false);assert.equal(run('validate({...VALID[0],shops:VALID[0].shops.map((s,i)=>i===0?{...s,mentions:s.mentions+1}:s)})'),false);
assert.equal(run('validate({...VALID[0],rounds:VALID[0].rounds.map((s,i)=>i===0?{...s,options:[0,0,0]}:s)})'),false);
for(let n=1;n<=3;n++)for(let kept=0;kept<=n;kept++)for(let toward=0;toward<=n-kept;toward++)for(let away=0;away<=n-kept-toward;away++){const changed=n-kept,equal=changed-toward-away;const m=run('resultMessage('+JSON.stringify({changed,kept,toward,away,equal})+','+n+')');assert.ok(m.headline&&m.detail);if(kept===n)assert.match(m.headline,/모두 처음 고른 카페를 유지/);if(kept===0)assert.match(m.headline,/모두 다른 카페로 바꿨어요/);if(changed===1&&toward===1)assert.match(m.detail,/더 많은 카페/)}
{
 const fixtures=run(`JSON.stringify((()=>{const r={protocol:"ai-distance-review-v1",shops:[{review:{provider:"다이닝코드",rating:4,count:3,sourceUrl:"https://www.diningcode.com/a",checkedOn:"2026-12-27"}},{review:{provider:"다이닝코드",rating:5,count:4,sourceUrl:"https://www.diningcode.com/b",checkedOn:"2026-12-27"}},{review:{provider:"다이닝코드",rating:5,count:5,sourceUrl:"https://www.diningcode.com/c",checkedOn:"2026-12-27"}}],rounds:[{options:[0,1,2],aiOption:0,distance:[120,60,60]}]};const records=[{before:1,after:0}],all=factorStats(r,records);r.shops[2].review=null;return [all,factorStats(r,records)]})())`);
 const [complete,missing]=JSON.parse(fixtures);
 assert.deepEqual(complete.ai,{before:0,after:1,n:1});assert.deepEqual(complete.nearest,{before:1,after:0,n:1});assert.deepEqual(complete.review,{before:1,after:0,n:1});assert.equal(complete.distBefore,60);assert.equal(complete.distAfter,120);assert.deepEqual(missing.review,{before:0,after:0,n:0});
 console.log("PASS factor counts, tie-aware distance and ratings, incomplete review exclusion");
}
console.log('PASS all result combinations for 1–3 rounds');
console.log('PASS',tests,'paired simulation conditions, totals, determinism, removal monotonicity, invalid payloads');

// Non-reduced-motion real canvas: before, during and after have visibly different rasters;
// hiding a mobile canvas must cancel its RAF and reopening it must render again.
{
 let {run,click,flush,pending}=boot(390,code,false);run('setPage("lab")');
 let orig=DOM.cityAfter.c.toBuffer('image/png');flush(525);
 let middle=DOM.cityAfter.c.toBuffer('image/png');flush(650);
 let final=DOM.cityAfter.c.toBuffer('image/png');
 assert.ok(!orig.equals(middle));assert.ok(!middle.equals(final));assert.equal(pending(),0);
 click('replayLab');let restarted=DOM.cityAfter.c.toBuffer('image/png');assert.ok(restarted.equals(orig));assert.ok(pending()>0);
 click('mobileBase');assert.equal(pending(),0);assert.ok(DOM.cityBase.width>10);click('mobileAfter');assert.ok(pending()>0);flush(1200);assert.ok(DOM.cityAfter.c.toBuffer('image/png').equals(final));assert.equal(pending(),0);
 console.log('PASS real raster animation: start/intermediate/end, replay, suspend/resume mobile');
}

// User-driven projection: exhaustive 3x3 choices per round on both editions.
{
 let {run,click,flush,pending}=boot(390,code,false);
 run('state.recordEdition=edition().edition;state.records=edition().rounds.map((s,i)=>({before:s.options[0],after:i===0?s.options[1]:s.options[0]}));state.labMode="personal";setPage("lab")');
 const start=DOM.cityAfter.c.toBuffer('image/png');flush(525);const mid=DOM.cityAfter.c.toBuffer('image/png');flush(600);const end=DOM.cityAfter.c.toBuffer('image/png');
 assert.ok(!start.equals(mid));assert.ok(!mid.equals(end));assert.equal(pending(),0);
 click('replayLab');assert.ok(DOM.cityAfter.c.toBuffer('image/png').equals(start));click('mobileBase');assert.equal(pending(),0);click('mobileAfter');flush(1200);assert.ok(DOM.cityAfter.c.toBuffer('image/png').equals(end));
 click('personalZero');flush();assert.equal(run('state.lastProjection.changed'),0);click('modeSandbox');assert.equal(run('state.labMode'),'sandbox');click('modePersonal');assert.equal(run('state.lastProjection.changed'),0);
 console.log('PASS personal projection real raster, replay, mobile visibility, mode switching');
}
{
 let {run}=boot(1440);
 const count=run(`(()=>{
  let checked=0;
  const ok=(v,msg)=>{if(!v)throw Error(msg)};
  for(const full of VALID)for(let k=1;k<=full.rounds.length;k++){
   // Partial-edition cases use a remapped dense shop ID table because builder IDs are contiguous.
   const selected=full.rounds.slice(0,k).flatMap(r=>r.options),map=new Map(selected.map((id,i)=>[id,i]));
   const region={...full,shops:selected.map((id,i)=>({...full.shops[id],id:i})),rounds:full.rounds.slice(0,k).map(r=>({...r,options:r.options.map(id=>map.get(id))}))};
   function visit(records){
    if(records.length<k){const opts=region.rounds[records.length].options;for(const before of opts)for(const after of opts)visit([...records,{before,after}]);return}
    let last=new Set();
    for(const rate of [0,5,33,50,60,95,100]){
     const r=projectPersonal(region,records,rate),n=r.n,follow=new Set(r.cohort);
     ok(r.followers===Math.round(n*rate/100),'cohort size');
     ok(r.a.reduce((a,b)=>a+b,0)===n&&r.b.reduce((a,b)=>a+b,0)===n,'population conservation');
     ok(r.changed+r.kept===n&&r.changed===r.toward+r.away+r.equal,'direction conservation');
     ok(r.flows.flat().reduce((a,b)=>a+b,0)===r.changed,'flow conservation');
     ok(r.byRound.reduce((a,b)=>a+b.followers,0)===r.followers,'scenario totals');
     ok(Math.max(...r.byRound.map(v=>v.followers))-Math.min(...r.byRound.map(v=>v.followers))<=1,'balanced allocation');
     ok([...last].every(i=>follow.has(i)),'nested cohort');
     ok(r.before.every((from,i)=>{let rec=records[i%k];return follow.has(i)?from===rec.before&&r.after[i]===rec.after:from===r.after[i]}),'paired choice fidelity');
     if(rate===0)ok(r.changed===0,'zero cohort no shift');
     if(rate===100)ok(r.changed===records.filter(v=>v.before!==v.after).length*n/k,'full replication exact');
     if(records.every(v=>v.before===v.after))ok(r.changed===0,'all kept no shift');
     for(let id=0;id<region.shops.length;id++)ok(r.b[id]-r.a[id]===r.flows.reduce((a,row)=>a+row[id],0)-r.flows[id].reduce((a,b)=>a+b,0),'shop net flow');
     last=follow;checked++;
    }
   }
   visit([]);
  }
  return checked;
 })()`);
 console.log('PASS',count,'projection combinations (1–3 rounds, 7 rates, all 9 choice pairs per round)');
 assert.throws(()=>run('projectPersonal(edition(),[],60)'),/완료된 선택 기록/);
}

function memoryStorage(){const values=new Map();return{getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)}}
function chooseThrough(ui,change=false){
 for(let i=0;i<3;i++){classes[0].onclick();ui.click('next');classes[change&&i===0?1:0].onclick();ui.click('next')}
 assert.equal(ui.run('complete()'),true);
}
for(const width of [1440,390,320]){
 const storage=memoryStorage();let ui=boot(width,code,true,{storage});let {run,click}=ui;
 click('openGroupHome');assert.match(DOM.main.innerHTML,/기기 내 모아보기/);
 click('toggleGroupDemo');assert.match(DOM.main.innerHTML,/가상 예시 응답 · 실제 제출 아님/);assert.doesNotMatch(DOM.main.innerHTML,/가상 비교 예시 · 실제 데이터 아님/);assert.match(DOM.main.innerHTML,/공통 눈금 0 – 2회/);assert.match(DOM.main.innerHTML,/width:100%/);assert.match(DOM.main.innerHTML,/실제 매장 위치/);assert.equal(run('localAggregate().members'),4);assert.equal(run('groupState.codes.length'),0);assert.ok(DOM.groupCity.width>10);
 click('toggleGroupDemo');assert.equal(run('localAggregate().members'),0);
 click('groupLocalStart');chooseThrough(ui,true);click('openGroupResult');click('addOwnGroup');
 assert.equal(run('localAggregate().members'),1);assert.equal(run('groupState.demo'),false);assert.doesNotMatch(DOM.main.innerHTML,/가상 비교 예시/);
 const another=run('GroupCore.encode(groupState.localRegion,groupState.localRegion.rounds.map(r=>({before:r.options[2],after:r.options[1]})))');
 DOM.groupLocalCode.value=another;click('addLocalRecord');assert.equal(run('localAggregate().members'),2);assert.ok(DOM.groupCity.width>10);
 DOM.groupLocalCode.value=another;click('addLocalRecord');assert.equal(run('localAggregate().members'),2);assert.match(DOM.main.innerHTML,/중복 집계하지 않아요/);
 DOM.groupLocalCode.value=run('GroupCore.encode(VALID[1],VALID[1].rounds.map(r=>({before:r.options[0],after:r.options[0]})))');click('addLocalRecord');assert.equal(run('localAggregate().members'),2);
 DOM.groupRound.onchange({target:{value:'0'}});assert.match(DOM.groupCityLabel.innerHTML||DOM.main.innerHTML,/2개 선택/);click('groupBefore');assert.match(DOM.groupCityLabel.textContent,/공개 전/);click('groupReplay');assert.match(DOM.groupCityLabel.textContent,/공개 후/);
 ui=boot(width,code,true,{storage});ui.click('openGroupHome');assert.equal(ui.run('localAggregate().members'),2);ui.click('removeLocal0');assert.equal(ui.run('localAggregate().members'),1);
 console.log('PASS',width,'offline demo isolation, collect distinct choices, invalid code rejection, round filter, replay, local persistence');
}
// Alternate sets: one full cycle, persistence, exact friend-code matching, and no signal leakage.
{
 const ui=boot(390,code,true,{storage:memoryStorage()});
 assert.ok(ui.run('VALID.every(r=>r.selectionPolicy===GroupCore.CONTRAST_POLICY)&&[...VALID,...CHALLENGES].every(r=>GroupCore.validSelectionPolicy(r))'));
 assert.equal(ui.run('(()=>{const r=JSON.parse(JSON.stringify(VALID[0]));const q=r.rounds[0];r.shops[q.options.find(id=>id!==q.aiOption)].mentions=r.shops[q.aiOption].mentions-1;return GroupCore.validSelectionPolicy(r)})()'),false);
 const old=ui.run('(()=>{const r=JSON.parse(JSON.stringify(VALID[0]));delete r.selectionPolicy;return GroupCore.validSelectionPolicy(r)})()');assert.equal(old,true);
 console.log("PASS strong contrast policy validated for all UI combinations and legacy snapshots");
}
for(const width of [320,390,1440]){
 const storage=memoryStorage();let ui=boot(width,code,true,{storage});const sets=ui.run('challengeSets(VALID[0]).map(r=>r.edition)');
 assert.ok(sets.length>=2);const seen=new Set(),trios=new Set();let firstCode="";
 for(let i=0;i<sets.length;i++){
  ui=boot(width,code,true,{storage});ui.click('start');const region=ui.run('edition()');assert.equal(region.edition,sets[i]);assert.ok(!seen.has(region.edition));seen.add(region.edition);
  for(const round of region.rounds){const k=round.options.map(id=>region.shops[id].genrankId).sort().join('|');assert.ok(!trios.has(k));trios.add(k)}
  assert.doesNotMatch(DOM.main.innerHTML,/AI 답변 언급/);
  const before=ui.run('scenarios()[0].options.join(",")');classes[0].onclick();ui.click('next');assert.equal(ui.run('scenarios()[0].options.join(",")'),before);
  classes[0].onclick();ui.click('next');for(let j=1;j<region.rounds.length;j++){classes[0].onclick();ui.click('next');classes[0].onclick();ui.click('next')}
  assert.equal(ui.run('complete()'),true);
  if(i===0)firstCode=ui.run('encode(state.records)');
  if(i===1){
   ui.click('toShare');DOM.friendCode.value=firstCode;ui.click('compareFriend');
   assert.ok(DOM.matchFriendChallenge);assert.equal(ui.run('state.friend'),null);assert.match(DOM.main.innerHTML,/다른 매장 조합의 코드/);
   ui.click('matchFriendChallenge');DOM.dialogActions.children[1].onclick();chooseThrough(ui,false);
   ui.click('toShare');assert.equal(DOM.friendCode.value,firstCode);ui.click('compareFriend');assert.match(DOM.main.innerHTML,/두 사람의 선택 변화/);
   // Restore alternate rotation cursor for the next full-cycle iteration.
   ui.run('rememberChallenge(CHALLENGES.find(c=>c.edition==='+JSON.stringify(region.edition)+'))');
  }
 }
 ui=boot(width,code,true,{storage});ui.click('start');assert.equal(ui.run('edition().edition'),sets[0]);
 console.log('PASS',width,'eight distinct challenge sets, no repeated trio, persisted rotation, matching friend code');
}
{
 const ui=boot(390,code,true,{storage:memoryStorage()});
 const friendCode=ui.run('GroupCore.encode(CHALLENGES[0],CHALLENGES[0].rounds.map(r=>({before:r.options[0],after:r.options[1]})))');
 ui.click('homeFriendChallenge');DOM.friendStartCode.value='bad';DOM.dialogActions.children[1].onclick();assert.match(DOM.friendStartError.textContent,/올바른 코드/);
 DOM.friendStartCode.value=friendCode;DOM.dialogActions.children[1].onclick();assert.equal(ui.run('edition().edition'),ui.run('CHALLENGES[0].edition'));assert.equal(ui.run('state.friend'),null);
 chooseThrough(ui,false);ui.click('toShare');assert.equal(DOM.friendCode.value,friendCode);ui.click('compareFriend');assert.match(DOM.main.innerHTML,/두 사람의 선택 변화/);
 console.log('PASS home friend-code modal, bad input, exact challenge, results revealed only after completion');
}
// Journal is deliberately local, explicit, first-saved per region/edition.
for(const width of [1440,390,320]){
 const storage=memoryStorage();let ui=boot(width,code,true,{storage});
 assert.equal(ui.run('readJournal().entries.length'),0);
 ui.click('openJournalHome');assert.match(DOM.main.innerHTML,/0 \/ 2개 골목 기록 완료/);
 ui.click('journalStart');chooseThrough(ui,true);
 assert.equal(ui.run('readJournal().entries.length'),0);assert.ok(DOM.saveJournal);
 ui.click('saveJournal');assert.equal(ui.run('readJournal().entries.length'),1);
 assert.match(DOM.main.innerHTML,/1 \/ 2개 골목 기록 완료/);assert.match(DOM.main.innerHTML,/이번 회차 기록 완료/);
 const first=storage.getItem('rankripple.journal.v1');
 ui.run('beginExactChallenge(VALID[0])');chooseThrough(ui,false);assert.ok(!DOM.saveJournal);assert.ok(DOM.openJournalResult);
 ui.run('saveCurrentJournal()');assert.equal(storage.getItem('rankripple.journal.v1'),first);
 ui.click('openJournalResult');ui.click('journalStart');chooseThrough(ui,false);assert.ok(DOM.saveJournal);ui.click('saveJournal');assert.equal(ui.run('readJournal().entries.length'),2);assert.equal(ui.run('journalPrevious(VALID[0],readJournal().entries)'),null);assert.match(DOM.main.innerHTML,/2\/8개 조합 기록/);ui.run('journalRemove(journalKey(readJournal().entries[0]))');ui.click('journalRegion1');assert.match(DOM.main.innerHTML,/아직 저장한 결과가 없어요/);
 ui.click('journalStart');chooseThrough(ui,false);ui.click('saveJournal');
 assert.match(DOM.main.innerHTML,/2 \/ 2개 골목 기록 완료/);assert.equal(ui.run('readJournal().entries.length'),2);
 ui=boot(width,code,true,{storage});ui.click('openJournalHome');assert.equal(ui.run('readJournal().entries.length'),2);
 ui.run('journalRemove(journalKey(readJournal().entries.find(e=>e.regionId===VALID[0].id)))');assert.equal(ui.run('readJournal().entries.length'),1);
 ui.run('journalClear()');assert.equal(ui.run('readJournal().entries.length'),0);
 assert.ok(!storage.getItem('rankripple.journal.v1'));
 console.log('PASS journal',width,'px explicit save, first-save immutability, region progress, reload, delete');
}
{
 const storage=memoryStorage();let ui=boot(390,code,true,{storage});ui.click('start');chooseThrough(ui,true);ui.click('saveJournal');
 const past=JSON.parse(storage.getItem('rankripple.journal.v1')).entries[0];
 const bundle=JSON.parse(ui.run('JSON.stringify(BUNDLE)')),r=bundle.regions[0];
 r.edition='123456ABCDEF';r.week='2027-01-03';r.from_week='2026-12-13';
 // Fixture only: a valid fresh period. Change trial denominator while preserving model sums.
 r.trials+=1;r.models[0].trials+=1; // A larger denominator; the fixture still meets the contrast thresholds.
 const missingId=past.choices[0].after.id, missing=r.shops.find(s=>s.genrankId===missingId);
 const nextId='test-new-entity';missing.genrankId=nextId;
 r.observations=r.observations.filter(o=>o.id!==missingId);
 r.observations.push({id:nextId,mentions:missing.mentions});
 // Second previously selected shop is still observed even if no longer a candidate.
 const secondId=past.choices[1].after.id, other=r.shops.find(s=>s.genrankId===secondId);
 other.genrankId='test-second-entity';
 r.observations.push({id:other.genrankId,mentions:other.mentions});
 const updated=code.replace(/^([\s\S]*?const BUNDLE=)[^\n]*;/,(_,prefix)=>prefix+JSON.stringify(bundle)+';');
 ui=boot(390,updated,true,{storage});ui.click('openJournalHome');
 assert.match(DOM.main.innerHTML,/새 측정 기간 도착/);assert.match(DOM.main.innerHTML,/전에 고른 카페/);
 assert.match(DOM.main.innerHTML,/이번 관측 목록에서 확인되지 않음/);
 const delta=ui.run('journalExposureDelta(readJournal().entries[0],VALID[0])');
 assert.equal(delta[0].now,null);assert.notEqual(delta[1].now,null);assert.equal(delta[1].nowTrials,r.trials);
 assert.ok(Math.abs(delta[1].delta-(delta[1].now/r.trials-delta[1].old/delta[1].oldTrials)*100)<1e-10);
 ui.click('journalStart');chooseThrough(ui,false);ui.click('saveJournal');assert.match(DOM.main.innerHTML,/이전 회차와 이번 회차/);assert.equal(ui.run('readJournal().entries.length'),2);
 assert.equal(ui.run('journalStatus(VALID[0],readJournal().entries)'), 'saved');
 console.log('PASS journal simulated next data period, normalized denominator, observed non-candidate and missing ID, two-edition comparison');
}
{
 const storage=memoryStorage();storage.setItem('rankripple.journal.v1','bad-data');const ui=boot(390,code,true,{storage});ui.click('start');chooseThrough(ui,true);ui.run('saveCurrentJournal()');assert.equal(storage.getItem('rankripple.journal.v1'),'bad-data');
 ui.click('openJournalResult');assert.match(DOM.main.innerHTML,/일지를 읽을 수 없어요/);ui.run('journalClear()');assert.equal(ui.run('readJournal().ok'),true);
 // A failed write must not claim success.
 const blocked={getItem:()=>null,setItem:()=>{throw Error('quota')},removeItem:()=>{throw Error('denied')}};
 const b=boot(320,code,true,{storage:blocked});b.click('start');chooseThrough(b,true);b.click('saveJournal');assert.equal(b.run('state.page'),'result');assert.match(DOM.toast.textContent,/저장하지 못했어요/);
 console.log('PASS journal corrupt storage protection and failed save');
}
{
 const {run}=boot(390,code,true,{storage:memoryStorage()});
 assert.equal(run(`(()=>{const r=VALID[0],rec=r.rounds.map(x=>({before:x.options[0],after:x.options[1]})),e=createJournalEntry(r,rec);
  const entries=Array.from({length:24},(_,i)=>({...e,edition:i.toString(16).toUpperCase().padStart(12,"0"),savedAt:e.savedAt-i-1}));
  if(!writeJournal(entries))throw Error("seed");
  state.recordEdition=r.edition;state.records=rec;saveCurrentJournal();
  const data=readJournal();return data.entries.length===24&&data.entries[0].edition===r.edition&&!data.entries.some(x=>x.edition===entries[23].edition)&&!writeJournal([...data.entries,e])})()`),true);
 console.log('PASS journal bounded retention and duplicate protection');
}
for(const width of [320,390,1440]){
 const ui=boot(width,code,true,{storage:memoryStorage()});
 ui.click('openCityHome');assert.match(DOM.main.innerHTML,/공유 서버가 연결되지 않은 검토본/);assert.doesNotMatch(DOM.main.innerHTML,/실제 동의 제출 집계/);assert.match(DOM.main.innerHTML,/48개 가상 기록이 만든 도시/);assert.equal(ui.run('cityState.demo'),false);assert.equal(ui.run('cityState.displayDemo'),true);assert.equal(DOM.citySubmit,undefined);
 ui.click('cityDemo');assert.match(DOM.main.innerHTML,/가상 예시 모드/);assert.match(DOM.main.innerHTML,/48개 가상 기록이 만든 도시/);assert.ok(DOM.cityBefore&&DOM.cityAfter&&DOM.publicCityMap);assert.ok(DOM.publicCityMap.width>10);assert.equal(DOM.citySubmit,undefined);
 ui.click('cityBefore');assert.equal(ui.run('cityState.phase'),'before');ui.click('cityAfter');assert.equal(ui.run('cityState.phase'),'after');
 ui.click('cityWeeklyView');assert.match(DOM.main.innerHTML,/주간 도시 기록/);assert.match(DOM.main.innerHTML,/직전 주 동일 후보 카탈로그/);assert.ok(DOM.cityWeek0&&DOM.cityWeek3&&DOM.publicCityMap);assert.equal(ui.run('cityState.view'),'weekly');
 assert.equal(ui.run('demoHistory(cityState.base,Date.parse("2026-12-27T23:59:59+09:00")).currentWeek'),'2026-12-21');
 assert.equal(ui.run('demoHistory(cityState.base,Date.parse("2026-12-28T00:00:00+09:00")).currentWeek'),'2026-12-28');
 assert.equal(ui.run('demoHistory(cityState.base,Date.parse("2027-01-04T00:00:00+09:00")).currentWeek'),'2027-01-04');
 assert.equal(ui.run('demoHistory(cityState.base).weeks.every(w=>w.weekStart===w.studies[0].weekStart&&w.studies[0].datasetWeek===cityState.base.week)'),true);
 const firstWeek=ui.run('cityState.week'),firstRate=ui.run('activeHistory(demoHistory(cityState.base)).d.factors.ai.after');
 ui.click('cityWeek3');assert.notEqual(ui.run('cityState.week'),firstWeek);assert.match(DOM.main.innerHTML,/변화량은 비교하지 않습니다/);assert.ok(ui.run('activeHistory(demoHistory(cityState.base)).d.factors.ai.after')<firstRate);
 ui.click('cityWeek0');assert.equal(ui.run('cityState.week'),firstWeek);ui.click('cityBefore');assert.equal(ui.run('cityState.phase'),'before');assert.ok(DOM.publicCityMap);
 ui.click('cityCurrentView');assert.equal(ui.run('cityState.view'),'current');
 ui.click('cityRegion1');assert.equal(ui.run('cityState.base.name'),'강남');assert.equal(ui.run('cityState.demo'),true);
 ui.click('cityReal');assert.doesNotMatch(DOM.main.innerHTML,/48개 가상 기록이 만든 도시/);
 ui.click('cityStart');chooseThrough(ui,true);assert.ok(DOM.openCityResult);ui.click('openCityResult');assert.ok(DOM.cityBack);assert.equal(DOM.citySubmit,undefined);
 assert.equal(ui.run('readCityToken()'),null);
 console.log('PASS public city offline/demo isolation',width,'px');
}
{
 const ui=boot(390,code,false,{storage:memoryStorage()});ui.click('openCityHome');ui.click('cityDemo');ui.flush(1500);
 const after=DOM.publicCityMap.c.toBuffer("image/png");ui.click('cityBefore');ui.flush(1500);
 const before=DOM.publicCityMap.c.toBuffer("image/png");assert.notDeepEqual(after,before);ui.click('cityAfter');ui.flush(1500);assert.deepEqual(DOM.publicCityMap.c.toBuffer("image/png"),after);
 console.log('PASS public city real raster changes with observed rate phase');
}
async function liveUI(){
 const {createRoomServer}=await import('./server.mjs'),{once}=require('node:events');let now=Date.parse('2026-12-27T23:30:00+09:00');const server=createRoomServer({editionPath:require("node:path").join(__dirname,"test-fixtures","edition.json"),enableRateLimit:false,clock:()=>now});server.listen(0,'127.0.0.1');await once(server,'listening');
 const origin='http://127.0.0.1:'+server.address().port;
 const mk=storage=>({storage,crypto:require('node:crypto').webcrypto,location:new URL(origin+'/'),fetch:(url,opts)=>fetch(new URL(url,origin),opts)});
 const owner=memoryStorage(),friend=memoryStorage();
 try{
  let ui=boot(390,code,true,mk(owner));await ui.run('probeGroupServer()');ui.click('openGroupHome');assert.ok(DOM.createRoom);
  DOM.roomConsent.checked=true;await ui.click('createRoom');const roomCode=ui.run('groupState.room.code');assert.match(roomCode,/^[A-F0-9]{12}$/);assert.match(DOM.roomInviteLink.value,new RegExp('room='+roomCode));assert.ok(!DOM.roomInviteLink.value.includes(ui.run('groupState.token')));
  ui.click('startRoomExperiment');chooseThrough(ui,true);ui.click('openGroupResult');assert.ok(DOM.submitGroupChoices);await ui.click('submitGroupChoices');assert.equal(ui.run('groupState.room.completed'),1);assert.equal(ui.run('groupState.room.aggregate'),null);
  assert.ok(DOM.communityOptIn);await ui.click('communityOptIn');assert.match(DOM.main.innerHTML,/동의를 먼저/);assert.equal(ui.run('groupState.room.communityOptIn'),false);
  DOM.communityConsent.checked=true;await ui.click('communityOptIn');assert.equal(ui.run('groupState.room.community.status'),'waiting_room');
  ui=boot(390,code,true,mk(friend));await ui.run('probeGroupServer()');ui.click('openGroupHome');DOM.roomJoinCode.value=roomCode;await ui.click('inspectRoom');assert.ok(DOM.confirmRoomJoin);DOM.roomConsent.checked=true;await ui.click('confirmRoomJoin');assert.equal(ui.run('groupState.room.joined'),2);assert.equal(ui.run('groupState.room.aggregate'),null);
  ui.click('startRoomExperiment');chooseThrough(ui,false);ui.click('openGroupResult');await ui.click('submitGroupChoices');assert.equal(ui.run('groupState.room.completed'),2);assert.equal(ui.run('groupState.room.aggregate.members'),2);assert.ok(DOM.groupCity.width>10);assert.match(DOM.main.innerHTML,/실제 제출 집계/);
  // Invite-link path uses an independent storage, not the inviter's token.
  const inviteClient=boot(390,code,true,{...mk(memoryStorage()),location:new URL(origin+'/?room='+roomCode)});
  for(let i=0;i<100&&!inviteClient.run('groupState.invite');i++)await new Promise(r=>setTimeout(r,10));
  assert.equal(inviteClient.run('groupState.invite.code'),roomCode);assert.ok(DOM.confirmRoomJoin);DOM.roomConsent.checked=true;await inviteClient.click('confirmRoomJoin');assert.equal(inviteClient.run('groupState.room.aggregate'),null);
  ui=boot(320,code,true,mk(owner));await ui.run('probeGroupServer()');ui.click('openGroupHome');await ui.click('resumeRoom');assert.equal(ui.run('groupState.room.completed'),2);assert.equal(ui.run('groupState.room.submitted'),true);assert.ok(DOM.groupCity.width>10);assert.equal(ui.run('GroupCore.summarize(groupState.room.region,groupState.room.aggregate).changed'),1);
  assert.equal(ui.run('groupState.room.community.status'),'waiting');assert.match(DOM.main.innerHTML,/다른 방의 참여 기록이 모이고 있어요/);
  // Feed separately consented, genuine HTTP test submissions from three other rooms.
  const region=JSON.parse(JSON.stringify(ui.run('groupState.room.region')));
  const records=region.rounds.map(r=>({before:r.options[0],after:r.options[1]}));
  async function post(url,body,token){
   const res=await fetch(origin+url,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
   assert.ok(res.ok);return res.json();
  }
  for(const n of [4,3,3]){
   const created=await post('/api/rooms',{regionId:region.id,edition:region.edition,consent:true}),url='/api/rooms/'+created.room.code;
   for(let i=0;i<n;i++){
    const token=i===0?created.token:(await post(url+'/join',{edition:region.edition,consent:true})).token;
    await post(url+'/submit',{edition:region.edition,records},token);
    await post(url+'/community',{edition:region.edition,optIn:true},token);
   }
  }
  await ui.click('refreshRoom');assert.equal(ui.run('groupState.room.community.status'),'ready');assert.match(DOM.main.innerHTML,/10개<\/b> 비교 기록/);assert.match(DOM.main.innerHTML,/약 100%/);
  await ui.click('communityOptOut');assert.equal(ui.run('groupState.room.community.status'),'not_opted_in');assert.doesNotMatch(DOM.main.innerHTML,/10개<\/b> 비교 기록/);assert.equal(ui.run('groupState.room.aggregate.members'),2);
  await ui.run('leaveRoom()');assert.equal(ui.run('groupState.room'),null);assert.equal(owner.getItem('rankripple.room.token.'+roomCode),null);
  // Real public city: personal result only, explicit consent, browser token,
  // repeated choices across challenge variants cannot increment the count.
  const cityStorage=memoryStorage();ui=boot(390,code,true,mk(cityStorage));
  ui.click('start');chooseThrough(ui,true);await ui.click('openCityResult');
  assert.equal(ui.run('cityState.data.status'),'waiting');assert.ok(DOM.citySubmit);assert.match(DOM.main.innerHTML,/48개 가상 기록이 만든 도시/);
  await ui.click('citySubmit');assert.match(DOM.main.innerHTML,/동의를 먼저/);assert.equal(cityStorage.getItem('rankripple.public.city.token.v1'),null);
  DOM.cityConsent.checked=true;await ui.click('citySubmit');assert.equal(ui.run('cityState.data.submitted'),true);assert.match(DOM.main.innerHTML,/이번 주에 참여했어요/);const cityToken=cityStorage.getItem('rankripple.public.city.token.v1');assert.match(cityToken,/^[a-f0-9]{64}$/);
  const cityRegion=JSON.parse(JSON.stringify(ui.run('cityState.base'))),cityChoices=cityRegion.rounds.map(g=>({before:g.options.find(id=>id!==g.aiOption),after:g.aiOption}));
  for(let i=0;i<9;i++)await post('/api/city',{regionId:cityRegion.id,edition:cityRegion.edition,consent:true,records:cityChoices},require('node:crypto').randomBytes(32).toString('hex'));
  await ui.click('cityRefresh');assert.equal(ui.run('cityState.data.records'),10);assert.equal(ui.run('cityState.displayDemo'),false);assert.match(DOM.main.innerHTML,/10개 기록이 만든 도시/);assert.match(DOM.main.innerHTML,/실제 동의 제출 집계/);assert.ok(DOM.publicCityMap.width>10);
  ui.click('cityBefore');assert.equal(ui.run('cityState.phase'),'before');ui.click('cityDemo');assert.match(DOM.main.innerHTML,/가상 예시 모드/);
  await ui.click('cityReal');assert.match(DOM.main.innerHTML,/10개 기록이 만든 도시/);assert.doesNotMatch(DOM.main.innerHTML,/48개 가상 기록이 만든 도시/);
  await ui.click('cityWeeklyView');assert.equal(ui.run('cityState.history.weeks[0].status'),'ready');assert.match(DOM.main.innerHTML,/10개 기록이 만든 도시/);assert.equal(DOM.citySubmit,undefined);assert.match(DOM.main.innerHTML,/변화량은 비교하지 않습니다/);
  now+=3600000;await ui.click('cityRefresh');assert.equal(ui.run('cityState.history.weeks[0].status'),'waiting');assert.equal(ui.run('cityState.history.weeks[1].status'),'ready');ui.click('cityWeek0');assert.doesNotMatch(DOM.main.innerHTML,/10개 기록이 만든 도시/);
  const weekChoices=cityRegion.rounds.map(g=>({before:g.options.find(id=>id!==g.aiOption),after:g.options.find(id=>id!==g.aiOption)}));
  await post('/api/city',{regionId:cityRegion.id,edition:cityRegion.edition,consent:true,records:weekChoices},cityToken);
  for(let i=0;i<9;i++)await post('/api/city',{regionId:cityRegion.id,edition:cityRegion.edition,consent:true,records:weekChoices},require('node:crypto').randomBytes(32).toString('hex'));
  await ui.click('cityRefresh');ui.click('cityWeek0');assert.match(DOM.main.innerHTML,/직전 주 동일 후보 카탈로그/);assert.match(DOM.main.innerHTML,/10개 기록이 만든 도시/);assert.equal(ui.run('cityState.history.weeks[0].studies[0].factors.ai.after'),0);
  ui.click('cityWeek1');assert.match(DOM.main.innerHTML,/10개 기록이 만든 도시/);assert.ok(ui.run('cityState.history.weeks[1].studies[0].factors.ai.after')>0);
  ui.click('cityDemo');assert.match(DOM.main.innerHTML,/48개 가상 기록이 만든 도시/);await ui.click('cityReal');assert.doesNotMatch(DOM.main.innerHTML,/48개 가상 기록이 만든 도시/);
  ui=boot(320,code,true,mk(cityStorage));await ui.click('openCityHome');assert.equal(ui.run('cityState.data.submitted'),true);
  assert.ok(DOM.cityWithdraw);await ui.run('withdrawCity()');assert.equal(ui.run('cityState.data.status'),'waiting');assert.equal(ui.run('cityState.data.submitted'),false);
  assert.doesNotMatch(DOM.main.innerHTML,/10개 기록이 만든 도시/);
  await ui.click('cityWeeklyView');assert.ok(ui.run('cityState.history.weeks.slice(0,2).every(w=>w.status==="waiting")'));await ui.click('cityCurrentView');
  // Storage must succeed before any submission so the deletion key is not lost.
  const blocked={getItem:()=>null,setItem:()=>{throw Error("blocked")},removeItem(){}};
  ui=boot(390,code,true,mk(blocked));ui.click('start');chooseThrough(ui,true);await ui.click('openCityResult');DOM.cityConsent.checked=true;await ui.click('citySubmit');assert.match(DOM.main.innerHTML,/참여 권한을 저장할 수 없어/);
  assert.equal(ui.run('cityState.data.submitted'),false);
  console.log('PASS live public city: actual HTTP opt-in, threshold, demo isolation, reload, withdrawal, blocked storage');
  console.log('PASS live UI real HTTP: create, invite, independent browser join, gated aggregate, exact submission, persisted resume, community consent/threshold/rates/withdrawal, room withdrawal');
 }finally{await new Promise(resolve=>server.close(resolve))}
}
// Crawlable region question pages link to a valid first-screen region, without pre-revealing AI evidence.
for(const w of [320,390,1440]){
 const direct=boot(w,code,true,{location:{href:"https://rankripple.test/?region=seoul-gangnam",protocol:"https:"}});
 assert.equal(direct.run('edition().id'),'seoul-gangnam');
 direct.click('start');assert.equal(classes.length,3);assert.doesNotMatch(DOM.main.innerHTML,/role-chip|model-pill/);
 const invalid=boot(w,code,true,{location:{href:"https://rankripple.test/?region=invalid",protocol:"https:"}});
 assert.equal(invalid.run('edition().id'),'seoul-seongdong');
}
console.log("PASS direct question links: valid region selection, invalid fallback and hidden first-round evidence");
// Run the actual current release separately from the deliberately stable old fixture.
const releaseCode=fs.readFileSync(path.join(__dirname,'preview.html'),'utf8').match(/<script>\s*([\s\S]*?)<\/script>/)[1];
for(const width of [320,390,1440])for(const region of [0,1]){
 const ui=boot(width,releaseCode,true,{storage:memoryStorage()});
 if(region)regions[region].onclick();
 assert.match(DOM.main.innerHTML,/friend-start-btn/);
 ui.click('start');
 const n=ui.run('countRounds()');
 for(let i=0;i<n;i++){
  const focus=['distance','review','balance'][i];
  assert.match(DOM.main.innerHTML,new RegExp('focus-'+focus));
  assert.match(DOM.main.innerHTML,/scenario-focus/);
  const question=ui.run('scenarios()[state.round].question');
  assert.ok(DOM.main.innerHTML.includes(question));
  classes[0].onclick();ui.click('next');
  assert.ok(DOM.main.innerHTML.includes(question));
  assert.match(DOM.main.innerHTML,new RegExp('focus-'+focus));
  classes[1].onclick();ui.click('next');
 }
 assert.equal(ui.run('complete()'),true);
 ui.click('toLab');assert.match(DOM.main.innerHTML,/실제 매장 위치/);
 assert.match(DOM.compareRows.innerHTML,/공통 눈금/);
 assert.match(DOM.compareRows.innerHTML,/width:100%/);
 ui.click('homeBtn');assert.equal(ui.run('state.page'),'home');
 ui.click('openCityHome');assert.match(DOM.main.innerHTML,/48개 가상 기록이 만든 도시/);
 ui.click('cityWeeklyView');assert.match(DOM.main.innerHTML,/week-paired/);
 assert.equal(ui.run('cityState.displayDemo'),true);
}
console.log('PASS actual release v0.12.0: 320/390/1440 mock widths, both regions, scenario emphasis preserved before/after, home, maps, scaled charts, auto-demo weekly view');
liveUI().catch(e=>{console.error(e);process.exitCode=1});
