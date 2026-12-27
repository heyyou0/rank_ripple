import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {buildPool,experiment,selectRecommendationSource,DEFAULTS} from '../web/sim.mjs';
import {layoutMap} from '../web/map.mjs';
const html=readFileSync(new URL('../web/index.html',import.meta.url),'utf8');
const data=filename=>JSON.parse(readFileSync(new URL('../web/data/'+filename,import.meta.url)));
let index=0;
async function setup({missing=[],query='',short=false,corrupt=[],preview=false,mobileWidth=null,dpr=1,desktop=false,policyFixture=false}={}){
 class E{
  constructor(){this.children=[];this.events={};this.style={};this.width=520;this.height=390;this.option={};this.attrs={};}
  append(...children){this.children.push(...children)}replaceChildren(...children){this.children=children}
  setAttribute(k,v){this.attrs[k]=v}getBoundingClientRect(){return {left:0,top:0,width:this.clientWidth??520,height:parseInt(this.style.height)||390}}querySelector(){return this.option}addEventListener(e,fn){this.events[e]=fn}focus(){}select(){}click(){}remove(){}
  getContext(){return new Proxy({},{get:(_t,k)=>typeof k==='string'?()=>{}:undefined,set:()=>true})}
 }
 const e=Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],new E()]));
 if(mobileWidth){e['map-a'].clientWidth=mobileWidth;e['map-b'].clientWidth=mobileWidth;}
 globalThis.devicePixelRatio=dpr;
 globalThis.document={getElementById:id=>e[id],createElement:()=>new E(),createTextNode:t=>t,querySelectorAll:()=>Object.values(e),body:new E()};
 globalThis.location={search:query,href:'http://localhost:8000/'+query};
 globalThis.fetch=async path=>{
  const f=path.split('/').pop();
  return{ok:!missing.includes(f),json:async()=>{if(corrupt.includes(f))return {};const x=policyFixture?JSON.parse(readFileSync(new URL('./fixtures/policy-snapshot.json',import.meta.url)))[f.replace('.json','')]:data(f);if(short&&f==='regions.json'&&x.regions[0].shops.length>3)x.regions[0].shops.pop();return x;}};
 };
 globalThis.cancelAnimationFrame=()=>{};globalThis.requestAnimationFrame=()=>1;globalThis.matchMedia=query=>({matches:query.includes('max-width')?!desktop:true});
 if(preview){
  globalThis.fetch=()=>{throw new Error('preview must not request network')};
  const raw=readFileSync(new URL('../preview.html',import.meta.url),'utf8'),module=raw.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
  await import('data:text/javascript;base64,'+Buffer.from(module).toString('base64'));
 }else await import('../web/app.mjs?test='+(index++));
 return e;
}
test('UI displays variable pool; changes scope, source, region, map, unknown assumption and reset',async()=>{
 const e=await setup(),r=data('regions.json').regions[0];
 const expected=buildPool(r,data('locations.json'),data('comparisons.json')).shops.length;
 assert.match(e['data-status'].textContent,/GenRank API v2/);
 assert.equal(e.shops.children.length,expected);if(expected>r.shops.length)assert.match(e['group-summary'].textContent,/가상 선택 변화/);
 e.pool.value='top';e.pool.events.change();assert.equal(e.shops.children.length,r.shops.length);assert.equal(e['group-results'].hidden,true);
 e.pool.value='expanded';e.pool.events.change();assert.equal(e.shops.children.length,expected);
 e.unknownRate.value=25;e.unknownRate.events.input();assert.match(e['unknownRate-val'].textContent,/25%/);
 e.source.value=e.source.children.at(-1).value;e.source.events.change();assert.match(e['data-status'].textContent,/답변/);
 e.region.value='seoul-gangnam';e.region.events.change();assert.match(e.observation.textContent,/강남/);
 e.geometry.value='synthetic';e.geometry.events.change();assert.match(e['geo-legend'].textContent,/아님/);
 assert.match(e.metrics.children[3].children[1].textContent,/가상 단위/);
 e.reset.events.click();assert.equal(e.source.value,'all');assert.equal(e.unknownRate.value,0);assert.equal(e.pool.value,'expanded');
});
test('UI allows fewer than ten ranked stores',async()=>{
 const e=await setup({short:true,query:'?pool=top'});
 assert.equal(e.shops.children.length,Math.max(3,data('regions.json').regions[0].shops.length-1));
});
test('missing or malformed optional files fall back without disabling experiment',async()=>{
 for(const config of [{missing:['locations.json']},{corrupt:['locations.json']},{missing:['comparisons.json']},{corrupt:['comparisons.json']}]){
  const e=await setup(config);assert.match(e['data-status'].textContent,/로드 실패/);assert.ok(e.shops.children.length>=3);assert.equal(e.play.disabled,undefined);
 }
});
test('missing required data disables laboratory and invalid share link reports fallback',async()=>{
 let e=await setup({missing:['regions.json']});assert.equal(e.play.disabled,true);
 e=await setup({query:'?region=unknown&source=unknown&week=2026-12-13'});assert.match(e['data-status'].textContent,/공유 지역 이용 불가/);assert.match(e['data-status'].textContent,/선택한 AI 출처 이용 불가/);assert.match(e['data-status'].textContent,/측정 주와 현재 데이터가 다릅니다/);
});
test('standalone review preview renders without any network access',async()=>{
 const e=await setup({preview:true});
 assert.match(e['data-status'].textContent,/GenRank API v2/);assert.ok(e.shops.children.length>=3);
});
test('shared conditions and report retain unknown measurement distinction',async()=>{
 const e=await setup({query:'?pool=expanded&unknownRate=25'});
 let copied='',blob;
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{clipboard:{writeText:async x=>{copied=x}}}});
 const orig=URL.createObjectURL,revoke=URL.revokeObjectURL;
 URL.createObjectURL=x=>{blob=x;return 'blob:mock'};URL.revokeObjectURL=()=>{};
 try{
  await e.share.events.click();const params=new URL(copied).searchParams;
  assert.equal(params.get('pool'),'expanded');assert.equal(params.get('unknownRate'),'25');assert.match(params.get('poolSig'),/^[0-9a-f]{8}$/);
  await e.download.events.click();
  const report=JSON.parse(await blob.text());
  assert.equal(report.pool.unknownRateAssumption,25);assert.equal(report.pool.signature,params.get('poolSig'));assert.ok(Array.isArray(report.pool.missingLocations));
  assert.equal(report.scenario.counts.reduce((a,b)=>a+b,0),report.options.n);
  assert.ok(report.shopOrder.filter(s=>s.observation==='unverified').every(s=>s.observedMentions===null));
 }finally{URL.createObjectURL=orig;URL.revokeObjectURL=revoke;}
});

