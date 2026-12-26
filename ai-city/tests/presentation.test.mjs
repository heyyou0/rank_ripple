import test from 'node:test';
import assert from 'node:assert/strict';
import {topRanks,rankByShop,describeControls,describeResults} from '../web/presentation.mjs';
const sample=(counts,distance=.4,excess=0)=>({counts,metrics:{meanDistance:distance,excess}});
test('top three use each scenario separately and resolve ties by shop order',()=>{
 assert.deepEqual(topRanks([1,5,5,3,5]).map(x=>x.index),[1,2,4]);
 assert.deepEqual([...rankByShop([1,2,8,7,3])],[[2,1],[3,2],[4,3]]);
 assert.equal(topRanks([0,0,0]).length,3);
});
test('insights distinguish A/B/C, improvement, worsening, and no change',()=>{
 const a=sample([3,3,3,3,3,3],.4),b=sample([6,5,4,1,1,1],.37,3),c=sample([4,4,4,2,2,2]);
 const r=describeResults(a,b,c,{n:18,explore:50,geo:true});
 assert.deepEqual(r.topCounts,[9,15,12]);
 assert.match(r.detail,/6명 늘었어요/);assert.match(r.policy,/3명 줄었어요/);
 assert.match(r.distance,/30m 줄었어요/);assert.match(r.capacity,/\+3명/);
 const worse=describeResults(b,a,b,{n:18,explore:100,geo:false});
 assert.match(worse.detail,/6명 줄었어요/);assert.match(worse.policy,/6명 늘었어요/);
 const same=describeResults(a,a,a,{n:18,explore:0,geo:true});
 assert.match(same.detail,/변하지 않았어요/);assert.match(same.policy,/B와 C의 선택 결과가 같아요/);
 assert.equal(same.delta,0);assert.equal(same.policyDelta,0);
});
test('control descriptions use realized AI count and explain the limits of capacity',()=>{
 const d=describeControls({n:100,strength:0,explore:100,capacity:15},0);
 assert.match(d.adoption,/0명이/);assert.match(d.explore,/선택 결과가 같습니다/);
 assert.match(d.capacity,/선택을 제한하거나 대기 인원을 계산하지 않습니다/);
});
