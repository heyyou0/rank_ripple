import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import{DEFAULTS,buildPool,validateStoredRegion,validateComparisonCatalog,experiment,selectRecommendationSource,recommendationSources,sensitivity,spatialLayout}from'../web/sim.mjs';
const get=n=>JSON.parse(fs.readFileSync(new URL('../web/data/'+n+'.json',import.meta.url)));
const regions=get('regions').regions,locations=get('locations'),comparisons=validateComparisonCatalog(get('comparisons'));
test('public pool preserves original GenRank data and marks unverified as null',()=>{
 for(const r of regions){
  const original=JSON.stringify(r),p=buildPool(r,locations,comparisons);
  assert.equal(p.primary_count,r.shops.length);assert.ok(p.comparison_count<=10);
  assert.deepEqual(p.shops.slice(0,r.shops.length).map(s=>s.id),r.shops.map(s=>s.id));
  assert.ok(p.shops.filter(s=>s.observation==='unverified').every(s=>s.mentions===null&&s.model_mentions===null));
  assert.equal(new Set(p.shops.map(s=>s.id)).size,p.shops.length);
  assert.equal(JSON.stringify(r),original);
  assert.equal(recommendationSources(p).length,recommendationSources(r).length);
  const selected=selectRecommendationSource(p),e=experiment(selected,DEFAULTS);
  assert.equal(e.observedTotal,p.shops.reduce((n,s)=>n+(s.mentions??0),0));
 }
});
test('unknown exposure varies to change only assumed signal, not observations or baseline',()=>{
 for(const r of regions){
  const p=selectRecommendationSource(buildPool(r,locations,comparisons));
  if(!p.unknown_count)continue;
  const a=experiment(p,{...DEFAULTS,unknownRate:0,adoption:100}),b=experiment(p,{...DEFAULTS,unknownRate:50,adoption:100});
  assert.deepEqual(a.a,b.a);assert.equal(a.observedTotal,b.observedTotal);
  assert.ok(a.world.shops.filter(s=>s.observation==='unverified').every(s=>s.recommendationSignal===0));
  assert.ok(b.world.shops.filter(s=>s.observation==='unverified').every(s=>s.recommendationSignal===p.reference_trials/2&&s.mentions===null));
 }
});
test('expanded extreme conditions conserve group shares and reproduce paired results',()=>{
 for(const r of regions)for(const geo of ['geo','synthetic']){
  const base={...buildPool(r,locations,comparisons),geometry_mode:geo};
  for(const source of recommendationSources(base))for(const adoption of [0,100])for(const explore of [0,100])for(const unknownRate of [0,100]){
   const p=selectRecommendationSource(base,source.id),e=experiment(p,{...DEFAULTS,n:300,adoption,explore,unknownRate});
   for(const x of [e.a,e.b,e.unmitigated]){
    assert.equal(x.counts.reduce((a,b)=>a+b,0),300);
    assert.equal(x.metrics.comparisonCount,x.counts.slice(base.primary_count).reduce((a,b)=>a+b,0));
    assert.equal(x.metrics.primaryShare+x.metrics.comparisonShare,1);
    assert.ok(Number.isFinite(x.metrics.hhi)&&Number.isFinite(x.metrics.meanDistance));
   }
   if(adoption===0||explore===100)assert.deepEqual(e.a.counts,e.b.counts);
   assert.ok(spatialLayout(p).positions.flat().every(Number.isFinite));
  }
 }
});
test('20 seed group statistics contain correct averages',()=>{
 const p=selectRecommendationSource(buildPool(regions[0],locations,comparisons)),s=sensitivity(p,DEFAULTS);
 assert.equal(s.runs.length,20);
 assert.ok(Math.abs(s.comparisonMeanDifference-(s.comparisonScenarioMean-s.comparisonBaselineMean))<1e-12);
});
test('3–10 core candidates allowed and missing/invalid supplemental data gracefully handled',()=>{
 const r={...regions[0],shops:regions[0].shops.slice(0,9)};
 assert.equal(buildPool(r,locations,null,'top').shops.length,r.shops.length);
 assert.equal(buildPool(r,{schema:1,locations:[]},null).geometry_mode,'synthetic');
 assert.throws(()=>validateComparisonCatalog({...comparisons,regions:[comparisons.regions[0],comparisons.regions[0]]}));
});
test('verified lower ranked entity uses real zero, not unknown assumption',()=>{
 const r=regions[0],primary=r.shops.slice(0,3);
 const template=locations.locations.find(l=>l.region_id===r.id);
 const old={id:'verified-lower-fixture',name:'Verified lower fixture'};
 const lowerLoc={...template,shop_id:old.id,name:old.name,address:'서울 성동구 검증테스트로 123',aliases:[],source_record_ids:['test-only-lower']};
 const lower={...old,mentions:0,panel_mentions:0,model_mentions:Object.fromEntries(r.models.map(m=>[m.id,0])),mention_rank:null};
 const p=buildPool({...r,shops:primary,observed_entities:[lower]},{...locations,locations:[...locations.locations,lowerLoc]},comparisons);
 const added=p.shops.find(s=>s.id===old.id);
 assert.equal(added.observation,'measured');assert.equal(added.mentions,0);assert.equal(added.group,'comparison');
 const e=experiment(selectRecommendationSource(p),{...DEFAULTS,unknownRate:100});
 assert.equal(e.world.shops.find(s=>s.id===old.id).recommendationSignal,0);
});

