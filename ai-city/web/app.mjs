import { DEFAULTS,experiment,normalizeOptions,validateRegion,sensitivity,recommendationSources,selectRecommendationSource,compareRecommendationSources } from './sim.mjs';
const $=id=>document.getElementById(id);
const controls=['adoption','explore','n','strength','capacity','seed'];
const params=new URLSearchParams(location.search);
let regions=[], baseRegion, region, sourceId=params.get('source')||'all', options=normalizeOptions(Object.fromEntries(controls.filter(k=>params.has(k)).map(k=>[k,params.get(k)]))), result, frame=0;
const percent=x=>(100*x).toFixed(1)+'%';
const signed=(n,unit='')=>(n>0?'+':'')+n.toFixed(1)+unit;
const round=n=>Math.round(n);
function setControls(){for(const k of controls)$(k).value=options[k];}
function node(tag,text,cls){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;}
function renderMetrics(){
 const {a,b}=result;
 const rows=[
  ['상위 3곳 선택 비중',percent(a.metrics.top3),percent(b.metrics.top3)],
  ['가상 선택 집중도 (HHI)',round(a.metrics.hhi).toLocaleString('ko-KR'),round(b.metrics.hhi).toLocaleString('ko-KR')],
  ['가상 수용 기준 초과',a.metrics.excess+'명',b.metrics.excess+'명'],
  ['평균 직선거리 (가상 단위)',a.metrics.meanDistance.toFixed(2),b.metrics.meanDistance.toFixed(2)],
  ['AI 추천 이용자',a.aiCount+'명',b.aiCount+'명']
 ];
 $('metrics').replaceChildren(...rows.map(row=>{const tr=node('tr');row.forEach((x,i)=>{const td=node(i===0?'th':'td',x);if(i===0)td.scope='row';tr.append(td)});return tr;}));
 const delta=(b.metrics.top3-a.metrics.top3)*100;
 $('delta').textContent=signed(delta,'%p');
 $('finding').textContent=Math.abs(delta)<.05?'상위 3곳 선택 비중이 같아요.':delta>0?'상위 3곳으로 선택이 더 모였어요.':'상위 3곳 선택 비중이 줄었어요.';
 let text='동일한 '+options.n+'명의 가상 소비자에서 '+percent(a.metrics.top3)+' → '+percent(b.metrics.top3)+'. ';
 if(options.explore>0)text+='분산 전 실험 '+percent(result.unmitigated.metrics.top3)+'와 비교 가능.';
 else text+='추천 분산을 조절해 집중도와 거리의 변화를 확인하세요.';
 $('finding-detail').textContent=text;
}
function renderShops(){
 const {world,a,b}=result;
 const trList=world.shops.map((s,i)=>{
  const tr=node('tr'), name=node('td',undefined,'shop-name');
  name.append(node('span',String(i+1).padStart(2,'0'),'shop-id'),document.createTextNode(s.name));tr.append(name);
  tr.append(node('td',s.mentions+'/'+region.trials));
  for(const v of [a,b]){
   const td=node('td',v.counts[i]+'명','barcell'),bar=node('span',undefined,'mini-bar'+(v===b?' b':'')),fill=node('i');
   fill.style.width=(v.counts[i]/options.n*100)+'%';bar.append(fill);td.append(bar);tr.append(td);
  }
  const d=b.counts[i]-a.counts[i];tr.append(node('td',(d>0?'+':'')+d+'명',d>0?'pos':d<0?'neg':''));return tr;
 });
 $('shops').replaceChildren(...trList);
 $('selection').textContent=region.selection+' · 언급 수는 답변에 나온 횟수이며, 한 답변에 여러 매장이 함께 등장할 수 있습니다. 관측 언급 분모 '+region.trials+'건. 매장별 실험 수치는 실제 방문 수가 아닙니다.';
}
function renderSource(){
 $('observation').textContent=region.name+' · 카페';
 $('observed-stat').textContent=region.week+' 에디션 · '+region.recommendation_source.name+' · '+(result.observedTotal?result.observedTotal+'회 언급 중 최다 언급 3곳 '+percent(result.observedTop3):'선택 후보에서 언급 없음');
 $('source-link').href=region.source_url;$('question-link').href=region.question_url;
 const api=region.source_type==='genrank_api_v2';
 const mismatch=params.has('week')&&params.get('week')!==region.week;
 $('data-status').textContent=(api?'GenRank API v2 저장 집계':'공개 웹 스냅샷 · API 호출 미검증')+' / '+region.from_week+'~'+region.week+' · '+region.recommendation_source.name+' '+region.trials+'개 답변 · '+baseRegion.selection+' · 실제 매장 위치·수용량·소비자 행동 아님'+(mismatch?' · 공유 당시 측정 주와 현재 데이터가 다릅니다.':'');
}
function renderCanvas(canvas,scenario,progress=1){
 const ctx=canvas.getContext('2d');const W=canvas.width,H=canvas.height,{shops}=result.world;
 ctx.clearRect(0,0,W,H);ctx.fillStyle='#eae5d2';ctx.fillRect(0,0,W,H);
 // Editorial map layout; positions are NOT geographical coordinates.
 ctx.fillStyle='#dfdac5';
 for(let ix=0;ix<5;ix++)for(let iy=0;iy<4;iy++){const x=ix*104+7,y=iy*97.5+6;ctx.fillRect(x,y,90,85);}
 ctx.strokeStyle='#faf8ec';ctx.lineWidth=13;
 for(let i=1;i<5;i++){ctx.beginPath();ctx.moveTo(i*104,0);ctx.lineTo(i*104,H);ctx.stroke();}
 for(let i=1;i<4;i++){ctx.beginPath();ctx.moveTo(0,i*97.5);ctx.lineTo(W,i*97.5);ctx.stroke();}
 // Persistently show the destination badge and assumed threshold exceedance.
 for(let j=0;j<shops.length;j++){
  const s=shops[j],x=s.x*W,y=s.y*H,n=scenario.counts[j],r=15+Math.sqrt(n)*2.0;
  ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=n>s.capacity?'#e2a48270':'#a8c3a875';ctx.fill();
  if(n>s.capacity){ctx.strokeStyle='#b84b29';ctx.lineWidth=1.8;ctx.stroke();}
 }
 const ordinal=shops.map(()=>0);
 for(const a of scenario.choices){
  const s=shops[a.shop],j=ordinal[a.shop]++,n=scenario.counts[a.shop],theta=j*2.399963, radius=10+Math.sqrt(j+1)*4.2;
  const tx=s.x*W+Math.sin(theta)*radius,ty=s.y*H+Math.cos(theta)*radius;
  const phase=Math.max(0,Math.min(1,(progress-(a.id%14)*.012)/.83));const smooth=phase*phase*(3-2*phase);
  const x=a.x*W+(tx-a.x*W)*smooth,y=a.y*H+(ty-a.y*H)*smooth;
  ctx.beginPath();ctx.arc(x,y,n>70?2:3,0,Math.PI*2);ctx.fillStyle=a.usesAI?'#b84b29':'#246b51';ctx.fill();
 }
 for(let j=0;j<shops.length;j++){
  const s=shops[j],x=s.x*W,y=s.y*H,n=scenario.counts[j];
  ctx.fillStyle='#fdfbf4';ctx.strokeStyle='#20382d';ctx.lineWidth=1.5;ctx.fillRect(x-17,y-12,34,24);ctx.strokeRect(x-17,y-12,34,24);
  ctx.fillStyle='#20382d';ctx.font='bold 12px system-ui';ctx.textAlign='center';ctx.fillText(String(j+1).padStart(2,'0'),x,y+4);
  ctx.font='bold 13px system-ui';ctx.fillStyle=n>s.capacity?'#a43920':'#20382d';
  ctx.fillText(Math.round(n*progress)+'명',x,y+26);
 }
}
function draw(animate=false){
 cancelAnimationFrame(frame);
 if(!animate||matchMedia('(prefers-reduced-motion: reduce)').matches){renderCanvas($('map-a'),result.a,1);renderCanvas($('map-b'),result.b,1);return;}
 const start=performance.now();
 const step=t=>{const p=Math.min((t-start)/1250,1);renderCanvas($('map-a'),result.a,p);renderCanvas($('map-b'),result.b,p);if(p<1)frame=requestAnimationFrame(step);};frame=requestAnimationFrame(step);
}
function populateSources(){
 const sources=recommendationSources(baseRegion);
 if(!sources.some(s=>s.id===sourceId))sourceId='all';
 $('source').replaceChildren(...sources.map(s=>{const op=node('option',s.name+' · '+s.trials+'개 답변');op.value=s.id;return op;}));
 $('source').value=sourceId;
}
function renderModels(){
 const rows=compareRecommendationSources(baseRegion,options);
 $('model-rows').replaceChildren(...rows.map(row=>{
  const tr=node('tr'), label=node('th');label.scope='row';
  const button=node('button',row.name+(sourceId===row.id?' (선택됨)':''),'model-link');
  button.type='button';button.setAttribute('aria-pressed',String(sourceId===row.id));
  button.addEventListener('click',()=>{sourceId=row.id;$('source').value=sourceId;update(true);$('source').focus();});
  label.append(button);tr.append(label,node('td',String(row.trials)),node('td',String(row.mentions)),node('td',percent(row.top3)),node('td',signed(row.delta*100,'%p')),node('td',round(row.hhi).toLocaleString('ko-KR')));
  return tr;
 }));
 $('model-note').textContent=rows.length>1?'같은 후보·소비자·시드에서 추천 출처만 바꿉니다. 모델별 답변 표본이 작아 모델의 성능이나 실제 소비를 평가하지 않습니다. 언급률을 전체 표본 크기로 환산하여 비교합니다.':'공개 스냅샷에는 모델별 집계가 없습니다. API 데이터 갱신 후 확인할 수 있습니다.';
}
function update(animate=false){
 region=selectRecommendationSource(baseRegion,sourceId);
 options=normalizeOptions(Object.fromEntries(controls.map(k=>[k,$(k).value])));
 result=experiment(region,options);
 result.sensitivity=sensitivity(region,options,20);
 $('adoption-val').textContent=options.adoption+'%';$('explore-val').textContent=options.explore+'%';
 $('n-val').textContent=options.n+'명';$('strength-val').textContent=options.strength.toFixed(1);$('capacity-val').textContent=options.capacity+'명';
 $('scenario-line').textContent='AI 이용 '+options.adoption+'% · 분산 '+options.explore+'%';
 renderSource();renderMetrics();renderShops();renderModels();
 const repeated=result.sensitivity;
 $('sensitivity').textContent='상위 3곳 평균 '+percent(repeated.baselineMean)+' → '+percent(repeated.scenarioMean)+' ('+signed(repeated.meanDifference*100,'%p')+'), 변화 범위 '+signed(repeated.minDifference*100,'%p')+' ~ '+signed(repeated.maxDifference*100,'%p')+(options.explore>0?' · 분산 전 평균 '+percent(repeated.unmitigatedMean):'');
 draw(animate);
}
function scenarioURL(){
 const u=new URL(location.href);u.search='';u.hash='';u.searchParams.set('region',region.id);u.searchParams.set('week',region.week);u.searchParams.set('source',sourceId);
 for(const k of controls)u.searchParams.set(k,options[k]);return u.href;
}
function report(){
 const {a,b,unmitigated,world}=result;
 const pack=s=>({metrics:s.metrics,aiCount:s.aiCount,counts:s.counts});
 const data={title:'RankRipple 가상 상권 실험',notice:'가정에 기반한 시뮬레이션. 실제 방문객/매출/대기시간 예측 아님.',
  source:region,sourceAggregate:baseRegion,sourceComparison:compareRecommendationSources(baseRegion,options),options,observed:{mentions:result.observedTotal,top3MentionShare:result.observedTop3},shopOrder:world.shops.map(s=>({id:s.id,name:s.name,syntheticX:s.x,syntheticY:s.y,assumedCapacity:s.capacity})),baseline:pack(a),scenario:pack(b),unmitigated:pack(unmitigated),sensitivity:result.sensitivity};
 const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json;charset=utf-8'});
 const url=URL.createObjectURL(blob),anchor=node('a');anchor.href=url;anchor.download='ai-city-'+region.id+'-'+region.week+'.json';document.body.append(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
 $('action-status').textContent='실험 데이터와 가정, 결과를 JSON으로 저장했습니다.';
}
function ready(){
 setControls();
 $('region').replaceChildren(...regions.map(r=>{const op=node('option',r.name+' · 카페');op.value=r.id;return op;}));
 baseRegion=regions.find(r=>r.id===params.get('region'))||regions[0];$('region').value=baseRegion.id;populateSources();
 $('region').addEventListener('change',()=>{baseRegion=regions.find(r=>r.id===$('region').value);populateSources();update(true);});
 $('source').addEventListener('change',()=>{sourceId=$('source').value;update(true);});
 for(const k of controls)$(k).addEventListener('input',()=>update(false));
 $('play').addEventListener('click',()=>draw(true));
 $('reset').addEventListener('click',()=>{options={...DEFAULTS};sourceId='all';populateSources();setControls();update(true);});
 $('policy').addEventListener('click',()=>{$('explore').value=50;update(true);$('action-status').textContent='같은 AI 이용 비율에서 분산 50% 실험을 실행했습니다.';});
 $('download').addEventListener('click',report);
 $('share').addEventListener('click',async()=>{const url=scenarioURL();try{await navigator.clipboard.writeText(url);$('action-status').textContent='조건 링크를 복사했습니다.';}catch{const input=node('input');input.value=url;input.readOnly=true;input.setAttribute('aria-label','복사할 실험 링크');$('action-status').replaceChildren(document.createTextNode('아래 링크를 복사하세요. '),input);input.select();}});
 update(true);
}
try{
 const response=await fetch('./data/regions.json');if(!response.ok)throw new Error('데이터 파일 응답 오류');
 const data=await response.json();if(data.schema!==1||!Array.isArray(data.regions)||!data.regions.length)throw new Error('유효한 지역 자료 없음');
 regions=data.regions.map(validateRegion);ready();
}catch(error){
 $('data-status').textContent='실험 데이터 로드 실패: '+error.message+' · 로컬 서버를 실행하거나 캐시를 확인해주세요.';
 $('finding').textContent='실험을 시작할 수 없습니다.';
 for(const el of document.querySelectorAll('.lab input,.lab select,.lab button'))el.disabled=true;
}
