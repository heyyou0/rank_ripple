import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {DEFAULTS,buildPool,selectRecommendationSource,optimizePolicy} from '../web/sim.mjs';
const read=k=>JSON.parse(fs.readFileSync(new URL('../web/data/'+k+'.json',import.meta.url)));
const fixture=JSON.parse(fs.readFileSync(new URL('./fixtures/policy-snapshot.json',import.meta.url)));
const regions=fixture.regions.regions,locations=fixture.locations,comparisons=fixture.comparisons;
const pool=(r,mode='expanded')=>selectRecommendationSource(buildPool(r,locations,comparisons,mode));
test('policy search chooses smallest feasible rate, and endpoints recover paired baseline',()=>{
 for(const r of regions){
  const p=optimizePolicy(pool(r),DEFAULTS);
  assert.equal(p.rows.length,21);assert.equal(p.repetitions,20);
  assert.equal(p.recommended.explore,60);assert.equal(p.recommended,p.rows.find(x=>x.feasible));
  assert.equal(p.rows.at(-1).hhi,p.baseline.hhi);
  assert.equal(p.rows.at(-1).comparisonShare,p.baseline.comparisonShare);
  assert.equal(p.rows.at(-1).meanDistance,p.baseline.meanDistance);
  assert.ok(p.recommended.hhi<=p.targetHHI&&p.recommended.comparisonShare>=p.targetShare&&p.recommended.meanDistance<=p.maxDistance);
 }
});
test('zero AI adoption and zero recommendation strength require no intervention',()=>{
 for(const change of [{adoption:0},{strength:0}]){
  const p=optimizePolicy(pool(regions[0]),{...DEFAULTS,...change},{repetitions:3});
  assert.equal(p.recommended.explore,0);
 }
});
test('policy correctly reports infeasibility and can handle top-only mode',()=>{
 const p=optimizePolicy(pool(regions[1]),DEFAULTS,{recovery:100,distanceBudget:0});
 assert.equal(p.recommended,null);assert.ok(p.rows.every(x=>!x.feasible));
 const top=optimizePolicy(pool(regions[0],'top'),DEFAULTS,{repetitions:3});
 assert.equal(top.hasComparison,false);assert.ok(top.rows.every(x=>x.passesShare));
});
test('policy is deterministic, respects unknown assumption and ignores already-selected explore',()=>{
 const base=pool(regions[0]),opts={...DEFAULTS,n:50};
 const a=optimizePolicy(base,opts,{repetitions:3});
 assert.deepEqual(a,optimizePolicy(base,{...opts,explore:95},{repetitions:3}));
 const b=optimizePolicy(base,{...opts,unknownRate:100},{repetitions:3});
 assert.deepEqual(b.baseline,a.baseline);assert.notEqual(b.unmitigated.hhi,a.unmitigated.hhi);
});

test('current API data may change; policy search obeys goals without a fixed rate',()=>{
 for(const r of read('regions').regions){
  const base=selectRecommendationSource(buildPool(r,read('locations'),read('comparisons')));
  const p=optimizePolicy(base,DEFAULTS,{repetitions:3});
  assert.equal(p.rows.length,21);assert.equal(p.recommended,p.rows.find(x=>x.feasible)??null);
  assert.equal(p.rows.at(-1).hhi,p.baseline.hhi);
  assert.equal(p.rows.at(-1).comparisonShare,p.baseline.comparisonShare);
  assert.equal(p.rows.at(-1).meanDistance,p.baseline.meanDistance);
 }
});
