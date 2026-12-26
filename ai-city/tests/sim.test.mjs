import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {experiment,validateRegion,normalizeOptions,DEFAULTS,sensitivity,recommendationSources,selectRecommendationSource,compareRecommendationSources,attachLocations,validLocation,spatialLayout} from '../web/sim.mjs';
const regions=JSON.parse(readFileSync(new URL('../web/data/regions.json',import.meta.url))).regions;
const r=regions[0];
test('dataset shape and source counts',()=>{for(const region of regions)assert.equal(validateRegion(region),region);});
test('determinism',()=>assert.deepEqual(experiment(r,DEFAULTS),experiment(r,DEFAULTS)));
test('zero adoption gives identical choices and metrics',()=>{const e=experiment(r,{...DEFAULTS,adoption:0});assert.deepEqual(e.a,e.b);});
test('full exploration equals baseline distribution under common draws',()=>{const e=experiment(r,{...DEFAULTS,adoption:100,explore:100});assert.deepEqual(e.a.counts,e.b.counts);assert.deepEqual(e.a.metrics,e.b.metrics);});
test('zero recommendation strength also yields baseline counts',()=>{const e=experiment(r,{...DEFAULTS,adoption:100,strength:0});assert.deepEqual(e.a.counts,e.b.counts);});
test('all choices conserved and all indicators bounded',()=>{for(const region of regions)for(const adoption of [0,30,100])for(const explore of [0,50,100]){const e=experiment(region,{...DEFAULTS,n:300,adoption,explore});for(const s of [e.a,e.b,e.unmitigated]){assert.equal(s.counts.reduce((a,b)=>a+b,0),300);assert.equal(s.choices.length,300);assert.ok(s.metrics.top3>=0&&s.metrics.top3<=1);assert.ok(s.metrics.hhi>=10000/region.shops.length-1e-8&&s.metrics.hhi<=10000);assert.ok(s.metrics.excess>=0&&s.metrics.excess<=300);}}});
test('recommendation data matters',()=>{const changed={...r,shops:r.shops.map((s,i)=>({...s,mentions:i===0?0:r.trials}))};const a=experiment(r,{...DEFAULTS,adoption:100}),b=experiment(changed,{...DEFAULTS,adoption:100});assert.deepEqual(a.a.counts,b.a.counts);assert.notDeepEqual(a.b.counts,b.b.counts);});
test('query values are clamped or rejected',()=>{const o=normalizeOptions({adoption:-50,n:10000,seed:-1,strength:'bad',explore:1000});assert.equal(o.adoption,0);assert.equal(o.n,300);assert.equal(o.seed,0);assert.equal(o.strength,DEFAULTS.strength);assert.equal(o.explore,100);});
test('bad data rejected',()=>{assert.throws(()=>validateRegion({...r,trials:0}));assert.throws(()=>validateRegion({...r,shops:r.shops.map(s=>({...s,mentions:r.trials+1}))}));});

test("repeated paired experiment is deterministic and zero adoption has zero effect",()=>{const a=sensitivity(r,{...DEFAULTS,adoption:0});assert.equal(a.repetitions,20);assert.equal(a.meanDifference,0);assert.equal(a.minDifference,0);assert.equal(a.maxDifference,0);assert.deepEqual(a,sensitivity(r,{...DEFAULTS,adoption:0}));});


test('pooled source preserves original simulation; source selection never mutates base data',()=>{
  for(const region of regions){
    const original=JSON.stringify(region);
    const pooled=selectRecommendationSource(region,'all');
    assert.deepEqual(experiment(pooled,DEFAULTS).b,experiment(region,DEFAULTS).b);
    for(const source of recommendationSources(region))selectRecommendationSource(region,source.id);
    assert.equal(JSON.stringify(region),original);
  }
});
test('API panel and individual model signals use the same fixed candidates and normalized mention rates',()=>{
  for(const region of regions){
    if(region.source_type!=='genrank_api_v2')continue;
    const sources=recommendationSources(region);
    const current=region.models.filter(m=>m.in_question_panel&&m.trials>0);
    assert.deepEqual(sources.slice(2).map(s=>s.id),current.map(m=>m.id));
    assert.equal(sources[1].trials,region.panel_trials);
    for(const source of sources){
      const selected=selectRecommendationSource(region,source.id);
      const expected=region.shops.map(s=>source.id==='all'?s.mentions:source.id==='panel'?s.panel_mentions:s.model_mentions[source.id]);
      assert.deepEqual(selected.shops.map(s=>s.mentions),expected);
      assert.deepEqual(selected.shops.map(s=>s.id),region.shops.map(s=>s.id));
      assert.deepEqual(experiment(selected,DEFAULTS).world.shops.map(s=>s.recommendationSignal),expected.map(c=>c*region.trials/source.trials));
    }
  }
});
test('baseline stays unchanged for all models and sources; same conditions are reproducible',()=>{
  for(const region of regions){
    const comparison=compareRecommendationSources(region,DEFAULTS);
    assert.deepEqual(comparison,compareRecommendationSources(region,DEFAULTS));
    for(const row of compareRecommendationSources(region,{...DEFAULTS,adoption:0}))assert.equal(row.delta,0);
    for(const source of recommendationSources(region))assert.deepEqual(experiment(selectRecommendationSource(region,source.id),DEFAULTS).a,experiment(region,DEFAULTS).a);
    assert.throws(()=>selectRecommendationSource(region,'unknown-model'));
  }
});
test('a source with no candidate mentions shows zero observed share and no recommendation effect',()=>{
  const base={...r,source_type:'genrank_api_v2',panel_trials:4,models:[{id:'test',name:'Test',trials:4,in_question_panel:true}],shops:r.shops.map(s=>({...s,panel_mentions:0,model_mentions:{test:0}}))};
  const e=experiment(selectRecommendationSource(base,'test'),{...DEFAULTS,adoption:100});
  assert.equal(e.observedTotal,0);assert.equal(e.observedTop3,0);assert.deepEqual(e.a.counts,e.b.counts);
});


