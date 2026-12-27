import { DEFAULTS,experiment,normalizeOptions,validateStoredRegion,sensitivity,recommendationSources,selectRecommendationSource,compareRecommendationSources,attachLocations,buildPool,validateComparisonCatalog,optimizePolicy,poolSignature } from './sim.mjs';
import {mapLabel,mapViewport,layoutMap,pickMapShop,renderFlowMap} from './map.mjs';
const $=id=>document.getElementById(id);
const controls=['adoption','explore','n','strength','capacity','seed','unknownRate'];
const params=new URLSearchParams(location.search);
let regions=[], rawRegion, baseRegion, region, locationCatalog={schema:1,locations:[]}, comparisonCatalog=null, poolMode=params.get('pool')==='top'||(!params.has('pool')&&params.has('week'))?'top':'expanded', loadWarnings=[], shareWarnings=[], sourceId=params.get('source')||'all', geometryMode=params.get('geometry')==='synthetic'?'synthetic':'geo', options=normalizeOptions(Object.fromEntries(controls.filter(k=>params.has(k)).map(k=>[k,params.get(k)]))), result, frame=0;
const percent=x=>(100*x).toFixed(1)+'%';
const signed=(n,unit='')=>(n>0?'+':'')+n.toFixed(1)+unit;
const round=n=>Math.round(n);
let mapView='a',selectedShopId=null,policyResult=null,policyKey=null;
const canvasLayouts=new WeakMap();
const isMobileMap=()=>matchMedia('(max-width: 1000px)').matches;
function setControls(){for(const k of controls)$(k).value=options[k];}
function node(tag,text,cls){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;}
const distanceText=v=>result.world.geometry.mode==='geo'?Math.round(v*1000)+'m':v.toFixed(2)+' (가상 단위)';
function renderMetrics(){
 const {a,b}=result;
 const rows=[
  ['상위 3곳 선택 비중',percent(a.metrics.top3),percent(b.metrics.top3)],
  ['가상 선택 집중도 (HHI)',round(a.metrics.hhi).toLocaleString('ko-KR'),round(b.metrics.hhi).toLocaleString('ko-KR')],
  ['가상 수용 기준 초과',a.metrics.excess+'명',b.metrics.excess+'명'],
  ['평균 직선거리',distanceText(a.metrics.meanDistance),distanceText(b.metrics.meanDistance)],
  ['AI 추천 이용자',a.aiCount+'명',b.aiCount+'명'],
  ...(region.comparison_count?[['추가 비교 매장 선택 인원',a.metrics.comparisonCount+'명',b.metrics.comparisonCount+'명'],['하위 관측 매장 선택 비중',percent(a.metrics.comparisonShare-a.metrics.unknownShare),percent(b.metrics.comparisonShare-b.metrics.unknownShare)],['언급 미확인 매장 선택 비중',percent(a.metrics.unknownShare),percent(b.metrics.unknownShare)]]:[])
 ];
 $('metrics').replaceChildren(...rows.map(row=>{const tr=node('tr');row.forEach((x,i)=>{const td=node(i===0?'th':'td',x);if(i===0)td.scope='row';tr.append(td)});return tr;}));
 const comparison=region.comparison_count>0;
 const delta=(comparison?b.metrics.comparisonShare-a.metrics.comparisonShare:b.metrics.top3-a.metrics.top3)*100;
 $('delta').textContent=signed(delta,'%p');
 $('finding').textContent=comparison?(Math.abs(delta)<.05?'추가 비교 매장의 선택 비중이 같아요.':delta>0?'추가 비교 매장에 손님이 더 갔어요.':'추가 비교 매장의 선택 비중이 줄었어요.'):(Math.abs(delta)<.05?'상위 3곳 선택 비중이 같아요.':delta>0?'상위 3곳으로 선택이 더 모였어요.':'상위 3곳 선택 비중이 줄었어요.');
 let text='동일한 '+options.n+'명의 가상 소비자에서 '+percent(comparison?a.metrics.comparisonShare:a.metrics.top3)+' → '+percent(comparison?b.metrics.comparisonShare:b.metrics.top3)+'. ';
 if(options.explore>0)text+='분산 전 실험 '+percent(comparison?result.unmitigated.metrics.comparisonShare:result.unmitigated.metrics.top3)+'와 비교 가능.';
 else text+='추천 분산을 조절해 집중도와 거리의 변화를 확인하세요.';
 $('finding-detail').textContent=text;
}
function renderGroups(){
 const root=$('group-results');root.hidden=!region.comparison_count;
 if(root.hidden)return;
 $('group-desc').textContent='고정 상위 후보 '+region.primary_count+'곳 vs 추가 비교 '+region.comparison_count+'곳 (측정 언급 '+(region.comparison_count-region.unknown_count)+'곳 · 언급 미확인 '+region.unknown_count+'곳). A/B는 같은 매장을 사용합니다.';
 const bar=(label,scenario)=>{
   const n=scenario.metrics.comparisonCount,m=options.n-n;
   const el=node('div',undefined,'group-bar-row'),head=node('div',undefined,'group-bar-heading'),track=node('div',undefined,'group-track');
   head.append(node('span',label+' · 상위 '+m+'명'),node('span','추가 '+n+'명 ('+percent(scenario.metrics.comparisonShare)+')','group-other-text'));
   const a=node('div',undefined,'group-primary'),b=node('div',undefined,'group-other');
   a.style.width=100*(m/options.n)+'%';b.style.width=100*(n/options.n)+'%';track.append(a,b);el.append(head,track);return el;
 };
 $('group-bars').replaceChildren(bar('A · AI 미사용',result.a),bar('B · AI 이용',result.b));
 const diff=result.b.metrics.comparisonCount-result.a.metrics.comparisonCount;
 $('group-summary').textContent='추가 비교 매장 '+(diff>0?'+':'')+diff+'명 · '+signed(diff/options.n*100,'%p')+' (가상 선택 변화)';
 const rep=result.sensitivity;
 $('group-repeated').textContent='20개 시드 평균 '+percent(rep.comparisonBaselineMean)+' → '+percent(rep.comparisonScenarioMean)+' ('+signed(rep.comparisonMeanDifference*100,'%p')+')'+(options.explore>0?' · 분산 전 '+percent(rep.comparisonUnmitigatedMean):'')+(region.unknown_count?'. 미확인 언급률 '+options.unknownRate+'% 가정.':'. 추가 후보 모두 관측 집계 사용.');
 $('group-subgroups').textContent='20개 시드 평균 · 하위 관측 '+percent(rep.comparisonBaselineMean-rep.unknownBaselineMean)+' → '+percent(rep.comparisonScenarioMean-rep.unknownScenarioMean)+' / 미확인 '+percent(rep.unknownBaselineMean)+' → '+percent(rep.unknownScenarioMean);
}
function renderShops(){
 const {world,a,b}=result;
 const trList=world.shops.map((s,i)=>{
  const tr=node('tr'), name=node('td',undefined,'shop-name');
  name.append(node('span',mapLabel(s,i),'shop-id'+(s.group==='comparison'?' comparison':'')),document.createTextNode(s.name));
  if(s.group==='comparison')name.append(node('div',s.observation==='unverified'?'공공 카페 · 언급 미확인':s.mentions===0?'API 관측 0회':'API 관측 추가 후보'+(s.mention_rank?' · 전체 언급 '+s.mention_rank+'위':''),'observation-tag'));
  if(s.location){
   const meta=node('div',undefined,'address-meta');
   const adr=node('a',s.location.address);adr.href='https://www.openstreetmap.org/?mlat='+s.location.lat+'&mlon='+s.location.lon+'#map=18/'+s.location.lat+'/'+s.location.lon;adr.target='_blank';adr.rel='noopener noreferrer';
   const src=node('a','주소 근거');src.href=s.location.address_url;src.target='_blank';src.rel='noopener noreferrer';
   const sourceLabel=s.location.source_type!=='public_csv'?'웹 공개 좌표':s.location.match_method==='public_comparison_record'?'공공 CSV · 비교 기록':['unique_name_region_nearby','unique_name_region'].includes(s.location.match_method)?'공공 CSV · 상호 기반 위치 후보':s.location.match_method==='address_only_building'?'공공 CSV · 건물 주소':s.location.match_method==='same_name_address_shared_point'?'공공 CSV · 동일명 복수기록':'공공 CSV · 상호·주소 일치';
   const coord=node('a',sourceLabel+(s.location.source_batch?' · '+s.location.source_batch:''));coord.href=s.location.coordinate_url;coord.target='_blank';coord.rel='noopener noreferrer';
   meta.append(adr,document.createTextNode(' · '),src,document.createTextNode(' · '),coord);name.append(meta);
  }
  if(!s.location)name.append(node('div','위치 미확인 · 가상 배치','address-meta'));
  tr.append(name);
  tr.append(node('td',s.mentions===null?'미확인 (가정 '+options.unknownRate+'%)':s.mentions+'/'+region.trials));
  for(const v of [a,b]){
   const td=node('td',v.counts[i]+'명','barcell'),bar=node('span',undefined,'mini-bar'+(v===b?' b':'')),fill=node('i');
   fill.style.width=(v.counts[i]/options.n*100)+'%';bar.append(fill);td.append(bar);tr.append(td);
  }
  const d=b.counts[i]-a.counts[i];tr.append(node('td',(d>0?'+':'')+d+'명',d>0?'pos':d<0?'neg':''));return tr;
 });
 $('shops').replaceChildren(...trList);
 $('selection').textContent=region.selection+' · 언급 수는 답변에 나온 횟수이며, 한 답변에 여러 매장이 함께 등장할 수 있습니다. 관측 언급 분모 '+region.trials+'건. 미확인 매장은 관측 합계에서 제외합니다. 매장별 실험 수치는 실제 방문 수가 아닙니다.';
}
function renderSource(){
 $('observation').textContent=region.name+' · 카페';
 $('observed-stat').textContent=region.week+' 에디션 · '+(region.observed_entities?.length??region.primary_count)+'개 API 관측 항목 · 실험 후보 '+region.shops.length+'곳 · '+region.recommendation_source.name+' · '+(result.observedTotal?result.observedTotal+'회 언급 중 최다 언급 3곳 '+percent(result.observedTop3):'선택 후보에서 언급 없음');
 $('source-link').href=region.source_url;$('question-link').href=region.question_url;
 const api=region.source_type==='genrank_api_v2';
 const mismatch=params.has('week')&&params.get('week')!==region.week;
 const batchMismatch=params.has('batch')&&params.get('batch')!==(region.comparison_batch??'');
 const anchorMismatch=params.has('anchor')&&params.get('anchor')!==(region.comparison_anchor_week??'');
 const poolMismatch=params.has('poolSig')&&params.get('poolSig')!==poolSignature(baseRegion);
 const ageDays=(Date.now()-Date.parse(region.week+'T00:00:00+09:00'))/86400000;
 $('data-status').textContent=(api?'GenRank API v2 저장 집계':'공개 웹 스냅샷 · API 호출 미검증')+' / '+region.from_week+'~'+region.week+' · '+region.recommendation_source.name+' '+region.trials+'개 답변 · '+baseRegion.selection+' · '+(region.geometry_mode==='geo'?'공개 자료 위치 '+region.geoMatched+'/'+region.shops.length+'곳 · 소비자·수용량 가정':'가상 배치 · 소비자·수용량 가정')+(mismatch?' · 공유 당시 측정 주와 현재 데이터가 다릅니다.':'')+(batchMismatch||anchorMismatch||poolMismatch?' · 공유 당시 비교 후보 자료와 다릅니다.':'')+(ageDays>9?' · 최신 측정 주 갱신 확인 필요':'')+' · API 저장 '+(region.fetched_at?.slice(0,10)??'날짜 없음')+([...loadWarnings,...shareWarnings].length?' · '+[...loadWarnings,...shareWarnings].join(' · '):'');
}
function refreshSelected(){
 const shops=result.world.shops,idx=shops.findIndex(s=>s.id===selectedShopId);
 const i=idx>=0?idx:0,s=shops[i];selectedShopId=s.id;
 $('map-shop').value=s.id;
 $('selected-name').textContent=mapLabel(s,i)+' · '+s.name;
 $('selected-source').textContent=s.mentions===null?'GenRank 언급 미확인 (가정 '+options.unknownRate+'%)':s.mentions+'/'+region.trials+'회 관측 언급';
 const a=result.a.counts[i],b=result.b.counts[i],d=b-a;
 $('selected-a').textContent=a+'명';$('selected-b').textContent=b+'명';$('selected-delta').textContent=(d>0?'+':'')+d+'명';
 $('selected-delta').className=d>0?'pos':d<0?'neg':'';
 return i;
}
function refreshMapControls(){
 const shops=result.world.shops;
 $('map-shop').replaceChildren(...shops.map((s,i)=>{const el=node('option',mapLabel(s,i)+' · '+s.name);el.value=s.id;return el;}));
 refreshSelected();
 const group=region.comparison_count>0;
 $('tab-a-count').textContent=group?'추가 매장 '+result.a.metrics.comparisonCount+'명':'상위 3곳 '+percent(result.a.metrics.top3);
 $('tab-b-count').textContent=group?'추가 매장 '+result.b.metrics.comparisonCount+'명':'상위 3곳 '+percent(result.b.metrics.top3);
}
function showMap(view,redraw=true){
 mapView=view;$('maps').setAttribute('data-view',view);
 $('view-a').setAttribute('aria-pressed',String(view==='a'));$('view-b').setAttribute('aria-pressed',String(view==='b'));
 if(result&&redraw)draw(false);
}
function renderCanvas(canvas,scenario,progress=1){
 // Hidden mobile panel has zero layout width. Do not allocate pixels for it.
 const cssWidth=typeof canvas.clientWidth==='number'?canvas.clientWidth:520;
 if(cssWidth<=0)return;
 const {width,height}=mapViewport(cssWidth,isMobileMap());
 const dpr=Math.max(1,Math.min(3,globalThis.devicePixelRatio||1));
 const backingW=Math.round(width*dpr),backingH=Math.round(height*dpr);
 if(canvas.width!==backingW||canvas.height!==backingH){canvas.width=backingW;canvas.height=backingH;}
 if(canvas.style.height!==height+'px')canvas.style.height=height+'px';
 const ctx=canvas.getContext('2d');if(!ctx)return;
 ctx.setTransform(backingW/width,0,0,backingH/height,0,0);
 let cached=canvasLayouts.get(canvas);
 if(!cached||cached.world!==result.world||cached.layout.width!==width||cached.layout.height!==height){
  cached={world:result.world,layout:layoutMap(result.world.shops,width,height)};canvasLayouts.set(canvas,cached);
 }
 const selected=result.world.shops.findIndex(s=>s.id===selectedShopId);
 renderFlowMap(ctx,cached.layout,result.world,scenario,progress,selected);
 const hidden=cached.layout.omitted;
 const text='지도 번호·인원은 가상 선택 결과입니다. 지도 번호를 누르거나 매장 목록에서 선택하세요.'+(hidden?' 공간이 부족한 '+hidden+'곳의 번호는 목록에서 확인할 수 있습니다.':'');
 if($('map-hint').textContent!==text)$('map-hint').textContent=text;
}
function draw(animate=false){
 if(!result)return;
 cancelAnimationFrame(frame);
 const render=p=>{
  // Mobile uses one visual viewport; the two simulations remain identical
  // in scope/coordinates and are not rerun when switching tabs.
  if(!isMobileMap()||mapView==='a')renderCanvas($('map-a'),result.a,p);
  if(!isMobileMap()||mapView==='b')renderCanvas($('map-b'),result.b,p);
 };
 if(!animate||matchMedia('(prefers-reduced-motion: reduce)').matches){render(1);return;}
 const start=performance.now(),step=t=>{const p=Math.min(Math.max((t-start)/1250,0),1);render(p);if(p<1)frame=requestAnimationFrame(step);};
 frame=requestAnimationFrame(step);
}
function selectMapShop(id){
 if(!result.world.shops.some(s=>s.id===id))return;
 selectedShopId=id;refreshSelected();draw(false);
}
function mapClick(canvas,event){
 const cached=canvasLayouts.get(canvas);if(!cached||!canvas.getBoundingClientRect)return;
 const r=canvas.getBoundingClientRect();if(!r.width||!r.height)return;
 const x=(event.clientX-r.left)*cached.layout.width/r.width,y=(event.clientY-r.top)*cached.layout.height/r.height;
 const i=pickMapShop(cached.layout,x,y);
 if(i!==null)selectMapShop(result.world.shops[i].id);
}
function bindMapControls(){
 $('view-a').addEventListener('click',()=>showMap('a'));$('view-b').addEventListener('click',()=>showMap('b'));
 $('map-shop').addEventListener('change',()=>selectMapShop($('map-shop').value));
 for(const id of ['map-a','map-b']){const canvas=$(id);canvas.addEventListener('click',event=>mapClick(canvas,event));}
 // Rotation or viewport changes reuse the experiment. Width-only check
 // avoids a ResizeObserver loop when the renderer sets its own height.
 if(typeof ResizeObserver==='function'){
  const observer=new ResizeObserver(entries=>{
   if(!result)return;
   const changed=entries.some(e=>e.target.clientWidth>0&&Math.round(e.target.clientWidth)!==canvasLayouts.get(e.target)?.layout.width);
   if(changed)draw(false);
  });
  observer.observe($('map-a'));observer.observe($('map-b'));
 }
 globalThis.addEventListener?.('resize',()=>draw(false));
}
function populateSources(){
 const sources=recommendationSources(baseRegion);
 if(!sources.some(s=>s.id===sourceId)){shareWarnings.push('선택한 AI 출처 이용 불가 → 전체 집계');sourceId='all';}
 $('source').replaceChildren(...sources.map(s=>{const op=node('option',s.name+' · '+s.trials+'개 답변');op.value=s.id;return op;}));
 $('source').value=sourceId;
}
function renderModels(geoBase){
 const rows=compareRecommendationSources(geoBase,options);
 $('model-rows').replaceChildren(...rows.map(row=>{
  const tr=node('tr'), label=node('th');label.scope='row';
  const button=node('button',row.name+(sourceId===row.id?' (선택됨)':''),'model-link');
  button.type='button';button.setAttribute('aria-pressed',String(sourceId===row.id));
  button.addEventListener('click',()=>{sourceId=row.id;$('source').value=sourceId;update(true);$('source').focus();});
  label.append(button);tr.append(label,node('td',String(row.trials)),node('td',String(row.mentions)),node('td',percent(row.top3)),node('td',signed(row.delta*100,'%p')),node('td',round(row.hhi).toLocaleString('ko-KR')),node('td',region.comparison_count?percent(row.comparisonShare):'—'));
  return tr;
 }));
 $('model-note').textContent=rows.length>1?'같은 후보·소비자·시드에서 추천 출처만 바꿉니다. 모델별 답변 표본이 작아 모델의 성능이나 실제 소비를 평가하지 않습니다. 언급률을 전체 표본 크기로 환산하여 비교합니다.':'공개 스냅샷에는 모델별 집계가 없습니다. API 데이터 갱신 후 확인할 수 있습니다.';
}
function update(animate=false){
 const canGeo=baseRegion.geoMatched===baseRegion.shops.length;
 const mode=geometryMode==='geo'&&canGeo?'geo':'synthetic';
 $('geometry').value=mode;$('geometry').querySelector('option[value="geo"]').disabled=!canGeo;
 const geoBase={...baseRegion,geometry_mode:mode};
 const missingNames=baseRegion.shops.filter(s=>!s.location).map(s=>s.name);
 region=selectRecommendationSource(geoBase,sourceId);
 const direct=baseRegion.shops.filter(s=>s.location?.source_type==='public_csv'&&!['address_only_building','public_comparison_record','unique_name_region_nearby','unique_name_region'].includes(s.location.match_method)).length;
 const publicOther=baseRegion.shops.filter(s=>s.location?.match_method==='public_comparison_record').length;
 const building=baseRegion.shops.filter(s=>s.location?.source_type==='public_csv'&&s.location.match_method==='address_only_building').length;
 const matchedByName=baseRegion.shops.filter(s=>['unique_name_region_nearby','unique_name_region'].includes(s.location?.match_method)).length;
 const web=baseRegion.geoMatched-direct-building-publicOther-matchedByName;
 $('geo-status').textContent=canGeo?'좌표 '+baseRegion.geoMatched+'/'+baseRegion.shops.length+'곳 · 공공 CSV 매장 '+direct+', 상호 기반 '+matchedByName+', 비교 기록 '+publicOther+', 건물 '+building+', 웹 '+web+' · '+(mode==='geo'?'실제 위치 직선거리':'가상 배치 선택 중'):('위치 매칭 '+(baseRegion.geoMatched??0)+'/'+baseRegion.shops.length+'곳 · 위치 미확인 '+missingNames.length+'곳으로 전체 가상 배치 사용: '+missingNames.slice(0,3).join(', ')+(missingNames.length>3?' 외 '+(missingNames.length-3)+'곳':''));
 $('map-caption-a').textContent=mode==='geo'?'AI 이용 0% · 실제 위치 좌표 도면 (도로망 미표시)':'AI 추천 이용 0% · 가상 배치도';
 $('geo-legend').textContent=mode==='geo'?'실제 매장 위치 근사값 · 소비자 출발점/수용량 가정':'실제 매장 위치 및 수용량 아님';

 $('pool').value=poolMode;
 $('pool-status').textContent='상위 '+baseRegion.primary_count+'곳 + 추가 '+baseRegion.comparison_count+'곳'+(baseRegion.comparison_count?' · API 관측 '+(baseRegion.comparison_count-baseRegion.unknown_count)+'곳, 미확인 '+baseRegion.unknown_count+'곳':'')+(poolMode==='expanded'&&!baseRegion.comparison_count?' · 이용 가능한 추가 후보 없음':'')+(baseRegion.comparison_count&&baseRegion.comparison_anchor_week&&baseRegion.comparison_anchor_week!==baseRegion.week?' · 주변 표본 기준 '+baseRegion.comparison_anchor_week:'');
 $('unknownRate').disabled=!baseRegion.unknown_count;
 options=normalizeOptions(Object.fromEntries(controls.map(k=>[k,$(k).value])));
 result=experiment(region,options);
 result.sensitivity=sensitivity(region,options,20);
 $('adoption-val').textContent=options.adoption+'%';$('explore-val').textContent=options.explore+'%';
 $('n-val').textContent=options.n+'명';$('strength-val').textContent=options.strength.toFixed(1);$('capacity-val').textContent=options.capacity+'명';$('unknownRate-val').textContent=options.unknownRate+'%';
 $('scenario-line').textContent='AI 이용 '+options.adoption+'% · 분산 '+options.explore+'%';
 renderSource();renderMetrics();renderGroups();renderShops();renderModels(geoBase);refreshMapControls();
 const repeated=result.sensitivity;
 $('sensitivity').textContent='상위 3곳 평균 '+percent(repeated.baselineMean)+' → '+percent(repeated.scenarioMean)+' ('+signed(repeated.meanDifference*100,'%p')+'), 변화 범위 '+signed(repeated.minDifference*100,'%p')+' ~ '+signed(repeated.maxDifference*100,'%p')+(options.explore>0?' · 분산 전 평균 '+percent(repeated.unmitigatedMean):'');
 if(policyKey!==currentPolicyKey())clearPolicy();
 draw(animate);
}
function currentPolicyKey(){
 const {explore,...fixed}=options;
 return JSON.stringify([region.id,region.week,region.geometry_mode,sourceId,poolMode,region.shops.map(s=>s.id),fixed,$('recovery').value,$('distance-budget').value]);
}
function clearPolicy(){
 policyResult=null;policyKey=null;$('policy-result').hidden=true;$('apply-policy').disabled=true;
 $('policy-status').textContent='현재 실험 조건에서 어떤 정책이 목표를 만족하는지 확인해 보세요.';
}
function findPolicy(){
 try{
  policyResult=optimizePolicy(region,options,{recovery:Number($('recovery').value),distanceBudget:Number($('distance-budget').value)});
  policyKey=currentPolicyKey();const p=policyResult,r=p.recommended;
  $('policy-result').hidden=false;$('apply-policy').disabled=!r;
  $('policy-status').textContent='21개 분산 비율 × 20개 시드 비교 완료 · AI 이용률 '+options.adoption+'% 고정';
  $('policy-headline').textContent=r?(r.explore===0?'현재 조건에서는 분산이 필요하지 않아요.':'최소 분산 비율 '+r.explore+'%'):'설정한 목표를 모두 만족하는 비율이 없어요.';
  const target='목표: HHI '+Math.round(p.targetHHI)+' 이하'+(p.hasComparison?' · 추가 매장 '+percent(p.targetShare)+' 이상':'')+' · 거리 '+distanceText(p.maxDistance)+' 이하.';
  $('policy-detail').textContent=target+(r?' 분산 전 HHI '+Math.round(p.unmitigated.hhi)+' → '+Math.round(r.hhi)+' · 추가 매장 '+percent(p.unmitigated.comparisonShare)+' → '+percent(r.comparisonShare)+' · 평균 거리 '+signed(r.distanceChangePct,'%')+'. 20개 시드 중 '+r.hhiImprovedSeeds+'개에서 집중도 감소.':' 거리 허용치 또는 회복 목표를 변경해 다시 탐색하세요.');
  $('policy-track').replaceChildren(...p.rows.map(x=>{const el=node('span',x.explore%20===0?x.explore+'%':'','policy-cell'+(x.feasible?' feasible':'')+(r?.explore===x.explore?' chosen':''));el.title='분산 '+x.explore+'% · '+(x.feasible?'충족':'미충족');return el;}));
  const row=x=>{const tr=node('tr');if(x===r)tr.className='policy-chosen';tr.append(node('th',x.explore+'%'),node('td',String(Math.round(x.hhi))),node('td',p.hasComparison?percent(x.comparisonShare):'—'),node('td',signed(x.distanceChangePct,'%')),node('td',x.feasible?'충족':'미충족'));return tr;};
  const highlights=[p.rows[0],...(r&&r.explore!==0&&r.explore!==100?[r]:[]),p.rows.at(-1)];
  $('policy-rows').replaceChildren(...highlights.map(row));$('all-policy-rows').replaceChildren(...p.rows.map(row));
 }catch(err){clearPolicy();$('policy-status').textContent='정책 실험 실패: '+err.message;}
}
function scenarioURL(){
 const u=new URL(location.href);u.search='';u.hash='';u.searchParams.set('region',region.id);u.searchParams.set('week',region.week);u.searchParams.set('source',sourceId);u.searchParams.set('geometry',result.world.geometry.mode);u.searchParams.set('pool',poolMode);u.searchParams.set('poolSig',poolSignature(baseRegion));if(region.comparison_batch)u.searchParams.set('batch',region.comparison_batch);if(region.comparison_anchor_week)u.searchParams.set('anchor',region.comparison_anchor_week);
 for(const k of controls)u.searchParams.set(k,options[k]);return u.href;
}
function report(){
 const {a,b,unmitigated,world}=result;
 const pack=s=>({metrics:s.metrics,distanceUnit:world.geometry.mode==='geo'?'km':'synthetic-unit',aiCount:s.aiCount,counts:s.counts});
 const data={title:'RankRipple 가상 상권 실험',notice:'가정에 기반한 시뮬레이션. 실제 방문객/매출/대기시간 예측 아님.',
  source:region,sourceAggregate:baseRegion,sourceComparison:compareRecommendationSources({...baseRegion,geometry_mode:region.geometry_mode},options),options,pool:{mode:poolMode,signature:poolSignature(baseRegion),missingLocations:region.shops.filter(s=>!s.location).map(s=>({id:s.id,name:s.name})),primaryCount:region.primary_count,comparisonCount:region.comparison_count,unknownCount:region.unknown_count,unknownRateAssumption:options.unknownRate,batch:region.comparison_batch,anchorWeek:region.comparison_anchor_week},observed:{mentions:result.observedTotal,top3MentionShare:result.observedTop3},geometry:world.geometry,shopOrder:world.shops.map(s=>({id:s.id,name:s.name,layoutX:s.x,layoutY:s.y,location:s.location??null,assumedCapacity:s.capacity,group:s.group,observation:s.observation,observedMentions:s.mentions,recommendationSignal:s.recommendationSignal})),baseline:pack(a),scenario:pack(b),unmitigated:pack(unmitigated),sensitivity:result.sensitivity,policyExperiment:policyResult};
 const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json;charset=utf-8'});
 const url=URL.createObjectURL(blob),anchor=node('a');anchor.href=url;anchor.download='ai-city-'+region.id+'-'+region.week+'.json';document.body.append(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
 $('action-status').textContent='실험 데이터와 가정, 결과를 JSON으로 저장했습니다.';
}
function rebuildPool(){baseRegion=buildPool(rawRegion,locationCatalog,comparisonCatalog,poolMode);populateSources();}
function ready(){
 setControls();
 bindMapControls();
 $('region').replaceChildren(...regions.map(r=>{const op=node('option',r.name+' · 카페');op.value=r.id;return op;}));
 rawRegion=regions.find(r=>r.id===params.get('region'))||regions[0];if(params.has('region')&&params.get('region')!==rawRegion.id)shareWarnings.push('공유 지역 이용 불가 → 기본 지역');$('region').value=rawRegion.id;rebuildPool();
 $('region').addEventListener('change',()=>{rawRegion=regions.find(r=>r.id===$('region').value)||regions[0];rebuildPool();update(true);});
 $('pool').addEventListener('change',()=>{poolMode=$('pool').value;rebuildPool();update(true);});
 $('geometry').addEventListener('change',()=>{geometryMode=$('geometry').value;update(true);});
 $('source').addEventListener('change',()=>{sourceId=$('source').value;update(true);});
 for(const k of controls)$(k).addEventListener('input',()=>update(false));
 $('play').addEventListener('click',()=>draw(true));
 $('reset').addEventListener('click',()=>{options={...DEFAULTS};$('recovery').value='50';$('distance-budget').value='5';clearPolicy();sourceId='all';geometryMode='geo';poolMode='expanded';shareWarnings=[];selectedShopId=null;showMap('a',false);rebuildPool();setControls();update(true);});
 $('recovery').value='50';$('distance-budget').value='5';
 for(const k of ['recovery','distance-budget'])$(k).addEventListener('change',clearPolicy);
 $('policy').addEventListener('click',findPolicy);
 $('apply-policy').addEventListener('click',()=>{if(!policyResult?.recommended||policyKey!==currentPolicyKey())return;$('explore').value=policyResult.recommended.explore;update(true);$('action-status').textContent='추천 분산 '+options.explore+'%를 지도에 적용했습니다.';});
 $('download').addEventListener('click',report);
 $('share').addEventListener('click',async()=>{const url=scenarioURL();try{await navigator.clipboard.writeText(url);$('action-status').textContent='조건 링크를 복사했습니다.';}catch{const input=node('input');input.value=url;input.readOnly=true;input.setAttribute('aria-label','복사할 실험 링크');$('action-status').replaceChildren(document.createTextNode('아래 링크를 복사하세요. '),input);input.select();}});
 update(true);
}
// Inline preview embeds exactly the same snapshots. No network request is needed there.
const EMBEDDED_DATA = null;
async function loadJSON(path,timeout=8000){
 if(EMBEDDED_DATA)return EMBEDDED_DATA[path];
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
 try{
   const response=await fetch('./data/'+path,{signal:controller.signal});
   if(!response.ok)throw new Error(path+' 응답 오류');
   return await response.json();
 }catch(error){if(controller.signal.aborted)throw new Error(path+' 로드 시간 초과');throw error;}
 finally{clearTimeout(timer);}
}
try{
 const data=await loadJSON('regions.json');
 if(data.schema!==1||!Array.isArray(data.regions)||!data.regions.length||new Set(data.regions.map(r=>r.id)).size!==data.regions.length)throw new Error('유효한 지역 자료 없음');
 regions=data.regions.map(validateStoredRegion);
 // Optional location / comparison files do not prevent a valid ranking experiment.
 const [loc,comp]=await Promise.allSettled([loadJSON('locations.json'),loadJSON('comparisons.json')]);
 try{if(loc.status!=='fulfilled')throw loc.reason;attachLocations(regions[0],loc.value);locationCatalog=loc.value;}
 catch{loadWarnings.push('위치 자료 로드 실패 · 가상 배치로 대체');}
 try{if(comp.status!=='fulfilled')throw comp.reason;comparisonCatalog=validateComparisonCatalog(comp.value);}
 catch{loadWarnings.push('추가 공공 비교 자료 로드 실패 · 이용 가능한 기존 후보만 제공');}
 ready();
}catch(error){
 $('data-status').textContent='실험 데이터 로드 실패: '+error.message+' · 로컬 서버를 실행하거나 캐시를 확인해주세요.';
 $('finding').textContent='실험을 시작할 수 없습니다.';
 for(const el of document.querySelectorAll('.lab input,.lab select,.lab button'))el.disabled=true;
}
