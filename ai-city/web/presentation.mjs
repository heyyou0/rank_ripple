// UI-only calculations; simulation inputs and result values are not changed.
export function topRanks(counts){
 return counts.map((count,index)=>({count,index})).sort((a,b)=>b.count-a.count||a.index-b.index).slice(0,3);
}
export function rankByShop(counts){
 return new Map(topRanks(counts).map(({index},i)=>[index,i+1]));
}
export const rankColors=['#925e0b','#596979','#955636'];
const signedCount=d=>(d>0?'+':'')+d+'명';
const change=d=>d>0?d+'명 늘었어요.':d<0?-d+'명 줄었어요.':'같아요.';
export function describeControls(o,actualAI,unknownCount){
 return {
  adoption:'가상 손님 '+o.n+'명 중 이번 시드에서 '+actualAI+'명이 AI를 이용해요. 비율은 기대값입니다.',
  explore:o.explore===0?'B는 분산 없는 AI 추천을 반영합니다.':o.explore===100?'AI 이용자도 거리·취향만으로 선택하여 A와 선택 결과가 같아요.':'AI 이용자의 선택 확률 중 '+o.explore+'%를 거리·취향 기반 확률로 혼합해요. 사람 수의 비율은 아닙니다.',
  n:o.n+'명의 가상 손님이 각각 매장 한 곳을 선택해요.',
  strength:o.strength===0?'AI 언급은 선택 확률에 영향을 주지 않아요.':o.strength<1?'AI 언급에 작은 가중치를 더해요. 거리·취향도 반영됩니다.':o.strength<2?'AI 언급, 거리, 취향을 함께 고려해요.':'AI에서 자주 언급된 매장에 더 큰 가중치를 줘요.',
  capacity:'매장 선택 '+o.capacity+'명을 가상 기준으로 표시해요. 선택 제한이나 실제 대기 인원은 아닙니다.',
  unknownRate:unknownCount?'언급 미확인 주변 후보 '+unknownCount+'곳에만 '+o.unknownRate+'%를 가정합니다. 0%도 실제 관측값이 아닙니다.':'현재 후보에 언급 미확인 매장이 없어 이 설정은 사용하지 않습니다.'
 };
}
export function describeResults(a,b,unmitigated,{n,explore,geo,comparison}){
 const topNum=s=>topRanks(s.counts).reduce((sum,x)=>sum+x.count,0);
 const topA=topNum(a),topB=topNum(b),topU=topNum(unmitigated);
 const A=comparison?a.metrics.comparisonCount:topA,B=comparison?b.metrics.comparisonCount:topB,U=comparison?unmitigated.metrics.comparisonCount:topU;
 const target=comparison?'주변 비교 매장':'상위 3개 매장';
 const diff=B-A,policyDiff=B-U,rawDistance=b.metrics.meanDistance-a.metrics.meanDistance;
 const d=geo?Math.round(rawDistance*1000):Math.round(rawDistance*100)/100,unit=geo?'m':' 가상 단위';
 const distance=d>0?d+unit+' 늘었어요.':d<0?-d+unit+' 줄었어요.':'표시 정밀도 기준으로 같아요.';
 return {
  headline:n+'명 중 '+B+'명이 '+target+'을 선택했어요.',
  detail:'A에서는 '+A+'명, B에서는 '+B+'명으로 '+change(diff)+' '+(comparison?'GenRank 상위 후보 선택 인원은 '+(n-A)+'명 → '+(n-B)+'명입니다.':'나머지 후보 선택 인원은 '+(n-A)+'명 → '+(n-B)+'명입니다.'),
  delta:diff/n*100,
  deltaLabel:target+' 선택 비중 · A → B',
  top:'각 상황에서 선택 인원이 가장 많은 3곳: A '+topA+'명, B '+topB+'명. '+change(topB-topA)+' (상위 매장 구성은 달라질 수 있습니다.)',
  distance:'평균 '+(geo?'직선거리':'가상 거리')+'가 '+distance,
  capacity:'가상 수용 기준 초과: '+a.metrics.excess+'명 → '+b.metrics.excess+'명 ('+signedCount(b.metrics.excess-a.metrics.excess)+'). 실제 대기 인원은 아닙니다.',
  policy:explore===0?'분산 0%: 현재 B와 분산 미적용 결과가 같아요. 분산을 높여 대안을 비교해 보세요.':'같은 AI 이용률에서 '+explore+'% 분산을 적용하자 '+target+' 선택 인원이 '+U+'명 → '+B+'명으로 '+change(policyDiff),
  rows:[{label:'A · AI 미사용',count:A},{label:'AI 사용 · 분산 0%',count:U},{label:'B · 현재 설정',count:B}]
 };
}