const catalog=JSON.parse(readFileSync(new URL('../web/data/locations.json',import.meta.url)));
test('location catalog has unique validated source-backed positions',()=>{
  assert.equal(catalog.schema,1);
  assert.equal(new Set(catalog.locations.map(s=>s.shop_id)).size,catalog.locations.length);
  assert.ok(catalog.locations.every(validLocation));
  const csv=catalog.locations.filter(s=>s.source_type==='public_csv');
  assert.equal(csv.filter(s=>s.match_method!=='address_only_building').length,catalog.public_data.entity_matches);
  assert.equal(csv.filter(s=>s.match_method==='address_only_building').length,catalog.public_data.building_matches);
  assert.ok(csv.filter(s=>s.match_method==='address_only_building').every(s=>!s.source_record_ids));
});
test('location match is join by id, region and name; incomplete candidates never mix synthetic and real coordinates',()=>{
  for(const region of regions){
    const a=attachLocations(region,catalog);
    assert.equal(a.geoMatched,a.shops.filter(s=>s.location).length);
    assert.equal(a.geometry_mode,a.geoMatched===a.shops.length?'geo':'synthetic');
    const missing={...catalog,locations:catalog.locations.filter(s=>s.shop_id!==region.shops[0].id)};
    const b=attachLocations(region,missing);assert.equal(b.geometry_mode,'synthetic');
    assert.equal(spatialLayout(b).mode,'synthetic');
    const bad={...catalog,locations:[...catalog.locations,catalog.locations[0]]};
    assert.throws(()=>attachLocations(region,bad));
  }
});
test('real projection preserves distances in metres and east/north orientation',()=>{
  const base=regions.find(r=>r.id==='seoul-seongdong');
  const region=attachLocations(base,catalog);
  if(region.geometry_mode!=='geo')return; // future candidate sets may have unmapped stores
  const g=spatialLayout(region);assert.equal(g.mode,'geo');
  assert.ok(g.positions.flat().every(x=>x>=0&&x<=1));
  const a=region.shops[0].location,b=region.shops[1].location;
  const [p,q]=g.positions;
  const expected=111195*Math.hypot(a.lat-b.lat,(a.lon-b.lon)*Math.cos(g.centerLat*Math.PI/180));
  assert.ok(Math.abs(Math.hypot(p[0]-q[0],p[1]-q[1])*g.spanMeters-expected)<0.001);
  assert.equal(Math.sign(q[0]-p[0]),Math.sign(b.lon-a.lon));assert.equal(Math.sign(q[1]-p[1]),Math.sign(a.lat-b.lat));
});
test('geographic scenario conserves people, uses physical distance, and paired baseline is independent of AI source',()=>{
  for(const region of regions.map(r=>attachLocations(r,catalog))){
    if(region.geometry_mode!=='geo')continue;
    const e=experiment(region,DEFAULTS),zero=experiment(region,{...DEFAULTS,adoption:0});
    assert.deepEqual(zero.a,zero.b);
    for(const source of recommendationSources(region)){
      const x=experiment(selectRecommendationSource(region,source.id),DEFAULTS);
      assert.deepEqual(x.a,e.a);assert.equal(x.b.counts.reduce((a,b)=>a+b,0),DEFAULTS.n);
    }
    const expected=e.a.choices.reduce((sum,a)=>{const s=e.world.shops[a.shop];return sum+Math.hypot(a.x-s.x,a.y-s.y)*e.world.geometry.spanMeters/1000;},0)/DEFAULTS.n;
    assert.ok(Math.abs(expected-e.a.metrics.meanDistance)<1e-12);
    assert.ok(expected>0&&expected<5);
  }
});
