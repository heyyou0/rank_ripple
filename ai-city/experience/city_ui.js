/* Public city: only explicit personal consent sends a record. No room implied. */
const cityState={base:null,data:null,phase:"after",demo:false,auto:true,displayDemo:false,busy:false,error:"",notice:"",serial:0,animatePhase:false,view:"current",history:null,week:null,study:null};
const CITY_TOKEN_KEY="rankripple.public.city.token.v1";
const cityTokenPattern=/^[a-f0-9]{64}$/;
function readCityToken(){try{const t=window.localStorage?.getItem(CITY_TOKEN_KEY);return cityTokenPattern.test(t||"")?t:null}catch{return null}}
function ensureCityToken(){
 let token=readCityToken();if(token)return token;
 try{
  if(!window.crypto?.getRandomValues||!window.localStorage)throw Error();
  const bytes=new Uint8Array(32);window.crypto.getRandomValues(bytes);
  token=Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
  window.localStorage.setItem(CITY_TOKEN_KEY,token);
  if(readCityToken()!==token)throw Error();return token;
 }catch{throw Error("CITY_STORAGE_REQUIRED")}
}
const cityEndpoint=r=>"/api/city?regionId="+encodeURIComponent(r.id)+"&datasetEdition="+encodeURIComponent(r.edition);
function cityBase(r=edition()){return VALID.find(b=>b.id===r?.id)||VALID[0]||null}
function cityCurrentResult(base){return !!base&&complete()&&edition()?.id===base.id&&challengeSets(base).some(r=>r.edition===edition().edition)}
function cityOnline(){return window.location?.protocol?.startsWith("http")&&typeof fetch==="function"}
function rerenderCity(){if(state.page==="city")render()}
function openCity(){
 cityState.base=cityBase();cityState.data=null;cityState.view="current";cityState.history=null;cityState.week=null;cityState.study=null;cityState.phase="after";cityState.demo=false;cityState.auto=true;cityState.error="";cityState.notice="";cityState.busy=false;cityState.serial++;
 setPage("city");return refreshCity();
}
function switchCity(base){
 if(cityState.busy)return;
 cityState.base=base;cityState.data=null;cityState.history=null;cityState.week=null;cityState.study=null;cityState.phase="after";cityState.error="";cityState.notice="";cityState.serial++;
 rerenderCity();return cityState.demo?undefined:refreshCityView();
}
function cityErrors(e){
 const key=e?.code||e?.message;
 return ({CITY_STORAGE_REQUIRED:"안전한 브라우저 저장소와 난수 기능이 필요해요. 참여 권한을 저장할 수 없어 전송하지 않았습니다.",
 CITY_ALREADY_SUBMITTED:"이 브라우저는 이번 주 이 골목 회차에 이미 참여했어요. 첫 기록은 그대로 유지됩니다.",CITY_TOKEN_REQUIRED:"참여 권한이 없어요.",CITY_LIMIT:"현재 저장 한도에 도달했어요.",
 CONSENT_REQUIRED:"참여 동의를 먼저 확인해 주세요.",EDITION_MISMATCH:"집계 서버의 회차가 달라요. 최신 배포본에서 다시 시도해 주세요.",INVALID_CHOICES:"완료된 현재 회차 선택만 제출할 수 있어요.",RATE_LIMIT:"요청이 많습니다. 잠시 뒤 다시 시도해 주세요.",STORAGE_UNAVAILABLE:"공유 저장소가 잠시 응답하지 않아요. 잠시 후 다시 시도해 주세요."})[key]||"집계 서버에 연결할 수 없어요. 실제 집계로 표시하지 않습니다.";
}
function checkCity(data,base,historical=false){
 if(!data||(!historical&&(data.regionId!==base.id||data.datasetEdition!==base.edition||typeof data.submitted!=="boolean"||!CityCore.validWeek(data.weekStart)))||
 (!historical&&data.retentionDays!==CityCore.RETENTION_DAYS)||data.minimumRecords!==CityCore.MIN_RECORDS||data.minimumExposures!==CityCore.MIN_EXPOSURES||!["waiting","ready"].includes(data.status))throw Error("NETWORK");
 if(data.status==="waiting"){if(data.shops!==undefined||data.factors!==undefined||data.records!==undefined)throw Error("NETWORK");return data}
 const p=x=>Number.isInteger(x)&&x>=0&&x<=100&&x%CityCore.ROUND_STEP===0;
 const n=x=>Number.isSafeInteger(x)&&x>=0;
 const known=historical?null:new Map(challengeSets(base).flatMap(r=>r.shops.map(s=>[s.genrankId,s.name])));
 const pair=x=>x&&n(x.n)&&x.n>=CityCore.MIN_RECORDS&&x.n<=data.decisions&&p(x.before)&&p(x.after);
 if(!n(data.records)||data.records<CityCore.MIN_RECORDS||data.records>CityCore.MAX_RECORDS||
 !n(data.decisions)||data.decisions<data.records||data.decisions>3*data.records||
 !n(data.combinations)||data.combinations<1||data.combinations>(historical?8:challengeSets(base).length)||
 !p(data.changed)||!data.factors||!pair(data.factors.ai)||!pair(data.factors.nearest)||
 data.factors.ai.n!==data.decisions||data.factors.nearest.n!==data.decisions||
 !(data.factors.review===null||pair(data.factors.review))||
 !data.distance||!n(data.distance.before)||!n(data.distance.after)||data.distance.before%10||data.distance.after%10||
 !Array.isArray(data.shops)||!n(data.hiddenShops)||data.shops.length+data.hiddenShops>(historical?72:known.size)||
 new Set(data.shops.map(s=>s.id)).size!==data.shops.length||
 !data.shops.every(s=>(historical?typeof s.id==="string"&&s.id.length>0&&s.id.length<=200&&typeof s.name==="string"&&s.name.length>0&&s.name.length<=200:known.get(s.id)===s.name)&&n(s.exposures)&&s.exposures>=CityCore.MIN_EXPOSURES&&s.exposures<=data.records&&p(s.before)&&p(s.after)))throw Error("NETWORK");
 return data;
}
function checkHistory(data,base){
 if(!data||data.regionId!==base.id||data.retentionDays!==CityCore.RETENTION_DAYS||!CityCore.validWeek(data.currentWeek)||!Array.isArray(data.weeks)||data.weeks.length<1||data.weeks.length>5)throw Error("NETWORK");
 data.weeks.forEach((w,i)=>{
  if(!w||!CityCore.validWeek(w.weekStart)||CityCore.weekEpoch(w.weekStart)!==CityCore.weekEpoch(data.currentWeek)-i*7*CityCore.DAY||!Array.isArray(w.studies)||w.studies.length>8||typeof w.omitted!=="boolean"||w.status!==(w.studies.length?"ready":"waiting")||new Set(w.studies.map(x=>x.studyId)).size!==w.studies.length)throw Error("NETWORK");
  for(const d of w.studies){
   if(!/^[a-f0-9]{64}$/.test(d.studyId||"")||! /^[A-F0-9]{12}$/.test(d.datasetEdition||"")||! /^\d{4}-\d{2}-\d{2}$/.test(d.datasetWeek||"")||! /^\d{4}-\d{2}-\d{2}$/.test(d.fromWeek||"")||d.status!=="ready")throw Error("NETWORK");
   checkCity(d,base,true);
  }
 });
 return data;
}
function refreshCityView(){return cityState.view==="weekly"?refreshHistory():refreshCity()}
async function refreshHistory(){
 if(!cityState.base||cityState.demo||cityState.busy)return;
 if(!cityOnline()){cityState.error="공유 서버가 연결되지 않은 검토본입니다. 가상 예시에서 주간 기록을 체험할 수 있어요.";cityState.history=null;rerenderCity();return}
 const base=cityState.base,seq=++cityState.serial;cityState.busy=true;cityState.error="";rerenderCity();
 try{
  const data=checkHistory(await roomAPI("/api/city/history?regionId="+encodeURIComponent(base.id)),base);
  if(seq===cityState.serial)cityState.history=data;
 }catch(e){if(seq===cityState.serial){cityState.history=null;cityState.error=cityErrors(e)}}
 finally{if(seq===cityState.serial){cityState.busy=false;rerenderCity()}}
}
function setCityView(view){
 if(cityState.busy||cityState.view===view)return;
 cityState.view=view;cityState.phase="after";cityState.week=null;cityState.study=null;cityState.error="";cityState.notice="";
 rerenderCity();return cityState.demo?undefined:refreshCityView();
}
async function refreshCity(){
 if(!cityState.base||cityState.demo||cityState.busy)return;
 if(!cityOnline()){cityState.error="공유 서버가 연결되지 않은 검토본입니다. 가상 예시는 따로 체험할 수 있어요.";cityState.data=null;rerenderCity();return}
 const base=cityState.base,seq=++cityState.serial;cityState.busy=true;cityState.error="";rerenderCity();
 try{
  const data=checkCity(await roomAPI(cityEndpoint(base),{token:readCityToken()}),base);
  if(seq===cityState.serial)cityState.data=data;
 }catch(e){if(seq===cityState.serial){cityState.data=null;cityState.error=cityErrors(e)}}
 finally{if(seq===cityState.serial){cityState.busy=false;rerenderCity()}}
}
async function submitCity(confirmed){
 if(cityState.busy||cityState.demo)return;
 if(!confirmed){cityState.error=cityErrors(Error("CONSENT_REQUIRED"));rerenderCity();return}
 const base=cityState.base;
 if(!cityCurrentResult(base)){cityState.error=cityErrors(Error("INVALID_CHOICES"));rerenderCity();return}
 let token;try{token=ensureCityToken()}catch(e){cityState.error=cityErrors(e);rerenderCity();return}
 const body={regionId:base.id,edition:edition().edition,consent:true,records:GroupCore.normalizeRecords(edition(),state.records)};
 const seq=++cityState.serial;cityState.busy=true;cityState.error="";cityState.notice="";rerenderCity();
 try{
  const data=checkCity(await roomAPI("/api/city",{method:"POST",token,body}),base);
  if(seq===cityState.serial){cityState.data=data;cityState.notice="내 선택을 이번 주 실제 집계에 더했어요. 이번 주의 첫 기록을 유지합니다."}
 }catch(e){if(seq===cityState.serial){cityState.error=cityErrors(e);if(e?.code==="CITY_ALREADY_SUBMITTED"){try{const data=checkCity(await roomAPI(cityEndpoint(base),{token}),base);if(seq===cityState.serial)cityState.data=data}catch{}}}}
 finally{if(seq===cityState.serial){cityState.busy=false;rerenderCity()}}
}
async function withdrawCity(){
 if(cityState.busy||cityState.demo)return;
 const token=readCityToken();if(!token)return;
 const base=cityState.base,seq=++cityState.serial;cityState.busy=true;cityState.error="";rerenderCity();
 try{
  const response=await roomAPI("/api/city",{method:"DELETE",token});
  if(response?.withdrawn!==true)throw Error("NETWORK");
  if(seq===cityState.serial){cityState.data=null;cityState.notice="이 브라우저의 모든 집단 도시 참여 기록을 운영 DB에서 삭제했어요."}
 }catch(e){if(seq===cityState.serial)cityState.error=cityErrors(e)}
 finally{if(seq===cityState.serial){cityState.busy=false;rerenderCity();if(!cityState.error)await refreshCityView()}}
}
function cityDemo(base,offset=0,weekStart=CityCore.weekStart(Date.now())){
 const sets=challengeSets(base).filter(r=>r.selectionPolicy===GroupCore.CONTRAST_POLICY);
 const entries=Array.from({length:48},(_,i)=>{
  const r=sets[i%sets.length];return {edition:r.edition,records:r.rounds.map((g,j)=>{
   const before=g.options[(Math.floor(i/sets.length)+j)%3];
   const after=(i+j)%4<Math.max(1,3-offset)?g.aiOption:before;return{before,after};
  })};
 });
 return {regionId:base.id,datasetEdition:base.edition,weekStart,retentionDays:CityCore.RETENTION_DAYS,submitted:false,...CityCore.summarize(sets,entries)};
}
function demoHistory(base,now=Date.now()){
 // Participation/demo dates follow today's Korean calendar, not the pinned measurement date.
 // Underlying measured candidates remain the current GenRank catalog; the choices are synthetic.
 const currentWeek=CityCore.weekStart(now);
 return {regionId:base.id,currentWeek,retentionDays:CityCore.RETENTION_DAYS,weeks:Array.from({length:4},(_,i)=>{
  const weekStart=CityCore.weekStart(CityCore.weekEpoch(currentWeek)-i*7*CityCore.DAY);
  return {weekStart,status:"ready",omitted:false,studies:[{...cityDemo(base,i,weekStart),studyId:"0".repeat(64),datasetWeek:base.week,fromWeek:base.from_week}]};
 })};
}
function weekLabel(key){
 const end=new Date(Date.parse(key+"T00:00:00Z")+6*CityCore.DAY).toISOString().slice(0,10);
 return key.slice(5).replace("-",".")+" – "+end.slice(5).replace("-",".");
}
function activeHistory(h){
 if(!h)return {week:null,d:null,previous:null};
 const week=h.weeks.find(w=>w.weekStart===cityState.week)||h.weeks.find(w=>w.status==="ready")||h.weeks[0];
 const d=week.studies.find(x=>x.studyId===cityState.study)||week.studies[0]||null;
 cityState.week=week.weekStart;cityState.study=d?.studyId||null;
 const previous=d?h.weeks.find(w=>CityCore.weekEpoch(w.weekStart)===CityCore.weekEpoch(week.weekStart)-7*CityCore.DAY)?.studies.find(x=>x.studyId===d.studyId):null;
 return {week,d,previous};
}
function historyHTML(h,active){
 if(!h)return "";
 const {week,d,previous}=active;const delta=(n)=> (n>0?"+":"")+n+"%p";
 const pastShops=new Map((previous?.shops||[]).map(s=>[s.id,s]));
 const changedShops=(d?.shops||[]).filter(s=>pastShops.has(s.id)).map(s=>({...s,prev:pastShops.get(s.id),delta:s.after-pastShops.get(s.id).after})).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)||a.id.localeCompare(b.id)).slice(0,3);
 return `<section class="panel week-panel"><div class="week-head"><div><h3>주간 도시 기록</h3><p class="meta">한국 시간 월요일 ~ 일요일 · ${cityState.displayDemo?"현재 날짜 기준 가상 기록":"선택 완료 후 동의한 제출 시점 기준"}</p></div><span class="week-retention">최근 30일</span></div><div id="cityWeekStrip" class="week-strip" role="group" aria-label="주차 선택">${h.weeks.map((w,i)=>`<button id="cityWeek${i}" class="week-card ${week.weekStart===w.weekStart?"active":""}" aria-pressed="${week.weekStart===w.weekStart}"><b>${weekLabel(w.weekStart)}</b><small>${w.weekStart===h.currentWeek?"이번 주 · 진행 중":w.status==="ready"?(cityState.displayDemo?"가상 기록":"공개 가능"):"표본 부족"}</small>${w.status==="ready"?`<div class="week-paired">${["before","after"].map(k=>`<div class="week-pair"><span>${k==="before"?"전":"후"}</span><div class="paired-track"><i class="${k}" style="width:${w.studies[0].factors.ai[k]}%"></i></div><b>${w.studies[0].factors.ai[k]}%</b></div>`).join("")}</div>`:'<div class="week-no-data">—<small>공개할 기록 없음</small></div>'}</button>`).join("")}</div><p class="meta week-key">추천 후보 선택률 · 공통 눈금 0–100% · 각 주의 첫 공개 가능한 후보 회차 기준 · 전: AI 정보 공개 전 / 후: 공개 후</p>
 <div class="week-selected"><div><b>${weekLabel(week.weekStart)} · ${week.weekStart===h.currentWeek?"진행 중":"지난 주 기록"}</b>${d?`<p class="meta">${cityState.displayDemo?"예시 기준 GenRank 측정 기간":"GenRank 측정 기간"}: ${esc(d.fromWeek)} ~ ${esc(d.datasetWeek)}${cityState.displayDemo?" · 현재 후보 기반 합성 기록":" · 후보 회차 "+esc(d.studyId.slice(0,6))}</p>`:""}</div>${week.studies.length>1?`<label class="week-version">후보 회차<select id="cityStudy">${week.studies.map(x=>`<option value="${esc(x.studyId)}" ${x.studyId===d.studyId?"selected":""}>${esc(x.datasetWeek)} · ${esc(x.studyId.slice(0,6))}</option>`).join("")}</select></label>`:""}</div>
 ${week.omitted?'<p class="meta">이 주의 최근 공개 가능한 8개 후보 회차를 표시합니다.</p>':""}
 ${d&&previous?`<div class="week-deltas"><article><span>추천 후보 선택률 · 공개 후</span><strong>${delta(d.factors.ai.after-previous.factors.ai.after)}</strong><small>${previous.factors.ai.after}% → ${d.factors.ai.after}%</small></article><article><span>선택 변경률</span><strong>${delta(d.changed-previous.changed)}</strong><small>${previous.changed}% → ${d.changed}%</small></article></div><p class="meta">직전 주 동일 후보 카탈로그(매장 목록)와의 비교 · 표본 구성은 달라질 수 있음</p>`:d?'<p class="meta week-warning">직전 주에 동일 후보 카탈로그의 공개 가능한 기록이 없어 변화량은 비교하지 않습니다.</p>':""}
 ${d&&previous&&changedShops.length?`<div class="week-shop-changes"><h4>매장별 주간 선택률 변화</h4>${changedShops.map(s=>`<div class="week-shop-line"><div><b>${esc(s.name)}</b><small>제시 ${s.prev.exposures}회 → ${s.exposures}회</small></div><span>${s.prev.after}% → ${s.after}%</span><strong class="${s.delta<0?"down":""}">${delta(s.delta)}</strong></div>`).join("")}<p class="meta">공개 후 · 두 주 모두 매장별 공개 기준을 충족한 후보 중 변화량 절댓값 상위 3곳</p></div>`:""}
 </section>`;
}
function cityPair(title,sub,pair){
 return `<div class="city-factor"><div><b>${title}</b><small>${sub}</small></div>${pair?`<div class="city-factor-bars">${["before","after"].map(k=>`<div class="city-factor-line"><span>${k==="before"?"전":"후"}</span><div class="city-track"><i class="${k}" style="width:${pair[k]}%"></i></div><b>약 ${pair[k]}%</b></div>`).join("")}</div>`:"<span class='meta'>표본 부족</span>"}</div>`;
}
function publicCityHTML(d){
 const phase=cityState.phase,phaseLabel=phase==="before"?"공개 전":"공개 후";
 return `<div class="panel public-summary"><div class="public-summary-top"><div><span class="eyebrow">${cityState.displayDemo?"가상 예시 · 실제 기록 아님":"실제 동의 제출 집계"}</span><h3>${d.records.toLocaleString("ko-KR")}개 ${cityState.displayDemo?"가상 ":""}기록이 만든 도시</h3><p class="meta">${d.decisions.toLocaleString("ko-KR")}회 선택 쌍 · ${d.combinations}개 매장 조합</p></div><div class="city-change"><span>선택 변경</span><b>약 ${d.changed}%</b></div></div>
 <div class="public-metrics">${cityPair("AI 추천 후보","언급 최다 후보 선택",d.factors.ai)}${cityPair("가까운 거리","가장 가까운 후보 선택",d.factors.nearest)}${cityPair("높은 리뷰 평점","평점 자료가 완전한 상황",d.factors.review)}</div><div class="factor-distance"><span>평균 직선거리</span><b>약 ${d.distance.before}m → ${d.distance.after}m</b></div></div>
 <section class="panel public-neighborhood"><div class="public-neighborhood-head"><div><h3>골목의 선택 변화</h3><p class="meta">각 매장이 후보로 제시된 상황에서 선택된 비율</p></div><div class="segmented city-toggle" role="group" aria-label="AI 정보 공개 시점"><button id="cityBefore" aria-pressed="${phase==="before"}" class="${phase==="before"?"active":""}">공개 전</button><button id="cityAfter" aria-pressed="${phase==="after"}" class="${phase==="after"?"active":""}">공개 후</button></div></div>
 ${d.shops.length?`<div class="city-canvas-wrap public-map"><canvas id="publicCityMap" aria-label="공개 전후 매장별 제시 대비 선택률을 건물 높이로 표현한 도시 모형"></canvas><div class="city-overlay">${phaseLabel} · 선택률 도시</div></div><p class="meta public-map-note">건물 높이 = 제시 대비 선택률 · 실제 위치나 방문객 수가 아닌 개념 모형</p><div class="public-blocks" aria-label="${phaseLabel} 매장별 선택 비율">${d.shops.map((s,i)=>`<article class="public-shop"><div class="shop-scene"><div class="shop-ground"></div><div class="shop-house"><div class="shop-roof"></div><div class="shop-face"><i></i><i></i><span></span></div></div><div class="shop-pulse"><i style="height:${s[phase]}%"></i></div><b class="shop-rate">약 ${s[phase]}%</b></div><h4>${i+1}. ${esc(s.name)}</h4><span class="meta">제시 ${s.exposures}회</span><div class="shop-change">${s.before}% → ${s.after}% <b class="${s.after>s.before?"up":s.after<s.before?"down":""}">${s.after-s.before>0?"+":""}${s.after-s.before}%p</b></div></article>`).join("")}</div>`:'<div class="community-wait"><strong>매장별 결과가 모이고 있어요</strong><p>각 매장이 10회 이상 후보로 등장하면 이곳에 표시됩니다. 위의 전체 선택 기준 비교는 확인할 수 있어요.</p></div>'}
 ${d.hiddenShops?'<p class="meta">표본이 적은 매장은 공개하지 않습니다.</p>':""}<p class="meta">막대 높이는 해당 매장이 후보로 등장한 횟수 중 선택된 비율입니다. 실제 방문객, 지리적 위치 또는 매출이 아니며, 매장마다 제시 기회와 조합이 다릅니다. 비율은 5%p 단위 반올림입니다. 주마다 공개되는 매장이 달라질 수 있으므로 건물 배치 자체는 비교 기준이 아닙니다.</p></section>`;
}
function renderCity(){
 const base=cityState.base||cityBase();if(!base){setPage("home");return}
 cityState.base=base;
 const weekly=cityState.view==="weekly",actual=cityState.data;
 const shownDemo=cityState.demo||(cityState.auto&&(weekly?!cityState.history?.weeks.some(w=>w.status==="ready"):actual?.status!=="ready"));
 cityState.displayDemo=shownDemo;
 const history=weekly?(shownDemo?demoHistory(base):cityState.history):null,selected=activeHistory(history);
 const d=weekly?selected.d:(shownDemo?cityDemo(base):actual),eligible=cityCurrentResult(base),online=cityOnline();
 const ready=d?.status==="ready",canSubmit=!weekly&&!cityState.demo&&eligible&&online&&actual&&!actual.submitted;
 const consentBox=weekly?"":canSubmit?`<div class="panel public-participate"><h3>내 선택도 도시에 더하기</h3><p class="sub">로그인 없이 참여할 수 있어요. 이번 주 같은 데이터 회차에서는 처음 완료한 제출 기록만 반영합니다.</p><label class="group-consent"><input id="cityConsent" type="checkbox"><span><b>선택 기록을 우리의 도시 집계에 사용하는 데 동의합니다.</b><span class="consent-detail">공개 전후 선택, 매장 조합 식별자, 참여 권한의 해시, 제출 시각을 운영 DB에 30일간 저장합니다. 만료되면 즉시 집계에서 제외하고 주기적으로 삭제합니다. Cloudflare 복구용 기록에는 삭제 후 최대 30일 더 남을 수 있으나 집계에는 사용하지 않습니다.</span><span class="consent-detail">다른 사람에게는 합산 결과만 공개합니다. 반복 조회 시 일부 선택을 추론할 가능성이 있습니다.</span><span class="consent-detail">이 브라우저에서 동의를 철회할 수 있습니다. 저장소를 지우면 철회 권한을 잃을 수 있으며 기록은 자동 만료됩니다.</span></span></label><button class="btn primary" id="citySubmit" ${cityState.busy?"disabled":""}>동의 후 참여</button></div>`:(!cityState.demo&&actual?.submitted?`<div class="panel city-participated"><b>✓ 이번 주에 참여했어요</b><span class="meta">같은 브라우저의 이번 주 첫 제출 기록만 반영됩니다.</span></div>`:(!cityState.demo&&!eligible?`<div class="panel public-participate"><h3>직접 도시를 바꿔보세요</h3><p class="meta">현재 골목의 선택 실험을 완료한 뒤 집계 참여를 선택할 수 있어요.</p><button class="btn primary" id="cityStart">선택 실험 시작</button></div>`:""));
 main.innerHTML=`<section class="screen public-screen"><div class="section-head"><div><div class="eyebrow">함께 만든 골목 · ${esc(base.name)}</div><h2>우리의 도시</h2><p class="sub">참여자가 AI 정보를 보기 전후에 어떤 카페를 골랐는지 비교해요.</p></div><div class="button-row">${complete()?'<button class="btn outline" id="cityBack">내 결과</button>':""}</div></div>
 <div class="public-toolbar"><div class="public-region-pick">${VALID.map((r,i)=>`<button id="cityRegion${i}" class="small-btn ${r.id===base.id?"active":""}" aria-pressed="${r.id===base.id}" ${cityState.busy?"disabled":""}>${esc(r.name)}</button>`).join("")}</div><span class="meta">${weekly?"현재 GenRank 회차 · ":""}${esc(base.from_week)} ~ ${esc(base.week)} · GenRank 응답 ${base.trials}건</span></div><div class="public-mode"><button id="cityReal" class="small-btn ${shownDemo?"":"active"}" ${cityState.busy?"disabled":""}>실제 집계</button><button id="cityDemo" class="small-btn ${shownDemo?"active":""}" ${cityState.busy?"disabled":""}>가상 예시</button>${!cityState.demo?'<button class="small-btn" id="cityRefresh" '+(cityState.busy?"disabled":"")+'>새로고침</button>':""}</div>
 <div class="city-view-tabs" role="group" aria-label="도시 기록 보기"><button id="cityCurrentView" aria-pressed="${!weekly}" class="${!weekly?"active":""}" ${cityState.busy?"disabled":""}>이번 주 도시</button><button id="cityWeeklyView" aria-pressed="${weekly}" class="${weekly?"active":""}" ${cityState.busy?"disabled":""}>주간 기록</button></div>
 ${shownDemo?'<div class="city-demo-banner"><b>가상 예시 모드 · 실제 기록 아님</b><span>'+(cityState.demo?"기능 체험을 위한 예시 기록입니다.":cityState.busy?"실제 집계를 확인하는 동안 예시를 보여드려요.":"실제 공개 기준을 충족한 집계가 없어 예시를 보여드려요. 실제 집계가 공개되면 자동 보기에서 전환됩니다.")+' 실제 참여자, 과거 측정 결과 또는 제출 건수가 아닙니다.</span></div>':""}
 ${!cityState.demo&&(cityState.error||cityState.notice)?`<div role="status">${cityState.error?'<div class="group-error">'+esc(cityState.error)+'</div>':""}${cityState.notice?'<div class="group-notice">'+esc(cityState.notice)+'</div>':""}</div>`:""}
 ${consentBox}
 ${weekly?historyHTML(history,selected):d?.weekStart?'<p class="meta week-current-label">참여 기간: '+esc(weekLabel(d.weekStart))+' · 진행 중</p>':""}
 ${ready?publicCityHTML(d)+(shownDemo||!weekly?actualLocationMap([...new Map(challengeSets(base).flatMap(r=>r.shops.map(s=>[s.genrankId,s]))).values()].filter(s=>d.shops.some(x=>x.id===s.genrankId))):""):`<div class="panel city-empty"><div class="city-empty-art" aria-hidden="true"><i></i><i></i><i></i></div><h3>${cityState.busy?"선택 기록을 확인 중이에요":(weekly&&history||d?.status==="waiting")?"아직 도시가 만들어지는 중이에요":"실제 집계가 연결되지 않았어요"}</h3><p>${(weekly&&history||d?.status==="waiting")?"개인정보 보호를 위해 동의한 제출 기록이 최소 10개 모이면 공개됩니다.":cityState.busy?"잠시만 기다려 주세요.":"실제 서버에서만 확인할 수 있습니다. 가상 예시 탭에서 화면을 체험할 수 있어요."}</p></div>`}
 ${!cityState.demo&&readCityToken()?'<details class="record-management"><summary>개인정보 관리</summary><p class="meta">개인 일지나 공유 실험방에는 영향을 주지 않습니다.</p><button class="small-btn danger-btn" id="cityWithdraw" '+(cityState.busy?"disabled":"")+'>집단 도시 참여 동의 철회</button></details>':""}
 <p class="group-footnote">동의한 개인 실험 기록만 집계하며 그룹방 제출은 자동 포함하지 않습니다. 참여 기록은 브라우저 단위로 집계하며, 실제 참여자 수와 다를 수 있습니다. 선택 변화만으로 AI의 인과적 영향이나 실제 소비를 판단할 수 없습니다. 같은 지역·주차·후보 목록의 결과만 모읍니다. 매장별 선택률은 후보로 등장한 횟수 대비 선택 횟수입니다. 주간 기록은 철회 및 30일 만료를 반영해 다시 집계되며, 일부 기록이 만료된 주는 표시하지 않습니다. · <a href="${esc(safeUrl(base.source_url))}" target="_blank" rel="noopener">출처: GenRank.com</a></p></section>`;
 function on(id,fn){const el=$(id);if(el)el.onclick=fn}
 on("#cityHome",()=>setPage("home"));on("#cityBack",()=>setPage("result"));
 VALID.forEach((r,i)=>on("#cityRegion"+i,()=>switchCity(r)));
 on("#cityRefresh",refreshCityView);on("#cityReal",()=>{cityState.demo=false;cityState.auto=false;cityState.phase="after";cityState.data=null;cityState.history=null;cityState.week=null;cityState.study=null;rerenderCity();return refreshCityView()});
 on("#cityCurrentView",()=>setCityView("current"));on("#cityWeeklyView",()=>setCityView("weekly"));
 if(weekly&&history){
  history.weeks.forEach((w,i)=>on("#cityWeek"+i,()=>{if(cityState.busy)return;const scroll=$("#cityWeekStrip")?.scrollLeft||0;cityState.week=w.weekStart;cityState.study=null;cityState.phase="after";rerenderCity();const strip=$("#cityWeekStrip");if(strip)strip.scrollLeft=scroll}));
  const sel=$("#cityStudy");if(sel)sel.onchange=()=>{if(cityState.busy)return;cityState.study=sel.value;cityState.phase="after";rerenderCity()};
 }
 on("#cityDemo",()=>{if(cityState.busy)return;cityState.demo=true;cityState.auto=false;cityState.phase="after";cityState.week=null;cityState.study=null;cityState.error="";rerenderCity()});
 on("#cityBefore",()=>{if(cityState.phase!=="before"){cityState.phase="before";cityState.animatePhase=true;rerenderCity()}});on("#cityAfter",()=>{if(cityState.phase!=="after"){cityState.phase="after";cityState.animatePhase=true;rerenderCity()}});
 on("#cityStart",()=>beginExactChallenge(nextChallenge(base)));
 on("#citySubmit",()=>submitCity($("#cityConsent")?.checked===true));
 if(ready&&d.shops.length&&$("#publicCityMap")){
  const cols=Math.min(5,Math.ceil(Math.sqrt(d.shops.length))),rows=Math.ceil(d.shops.length/cols);
  const shops=d.shops.map((s,i)=>({...s,color:COLORS[i%6][0],roof:COLORS[i%6][1],loc:[1+(i%cols)*3,1+Math.floor(i/cols)*4]}));
  const values=d.shops.map(s=>s[cityState.phase]),from=cityState.animatePhase?d.shops.map(s=>s[cityState.phase==="before"?"after":"before"]):values;
  mountCity($("#publicCityMap"),shops,[],{layout:{maxX:cols*3,maxY:rows*4},rateValues:values,fromRates:from,animate:true});
 }
 cityState.animatePhase=false;
 on("#cityWithdraw",()=>showDialog("집단 도시 참여 기록을 삭제할까요?","이 브라우저의 모든 지역·주차·회차의 집단 도시 제출 기록을 삭제합니다. 개인 일지와 공유 실험방 기록은 변경하지 않습니다.",[{label:"취소",action:closeDialog},{label:"삭제",primary:true,action:()=>{closeDialog();return withdrawCity()}}]));
}
