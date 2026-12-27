import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import{buildPool,experiment,DEFAULTS,selectRecommendationSource}from'../web/sim.mjs';
import{mapViewport,layoutMap,mapPoint,pickMapShop,renderFlowMap}from'../web/map.mjs';
const data=n=>JSON.parse(fs.readFileSync(new URL('../web/data/'+n+'.json',import.meta.url)));
const regions=data('regions'),locations=data('locations'),comparisons=data('comparisons');
// Distinguish actual shop labels from the synthetic map footer, which also contains ·.
const isShopLabel=([name,args])=>name==='fillText'&&typeof args[0]==='string'&&/^(?:C)?\d{2}·\d+명$/.test(args[0]);
function assertLayout(l){
 const {width,height,markers,labels}=l;
 assert.equal(l.omitted,markers.length-labels.length);
 assert.equal(new Set(labels.map(x=>x.index)).size,labels.length);
 for(const [i,p]of labels.entries()){
  assert.ok(p.x-p.w/2>=0&&p.x+p.w/2<=width&&p.y-p.h/2>=0&&p.y+p.h/2<=height,'label stays inside map');
  assert.ok(labels.slice(0,i).every(q=>Math.abs(q.x-p.x)>=(q.w+p.w)/2||Math.abs(q.y-p.y)>=(q.h+p.h)/2),'labels never overlap');
  assert.ok(markers.every(m=>Math.abs(m.x-p.x)>=p.w/2+5||Math.abs(m.y-p.y)>=p.h/2+5),'labels never cover actual marker');
  assert.equal(pickMapShop(l,p.x,p.y),p.index,'label tap resolves the correct shop');
 }
}
test('responsive layouts have stable, collision-free labels for two regions, two pools, both geometry modes and 12 viewports',()=>{
 for(const r of regions.regions)for(const pool of ['top','expanded'])for(const geometry_mode of ['geo','synthetic']){
  const {world}=experiment(selectRecommendationSource({...buildPool(r,locations,comparisons,pool),geometry_mode}),DEFAULTS);
  for(const screen of [320,360,375,390,430,520,768,850,900,1000,1024,1280]){
   const cssWidth=screen<=520?screen-34:screen<=850?screen-74:screen<=1000?screen-324:Math.floor((screen-334)/2);
   const {width,height}=mapViewport(cssWidth,screen<=1000),l=layoutMap(world.shops,width,height);
   assertLayout(l);
   assert.deepEqual(l,layoutMap(world.shops,width,height));
   for(const [i,m]of l.markers.entries())assert.deepEqual([m.x,m.y],mapPoint(l.frame,world.shops[i]));
   // A later edition may have an even denser set; labels may be skipped, but
   // omission is explicit and the dropdown still includes every shop.
   assert.equal(l.markers.length,world.shops.length);
  }
 }
});
test('dense pathological coordinates: labels do not overlap, every marker remains available',()=>{
 const shops=Array.from({length:20},()=>({x:.5,y:.5})),l=layoutMap(shops,180,230);
 assertLayout(l);assert.equal(l.markers.length,20);
 assert.equal(pickMapShop(l,-100,-100),null);
});
test('same projected marker/label coordinates across A/B, constant CSS font size and 300-agent drawing',()=>{
 const r=selectRecommendationSource(buildPool(regions.regions[0],locations,comparisons));
 const {world,a,b}=experiment(r,{...DEFAULTS,n:300,adoption:100});
 const l=layoutMap(world.shops,326,350);
 const getTrace=scenario=>{
  const calls=[],props={};
  const ctx=new Proxy({},{get:(_,k)=>(...args)=>calls.push([k,args,{...props}]),set:(_,k,v)=>{props[k]=v;return true}});
  renderFlowMap(ctx,l,world,scenario,1,0);return calls;
 };
 const ta=getTrace(a),tb=getTrace(b);
 const labels=t=>t.filter(isShopLabel);
 const la=labels(ta),lb=labels(tb);
 assert.deepEqual(la.map(x=>[x[1][1],x[1][2]]),lb.map(x=>[x[1][1],x[1][2]]));
 assert.ok([...la,...lb].every(x=>x[2].font.includes('12px')));
 assert.equal(la.length,l.labels.length);
});

test('ranked labels include person units and color each scenario independently',()=>{
 const r=selectRecommendationSource(buildPool(regions.regions[0],locations,comparisons,'top'));
 const {world,a,b}=experiment(r,DEFAULTS);
 const layout=layoutMap(world.shops,520,426);
 const colors=['#9b761e','#667481','#986745'];
 for(const scenario of [a,b]){
  const calls=[],props={};
  const ctx=new Proxy({},{get:(_,k)=>(...args)=>calls.push([k,args,{...props}]),set:(_,k,v)=>{props[k]=v;return true}});
  renderFlowMap(ctx,layout,world,scenario,1);
  const labels=calls.filter(isShopLabel);
  const expected=scenario.counts.map((n,i)=>({n,i})).sort((x,y)=>y.n-x.n||x.i-y.i).slice(0,3);
  assert.equal(labels.length,layout.labels.length);
  for(const [rank,{i}] of expected.entries()){
   const label=labels.find(x=>x[1][0]===String(i+1).padStart(2,'0')+'·'+scenario.counts[i]+'명');
   assert.ok(label);assert.equal(label[2].strokeStyle,colors[rank]);
  }
  assert.equal(labels.filter(x=>colors.includes(x[2].strokeStyle)).length,3);
  assert.ok(labels.every(x=>x[1][0].endsWith('명')));
 }
});


test('missing candidate location falls back to synthetic map without counting its footer as a shop label',()=>{
 const snapshot=JSON.parse(fs.readFileSync(new URL('./fixtures/policy-snapshot.json',import.meta.url)));
 const r=snapshot.regions.regions[0],missing={...snapshot.locations,locations:snapshot.locations.locations.filter(l=>l.shop_id!==r.shops[0].id)};
 for(const pool of ['top','expanded']){
  const base=selectRecommendationSource(buildPool(r,missing,snapshot.comparisons,pool));
  assert.equal(base.geometry_mode,'synthetic');
  const {world,a,b}=experiment(base,{...DEFAULTS,n:300,adoption:100});
  assert.equal(world.geometry.mode,'synthetic');
  const layout=layoutMap(world.shops,520,426);
  for(const scenario of [a,b]){
   const calls=[],props={};
   const ctx=new Proxy({},{get:(_,k)=>(...args)=>calls.push([k,args,{...props}]),set:(_,k,v)=>{props[k]=v;return true}});
   renderFlowMap(ctx,layout,world,scenario,1);
   const footer=calls.find(([name,args])=>name==='fillText'&&args[0]==='가상 배치 · 거리 단위 없음');
   assert.ok(footer);assert.equal(isShopLabel(footer),false);
   const labels=calls.filter(isShopLabel);
   assert.equal(labels.length,layout.labels.length);
   const ranks=scenario.counts.map((n,i)=>({n,i})).sort((x,y)=>y.n-x.n||x.i-y.i).slice(0,3);
   for(const [rank,{i}] of ranks.entries()){
    const id=(world.shops[i].group==='comparison'?'C':'')+String(i+1).padStart(2,'0');
    const label=labels.find(x=>x[1][0]===id+'·'+scenario.counts[i]+'명');
    assert.ok(label);assert.equal(label[2].strokeStyle,['#9b761e','#667481','#986745'][rank]);
   }
  }
 }
});
