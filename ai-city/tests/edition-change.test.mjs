import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {buildPool,selectRecommendationSource,experiment,DEFAULTS,validateStoredRegion,validateComparisonCatalog,poolSignature,optimizePolicy} from '../web/sim.mjs';
const fixture=JSON.parse(fs.readFileSync(new URL('./fixtures/policy-snapshot.json',import.meta.url)));
const original=fixture.regions.regions[0],locations=fixture.locations,comparisons=fixture.comparisons;
const newEntity=(id,name,mentions=1)=> {
 const matrix=Object.fromEntries(original.models.map((m,i)=>[m.id,Math.min(m.trials,i===0?mentions:0)]));
 return {id,name,mentions:Object.values(matrix).reduce((a,b)=>a+b,0),panel_mentions:original.models.filter(m=>m.in_question_panel).reduce((n,m)=>n+matrix[m.id],0),model_mentions:matrix,mention_rank:null};
};
const changed=(top,extra=[])=>({...structuredClone(original),week:'2026-12-27',from_week:'2026-12-06',shops:top,observed_entities:[...top,...extra]});
const loc=(s,method='unique_name_region')=>({...locations.locations[0],shop_id:s.id,region_id:original.id,name:s.name,aliases:[s.name],source_type:'public_csv',match_method:method,source_batch:comparisons.batch,source_record_ids:['new-record-'+s.id],address:'서울 성동구 테스트로 '+s.id,address_url:comparisons.source_url,coordinate_url:comparisons.source_url});
test('new uniquely matched primary uses candidate coordinates; no unknown names are marked verified',()=>{
 const newShop=newEntity('new','새로운 테스트카페'),top=[...original.shops.slice(0,9),newShop],r=changed(top);
 const c=structuredClone(comparisons);
 const p=c.regions[0];p.anchor_week=r.week;p.anchor_ids=top.map(s=>s.id);p.primary_locations=[loc(newShop)];p.measured_locations=[];p.shops=[];
 validateStoredRegion(r);validateComparisonCatalog(c);
 const result=buildPool(r,locations,c,'top');
 assert.equal(result.shops.length,10);assert.equal(result.geoMatched,10);assert.equal(result.geometry_mode,'geo');
 assert.equal(result.shops.at(-1).location.match_method,'unique_name_region');
});
test('same ID renamed and missing coordinates fall back; observed lower additions stay in experiment',()=>{
 const old=original.shops[0],rename={...old,name:'완전히 다른 상호'},a=newEntity('a-new','미확인신규카페'),b=newEntity('b-new','다른신규카페');
 const lower=Array.from({length:25},(_,i)=>newEntity('low'+i,'새로운 하위 테스트카페 '+i));
 const r=changed([rename,a,b],lower);validateStoredRegion(r);
 const p=buildPool(r,locations,comparisons);
 assert.equal(p.geometry_mode,'synthetic');assert.equal(p.geoMatched,0);
 assert.equal(p.primary_count,3);assert.equal(p.comparison_count,10);
 assert.equal(p.unknown_count,0);assert.ok(p.shops.every(s=>!s.location));
 assert.ok(p.shops.every(s=>s.observation==='measured'));
 assert.ok(p.shops.every(s=>!s.id.startsWith('csv:')));
 const e=experiment(selectRecommendationSource(p),DEFAULTS);
 assert.equal(e.b.counts.reduce((a,b)=>a+b,0),DEFAULTS.n);
 assert.ok(Number.isFinite(e.b.metrics.hhi));assert.equal(optimizePolicy(selectRecommendationSource(p),DEFAULTS,{repetitions:2}).rows.length,21);
});
test('stale public comparisons are not used if old anchor is absent; missing top is never silently dropped',()=>{
 const top=original.shops.slice(1,4),r=changed(top);
 const p=buildPool(r,locations,comparisons);
 assert.ok(p.shops.filter(s=>s.observation==='unverified').every(s=>top.some(t=>t.id===s.anchor_id)));
 assert.deepEqual(p.shops.slice(0,3).map(s=>s.id),top.map(s=>s.id));
});
test('new tentative primary with mismatched name or duplicate record ID is not silently accepted',()=>{
 const s=newEntity('new','새로운매장카페');const top=[...original.shops.slice(0,9),s];const r=changed(top),c=structuredClone(comparisons),p=c.regions[0];
 p.anchor_ids=top.map(s=>s.id);p.primary_locations=[{...loc(s),name:'다른 매장',aliases:['다른 매장']}];p.measured_locations=[];p.shops=[];
 validateComparisonCatalog(c);
 assert.equal(buildPool(r,locations,c,'top').shops.at(-1).location,undefined);
 p.primary_locations[0].source_record_ids=['duplicate'];p.primary_locations.push({...loc(top[0]),source_record_ids:['duplicate']});
 assert.throws(()=>validateComparisonCatalog(c),/신규 상위 매장 위치/);
});
test('pool signature reacts to candidate and count changes on same week',()=>{
 const a=buildPool(original,locations,comparisons),b=structuredClone(a);
 assert.equal(poolSignature(a),poolSignature(b));b.shops[0].mentions++;
 assert.notEqual(poolSignature(a),poolSignature(b));
 b.shops[0].mentions--;b.shops[0].name+=' 변경';assert.notEqual(poolSignature(a),poolSignature(b));
});
test('full aggregate must agree with top name and each model count, not merely total',()=>{
 const r=structuredClone(original);r.observed_entities.find(s=>s.id===r.shops[0].id).name+=' changed';
 assert.throws(()=>validateStoredRegion(r),/전체 집계 불일치/);
});
