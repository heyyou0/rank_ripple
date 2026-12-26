import { DEFAULTS,experiment,normalizeOptions,validateRegion,sensitivity,recommendationSources,selectRecommendationSource,compareRecommendationSources,attachLocations } from './sim.mjs';
import { topRanks,rankByShop,describeControls,describeResults } from './presentation.mjs';
const $=id=>document.getElementById(id);
const controls=['adoption','explore','n','strength','capacity','seed'];
const params=new URLSearchParams(location.search);
let regions=[], baseRegion, region, sourceId=params.get('source')||'all', geometryMode=params.get('geometry')==='synthetic'?'synthetic':'geo', options=normalizeOptions(Object.fromEntries(controls.filter(k=>params.has(k)).map(k=>[k,params.get(k)]))), result, frame=0;
const percent=x=>(100*x).toFixed(1)+'%';
const signed=(n,unit='')=>(n>0?'+':'')+n.toFixed(1)+unit;
const round=n=>Math.round(n);
function setControls(){for(const k of controls)$(k).value=options[k];}
function node(tag,text,cls){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;}
const distanceText=v=>result.world.geometry.mode==='geo'?Math.round(v*1000)+'m':v.toFixed(2)+' (가상 단위)';
const scenarioEntries=()=>[['a',result.a],['b',result.unmitigated],['c',result.b]];
const rankColors=['#a66d13','#687786','#995b38'];
function renderMetrics(){
 const {a,b:c,unmitigated:b}=result;
 const rows=[
  ['상위 3곳 선택 비중',... [a,b,c].map(v=>percent(v.metrics.top3))],
  ['가상 선택 집중도 (HHI)',... [a,b,c].map(v=>round(v.metrics.hhi).toLocaleString('ko-KR'))],
  ['가상 수용 기준 초과',... [a,b,c].map(v=>v.metrics.excess+'명')],
  ['평균 직선거리',... [a,b,c].map(v=>distanceText(v.metrics.meanDistance))],
  ['AI 추천 이용자',... [a,b,c].map(v=>v.aiCount+'명')]
 ];
 $('metrics').replaceChildren(...rows.map(row=>{const tr=node('tr');row.forEach((x,i)=>{const td=node(i===0?'th':'td',x);if(i===0)td.scope='row';tr.append(td)});return tr;}));
 const insight=describeResults(a,b,c,{n:options.n,explore:options.explore,geo:result.world.geometry.mode==='geo'});
 $('delta').textContent=signed(insight.delta,'%p');
 $('finding-label').textContent='가상 실험 · '+insight.concentration;
 $('finding').textContent=insight.headline;
 $('finding-detail').textContent=insight.detail;
 $('distance-insight').textContent=insight.distance;
 $('capacity-insight').textContent=insight.capacity;
 $('policy-insight').textContent=insight.policy;
 $('policy-delta').textContent=signed(insight.policyDelta,'%p');
 for(const [id,v] of scenarioEntries()){
  $('top-'+id).replaceChildren(...topRanks(v.counts).map(({index,count},i)=>{
   const li=node('li',undefined,'top-shop');
   li.append(node('span',(i+1)+'위','rank rank-'+(i+1)),node('span',String(index+1).padStart(2,'0')+' · '+result.world.shops[index].name,'top-name'),node('strong',count+'명','top-count'));
   return li;
  }));
 }
}
function renderControls(){
 const descriptions=describeControls(options,result.unmitigated.aiCount);
 for(const [key,description] of Object.entries(descriptions))$(key+'-help').textContent=description;
 $('adoption-bar').style.width=(result.unmitigated.aiCount/options.n*100)+'%';
}
function renderShops(){
 const {world,a,b:c,unmitigated:b}=result;
 const scenarios=[a,b,c], ranks=scenarios.map(v=>rankByShop(v.counts));
 const trList=world.shops.map((s,i)=>{
  const tr=node('tr'), name=node('td',undefined,'shop-name');
  name.append(node('span',String(i+1).padStart(2,'0'),'shop-id'),document.createTextNode(s.name));
  if(s.location){
   const meta=node('div',undefined,'address-meta');
   const adr=node('a',s.location.address);adr.href='https://www.openstreetmap.org/?mlat='+s.location.lat+'&mlon='+s.location.lon+'#map=18/'+s.location.lat+'/'+s.location.lon;adr.target='_blank';adr.rel='noopener noreferrer';
   const src=node('a','주소 근거');src.href=s.location.address_url;src.target='_blank';src.rel='noopener noreferrer';
   const sourceLabel=s.location.source_type!=='public_csv'?'웹 공개 좌표':s.location.match_method==='address_only_building'?'공공 CSV · 건물 주소':s.location.match_method==='same_name_address_shared_point'?'공공 CSV · 동일명 복수기록':'공공 CSV · 상호·주소 일치';
   const coord=node('a',sourceLabel);coord.href=s.location.coordinate_url;coord.target='_blank';coord.rel='noopener noreferrer';
   meta.append(adr,document.createTextNode(' · '),src,document.createTextNode(' · '),coord);name.append(meta);
  }
  tr.append(name);
  tr.append(node('td',s.mentions+'/'+region.trials));
  for(const [k,v] of scenarios.entries()){
   const td=node('td',undefined,'barcell'),bar=node('span',undefined,'mini-bar '+['a','b','c'][k]),fill=node('i');
   const rank=ranks[k].get(i);
   if(rank)td.append(node('span',rank+'위','rank rank-'+rank));
   td.append(node('span',v.counts[i]+'명','shop-count'));
   fill.style.width=(v.counts[i]/options.n*100)+'%';bar.append(fill);td.append(bar);tr.append(td);
  }
  for(const d of [b.counts[i]-a.counts[i],c.counts[i]-b.counts[i]])tr.append(node('td',(d>0?'+':'')+d+'명',d>0?'pos':d<0?'neg':''));
  return tr;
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
 $('data-status').textContent=(api?'GenRank API v2 저장 집계':'공개 웹 스냅샷 · API 호출 미검증')+' / '+region.from_week+'~'+region.week+' · '+region.recommendation_source.name+' '+region.trials+'개 답변 · '+baseRegion.selection+' · '+(region.geometry_mode==='geo'?'공개 자료 위치 '+region.geoMatched+'/'+region.shops.length+'곳 · 소비자·수용량 가정':'가상 배치 · 소비자·수용량 가정')+(mismatch?' · 공유 당시 측정 주와 현재 데이터가 다릅니다.':'');
}
function renderGeographicGrid(ctx,W,H,geometry){
 const size=Math.min(W,H)-32, ox=(W-size)/2,oy=(H-size)/2;
 const step=geometry.spanMeters>1200?250:100, scale=size/geometry.spanMeters;
 ctx.fillStyle='#f8f5eb';ctx.fillRect(0,0,W,H);
 ctx.strokeStyle='#d7d8c9';ctx.lineWidth=1;
 for(let p=0;p<size;p+=step*scale){
  ctx.beginPath();ctx.moveTo(ox+p,oy);ctx.lineTo(ox+p,oy+size);ctx.stroke();
  ctx.beginPath();ctx.moveTo(ox,oy+p);ctx.lineTo(ox+size,oy+p);ctx.stroke();
 }
 ctx.strokeStyle='#b5b8a7';ctx.strokeRect(ox,oy,size,size);
 ctx.fillStyle='#20382d';ctx.font='bold 12px system-ui';ctx.textAlign='left';ctx.fillText('↑ N',12,20);
 const bar=step*scale;ctx.lineWidth=2;ctx.strokeStyle='#20382d';ctx.beginPath();ctx.moveTo(12,H-13);ctx.lineTo(12+bar,H-13);ctx.stroke();
 ctx.fillText(step+'m',12,H-19);
 return p=>[ox+p.x*size,oy+p.y*size];
}
function renderCanvas(canvas,scenario,progress=1){
 const ctx=canvas.getContext('2d');const W=canvas.width,H=canvas.height,{shops,geometry}=result.world;
 const geo=geometry.mode==='geo', ranks=rankByShop(scenario.counts);
 ctx.clearRect(0,0,W,H);ctx.fillStyle='#eae5d2';ctx.fillRect(0,0,W,H);
 let point;
 if(geo)point=renderGeographicGrid(ctx,W,H,geometry);
 else{
 // Editorial map layout; only the fallback uses a fictitious street grid.
 point=p=>[p.x*W,p.y*H];
 ctx.fillStyle='#dfdac5';
 for(let ix=0;ix<5;ix++)for(let iy=0;iy<4;iy++){const x=ix*104+7,y=iy*97.5+6;ctx.fillRect(x,y,90,85);}
 ctx.strokeStyle='#faf8ec';ctx.lineWidth=13;
 for(let i=1;i<5;i++){ctx.beginPath();ctx.moveTo(i*104,0);ctx.lineTo(i*104,H);ctx.stroke();}
 for(let i=1;i<4;i++){ctx.beginPath();ctx.moveTo(0,i*97.5);ctx.lineTo(W,i*97.5);ctx.stroke();}
 }
 // Persistently show the destination badge and assumed threshold exceedance.
 for(let j=0;j<shops.length;j++){
  const s=shops[j],[x,y]=point(s),n=scenario.counts[j],r=(geo?7:15)+Math.sqrt(n)*(geo?1.6:2.0);
  ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=n>s.capacity?'#e2a48270':'#a8c3a875';ctx.fill();
  if(n>s.capacity){ctx.strokeStyle='#b84b29';ctx.lineWidth=1.8;ctx.stroke();}
  if(ranks.has(j)){ctx.beginPath();ctx.arc(x,y,r+4,0,Math.PI*2);ctx.strokeStyle=rankColors[ranks.get(j)-1];ctx.lineWidth=3;ctx.stroke();}
 }
 const ordinal=shops.map(()=>0);
 for(const a of scenario.choices){
  const s=shops[a.shop],j=ordinal[a.shop]++,n=scenario.counts[a.shop],theta=j*2.399963, radius=10+Math.sqrt(j+1)*4.2;
  const [sx,sy]=point(s),[ax,ay]=point(a);
  const tx=sx+Math.sin(theta)*radius,ty=sy+Math.cos(theta)*radius;
  const phase=Math.max(0,Math.min(1,(progress-(a.id%14)*.012)/.83));const smooth=phase*phase*(3-2*phase);
  const x=ax+(tx-ax)*smooth,y=ay+(ty-ay)*smooth;
  ctx.beginPath();ctx.arc(x,y,n>70?2:3,0,Math.PI*2);ctx.fillStyle=a.usesAI?'#b84b29':'#246b51';ctx.fill();
 }
 const labels=[],markers=shops.map(point);
 // Prioritize the top three when placing labels, then use same-width labels for everyone.
 const order=shops.map((_,j)=>j).sort((a,b)=>(ranks.get(a)??4)-(ranks.get(b)??4)||a-b);
 for(const j of order){
  const [x,y]=markers[j],n=scenario.counts[j],rank=ranks.get(j),w=88,h=26;
  const candidates=[];
  for(const r of [24,38,54,74,96,120])for(let i=0;i<8;i++){
   const angle=i*Math.PI/4-Math.PI/2;candidates.push([x+r*Math.cos(angle),y+r*Math.sin(angle)]);
  }
  const fits=([cx,cy])=>cx>=w/2+3&&cx<=W-w/2-3&&cy>=h/2+29&&cy<=H-h/2-26
    &&labels.every(([a,b])=>Math.abs(a-cx)>=w+4||Math.abs(b-cy)>=h+21)
    &&markers.every(([a,b])=>Math.abs(a-cx)>w/2+6||Math.abs(b-cy)>h/2+6);
  let chosen=candidates.find(fits);
  if(!chosen){
   const fallback=[];
   for(let cx=w/2+4;cx<=W-w/2-4;cx+=12)for(let cy=h/2+24;cy<=H-h/2-26;cy+=12)fallback.push([cx,cy]);
   chosen=fallback.filter(fits).sort((a,b)=>Math.hypot(a[0]-x,a[1]-y)-Math.hypot(b[0]-x,b[1]-y))[0];
  }
  const [lx,ly]=chosen??[Math.max(w/2+3,Math.min(W-w/2-3,x)),Math.max(h/2+24,Math.min(H-h/2-26,y-26))];
  labels.push([lx,ly]);ctx.strokeStyle=rank?rankColors[rank-1]:'#657469';ctx.lineWidth=rank?1.9:1;
  ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(lx,ly);ctx.stroke();
  ctx.beginPath();ctx.arc(x,y,3.5,0,Math.PI*2);ctx.fillStyle='#20382d';ctx.fill();
  ctx.fillStyle=rank?rankColors[rank-1]:'#fdfbf4';ctx.strokeStyle=rank?rankColors[rank-1]:'#20382d';ctx.lineWidth=rank?2:1;
  ctx.fillRect(lx-w/2,ly-h/2,w,h);ctx.strokeRect(lx-w/2,ly-h/2,w,h);
  ctx.fillStyle=rank?'#fff':'#20382d';ctx.font='bold 14px system-ui';ctx.textAlign='center';
  ctx.fillText(String(j+1).padStart(2,'0')+' · '+n+'명',lx,ly+4);
  if(rank){ctx.fillStyle=rankColors[rank-1];ctx.fillRect(lx-w/2,ly-h/2-17,29,17);ctx.fillStyle='#fff';ctx.font='bold 11px system-ui';ctx.fillText(rank+'위',lx-w/2+14.5,ly-h/2-5);}
 }

}
function draw(animate=false){
 cancelAnimationFrame(frame);
 const render=p=>{for(const [id,scenario] of scenarioEntries())renderCanvas($('map-'+id),scenario,p);};
 if(!animate||matchMedia('(prefers-reduced-motion: reduce)').matches){render(1);return;}
 const start=performance.now();
 const step=t=>{const p=Math.min((t-start)/1250,1);render(p);if(p<1)frame=requestAnimationFrame(step);};frame=requestAnimationFrame(step);
}
function populateSources(){
 const sources=recommendationSources(baseRegion);
 if(!sources.some(s=>s.id===sourceId))sourceId='all';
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
  label.append(button);tr.append(label,node('td',String(row.trials)),node('td',String(row.mentions)),node('td',percent(row.top3)),node('td',signed(row.delta*100,'%p')),node('td',round(row.hhi).toLocaleString('ko-KR')));
  return tr;
 }));
 $('model-note').textContent=rows.length>1?'같은 후보·소비자·시드에서 추천 출처만 바꿉니다. 표의 결과는 C(현재 분산 설정) 기준입니다. 모델별 답변 표본이 작아 모델의 성능이나 실제 소비를 평가하지 않습니다. 언급률을 전체 표본 크기로 환산하여 비교합니다.':'공개 스냅샷에는 모델별 집계가 없습니다. API 데이터 갱신 후 확인할 수 있습니다.';
}
function update(animate=false){
 const canGeo=baseRegion.geoMatched===baseRegion.shops.length;
 const mode=geometryMode==='geo'&&canGeo?'geo':'synthetic';
 $('geometry').value=mode;$('geometry').querySelector('option[value="geo"]').disabled=!canGeo;
 const geoBase={...baseRegion,geometry_mode:mode};
 region=selectRecommendationSource(geoBase,sourceId);
 const direct=baseRegion.shops.filter(s=>s.location?.source_type==='public_csv'&&s.location.match_method!=='address_only_building').length;
 const building=baseRegion.shops.filter(s=>s.location?.source_type==='public_csv'&&s.location.match_method==='address_only_building').length;
 const web=baseRegion.geoMatched-direct-building;
 $('geo-status').textContent=canGeo?'좌표 '+baseRegion.geoMatched+'/'+baseRegion.shops.length+'곳 · 공공 CSV 매장 '+direct+', 건물 '+building+', 웹 '+web+' · '+(mode==='geo'?'실제 위치 직선거리':'가상 배치 선택 중'):('위치 매칭 '+(baseRegion.geoMatched??0)+'/'+baseRegion.shops.length+'곳 · 누락 매장이 있어 전체 가상 배치 사용');
 $('map-caption-a').textContent=mode==='geo'?'AI 이용 0% · 실제 위치 좌표 도면 (도로망 미표시)':'AI 추천 이용 0% · 가상 배치도';
 $('geo-legend').textContent=mode==='geo'?'실제 매장 위치 근사값 · 소비자 출발점/수용량 가정':'실제 매장 위치 및 수용량 아님';

 options=normalizeOptions(Object.fromEntries(controls.map(k=>[k,$(k).value])));
 result=experiment(region,options);
 result.sensitivity=sensitivity(region,options,20);
 $('adoption-val').textContent=options.adoption+'%';$('explore-val').textContent=options.explore+'%';
 $('n-val').textContent=options.n+'명';$('strength-val').textContent=options.strength.toFixed(1);$('capacity-val').textContent=options.capacity+'명';
 $('recommendation-line').textContent='AI 이용 '+options.adoption+'% · 분산 0%';
 $('scenario-line').textContent='AI 이용 '+options.adoption+'% · 분산 '+options.explore+'%';
 $('policy-caption').textContent=options.explore===0?'분산 강도 0%: B와 동일':'같은 AI 이용률 · 분산 '+options.explore+'%';
 renderControls();
 renderSource();renderMetrics();renderShops();renderModels(geoBase);
 const repeated=result.sensitivity;
 $('sensitivity').textContent='상위 3곳 평균: A '+percent(repeated.baselineMean)+' · B '+percent(repeated.unmitigatedMean)+' · C '+percent(repeated.scenarioMean)+' / C − A 변화 범위 '+signed(repeated.minDifference*100,'%p')+' ~ '+signed(repeated.maxDifference*100,'%p');
 draw(animate);
}
function scenarioURL(){
 const u=new URL(location.href);u.search='';u.hash='';u.searchParams.set('region',region.id);u.searchParams.set('week',region.week);u.searchParams.set('source',sourceId);u.searchParams.set('geometry',result.world.geometry.mode);
 for(const k of controls)u.searchParams.set(k,options[k]);return u.href;
}
function report(){
 const {a,b,unmitigated,world}=result;
 const pack=s=>({metrics:s.metrics,distanceUnit:world.geometry.mode==='geo'?'km':'synthetic-unit',aiCount:s.aiCount,counts:s.counts});
 const data={title:'RankRipple 가상 상권 실험',notice:'가정에 기반한 시뮬레이션. 실제 방문객/매출/대기시간 예측 아님.',
  displayScenarios:{A:'baseline',B:'unmitigated',C:'scenario'},source:region,sourceAggregate:baseRegion,sourceComparison:compareRecommendationSources({...baseRegion,geometry_mode:region.geometry_mode},options),options,observed:{mentions:result.observedTotal,top3MentionShare:result.observedTop3},geometry:world.geometry,shopOrder:world.shops.map(s=>({id:s.id,name:s.name,layoutX:s.x,layoutY:s.y,location:s.location??null,assumedCapacity:s.capacity})),baseline:pack(a),scenario:pack(b),unmitigated:pack(unmitigated),sensitivity:result.sensitivity};
 const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json;charset=utf-8'});
 const url=URL.createObjectURL(blob),anchor=node('a');anchor.href=url;anchor.download='ai-city-'+region.id+'-'+region.week+'.json';document.body.append(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
 $('action-status').textContent='실험 데이터와 가정, 결과를 JSON으로 저장했습니다.';
}
function ready(){
 setControls();
 $('region').replaceChildren(...regions.map(r=>{const op=node('option',r.name+' · 카페');op.value=r.id;return op;}));
 baseRegion=regions.find(r=>r.id===params.get('region'))||regions[0];$('region').value=baseRegion.id;populateSources();
 $('region').addEventListener('change',()=>{baseRegion=regions.find(r=>r.id===$('region').value);populateSources();update(true);});
 $('geometry').addEventListener('change',()=>{geometryMode=$('geometry').value;update(true);});
 $('source').addEventListener('change',()=>{sourceId=$('source').value;update(true);});
 for(const k of controls)$(k).addEventListener('input',()=>update(false));
 $('play').addEventListener('click',()=>draw(true));
 $('reset').addEventListener('click',()=>{options={...DEFAULTS};sourceId='all';geometryMode='geo';populateSources();setControls();update(true);});
 $('policy').addEventListener('click',()=>{$('explore').value=50;update(true);$('action-status').textContent='같은 AI 이용 비율에서 분산 50% 실험을 실행했습니다.';});
 $('download').addEventListener('click',report);
 $('share').addEventListener('click',async()=>{const url=scenarioURL();try{await navigator.clipboard.writeText(url);$('action-status').textContent='조건 링크를 복사했습니다.';}catch{const input=node('input');input.value=url;input.readOnly=true;input.setAttribute('aria-label','복사할 실험 링크');$('action-status').replaceChildren(document.createTextNode('아래 링크를 복사하세요. '),input);input.select();}});
 update(true);
}
try{
 const response=await fetch('./data/regions.json');if(!response.ok)throw new Error('데이터 파일 응답 오류');
 const data=await response.json();if(data.schema!==1||!Array.isArray(data.regions)||!data.regions.length)throw new Error('유효한 지역 자료 없음');
 const locationResponse=await fetch('./data/locations.json');
 if(!locationResponse.ok)throw new Error('위치 데이터 파일 응답 오류');
 const locationCatalog=await locationResponse.json();
 regions=data.regions.map(r=>attachLocations(r,locationCatalog));ready();
}catch(error){
 $('data-status').textContent='실험 데이터 로드 실패: '+error.message+' · 로컬 서버를 실행하거나 캐시를 확인해주세요.';
 $('finding').textContent='실험을 시작할 수 없습니다.';
 for(const el of document.querySelectorAll('.lab input,.lab select,.lab button'))el.disabled=true;
}