test('corrupted stored model matrix is rejected before rendering',()=>{
 const r=structuredClone(regions[0]);
 const s=r.shops[0];delete s.model_mentions[Object.keys(s.model_mentions)[0]];
 assert.throws(()=>validateStoredRegion(r),/집계 오류/);
});

const policyFixture=JSON.parse(fs.readFileSync(new URL('./fixtures/policy-snapshot.json',import.meta.url)));
test('fixed verified lower candidates match same API entity and retain exact observations',()=>{
 const {locations,comparisons}=policyFixture;const regions=policyFixture.regions.regions;
 const expected={'seoul-seongdong':[6,4],'seoul-gangnam':[2,8]};
 for(const r of regions){
  const p=buildPool(r,locations,comparisons);
  assert.deepEqual([p.comparison_count-p.unknown_count,p.unknown_count],expected[r.id]);
  const actual=p.shops.filter(s=>s.location?.match_method==='unique_name_region_nearby');
  for(const s of actual){
   const observed=r.observed_entities.find(x=>x.id===s.id);
   assert.equal(s.mentions,observed.mentions);assert.deepEqual(s.model_mentions,observed.model_mentions);
   assert.equal(s.observation,'measured');assert.ok(s.location.anchor_distance_m<=250);
  }
 }
});
test('malformed tentative match is rejected and stale observed ID is not treated as measured',()=>{
 const {locations,comparisons}=policyFixture;const regions=policyFixture.regions.regions;
 const c=structuredClone(comparisons);c.regions[0].measured_locations[0].anchor_distance_m=251;
 assert.throws(()=>validateComparisonCatalog(c),/추가 관측 매장/);
 const r=structuredClone(regions[0]),badId=comparisons.regions[0].measured_locations[0].shop_id;
 r.observed_entities=r.observed_entities.filter(x=>x.id!==badId);
 assert.ok(!buildPool(r,locations,comparisons).shops.some(s=>s.id===badId));
});

test('live edition can change: matched lower IDs preserve current observations',()=>{
 for(const r of regions){
  const p=buildPool(r,locations,comparisons);
  for(const s of p.shops.filter(s=>s.location?.match_method==='unique_name_region_nearby')){
   const observed=r.observed_entities.find(x=>x.id===s.id);
   assert.ok(observed);assert.equal(s.mentions,observed.mentions);assert.deepEqual(s.model_mentions,observed.model_mentions);
  }
 }
});
