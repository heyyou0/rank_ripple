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
function boot(width,script=code,reduced=true){let time=1000,frameId=0,frames=new Map();vw=width;DOM={};classes=[];regions=[];canvasPaths=[];for(const k of ['main','steps','homeBtn','aboutBtn','modalRoot','toast'])DOM[k]=new E(k);const document={querySelector:s=>DOM[s.slice(1)]||null,querySelectorAll:s=>s==='.choice'?classes:s==='.region-option'?regions:[],addEventListener(){},createElement:t=>new E('',t),execCommand:()=>true};const cx={console,document,matchMedia:()=>({matches:reduced}),ResizeObserver:class{observe(){}disconnect(){}},performance:{now:()=>time},requestAnimationFrame:fn=>{frames.set(++frameId,fn);return frameId},cancelAnimationFrame:id=>frames.delete(id),window:{devicePixelRatio:1,scrollTo(){},isSecureContext:false},navigator:{},setTimeout:()=>0,clearTimeout:()=>{},Math,Array,Number,JSON,Set,Map};vm.createContext(cx);vm.runInContext(script,cx);return{run:s=>vm.runInContext(s,cx),click:id=>(DOM[id].onclick||DOM[id].events.click)(),flush:(ms=100)=>{time+=ms;let batch=[...frames.entries()];for(let [id,f] of batch)if(frames.delete(id))f(time)},pending:()=>frames.size}}
function journey(width,region){let {run,click,flush}=boot(width);if(region===1)regions[1].onclick();assert.equal(run('edition().name'),region?'강남':'성수');assert.ok(run('edition().selectionComparison')>=0);
 
 click('start');assert.equal(DOM.next.disabled,true);
 for(let i=0;i<3;i++){
   assert.equal(classes.length,3);assert.ok(!DOM.main.innerHTML.includes('model-pill'));assert.ok(!DOM.main.innerHTML.includes('/24회'));assert.ok(DOM.main.innerHTML.includes('직선거리'));assert.equal((DOM.main.innerHTML.match(/class="facts distance"/g)||[]).length,3);assert.match(DOM.main.innerHTML,/<span>직선거리<\/span><b>(약 [0-9,]+m|10m 미만)<\/b>/);assert.ok(!DOM.main.innerHTML.includes('직선거리 약</span>'));assert.equal(run('distanceLabel(100)'),'직선거리 약 100m');assert.equal(run('distanceLabel(0)'),'직선거리 10m 미만');
   const order=JSON.parse(run('JSON.stringify([...scenarios()[state.round].options].sort((a,b)=>getShops()[a].mentions-getShops()[b].mentions))'));const before=order[0],after=i===0?order[order.length-1]:before;classes.find(b=>Number(b.dataset.id)===before).onclick();assert.equal(DOM.next.disabled,false);assert.match(DOM.selectionStatus.textContent,/선택한 카페:/);click('next');assert.equal(DOM.next.disabled,true);
   assert.match(DOM.main.innerHTML,/AI 답변 언급/);assert.equal((DOM.main.innerHTML.match(/class="model-pill/g)||[]).length,3*run('edition().models.length'));assert.ok(DOM.main.innerHTML.includes('출처: GenRank.com'));
   classes.find(b=>Number(b.dataset.id)===after).onclick();click('next')
 }
 assert.equal(run('summarize(state.records).changed'),1);assert.equal(run('summarize(state.records).kept'),2);assert.equal(run('summarize(state.records).toward'),1);assert.match(DOM.main.innerHTML,/3번 중 2번은 처음 고른 카페를 유지했어요/);assert.match(DOM.main.innerHTML,/바꾼 1번의 선택은 언급이 더 많은 카페로 이동했어요/);assert.equal(run('complete()'),true);assert.ok(DOM.main.innerHTML.includes('지도 검색'));assert.equal((DOM.main.innerHTML.match(/class="round-actions"/g)||[]).length,3);
 click('viewBefore');assert.match(DOM.personalTag.textContent,/공개 전/);click('viewAfter');
 click('toLab');assert.equal(run('state.lastLab.a.reduce((a,b)=>a+b,0)'),120);assert.equal(run('state.lastLab.b.reduce((a,b)=>a+b,0)'),120);assert.equal(run('state.lastLab.using'),72);assert.ok(DOM.cityAfter.width>10);assert.equal(DOM.cityBase.width,width<=620?10:360);
 DOM.adoption.oninput({target:{value:'0'}});flush();assert.equal(run('state.lastLab.changed'),0);
 DOM.adoption.oninput({target:{value:'100'}});flush();assert.equal(run('state.lastLab.using'),120);
 DOM.removed.onchange({target:{value:'1'}});flush();assert.ok(DOM.intervention.innerHTML.includes('어디로 이동할까'));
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
