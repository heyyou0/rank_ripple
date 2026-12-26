import test from 'node:test';
import assert from 'node:assert/strict';
import {topRanks,rankByShop,describeControls,describeResults} from '../web/presentation.mjs';
test('top three ranks use count then original shop index for ties',()=>{
 assert.deepEqual(topRanks([1,5,5,3,5]).map(x=>x.index),[1,2,4]);
 assert.deepEqual([...rankByShop([1,2,8,7,3])],[[2,1],[3,2],[4,3]]);
});
const s=(counts,comparisonCount,distance=.4,excess=0)=>({counts,metrics:{comparisonCount,meanDistance:distance,excess}});
test('result interpretation uses actual B and separate unmitigated policy reference',()=>{
 const a=s([3,3,3,3,3,3],9),b=s([4,4,4,2,2,2],6,.37,2),u=s([6,5,4,1,1,1],3);
 const insight=describeResults(a,b,u,{n:18,explore:50,geo:true,comparison:true});
 assert.deepEqual(insight.rows.map(x=>x.count),[9,3,6]);
 assert.match(insight.detail,/3명 줄었어요/);
 assert.match(insight.policy,/3명 늘었어요/);
 assert.match(insight.distance,/30m 줄었어요/);
 assert.match(insight.capacity,/\+2명/);
 const top=describeResults(a,b,u,{n:18,explore:50,geo:false,comparison:false});
 assert.deepEqual(top.rows.map(x=>x.count),[9,15,12]);
 assert.match(top.policy,/3명 줄었어요/);
 const same=describeResults(a,a,a,{n:18,explore:0,geo:true,comparison:true});
 assert.equal(same.delta,0);
 assert.match(same.policy,/현재 B와 분산 미적용 결과가 같아요/);
});
test('control explanations preserve observed and hypothetical distinctions',()=>{
 const d=describeControls({n:100,strength:0,explore:100,capacity:15,unknownRate:0},0,10);
 assert.match(d.adoption,/0명이/);assert.match(d.explore,/A와 선택 결과가 같아요/);
 assert.match(d.capacity,/실제 대기 인원은 아닙니다/);
 assert.match(d.unknownRate,/0%도 실제 관측값이 아닙니다/);
});