test('mobile map tabs reuse the selected store, touch label and DPR backing canvas',async()=>{
 const e=await setup({mobileWidth:326,dpr:3});
 assert.equal(e.maps.attrs['data-view']??'a','a');
 assert.equal(e['map-a'].width,978);assert.equal(e['map-a'].style.height,'350px');
 const expected=e['map-shop'].children.length;
 assert.ok(expected>=3);const shop=e['map-shop'].children.at(-1);e['map-shop'].value=shop.value;e['map-shop'].events.change();
 const name=e['selected-name'].textContent,a=e['selected-a'].textContent,b=e['selected-b'].textContent;
 assert.match(name,/·/);
 e['view-b'].events.click();
 assert.equal(e.maps.attrs['data-view'],'b');assert.equal(e['view-b'].attrs['aria-pressed'],'true');assert.equal(e['map-b'].width,978);
 assert.equal(e['selected-name'].textContent,name);assert.equal(e['selected-a'].textContent,a);assert.equal(e['selected-b'].textContent,b);
 e['view-a'].events.click();assert.equal(e.maps.attrs['data-view'],'a');
 const region=data('regions.json').regions[0],base=selectRecommendationSource(buildPool(region,data('locations.json'),data('comparisons.json'))),result=experiment(base,DEFAULTS);
 const layout=layoutMap(result.world.shops,326,350),target=layout.labels.find(l=>l.index===0);
 assert.ok(target);e['map-a'].events.click({clientX:target.x,clientY:target.y});
 assert.equal(e['map-shop'].value,result.world.shops[0].id);assert.equal(e['selected-a'].textContent,result.a.counts[0]+'명');
 assert.equal(e['selected-b'].textContent,result.b.counts[0]+'명');
 e.region.value='seoul-gangnam';e.region.events.change();assert.ok(e['map-shop'].children.some(x=>x.value===e['map-shop'].value));
 e.pool.value='top';e.pool.events.change();assert.ok(e['map-shop'].children.some(x=>x.value===e['map-shop'].value));
});

test('desktop still renders both same-size maps and supports changing selected shop',async()=>{
 const e=await setup({mobileWidth:480,dpr:2,desktop:true});
 assert.equal(e['map-a'].width,960);assert.equal(e['map-b'].width,960);
 const option=e['map-shop'].children.at(-1);e['map-shop'].value=option.value;e['map-shop'].events.change();
 assert.equal(e['map-shop'].value,option.value);assert.match(e['selected-name'].textContent,/·/);
});
test('policy search, apply, stale result invalidation, and impossible targets',async()=>{
 const e=await setup({policyFixture:true});
 e.policy.events.click();assert.equal(e['policy-result'].hidden,false);assert.match(e['policy-headline'].textContent,/60%/);
 assert.equal(e['all-policy-rows'].children.length,21);assert.equal(e['apply-policy'].disabled,false);
 e['apply-policy'].events.click();assert.equal(e['explore-val'].textContent,'60%');assert.equal(e['policy-result'].hidden,false);
 e.adoption.value=75;e.adoption.events.input();assert.equal(e['policy-result'].hidden,true);assert.equal(e['apply-policy'].disabled,true);
 e.region.value='seoul-gangnam';e.region.events.change();e.adoption.value=60;e.adoption.events.input();
 e.recovery.value=100;e['distance-budget'].value=0;e.recovery.events.change();e.policy.events.click();
 assert.match(e['policy-headline'].textContent,/없어요/);assert.equal(e['apply-policy'].disabled,true);
});

test('changed candidate signature is reported even within the same edition and missing positions are explicit',async()=>{
 const e=await setup({query:'?pool=expanded&poolSig=00000000',missing:['locations.json']});
 assert.match(e['data-status'].textContent,/공유 당시 비교 후보 자료와 다릅니다/);
 assert.match(e['geo-status'].textContent,/위치 미확인/);
 assert.match(e['geo-legend'].textContent,/아님/);
 assert.ok(e.shops.children.length>=3);
});
