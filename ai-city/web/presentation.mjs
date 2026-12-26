// UI-only helpers. Leave the simulation's probabilities and random draws unchanged.
export function topRanks(counts){
 return counts.map((count,index)=>({count,index})).sort((a,b)=>b.count-a.count||a.index-b.index).slice(0,3);
}
export function rankByShop(counts){
 return new Map(topRanks(counts).map(({index},i)=>[index,i+1]));
}
const countTop=counts=>topRanks(counts).reduce((sum,x)=>sum+x.count,0);
const numberDelta=(n,unit)=> (n>0?'+':'')+n+unit;
export function describeControls(o,actualAI){
 const distancePriority=o.strength===0?'AI 언급 데이터가 선택 확률에 영향을 주지 않습니다.':o.strength<1?'AI 언급에 작은 가중치를 더합니다. 거리와 취향도 반영됩니다.':o.strength<2?'AI 언급에 가중치를 더해 거리·취향과 함께 선택합니다.':'AI에서 자주 언급된 매장에 더 큰 가중치를 줍니다.';
 return {
  adoption:'가상 소비자 '+o.n+'명 중 '+actualAI+'명이 이 시드에서 AI 이용자로 선택되었습니다. 나머지는 거리와 취향으로 선택합니다.',
  explore:o.explore===0?'분산 정책을 적용하지 않습니다. B와 C는 같은 선택 결과입니다.':o.explore===100?'C에서는 AI 이용자도 거리·취향만으로 선택합니다. A와 선택 결과가 같습니다.':'C에서는 AI 이용자의 선택 확률 중 '+o.explore+'%를 원래 거리·취향 기반 확률로 혼합합니다. 사람 수의 비율이 아닙니다.',
  n:o.n+'명의 가상 손님이 각각 매장 한 곳을 선택합니다.',
  strength:distancePriority,
  capacity:'매장별 선택 인원 '+o.capacity+'명을 가상 기준으로 삼습니다. 기준 초과를 표시할 뿐, 선택을 제한하거나 대기 인원을 계산하지 않습니다.'
 };
}
export function describeResults(a,b,c,{n,explore,geo}){
 const A=countTop(a.counts),B=countTop(b.counts),C=countTop(c.counts);
 const ab=B-A,bc=C-B;
 const movement=(d,up,down,same)=>d>0?up:d<0?down:same;
 const changeText=(d)=>movement(d,Math.abs(d)+'명 늘었어요.',Math.abs(d)+'명 줄었어요.','변하지 않았어요.');
 const distanceDelta=b.metrics.meanDistance-a.metrics.meanDistance;
 const distanceDisplay=geo?Math.round(distanceDelta*1000):Math.round(distanceDelta*100)/100;
 const distanceUnit=geo?'m':' 가상 단위';
 const excess=b.metrics.excess-a.metrics.excess;
 return {
  headline: n+'명 중 '+B+'명이 상위 3개 매장을 선택했어요.',
  detail:'AI 미사용 때는 '+A+'명이었고, AI 추천 사용 후 '+changeText(ab)+' 나머지 매장의 선택 인원은 '+(n-A)+'명에서 '+(n-B)+'명으로 바뀌었어요.',
  concentration:movement(ab,'상위 3곳 집중 증가','상위 3곳 집중 감소','상위 3곳 집중 변화 없음'),
  distance:'평균 '+(geo?'직선거리':'가상 거리')+'가 '+movement(distanceDisplay,Math.abs(distanceDisplay)+distanceUnit+' 늘었어요.',Math.abs(distanceDisplay)+distanceUnit+' 줄었어요.','표시 정밀도 기준으로 같아요.'),
  capacity:'가상 수용 기준 초과 인원은 '+a.metrics.excess+'명 → '+b.metrics.excess+'명 ('+numberDelta(excess,'명')+'). 실제 대기 인원은 아닙니다.',
  policy:explore===0?'현재 분산 강도는 0%라 B와 C의 선택 결과가 같아요. 분산 강도를 높여 대안을 실험해 보세요.':'분산 정책을 '+explore+'% 적용한 C에서 상위 3곳을 선택한 인원은 '+C+'명으로 '+changeText(bc)+' (B 기준 '+B+'명).',
  delta:ab/n*100,
  policyDelta:bc/n*100,
  topCounts:[A,B,C]
 };
}
