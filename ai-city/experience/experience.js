// RankRipple experience: source-backed choices and paired counterfactual.
const $=(s,root=document)=>root.querySelector(s), $$=(s,root=document)=>[...root.querySelectorAll(s)];
const main=$("#main"),steps=$("#steps");
const COLORS=[["#c5a477","#d2b68c"],["#859b9e","#a0b3b1"],["#80a488","#a7bb85"],["#decdaa","#e7d9bd"],["#bd8469","#d49c7e"],["#7eaa97","#c0d4b1"]];
const POS=[[1,1],[4,1],[7,1],[1,5],[4,5],[7,5],[1,9],[4,9],[7,9]];
const safeUrl=s=>typeof s==="string"&&s.startsWith("https://")?s:"#";
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const motion=()=>!matchMedia('(prefers-reduced-motion: reduce)').matches;
function rnd(seed){let t=seed>>>0;return ()=>{t=(t+0x6D2B79F5)>>>0;let x=t;x=Math.imul(x^(x>>>15),x|1);x^=x+Math.imul(x^(x>>>7),x|61);return((x^(x>>>14))>>>0)/4294967296}}
function validate(r){if(!r||r.unavailable||!Array.isArray(r.shops)||!Array.isArray(r.models)||!Array.isArray(r.rounds)||!Number.isInteger(r.trials)||r.trials<=0||!r.models.length||r.rounds.length<1||r.rounds.length>3||r.shops.length!==r.rounds.length*3||!/^([0-9A-F]{12})$/.test(r.edition))return false;
 const models=r.models;if(models.some(m=>!Number.isInteger(m.trials)||m.trials<=0)||models.reduce((a,m)=>a+m.trials,0)!==r.trials)return false;
 if(new Set(r.shops.map(s=>s.genrankId)).size!==r.shops.length||!r.shops.every((s,i)=>s.id===i&&typeof s.name==="string"&&s.name&&typeof s.address==="string"&&Number.isFinite(s.lat)&&Number.isFinite(s.lon)&&Math.abs(s.lat)<=90&&Math.abs(s.lon)<=180&&Number.isInteger(s.mentions)&&s.mentions>=0&&s.mentions<=r.trials&&Array.isArray(s.modelMentions)&&s.modelMentions.length===models.length&&s.modelMentions.every((n,j)=>Number.isInteger(n)&&n>=0&&n<=models[j].trials)&&s.modelMentions.reduce((a,n)=>a+n,0)===s.mentions))return false;
 if(r.protocol==="ai-distance-review-v1"&&(!r.shops.every(s=>s.review===null||validReview(s.review))||!r.rounds.every(s=>Array.isArray(s.options)&&s.options.includes(s.aiOption)&&r.shops[s.aiOption]?.group==="primary"&&s.options.every(id=>id===s.aiOption||r.shops[s.aiOption]?.mentions>r.shops[id]?.mentions)&&Array.isArray(s.distance)&&s.distance[s.options.indexOf(s.aiOption)]>Math.min(...s.distance))))return false;
 if(!GroupCore.validSelectionPolicy(r))return false;
 let ids=r.rounds.flatMap(s=>s.options??[]);return ids.length===r.shops.length&&new Set(ids).size===ids.length&&ids.every(i=>Number.isInteger(i)&&i>=0&&i<r.shops.length)&&r.rounds.every(s=>s.options.length===3&&s.distance?.length===3&&s.distance.every(n=>Number.isFinite(n)&&n>=0)&&Number.isFinite(s.anchor?.lat)&&Number.isFinite(s.anchor?.lon))}
const REGIONS=Array.isArray(BUNDLE?.regions)?BUNDLE.regions:[],VALID=REGIONS.filter(validate);
const CHALLENGES=Array.isArray(BUNDLE?.challenges)?BUNDLE.challenges.filter(c=>{
 const base=VALID.find(r=>r.id===c?.id&&r.edition===c?.datasetEdition);
 return !!base&&validate(c)&&c.edition!==base.edition&&c.week===base.week&&c.from_week===base.from_week&&c.trials===base.trials&&c.selectionPolicy===base.selectionPolicy&&Number.isInteger(c.challengeNumber)&&c.challengeNumber>=2&&c.challengeNumber<=8;
}):[];
const challengeMemory=new Map();
const baseEditionOf=r=>r?.datasetEdition??r?.edition;
function challengeSets(region){const b=VALID.find(r=>r.id===region?.id&&r.edition===baseEditionOf(region));return b?[b,...CHALLENGES.filter(c=>c.datasetEdition===b.edition&&c.id===b.id).sort((a,b)=>a.challengeNumber-b.challengeNumber)]:region?[region]:[]}
function challengeLabel(r){const sets=challengeSets(r),i=sets.findIndex(c=>c.edition===r?.edition);return i>=0&&sets.length>1?"조합 "+(i+1)+"/"+sets.length:"조합 "+(r?.challengeNumber??1)}
function challengeForCode(value){
 if(typeof value!=="string"||value.length>80)return null;
 const key=value.trim().toUpperCase().split("-")[1];
 if(!key)return null;
 const r=[...VALID,...CHALLENGES].find(x=>x.edition===key);
 return r&&GroupCore.decode(r,value)?r:null;
}
function nextChallenge(region){
 const choices=challengeSets(region);if(!choices.length)return null;
 const key="rankripple.challenge.last."+region.id+"."+baseEditionOf(region);
 let last=challengeMemory.get(key);
 if(last===undefined){try{last=window.localStorage?.getItem(key)??null}catch{last=null}}
 const idx=choices.findIndex(c=>c.edition===last),next=choices[(idx+1)%choices.length];
 challengeMemory.set(key,next.edition);try{window.localStorage?.setItem(key,next.edition)}catch{}
 return next;
}
function rememberChallenge(r){
 const base=VALID.find(b=>b.id===r?.id&&b.edition===baseEditionOf(r));
 if(!base||!challengeSets(base).some(c=>c.edition===r.edition))return;
 const key="rankripple.challenge.last."+base.id+"."+base.edition;
 challengeMemory.set(key,r.edition);try{window.localStorage?.setItem(key,r.edition)}catch{}
}
function beginExactChallenge(r,friendCode=""){
 if(!r||!validate(r))return;
 rememberChallenge(r);state.experimentRegion=r;state.regionId=r.id;resetChoices();
 if(friendCode&&GroupCore.decode(r,friendCode))state.shareValue=friendCode.trim();
 setPage("mission");
}
const state={page:"home",regionId:VALID[0]?.id,round:0,phase:0,chosen:null,records:[],cityAfter:true,adoption:60,removed:-1,personal:false,scope:"city",model:-1,seed:20261227,friend:null,friendError:"",shareValue:"",lastLab:null,labMode:"sandbox",projectionRate:60,lastProjection:null,experimentRegion:null,recordEdition:null};
let anims=[],labAnimation=0,toastTimer,cities=null;
const edition=()=>state.experimentRegion??VALID.find(r=>r.id===state.regionId)??VALID[0];
const scenarios=()=>edition()?.rounds??[];
const countRounds=()=>scenarios().length;
function getShops(){return (edition()?.shops??[]).map((s,i)=>({...s,color:COLORS[i%6][0],roof:COLORS[i%6][1],loc:POS[i]}))}
function mentionLabel(s){return s.mentions+"/"+edition().trials}
function modelName(m){const n=m.name.toLowerCase();return n.includes("claude")?"Claude":n.includes("gemini")?"Gemini":n.includes("gpt")?"GPT":n.includes("google")?"Google":n.includes("naver ai tab")?"네이버 탭":n.includes("naver")?"네이버 브리핑":m.name}
function stopAnimations(){stopGroupPoll();for(const stop of anims)stop();anims=[];if(labAnimation)cancelAnimationFrame(labAnimation);labAnimation=0}
function setPage(page){stopAnimations();if(page==="home"&&state.experimentRegion){state.experimentRegion=null;if(state.recordEdition!==edition()?.edition)resetChoices()}state.page=page;render();window.scrollTo({top:0,behavior:"instant"})}
function render(){stopAnimations();renderNav();if(!VALID.length){main.innerHTML='<section class="panel" style="margin-top:25px"><h2>데이터를 사용할 수 없습니다.</h2><p class="sub">실험 데이터를 불러오지 못했습니다. 잠시 후 다시 접속해 주세요.</p></section>';return}({home:renderHome,mission:renderMission,result:renderResult,lab:renderLab,share:renderShare,group:renderGroup,journal:renderJournal,city:renderCity}[state.page]??renderHome)()}
function renderNav(){const flow=["home","mission","result","lab"],n=state.page==="lab"&&!complete()?-1:flow.indexOf(state.page),labels=["시작","선택 실험","나의 결과","도시 실험"],extra={lab:"도시 실험",share:"친구 비교",group:"그룹 실험방",journal:"나의 파동 일지",city:"우리의 도시"};steps.innerHTML=n>=0?labels.map((x,i)=>`<span class="${i===n?"on":i<n?"done":""}"${i===n?' aria-current="step"':""}>${i===n?"● ":""}${x}</span>`).join('<span class="sep" aria-hidden="true">/</span>'):`<span class="on" aria-current="page">● ${esc(extra[state.page]??"")}</span>`;$("#homeBtn").disabled=state.page==="home"}
function resetChoices(){Object.assign(state,{round:0,phase:0,chosen:null,records:[],cityAfter:true,adoption:60,removed:-1,personal:false,scope:"city",model:-1,seed:20261227,friend:null,friendError:"",shareValue:"",lastLab:null,labMode:"sandbox",projectionRate:60,lastProjection:null,recordEdition:edition()?.edition??null})}
function start(){const base=VALID.find(r=>r.id===state.regionId)||VALID[0];if(!base)return;beginExactChallenge(nextChallenge(base))}
function showDialog(title,body,actions){$("#modalRoot").innerHTML=`<div class="dialog-backdrop"><div class="dialog" role="dialog" aria-modal="true" aria-labelledby="modalTitle"><h3 id="modalTitle">${esc(title)}</h3><div class="sub">${body}</div><div class="button-row" id="dialogActions"></div></div></div>`;actions.forEach(a=>{let b=document.createElement("button");b.type="button";b.className="btn "+(a.primary?"primary":"outline");b.textContent=a.label;b.onclick=a.action;$("#dialogActions").appendChild(b)});$("#dialogActions button")?.focus()}
function closeDialog(){$("#modalRoot").innerHTML=""}
function goHome(){if(state.page==="mission"&&!complete()){showDialog("처음으로 돌아갈까요?","아직 완료하지 않은 선택은 다음 실험을 시작하면 초기화됩니다.",[{label:"계속 체험하기",action:closeDialog},{label:"처음으로",primary:true,action:()=>{closeDialog();setPage("home")}}])}else setPage("home")}
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeDialog()});
$("#aboutBtn").onclick=()=>showDialog("실험에 대해","RankRipple의 동심원은 AI 추천이 만드는 작은 선택의 변화가 도시 전체로 퍼지는 파동을 뜻합니다.<br><br>실제 매장 이름·검토된 주소 및 위치, GenRank의 보관된 응답 언급 횟수를 이용합니다. 기준점과 선택 상황은 가상입니다. 거리 정보는 직선거리이며 운영 여부·가격·메뉴·동선은 확인하지 않았습니다.<br><br>같은 사람이 정보를 보기 전과 후의 선택을 비교합니다. 반복 선택만으로 AI의 인과적 효과를 판단할 수 없습니다. 개인 실험은 기본적으로 기기 내에서 진행합니다. 집단 도시에 별도로 동의해 직접 제출하면 최대 30일간 기록을 저장합니다. 공유 실험방의 별도 제출 기록은 최대 14일 저장하며 집단 도시에는 자동 포함하지 않습니다.",[{label:"확인",primary:true,action:closeDialog}]);
$("#homeBtn").onclick=goHome;
function toast(msg){const el=$("#toast");el.textContent=msg;el.classList.remove("hidden");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.add("hidden"),2400)}
function renderHome(){const r=edition(),shops=getShops();main.innerHTML=`<section class="screen hero"><div class="hero-copy"><span class="eyebrow">실제 AI 응답 · 실제 골목</span><h1>내가 고른 골목,<br><em>AI가 바꾼 도시.</em></h1><p class="sub">거리와 리뷰만 보고 카페를 고른 뒤, 실제 AI 추천 정보를 확인해 보세요. 당신의 선택은 달라질까요?</p><div class="region-pick" role="group" aria-label="실험 지역">${REGIONS.map(x=>`<button class="region-option ${x.id===r.id?"active":""}" data-region="${esc(x.id)}" aria-pressed="${x.id===r.id}" ${!validate(x)?"disabled":""}><b>${esc(x.name)}</b><small>${validate(x)?"한 번에 "+x.shops.length+"곳":"자료 준비 중"}</small></button>`).join("")}</div><div class="hero-actions"><button type="button" class="btn primary" id="start">선택 실험 시작 <span aria-hidden="true">→</span></button><button type="button" class="btn outline" id="quickLab">도시 미리보기</button></div><div class="challenge-home"><span>${challengeSets(r).length>1?`총 ${challengeSets(r).length}개 조합 · 다시 할 때 후보 변경`:"검증된 후보 조합 1개"}</span><button class="friend-start-btn" id="homeFriendChallenge">친구 코드로 시작 <span aria-hidden="true">→</span></button></div><p class="meta hero-data">약 1분 · ${r.rounds.length}가지 상황 · 로그인 없이 체험<br>${esc(r.from_week)} ~ ${esc(r.week)} · GenRank 응답 ${r.trials}건</p><div class="home-extras"><button type="button" class="group-home-cta" id="openGroupHome"><span><b>친구와 실험하기</b><small>각자 선택하고 함께 도시 변화를 확인해요.</small></span><span aria-hidden="true">→</span></button><button type="button" class="group-home-cta city-home-cta" id="openCityHome"><span><b>우리의 도시</b><small>참여자의 선택과 주간 변화를 살펴봐요.</small></span><span aria-hidden="true">→</span></button>${journalHomeHTML(r)}</div></div><div class="hero-art"><div class="art-head"><small>도시 미리보기</small><b>${esc(r.name)}의 작은 선택들</b></div><canvas id="heroCity" aria-label="매장별 선택의 가상 미니어처"></canvas><div class="art-bottom"><span class="art-chip">가상 도시 예시</span><span class="art-chip">실제 지도 아님</span></div></div></section>`;
 $$(".region-option").forEach(b=>b.onclick=()=>{if(b.dataset.region!==state.regionId&&VALID.some(x=>x.id===b.dataset.region)){state.regionId=b.dataset.region;resetChoices();render()}});
 $("#start").onclick=start;$("#homeFriendChallenge").onclick=()=>showFriendChallengeDialog();$("#openJournalHome").onclick=()=>journalOpen(r);$("#openGroupHome").onclick=openGroup;$("#openCityHome").onclick=openCity;$("#quickLab").onclick=()=>{state.removed=-1;state.labMode="sandbox";setPage("lab")};
 mountCity($("#heroCity"),shops,countsToTargets(shops.map((_,i)=>[8,11,7,9,9,6][i%6])),{hero:true,animate:true});
}
// Relative-location diagram uses one scale and anchor for all three cards; it is not a road map.
function geometry(s,shops){const lat=s.anchor.lat*Math.PI/180,pts=s.options.map(id=>({id,dx:(shops[id].lon-s.anchor.lon)*Math.cos(lat),dy:shops[id].lat-s.anchor.lat}));const max=Math.max(.0001,...pts.flatMap(p=>[Math.abs(p.dx),Math.abs(p.dy)]));return pts.map(p=>({...p,x:50+36*p.dx/max,y:50-36*p.dy/max}))}
function distanceLabel(dist){return dist===0?"직선거리 10m 미만":"직선거리 약 "+dist.toLocaleString("ko-KR")+"m"}
function geoMini(s,id,shops){const pts=geometry(s,shops),p=pts.find(x=>x.id===id),dx=p.x-50,dy=p.y-50,len=Math.hypot(dx,dy),angle=Math.atan2(dy,dx)*180/Math.PI;return `<div class="geo-visual" aria-hidden="true"><div class="geo-plot"><span class="geo-anchor"></span><span class="geo-line" style="width:${len}%;transform:rotate(${angle}deg)"></span>${pts.map(x=>`<span class="geo-point ${x.id===id?"focus":""}" style="left:${x.x}%;top:${x.y}%"></span>`).join("")}</div><span class="geo-north">N ↑</span></div>`}
function validReview(v){return !!v&&v.provider==="다이닝코드"&&Number.isFinite(v.rating)&&v.rating>=1&&v.rating<=5&&Number.isInteger(v.count)&&v.count>0&&typeof v.sourceUrl==="string"&&v.sourceUrl.startsWith("https://www.diningcode.com/")&&/^\d{4}-\d{2}-\d{2}$/.test(v.checkedOn)}
function roundSignals(r,s){
 const nearest=s.options.filter((id,i)=>s.distance[i]===Math.min(...s.distance));
 const ai=r.protocol==="ai-distance-review-v1"&&s.options.includes(s.aiOption)?[s.aiOption]:[];
 const fullReviews=s.options.every(id=>validReview(r.shops[id].review));
 const topReview=fullReviews?Math.max(...s.options.map(id=>r.shops[id].review.rating)):null;
 return {ai,nearest,review:fullReviews?s.options.filter(id=>r.shops[id].review.rating===topReview):[],fullReviews};
}
function reviewHTML(c){return validReview(c.review)?`<div class="review-fact"><span aria-hidden="true">★</span><b>${c.review.rating.toFixed(1)}</b><span>/5 · 평가 ${c.review.count.toLocaleString("ko-KR")}명</span></div>`:'<div class="review-fact missing">평점 미확인</div>'}
function reviewSources(r,s){
 if(r.protocol!=="ai-distance-review-v1")return "";
 return `<details class="source-details"><summary>리뷰 평점 출처 · 다이닝코드</summary><ul>${s.options.map(id=>{let c=r.shops[id],v=c.review;return `<li>${esc(c.name)} · ${validReview(v)?`<a href="${esc(v.sourceUrl)}" target="_blank" rel="noopener">${v.rating.toFixed(1)}점 · ${v.count}명</a> (${esc(v.checkedOn)} 확인)`:"확인된 평점 없음"}</li>`}).join("")}</ul><p class="meta">확인 당시의 이용자 평점과 평가 인원입니다. 실시간 값은 아닙니다.</p></details>`;
}
function factorStats(r,records){
 const stats={ai:{before:0,after:0,n:0},nearest:{before:0,after:0,n:0},review:{before:0,after:0,n:0}};
 let distBefore=0,distAfter=0;
 records.forEach((v,i)=>{const s=r.rounds[i],f=roundSignals(r,s);for(const k of Object.keys(stats)){if(!f[k].length)continue;stats[k].n++;for(const phase of ["before","after"])if(f[k].includes(v[phase]))stats[k][phase]++}
 distBefore+=s.distance[s.options.indexOf(v.before)];distAfter+=s.distance[s.options.indexOf(v.after)]});
 return {...stats,distBefore,distAfter};
}
function factorResultHTML(r,records){
 if(r.protocol!=="ai-distance-review-v1")return "";
 const f=factorStats(r,records),n=records.length;
 const delta=Math.round(f.distAfter/n)-Math.round(f.distBefore/n);
 const rows=[["ai","AI 추천","세 후보 중 AI 언급이 가장 많은 곳"],["nearest","가까운 거리","가상 기준점에서 가장 가까운 후보"],["review","높은 평점","평점이 모두 확인된 세 후보 중 최고 평점"]];
 return `<div class="panel factor-panel"><div class="eyebrow">선택한 후보의 특성</div><h3>AI 추천 vs 거리 vs 리뷰</h3><p class="meta">각 특성에 해당하는 카페를 고른 횟수를 비교해요. 실제로 무엇을 중요하게 생각했는지 단정하지는 않아요.</p><div class="factor-legend"><span><i></i>공개 전</span><span><i></i>공개 후</span></div>${rows.map(([k,label,desc])=>{const x=f[k];return `<div class="factor-row"><div><b>${label}</b><small>${desc}</small></div>${x.n?`<div class="factor-pair">${["before","after"].map(phase=>`<div class="factor-line ${phase}"><span class="factor-track"><i style="width:${100*x[phase]/x.n}%"></i></span><b>${x[phase]}/${x.n}회</b></div>`).join("")}</div>`:'<span class="meta">비교 자료 부족</span>'}</div>`}).join("")}<div class="factor-distance"><span>선택한 카페의 평균 직선거리</span><b>${Math.round(f.distBefore/n)}m → ${Math.round(f.distAfter/n)}m <small>(${delta>0?"+":""}${delta}m)</small></b></div><p class="meta">하나의 카페가 여러 특성에 해당할 수 있습니다. 동률은 모두 포함하며, 선택 이유나 AI의 영향이라고 단정할 수 없습니다.</p></div>`;
}

// One common maximum for both series; absolute numbers always remain visible.
function pairedCountChart(shops,before,after,{beforeLabel="공개 전",afterLabel="공개 후",unit="회",extra=()=>""}={}){
 const max=Math.max(0,...before,...after),denom=max||1;
 return `<div class="paired-key"><span><i class="paired-swatch before"></i>${esc(beforeLabel)}</span><span><i class="paired-swatch after"></i>${esc(afterLabel)}</span><span class="paired-scale">공통 눈금 0 – ${max}${unit}</span></div><div class="paired-chart">${shops.map((s,i)=>{
 const a=before[i]||0,b=after[i]||0,d=b-a;
 return `<article class="paired-row"><div class="paired-head"><b><span>${i+1}.</span> ${esc(s.name)}</b><span class="delta ${d>0?"up":d<0?"down":""}">${d>0?"+":""}${d}${unit}</span></div>${extra(s,i)?'<div class="meta paired-extra">'+esc(extra(s,i))+'</div>':""}<div class="paired-lines">${[[beforeLabel,a,"before"],[afterLabel,b,"after"]].map(([label,value,phase])=>`<div class="paired-line"><span>${esc(label)}</span><div class="paired-track" role="img" aria-label="${esc(label)} ${value}${unit}, 최대 ${max}${unit}"><i class="${phase}" style="width:${100*value/denom}%"></i></div><strong>${value}${unit}</strong></div>`).join("")}</div></article>`;
 }).join("")}</div><p class="meta paired-note">표시된 매장별 값 중 최댓값을 막대의 100%로 사용합니다. 전체 응답 대비 비율이 아닙니다.</p>`;
}
// Geographically faithful point plot; no invented basemap or walking routes.
function actualLocationMap(shops){
 const valid=shops.filter(s=>Number.isFinite(s.lat)&&Number.isFinite(s.lon));
 if(!valid.length)return "";
 const lat=valid.reduce((sum,s)=>sum+s.lat,0)/valid.length,lon=valid.reduce((sum,s)=>sum+s.lon,0)/valid.length;
 const points=valid.map((s,i)=>({s,i,x:(s.lon-lon)*111195*Math.cos(lat*Math.PI/180),y:(s.lat-lat)*111195}));
 const span=Math.max(100,2.45*Math.max(...points.flatMap(p=>[Math.abs(p.x),Math.abs(p.y)])));
 const step=[1000,500,200,100,50,20].find(v=>v<=span*.32)||10;
 const mapUrl=s=>"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(s.lat+","+s.lon);
 return `<section class="panel geo-location-panel"><div><h3>실제 매장 위치</h3><p class="meta">검증된 상가 좌표를 실제 방향과 상대 거리에 맞춰 배치했어요. 번호나 매장명을 누르면 실제 지도에서 위치를 볼 수 있습니다.</p></div><div class="geo-location-layout"><div class="geo-location-plot" aria-label="실제 매장의 위도 및 경도 위치"><span class="geo-north">↑ N</span>${points.map(p=>`<a class="geo-location-pin" style="left:${50+p.x/span*100}%;top:${50-p.y/span*100}%" href="${mapUrl(p.s)}" target="_blank" rel="noopener" title="${esc(p.s.name)}" aria-label="${p.i+1}. ${esc(p.s.name)} 지도 열기">${p.i+1}</a>`).join("")}<div class="geo-scale" style="width:${100*step/span}%"><span>${step}m</span></div></div><div class="geo-location-list">${points.map(p=>`<a href="${mapUrl(p.s)}" target="_blank" rel="noopener"><span class="geo-list-number">${p.i+1}</span><span><b>${esc(p.s.name)}</b><small>${esc(p.s.address||"")}</small></span><span aria-hidden="true">↗</span></a>`).join("")}</div></div><p class="meta">실제 위·경도 기반 좌표도이며 도로나 도보 경로는 표시하지 않습니다. 좌표 출처: <a href="https://www.data.go.kr/data/15083033/fileData.do" target="_blank" rel="noopener">상가 위치 자료</a>.</p></section>`;
}
function shareHomeUrl(){try{const u=new URL(window.location.href);if(u.protocol==="http:"||u.protocol==="https:")return u.origin+"/"}catch{}return "__PUBLIC_ORIGIN__"}

function renderMission(){const r=edition(),shops=getShops(),s=r.rounds[state.round],n=r.rounds.length,revealed=state.phase===1,progress=state.round*2+state.phase,factors=roundSignals(r,s);
 main.innerHTML=`<section class="screen mission-screen ${["distance","review","balance"].includes(s.focus)?"focus-"+s.focus:""}"><div class="mission-progress-head"><span>${esc(challengeLabel(r))} · 상황 ${state.round+1}/${n}</span><span class="phase-label ${revealed?"revealed":""}">${revealed?"두 번째 선택":"첫 선택"}</span></div><div class="progress" aria-label="${n*2}단계 중 ${progress+1}단계">${Array.from({length:n*2},(_,i)=>`<i class="${i<progress?"done":i===progress?"current":""}"></i>`).join("")}</div><div class="mission-head"><div><div class="eyebrow">${esc(r.name)} · ${esc(s.label)}</div><h2>${esc(s.title)}</h2><p class="sub scenario-context scenario-${esc(s.id)}">${s.focus?'<strong class="scenario-focus">'+esc({distance:"이동 거리 우선",review:"리뷰 중심",balance:"거리와 리뷰 균형"}[s.focus]||"")+'</strong>':""}${esc(s.question)}</p>${revealed?'<p class="meta">같은 상황에서 AI 추천 정보까지 고려해 다시 선택해 주세요.</p>':""}</div></div>
 ${revealed?`<div class="reveal-banner"><span class="reveal-icon" aria-hidden="true">✦</span><div><b>실제 AI 답변의 언급 횟수를 공개했어요.</b><span>${factors.ai.length?"세 후보 중 가장 많이 언급된 곳을 표시했어요. 처음 선택을 유지해도 좋아요.":"처음 고른 카페를 유지해도, 다른 곳으로 바꿔도 좋아요."}</span></div></div>`:""}
 <div class="choice-grid ${revealed?"has-signal":""}" role="group" aria-label="카페 선택">${s.options.map((id,i)=>{let c=shops[id],sel=state.chosen===id,dist=s.distance[i],modelHits=c.modelMentions.filter(x=>x>0).length,first=revealed&&state.records[state.round]?.before===id;return `<button type="button" class="choice${sel?" selected":""}${first?" first-choice":""}" data-id="${id}" aria-pressed="${sel}" aria-label="${esc(c.name)}, ${esc(c.address)}, ${distanceLabel(dist)}${validReview(c.review)?", 평점 "+c.review.rating+"점, 평가 "+c.review.count+"명":", 평점 미확인"}${revealed?", AI 답변 "+r.trials+"건 중 "+c.mentions+"건에 언급":""} 선택"><div class="choice-top">${geoMini(s,id,shops)}<div class="choice-copy"><div class="choice-name-row"><h3>${esc(c.name)}</h3><span class="check" aria-hidden="true">${sel?"✓":"○"}</span></div><p class="address">${esc(c.address)}</p><div class="facts distance"><span>직선거리</span><b>${dist===0?"10m 미만":"약 "+dist.toLocaleString("ko-KR")+"m"}</b></div>${r.protocol==="ai-distance-review-v1"?reviewHTML(c):""}${revealed?`<span class="first-choice-mark"${first?"":' aria-hidden="true" style="visibility:hidden"'}>처음 고른 곳</span>`:""}</div></div>${revealed?`<div class="signal">${factors.ai.length?`<span class="role-chip ${id===s.aiOption?"role-ai":"role-other"}">${id===s.aiOption?"AI 언급 최다 후보":"비교 후보"}</span>`:""}<div class="signal-top"><span>AI 답변 언급</span><strong>${c.mentions}<small> / ${r.trials}건</small></strong></div><div class="meter"><i style="width:${c.mentions/r.trials*100}%"></i></div><p class="signal-summary">언급률 ${(100*c.mentions/r.trials).toFixed(1)}% · AI ${modelHits}/${r.models.length}개</p><div class="model-dots">${r.models.map((m,j)=>`<span title="${esc(m.name)} · ${c.modelMentions[j]}/${m.trials}건" class="model-pill ${c.modelMentions[j]>0?"hit":""}"><span class="model-name">${esc(modelName(m))}</span><b>${c.modelMentions[j]}/${m.trials}</b></span>`).join("")}</div></div>`:""}</button>`}).join("")}</div>
 <div class="geo-legend"><span><i class="legend-symbol anchor"></i>가상 기준점</span><span><i class="legend-symbol focus"></i>이 매장</span><span><i class="legend-symbol other"></i>다른 후보</span><span class="legend-note">실제 도보 경로는 아닙니다.</span></div>
 <div class="mission-footer"><div class="selection-status" id="selectionStatus" aria-live="polite">${state.chosen===null?"카페를 하나 선택해 주세요.":"선택한 카페: "+esc(shops[state.chosen].name)}</div><button type="button" class="btn primary" id="next" ${state.chosen===null?"disabled":""}>${revealed?(state.round===n-1?"결과 보기":"다음 상황"):"AI 정보 보기"} <span aria-hidden="true">→</span></button></div>
 <div class="mission-note">${revealed?`<p class="meta">측정 기간: ${esc(r.from_week)} ~ ${esc(r.week)} · <a href="${esc(safeUrl(r.question_url??r.source_url))}" target="_blank" rel="noopener">출처: GenRank.com</a><br>${r.selectionPolicy===GroupCore.CONTRAST_POLICY?"추천 후보는 답변의 25% 이상에서 언급되고, 각 비교 후보보다 언급 비율이 20%p 이상 높으며 언급 횟수가 2배 이상입니다. 비교 후보는 답변의 1/6 이하에서 언급된 곳입니다. 이는 실험용 분류이며 공식 지수 순위와 다릅니다.":factors.ai.length?"AI 추천 후보는 세 후보 중 언급이 가장 많은 곳입니다. 비교 후보 역시 AI에 언급될 수 있으며 공식 지수 순위와 다릅니다.":"언급은 해당 매장이 답변에서 관측된 횟수이며 공식 지수 순위와 다릅니다."}</p>`:'<p class="meta">거리는 세 카페의 중심점을 기준으로 한 직선거리입니다. 영업 여부나 가격은 반영하지 않았어요.</p>'}${revealed?`<details class="source-details"><summary>매장 위치 정보 출처</summary><ul>${s.options.map(id=>`<li>${esc(shops[id].name)} · <a href="${esc(safeUrl(shops[id].addressUrl))}" target="_blank" rel="noopener">주소</a> · <a href="${esc(safeUrl(shops[id].coordinateUrl))}" target="_blank" rel="noopener">좌표</a></li>`).join("")}</ul></details>`:""}${reviewSources(r,s)}</div></section>`;
 $$(".choice").forEach(b=>b.onclick=()=>{state.chosen=Number(b.dataset.id);$$(".choice").forEach(x=>{let active=Number(x.dataset.id)===state.chosen;x.classList.toggle("selected",active);x.setAttribute("aria-pressed",active);$(".check",x).textContent=active?"✓":"○"});$("#selectionStatus").textContent="선택한 카페: "+shops[state.chosen].name;$("#next").disabled=false});$("#next").onclick=advance;
}
function advance(){let s=scenarios()[state.round];if(!s||state.chosen===null||!s.options.includes(state.chosen))return;if(state.phase===0){state.records[state.round]={before:state.chosen,after:null};state.phase=1;state.chosen=null;renderMission();window.scrollTo({top:0,behavior:"instant"})}else{state.records[state.round].after=state.chosen;if(state.round===countRounds()-1)setPage("result");else{state.round++;state.phase=0;state.chosen=null;renderMission();window.scrollTo({top:0,behavior:"instant"})}}}
function complete(){let rounds=scenarios();return state.recordEdition===edition()?.edition&&rounds.length>0&&state.records.length===rounds.length&&state.records.every((r,i)=>r&&rounds[i].options.includes(r.before)&&rounds[i].options.includes(r.after))}
function summarize(records){let changed=0,toward=0,away=0,equal=0;const shops=getShops();for(const r of records){if(r.before!==r.after){changed++;let d=shops[r.after].mentions-shops[r.before].mentions;if(d>0)toward++;else if(d<0)away++;else equal++}}return {changed,toward,away,equal,kept:records.length-changed}}
function selectionCounts(records,key){let counts=getShops().map(()=>0);records.forEach(r=>{if(Number.isInteger(r[key])&&counts[r[key]]!==undefined)counts[r[key]]++});return counts}
function personalBars(counts){let n=countRounds();return getShops().map((s,i)=>`<div class="bar-line"><span>${i+1}. ${esc(s.name)}</span><div class="bar-track"><i class="${counts[i]?"highlight":""}" style="width:${counts[i]/n*100}%"></i></div><strong>${counts[i]}표</strong></div>`).join("")}
// Summarize all decisions first; direction describes only the changed subset.
function resultMessage(sum,n){
 const {kept,changed,toward,away,equal}=sum;
 let headline=changed===0?` ${n}번 모두 처음 고른 카페를 유지했어요.`.trim():kept===0?`${n}번 모두 다른 카페로 바꿨어요.`:kept>=changed?`${n}번 중 ${kept}번은 처음 고른 카페를 유지했어요.`:`${n}번 중 ${changed}번은 다른 카페로 바꿨어요.`;
 let parts=[];if(toward)parts.push(`언급이 더 많은 곳으로 ${toward}번`);if(away)parts.push(`언급이 더 적은 곳으로 ${away}번`);if(equal)parts.push(`언급 횟수가 같은 곳으로 ${equal}번`);
 let detail=changed===0?"AI 정보를 확인한 뒤에도 선택한 카페는 달라지지 않았어요.":changed===1?(toward?"바꾼 1번의 선택은 언급이 더 많은 카페로 이동했어요.":away?"바꾼 1번의 선택은 언급이 더 적은 카페로 이동했어요.":"바꾼 1번의 선택은 언급 횟수가 같은 카페로 이동했어요."):`바꾼 ${changed}번의 선택: ${parts.join(" · ")}.`;
 if(kept>0&&changed>kept)detail+=` 나머지 ${kept}번은 처음 선택을 유지했어요.`;
 return {headline,detail};
}
function renderResult(){if(!complete()){setPage("home");return}let r=edition(),shops=getShops(),n=countRounds(),sum=summarize(state.records),counts=selectionCounts(state.records,state.cityAfter?"after":"before"),message=resultMessage(sum,n);
 main.innerHTML=`<section class="screen"><div class="section-head"><div><div class="eyebrow">선택 결과 · ${esc(r.name)} · ${esc(challengeLabel(r))}</div><h2>당신이 고른 골목의 변화</h2><p class="sub">실제 GenRank 응답을 보기 전후, ${n}번의 선택을 비교했어요.</p></div><button class="btn primary result-next" id="toLab">내 선택으로 도시 실험 →</button></div><div class="result-grid"><div class="panel result-hero"><div class="eyebrow">선택 변경 횟수</div><div class="result-num">${sum.changed}<small> / ${n}</small></div><h3>${esc(message.headline)}</h3><p class="result-direction">${esc(message.detail)}</p><div class="tiny-stat result-breakdown"><div><span>선택 유지</span><b>${sum.kept}회</b></div><div><span>언급이 많은 곳으로 변경</span><b>${sum.toward}회</b></div><div><span>언급이 적은 곳으로 변경</span><b>${sum.away}회</b></div><div><span>언급 횟수가 같은 곳으로 변경</span><b>${sum.equal}회</b></div></div><p class="meta result-caveat">AI 정보를 본 전후의 선택 변화입니다. AI 때문에 바뀌었다고 단정할 수는 없어요.</p></div>
 <div class="panel result-detail"><h3>어디에서 어디로?</h3>${state.records.map((v,i)=>`<div class="round-row"><div class="round-title"><span>${esc(scenarios()[i].label)}</span><span class="change-tag ${v.before===v.after?"kept":"changed"}">${v.before===v.after?"선택 유지":"선택 변경"}</span></div><div class="round-place"><span class="round-phase">첫 선택</span><b>${esc(shops[v.before].name)}</b><span>언급 ${mentionLabel(shops[v.before])}건</span></div><div class="round-arrow" aria-hidden="true">${v.before===v.after?"＝":"→"}</div><div class="round-place after"><span class="round-phase">최종 선택</span><b>${esc(shops[v.after].name)}</b><span>언급 ${mentionLabel(shops[v.after])}건</span></div><div class="round-actions"><a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(shops[v.after].name+" "+shops[v.after].address)}" target="_blank" rel="noopener">선택한 카페 지도 검색 ↗</a></div></div>`).join("")}<p class="result-note">출처: <a href="${esc(safeUrl(r.source_url))}" target="_blank" rel="noopener" style="color:var(--teal)">GenRank.com</a> · 실제 방문이 아닌 선택 실험의 결과입니다.</p></div></div>
 ${factorResultHTML(r,state.records)}<div class="panel city-card"><div class="city-canvas-wrap"><canvas id="personalCity" aria-label="실험 선택을 표현한 미니어처 도시"></canvas><div id="personalTag" class="city-overlay">● ${state.cityAfter?"AI 정보 공개 후":"AI 정보 공개 전"} · ${n}개의 선택</div></div><div class="city-controls"><div><div class="eyebrow">선택의 이동</div><h3>당신의 선택이 도시에 남긴 흔적</h3></div><div class="segmented" aria-label="선택 전후 보기"><button class="${state.cityAfter?"":"active"}" id="viewBefore" aria-pressed="${!state.cityAfter}">공개 전</button><button class="${state.cityAfter?"active":""}" id="viewAfter" aria-pressed="${state.cityAfter}">공개 후</button></div><div class="bar-list" id="personalBars">${personalBars(counts)}</div><p class="meta">점 하나는 이번 실험에서 고른 선택 1회입니다. 도시 모형은 실제 위치·방문객 수를 나타내지 않습니다.</p></div></div>
 <div class="group-result-cta public-result-cta"><div><h3>내 선택을 우리의 도시에 더하기</h3><p class="meta">동의한 개인 선택 기록을 모아 같은 골목의 변화를 확인해요.</p></div><button class="btn primary" id="openCityResult">우리의 도시 보기 →</button></div>${journalResultHTML(r)}<div class="group-result-cta"><div><h3>친구들과 우리의 골목 만들기</h3><p class="meta">실제 친구 선택을 모아 도시를 함께 바꿔보세요.</p></div><button class="btn primary" id="openGroupResult">${groupState.mode==="live"&&groupState.room?"그룹방 돌아가기":"그룹 실험방"} →</button></div><div class="after-actions"><button class="btn outline" id="newChoiceSet">새 조합 도전</button><button class="btn outline" id="toShare">친구 비교</button></div></section>`;
 let city=mountCity($("#personalCity"),shops,state.records.map(v=>v[state.cityAfter?"after":"before"]),{personal:true,animate:true});
 function switchView(after){if(state.cityAfter===after)return;state.cityAfter=after;$("#viewBefore").classList.toggle("active",!after);$("#viewAfter").classList.toggle("active",after);$("#viewBefore").setAttribute("aria-pressed",!after);$("#viewAfter").setAttribute("aria-pressed",after);$("#personalTag").textContent="● "+(after?"AI 정보 공개 후":"AI 정보 공개 전")+" · "+n+"개의 선택";$("#personalBars").innerHTML=personalBars(selectionCounts(state.records,after?"after":"before"));city.update(state.records.map(v=>v[after?"after":"before"]))}
 if($("#saveJournal"))$("#saveJournal").onclick=saveCurrentJournal;if($("#openJournalResult"))$("#openJournalResult").onclick=()=>journalOpen(r);$("#newChoiceSet").onclick=start;$("#viewBefore").onclick=()=>switchView(false);$("#viewAfter").onclick=()=>switchView(true);$("#openGroupResult").onclick=openGroup;$("#openCityResult").onclick=openCity;$("#toShare").onclick=()=>setPage("share");$("#toLab").onclick=()=>{state.removed=-1;state.labMode="personal";setPage("lab")};
}
// Paired random utility with stable per-agent/per-shop Gumbel draws.
// Reducing only one score can divert its own customers but cannot change the choices of others.
function simulate(region,options,records=[]){
 const shops=region.shops,n=120,rand=rnd(options.seed>>>0),mod=options.model,adoption=Math.max(0,Math.min(100,Number(options.adoption)||0)),trials=mod>=0&&region.models[mod]?region.models[mod].trials:region.trials;
 const signals=shops.map(s=>mod>=0&&region.models[mod]?s.modelMentions[mod]:s.mentions),before=[],after=[],reference=[];
 // Use the same random priorities and preferences for every rate; changing the rate adds/removes users deterministically.
 const agents=Array.from({length:n},(_,i)=>{const round=i%region.rounds.length,priority=rand(),base=shops.map(s=>{let u=Math.max(1e-10,Math.min(1-1e-10,rand()));return -Math.log(-Math.log(u))+((options.personal&&records[round]?.before===s.id) ? .7 : 0)});return {i,round,priority,base}});
 const using=Math.round(n*adoption/100),adopters=new Set([...agents].sort((a,b)=>a.priority-b.priority||a.i-b.i).slice(0,using).map(v=>v.i));
 for(const agent of agents){const {i,round,base}=agent,ids=options.scope==="scenario"?region.rounds[round].options:shops.map(s=>s.id),adopt=adopters.has(i);
 const pick=(rm,use)=>ids.reduce((best,j)=>{let score=base[j]+(use?2.4*(j===rm?0:signals[j]/trials):0);return best===null||score>best.score||(score===best.score&&j<best.id)?{id:j,score}:best},null).id;
 before.push(pick(-1,false));reference.push(pick(-1,adopt));after.push(pick(options.removed,adopt));
 }
 const count=arr=>{let out=shops.map(()=>0);arr.forEach(j=>out[j]++);return out};let a=count(before),b=count(after),ref=count(reference);const hhi=x=>x.reduce((sum,v)=>sum+(v/n)**2,0);
 const flows=shops.map(()=>shops.map(()=>0));reference.forEach((j,i)=>{if(j!==after[i])flows[j][after[i]]++});
 return{n,before,after,reference,a,b,ref,using,changed:before.filter((id,i)=>id!==after[i]).length,interventionMoves:reference.filter((id,i)=>id!==after[i]).length,topBefore:Math.max(...a),topAfter:Math.max(...b),hhiBefore:hhi(a),hhiAfter:hhi(b),flows,signals,trials}
}
// Conditional projection of observed decisions, not an estimated causal effect.
// 120 people split equally across 1–3 scenarios; followers are nested and balanced.
function projectPersonal(region,records,rate,seed=20261227){
 const n=120,rounds=region.rounds,shops=region.shops,k=rounds.length;
 if(!k||k>3||!Array.isArray(records)||records.length!==k||!rounds.every((s,i)=>records[i]&&s.options.includes(records[i].before)&&s.options.includes(records[i].after)))throw Error("완료된 선택 기록이 필요합니다.");
 const percent=Math.max(0,Math.min(100,Number(rate)||0)),followers=Math.round(n*percent/100),rand=rnd(seed>>>0);
 const agents=Array.from({length:n},(_,i)=>{const round=i%k,ids=rounds[round].options;return {i,round,priority:rand(),organic:ids[Math.floor(rand()*ids.length)]}});
 const groups=rounds.map((_,j)=>agents.filter(a=>a.round===j).sort((a,b)=>a.priority-b.priority||a.i-b.i));
 const order=[];for(let row=0;row<n/k;row++)for(let j=0;j<k;j++)order.push(groups[j][row].i);
 const cohort=new Set(order.slice(0,followers)),before=[],after=[],a=shops.map(()=>0),b=shops.map(()=>0),flows=shops.map(()=>shops.map(()=>0));
 const byRound=rounds.map((_,i)=>({round:i,before:records[i].before,after:records[i].after,followers:0,changed:0}));
 let toward=0,away=0,equal=0,changed=0;
 for(const agent of agents){
  const {i,round,organic}=agent,on=cohort.has(i),rec=records[round],from=on?rec.before:organic,to=on?rec.after:organic;
  before.push(from);after.push(to);a[from]++;b[to]++;
  if(on)byRound[round].followers++;
  if(from!==to){changed++;byRound[round].changed++;flows[from][to]++;const d=shops[to].mentions-shops[from].mentions;if(d>0)toward++;else if(d<0)away++;else equal++;}
 }
 const outside=shops.reduce((m,s,i)=>s.group==="comparison"?{before:m.before+a[i],after:m.after+b[i]}:m,{before:0,after:0});
 return{n,followers,percent,before,after,a,b,flows,byRound,toward,away,equal,changed,kept:n-changed,outside,cohort:[...cohort]};
}
function labModes(active,has){
 return `<div class="lab-mode segmented" role="group" aria-label="도시 실험 방식"><button id="modePersonal" class="${active==="personal"?"active":""}" aria-pressed="${active==="personal"}" type="button"><b>내 선택의 파동</b><small>${has?"내 선택 전후의 변화 재현":"선택 실험부터 시작"}</small></button><button id="modeSandbox" class="${active==="sandbox"?"active":""}" aria-pressed="${active==="sandbox"}" type="button"><b>AI 추천 시뮬레이터</b><small>AI 이용률과 추천 노출 조절</small></button></div>`;
}
function wireLabModes(){
 $("#modePersonal").onclick=()=>{if(!complete()){start();return}if(state.labMode!=="personal"){state.labMode="personal";render()}};
 $("#modeSandbox").onclick=()=>{if(state.labMode!=="sandbox"){state.labMode="sandbox";render()}};
}
function renderLab(){if(state.labMode==="personal"&&complete())renderPersonalLab();else{state.labMode="sandbox";renderSandbox()}}
function renderPersonalLab(){
 const r=edition(),shops=getShops(),n=countRounds(),sum=summarize(state.records);
 main.innerHTML=`<section class="screen"><div class="section-head"><div><div class="eyebrow">도시 실험 · ${esc(r.name)}</div><h2>나와 같은 선택을 하는 사람이 늘어난다면?</h2><p class="sub">방금 기록한 선택을 가상의 소비자 120명에게 적용해, 골목의 변화를 살펴보세요.</p></div><div class="button-row"><button class="btn outline" id="backResults">내 결과</button><button class="btn outline" id="toShareLab">친구 비교</button></div></div>
 ${labModes("personal",true)}
 <div class="projection-deck"><div class="projection-control"><div class="field"><div class="label-row"><label for="personalRate">내 선택을 따르는 가상 인원 비율</label><b id="personalRateValue">${state.projectionRate}%</b></div><input id="personalRate" type="range" min="0" max="100" step="5" value="${state.projectionRate}"><div class="range-meta"><span>0% · 아무도 따르지 않음</span><span>100% · 모두 따름</span></div></div><p class="meta" id="projectionCohort"></p><p class="projection-limit">가상 복제 실험 · 실제 방문객 예측이 아닙니다.</p><div class="projection-presets"><button id="personalZero" type="button" class="small-btn">0%</button><button id="personalHalf" type="button" class="small-btn">50%</button><button id="personalAll" type="button" class="small-btn">100%</button></div></div>
 <div class="projection-outcome"><div class="eyebrow">내 선택 ${sum.changed}/${n}회 변경</div><div id="projectionOutcome" aria-live="polite"></div><p id="projectionExplanation"></p></div></div>
 <div class="lab-layout projection-layout"><aside class="panel lab-controls projection-side"><div><h3>나의 실제 선택 기록</h3><p class="meta">직접 고른 결과 · ${n}가지 상황<br>표시된 인원은 내 선택을 따르는 가상 인원입니다.</p></div><div id="personalFlows"></div><div class="notice"><b>출처: <a href="${esc(safeUrl(r.source_url))}" target="_blank" rel="noopener" style="color:var(--teal)">GenRank.com</a></b><br>${esc(r.from_week)} ~ ${esc(r.week)} · ${r.trials}개 응답<br>언급 횟수는 매장 관측 빈도입니다. 공식 순위와 다릅니다.</div></aside>
 <div class="lab-vis"><div class="panel"><div class="segmented sim-mobile-toggle" aria-label="모바일 도시 비교"><button id="mobileBase" aria-pressed="false">정보 공개 전</button><button id="mobileAfter" class="active" aria-pressed="true">정보 공개 후</button></div><div class="lab-animation-toolbar"><p class="meta" id="labAnimationNote">주황색 점은 목적지가 바뀐 가상 소비자입니다.</p><button class="small-btn" id="replayLab" type="button">이동 다시 보기</button></div>
 <div class="sim-canvases"><div class="sim-city off-mobile" id="baseCityWrap"><h3>AI 정보 공개 전</h3><canvas id="cityBase" aria-label="정보 공개 전 가상 소비자 분포"></canvas><p class="vis-caption">동일한 가상 인원 120명</p><p id="baseCanvasError" class="meta canvas-error hidden">도시 그림을 표시할 수 없어요. 수치 비교는 이용할 수 있습니다.</p></div><div class="sim-city" id="afterCityWrap"><h3>AI 정보 공개 후</h3><canvas id="cityAfter" aria-label="정보 공개 후 가상 소비자 분포"></canvas><p class="vis-caption" id="simAfterCaption"></p><p id="afterCanvasError" class="meta canvas-error hidden">도시 그림을 표시할 수 없어요. 수치 비교는 이용할 수 있습니다.</p></div></div><div class="legend" style="margin-top:12px"><span><i class="dot"></i>가상 소비자</span><span><i class="dot coral"></i>목적지 변경</span></div></div>
 <div class="metrics" id="metrics"></div>
 <div class="panel"><h3>어떤 카페에서 어디로 바꿨을까?</h3><div id="projectionPaths" class="projection-paths"></div></div>
 <div class="panel"><h3>매장별 선택 인원</h3><div id="compareRows"></div></div>${actualLocationMap(shops)}
 <details class="panel"><summary style="font-size:13px;font-weight:800;cursor:pointer">계산 방식과 한계</summary><p class="meta" style="margin-top:10px">120명을 각 선택 상황에 같은 수로 배정합니다. 설정한 비율만큼 한 상황에서 실제로 기록한 첫 선택과 최종 선택을 그대로 복제합니다. 나머지는 같은 상황의 후보 3곳 중 하나를 고정 난수로 선택하고 두 시점에 유지합니다. 상황별 복제 인원 차이는 최대 1명입니다. 비율을 움직여도 동일한 표본을 사용합니다. 이 실험은 한 사람의 관측된 선택을 가상 인원에 적용한 조건부 예시이며 실제 방문 예측, 대표 표본, 인과 효과 추정이 아닙니다. 도시 그림은 실제 지도가 아닙니다.</p></details>
 <button class="btn primary" id="nextSandbox" type="button">추천 시뮬레이터 열기 →</button></div></div></section>`;
 wireLabModes();
 $("#backResults").onclick=()=>setPage("result");$("#toShareLab").onclick=()=>setPage("share");$("#nextSandbox").onclick=()=>{state.labMode="sandbox";render()};
 const sim=()=>projectPersonal(r,state.records,state.projectionRate);
 const canvasError=id=>()=>{$(id)?.classList.remove("hidden")};
 function showMobileCity(after){$("#baseCityWrap").classList.toggle("off-mobile",after);$("#afterCityWrap").classList.toggle("off-mobile",!after);$("#mobileBase").classList.toggle("active",!after);$("#mobileAfter").classList.toggle("active",after);$("#mobileBase").setAttribute("aria-pressed",!after);$("#mobileAfter").setAttribute("aria-pressed",after);cities?.base?.refresh();cities?.after?.refresh()}
 $("#mobileBase").onclick=()=>showMobileCity(false);$("#mobileAfter").onclick=()=>showMobileCity(true);
 const result=sim();updatePersonalLab(shops,result,false);
 cities={base:mountCity($("#cityBase"),shops,result.before,{animate:true,small:true,onError:canvasError("#baseCanvasError")}),after:mountCity($("#cityAfter"),shops,result.after,{animate:true,small:true,from:result.before,changed:result.before.map((v,i)=>v!==result.after[i]),onError:canvasError("#afterCanvasError")})};
 $("#replayLab").onclick=()=>{showMobileCity(true);const v=state.lastProjection;if(v){cities.after.setChanged(v.before.map((id,i)=>id!==v.after[i]));cities.after.replayFrom(v.before,v.after)}};
 function setRate(value){state.projectionRate=Math.max(0,Math.min(100,Number(value)||0));$("#personalRate").value=String(state.projectionRate);$("#personalRateValue").textContent=state.projectionRate+"%";if(labAnimation)cancelAnimationFrame(labAnimation);labAnimation=requestAnimationFrame(()=>{labAnimation=0;updatePersonalLab(shops,sim(),true)})}
 $("#personalRate").oninput=e=>setRate(e.target.value);$("#personalZero").onclick=()=>setRate(0);$("#personalHalf").onclick=()=>setRate(50);$("#personalAll").onclick=()=>setRate(100);
}
function updatePersonalLab(shops,r,animate){
 state.lastProjection=r;
 $("#projectionCohort").textContent=`${r.followers}명은 내 선택을 따름 · ${r.n-r.followers}명은 각자의 첫 선택 유지`;
 $("#projectionOutcome").innerHTML=`<strong>${r.changed}<small> / ${r.n}명</small></strong><span>${r.changed?"다른 카페로 변경":"선택 변화 없음"}</span>`;
 $("#projectionExplanation").textContent=r.changed?`내 선택을 따라 ${r.changed}명이 다른 카페를 선택합니다.`:r.followers===0?"내 선택을 따르는 인원이 없어 전후 선택이 같습니다.":"현재 조건에서는 달라진 목적지가 없습니다.";
 $("#simAfterCaption").textContent=`선택 변경 ${r.changed}명 · 유지 ${r.kept}명`;
 $("#personalFlows").innerHTML=r.byRound.map(v=>{
   const from=shops[v.before],to=shops[v.after];return `<div class="projection-record"><div class="projection-record-top"><b>${esc(scenarios()[v.round].label)}</b><span>${v.before!==v.after?`변경 · ${v.changed}명`:`유지 · ${v.followers}명`}</span></div><div class="projection-places"><span><b>${esc(from.name)}</b><small>언급 ${from.mentions}/${edition().trials}건</small></span><i aria-hidden="true">${v.before===v.after?"＝":"→"}</i><span><b>${esc(to.name)}</b><small>언급 ${to.mentions}/${edition().trials}건</small></span></div></div>`;
 }).join("");
 $("#metrics").innerHTML=`<div class="metric"><div class="meta">더 많이 언급된 곳으로</div><b>${r.toward}<small>명</small></b><small>선택을 변경한 인원 중</small></div><div class="metric"><div class="meta">더 적게 언급된 곳으로</div><b>${r.away}<small>명</small></b><small>동일 언급 횟수로 ${r.equal}명</small></div><div class="metric"><div class="meta">상위 10위 밖 후보 선택</div><b>${r.outside.before} → ${r.outside.after}</b><small>${deltaLabel(r.outside.after-r.outside.before,"명")}</small></div>`;
 const paths=r.flows.flatMap((row,i)=>row.map((n,j)=>({n,i,j}))).filter(v=>v.n>0).sort((a,b)=>b.n-a.n||a.i-b.i||a.j-b.j);
 $("#projectionPaths").innerHTML=paths.length?paths.map(v=>`<div class="projection-path"><span><b>${esc(shops[v.i].name)}</b><small>공개 전 · 언급 ${shops[v.i].mentions}건</small></span><div class="projection-track"><strong>${v.n}명</strong><div class="projection-arrow" style="--flow:${Math.max(3,Math.min(13,v.n/3))}px"></div></div><span><b>${esc(shops[v.j].name)}</b><small>공개 후 · 언급 ${shops[v.j].mentions}건</small></span></div>`).join(""):`<p class="projection-empty">이 조건에서는 다른 카페로 이동하는 가상 소비자가 없습니다.</p>`;
 $("#compareRows").innerHTML=pairedCountChart(shops,r.a,r.b,{unit:"명",extra:s=>s.group==="comparison"?"상위 밖":""});
 if(animate&&cities){cities.base.update(r.before);cities.after.setChanged(r.before.map((v,i)=>v!==r.after[i]));cities.after.replayFrom(r.before,r.after)}
}

function deltaLabel(d,suffix=""){return(d>0?"+":"")+d+suffix}
function renderSandbox(){const r=edition(),shops=getShops(),has=complete();
 main.innerHTML=`<section class="screen"><div class="section-head"><div><div class="eyebrow">도시 실험 · ${esc(r.name)}</div><h2>추천 한 줄이 도시를 움직인다면?</h2><p class="sub">같은 가상 소비자 120명을 대상으로 AI 추천의 유무와 노출 변화를 비교합니다.</p></div><div class="button-row">${has?`<button class="btn outline" id="backResults">내 결과</button><button class="btn outline" id="toShareLab">친구 비교</button>`:'<button class="btn outline" id="startFromLab">선택 실험 시작</button>'}</div></div>
 ${labModes("sandbox",has)}<div class="lab-layout"><aside class="panel lab-controls"><div><h3>도시의 규칙</h3><p class="meta">실제 AI 언급 횟수를 입력으로 사용하는 가상 실험</p></div><div class="field"><div class="label-row"><label for="adoption">AI 추천 이용률</label><b id="adoptionValue">${state.adoption}%</b></div><input type="range" id="adoption" min="0" max="100" step="5" value="${state.adoption}"><div class="range-meta"><span>0%</span><span>100%</span></div></div>
 <div class="field"><label for="model">추천 정보 출처</label><select id="model"><option value="-1" ${state.model===-1?"selected":""}>전체 관측 응답 · ${r.trials}건</option>${r.models.map((m,i)=>`<option value="${i}" ${state.model===i?"selected":""}>${esc(m.name)} · ${m.trials}건</option>`).join("")}</select></div>
 <div class="field"><label for="scope">가상 선택 범위</label><select id="scope"><option value="city" ${state.scope==="city"?"selected":""}>이번 실험 후보 모두 (${shops.length}곳)</option><option value="scenario" ${state.scope==="scenario"?"selected":""}>각 상황별 3곳</option></select></div>
 <div class="field"><label for="removed">추천 노출 끄기</label><select id="removed"><option value="-1">개입 없음</option>${[...shops].sort((a,b)=>b.mentions-a.mentions||a.id-b.id).map(s=>`<option value="${s.id}" ${s.id===state.removed?"selected":""}>${esc(s.name)}</option>`).join("")}</select><p class="meta">해당 매장을 없애지 않고, 가상의 실험에서 추천 신호만 0으로 설정합니다.</p></div>
 ${has?`<div class="field"><label class="checkbox-row"><input type="checkbox" id="personal" ${state.personal?"checked":""}><span>내 첫 선택을 선호하는 가상 소비자 설정<br><span class="meta">특정 후보에 임의 가중치를 더하는 가정입니다. 실제 표본 데이터와는 구분됩니다.</span></span></label></div>`:""}
 <div class="button-row"><button class="small-btn" id="resetLab">초기화</button><button class="small-btn" id="rerun">새 가상 표본</button></div>
 <div class="notice"><b>GenRank 측정 데이터</b><br>${esc(r.name)} · ${esc(r.from_week)} ~ ${esc(r.week)}<br>${r.models.length}개 AI · ${r.trials}개 관측 응답<br>${shops.length}곳 중 상위 10위 밖 비교 후보 ${r.selectionComparison}곳<br><a href="${esc(safeUrl(r.source_url))}" target="_blank" rel="noopener" style="color:var(--teal)">출처: GenRank.com</a><br>도시 모형의 위치는 실제 지도와 다릅니다. 저장된 응답 데이터를 사용합니다.</div></aside>
 <div class="lab-vis"><div class="panel"><div class="segmented sim-mobile-toggle" aria-label="모바일 도시 비교"><button id="mobileBase" aria-pressed="false">추천 없음</button><button id="mobileAfter" class="active" aria-pressed="true">추천 적용</button></div><div class="lab-animation-toolbar"><p class="meta" id="labAnimationNote">추천 없는 상태에서 적용 후의 목적지로 이동합니다.</p><button class="small-btn" id="replayLab" type="button">이동 다시 보기</button></div><div class="sim-canvases"><div class="sim-city off-mobile" id="baseCityWrap"><h3>추천 없는 도시</h3><canvas id="cityBase" aria-label="추천 정보 없는 가상 소비자 분포"></canvas><p class="vis-caption">추천 신호 제외 · 120명</p><p id="baseCanvasError" class="meta canvas-error hidden">이 환경에서는 도시 그림을 표시할 수 없어요. 아래 수치 비교는 계속 이용할 수 있습니다.</p></div><div class="sim-city" id="afterCityWrap"><h3>추천이 있는 도시</h3><canvas id="cityAfter" aria-label="추천 정보 있는 가상 소비자 분포"></canvas><p class="vis-caption" id="simAfterCaption"></p><p id="afterCanvasError" class="meta canvas-error hidden">이 환경에서는 도시 그림을 표시할 수 없어요. 아래 수치 비교는 계속 이용할 수 있습니다.</p></div></div><div class="legend" style="margin-top:12px"><span><i class="dot"></i>가상 소비자</span><span><i class="dot coral"></i>선택 목적지가 달라진 가상 소비자</span></div></div>
 <div class="metrics" id="metrics"></div><div class="panel hidden" id="intervention"></div>
 <div class="panel"><h3>선택은 어디로 이동했을까?</h3><div id="compareRows"></div></div>${actualLocationMap(shops)}
 <details class="panel"><summary style="font-size:13px;font-weight:800;cursor:pointer">계산 방식과 한계</summary><p class="meta" style="margin-top:10px">각 가상 소비자의 후보별 선호(고정된 Gumbel 난수)와 AI 이용 우선순위를 고정합니다. 설정한 이용률에 맞춰 120명 중 해당 인원을 선택하고, 이용자에 한해 2.4 × 언급 횟수 ÷ 해당 응답 수를 후보 효용에 더합니다. 가장 큰 효용의 후보를 선택합니다. 내 첫 선택 반영은 해당 상황의 첫 후보 효용에 0.7을 더하는 임의 가정입니다. 한 매장의 추천 신호만 줄이면 기존에 그 매장을 고른 소비자만 선택을 변경할 수 있습니다. 실제 방문객·혼잡·매출의 예측은 아닙니다. 위치가 검증되지 않았거나 언급 수가 확인되지 않은 매장은 선택 실험에서 제외됩니다.</p></details></div></div></section>`;
 function showMobileCity(after){$("#baseCityWrap").classList.toggle("off-mobile",after);$("#afterCityWrap").classList.toggle("off-mobile",!after);$("#mobileBase").classList.toggle("active",!after);$("#mobileAfter").classList.toggle("active",after);$("#mobileBase").setAttribute("aria-pressed",!after);$("#mobileAfter").setAttribute("aria-pressed",after);cities?.base?.refresh();cities?.after?.refresh()}
 wireLabModes();$("#mobileBase").onclick=()=>showMobileCity(false);$("#mobileAfter").onclick=()=>showMobileCity(true);$("#backResults")?.addEventListener("click",()=>setPage("result"));$("#toShareLab")?.addEventListener("click",()=>setPage("share"));$("#startFromLab")?.addEventListener("click",start);
 const run=()=>simulate(r,state,has?state.records:[]);
 let result=run();updateLab(shops,result,false);
 const canvasError=id=>()=>{$(id)?.classList.remove("hidden")};
 cities={base:mountCity($("#cityBase"),shops,result.before,{animate:true,small:true,onError:canvasError("#baseCanvasError")}),after:mountCity($("#cityAfter"),shops,result.after,{animate:true,small:true,from:result.before,changed:result.before.map((v,i)=>v!==result.after[i]),onError:canvasError("#afterCanvasError")})};
 $("#replayLab").onclick=()=>{showMobileCity(true);let v=state.lastLab;if(v){cities.after.setChanged(v.before.map((id,i)=>id!==v.after[i]));cities.after.replayFrom(v.before,v.after);$("#labAnimationNote").textContent="추천 없는 도시의 선택에서 추천 적용 후의 선택으로 이동합니다."}};
 function queue(){if(labAnimation)cancelAnimationFrame(labAnimation);labAnimation=requestAnimationFrame(()=>{labAnimation=0;updateLab(shops,run(),true)})}
 $("#adoption").oninput=e=>{state.adoption=Number(e.target.value);$("#adoptionValue").textContent=state.adoption+"%";queue()};
 $("#removed").onchange=e=>{state.removed=Number(e.target.value);queue()};$("#model").onchange=e=>{state.model=Number(e.target.value);queue()};$("#scope").onchange=e=>{state.scope=e.target.value;queue()};$("#personal")?.addEventListener("change",e=>{state.personal=e.target.checked;queue()});
 $("#resetLab").onclick=()=>{Object.assign(state,{adoption:60,removed:-1,personal:false,scope:"city",model:-1,seed:20261227});render()};$("#rerun").onclick=()=>{state.seed=(state.seed+101)>>>0;queue();toast("새로운 가상 표본을 생성했어요.")};
}
function updateLab(shops,r,animate){state.lastLab=r;
 let topDelta=r.topAfter-r.topBefore,hd=(r.hhiAfter-r.hhiBefore)*100;
 $("#metrics").innerHTML=`<div class="metric"><div class="meta">목적지가 바뀐 가상 인원</div><b>${r.changed}<small> / ${r.n}명</small></b><small>나머지 ${r.n-r.changed}명은 목적지 유지</small></div><div class="metric"><div class="meta">가장 많이 선택된 매장의 인원</div><b>${r.topBefore} → ${r.topAfter}</b><small>${deltaLabel(topDelta,"명")}</small></div><div class="metric"><div class="meta">선택 집중도 (HHI × 100)</div><b>${deltaLabel(Number(hd.toFixed(1)))}</b><small>${(r.hhiBefore*100).toFixed(1)} → ${(r.hhiAfter*100).toFixed(1)} · 높을수록 편중</small></div>`;
 $("#compareRows").innerHTML=pairedCountChart(shops,r.a,r.b,{beforeLabel:"추천 없음",afterLabel:"추천 적용",unit:"명",extra:(s,i)=>"AI 언급 "+r.signals[i]+"/"+r.trials+(s.group==="comparison"?" · 상위 밖":"")});
 $("#simAfterCaption").textContent=`AI 정보 이용 ${r.using}/${r.n}명 · ${state.removed>=0?"선택한 매장 노출 제외":"노출 개입 없음"}`;
 let box=$("#intervention");box.classList.toggle("hidden",state.removed<0);if(state.removed>=0){let id=state.removed,moves=r.flows[id].map((n,j)=>({n,j})).filter(d=>d.n>0).sort((a,b)=>b.n-a.n);box.innerHTML=`<h3>추천 노출을 끄면 어디로 이동할까?</h3><p class="sub" style="margin-top:8px">추천 노출을 유지한 경우와 비교해 ${r.interventionMoves}명이 다른 목적지를 선택했습니다.</p><div class="flow-card">${moves.length?moves.map(m=>`<div class="flow-row"><div class="left">${esc(shops[id].name)}</div><div class="flow-transfer"><b>${m.n}명</b><span class="flow-arrow" aria-hidden="true"></span></div><div class="right">${esc(shops[m.j].name)}</div></div>`).join(""):'<p class="meta">이 조건의 가상 소비자 중 해당 매장에서 다른 매장으로 이동한 인원이 없습니다.</p>'}</div><p class="meta" style="margin-top:10px">기본 추천 상태와의 쌍별 비교입니다. 실제 유동 인구가 아닙니다.</p>`}
 if(animate&&cities){cities.base.update(r.before);cities.after.setChanged(r.before.map((v,i)=>v!==r.after[i]));cities.after.replayFrom(r.before,r.after)}
}
function confirmFriendChallenge(r,v){
 showDialog("친구와 같은 조합을 시작할까요?","현재 화면의 선택은 새 실험으로 교체됩니다. 친구의 결과는 완료 후에만 비교할 수 있어요.",[{label:"취소",action:closeDialog},{label:"같은 조합 시작",primary:true,action:()=>{closeDialog();beginExactChallenge(r,v)}}])
}
function showFriendChallengeDialog(){
 showDialog("친구와 같은 조합으로 시작",`<label for="friendStartCode">친구의 RR2 비교 코드</label><input id="friendStartCode" class="share-code" style="min-height:44px;margin-top:8px" type="text" maxlength="80" placeholder="RR2-…"><p id="friendStartError" class="meta" role="status"></p>`,[{label:"취소",action:closeDialog},{label:"실험 시작",primary:true,action:()=>{const v=$("#friendStartCode")?.value??"",r=challengeForCode(v);if(!r){$("#friendStartError").textContent="현재 제공 중인 조합의 올바른 코드를 입력해 주세요.";return}closeDialog();beginExactChallenge(r,v)}}])
}
function encode(records){return complete()?GroupCore.encode(edition(),records):""}
function decode(value){return GroupCore.decode(edition(),value)}
async function copyText(text,fallback){try{if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(text);toast("비교 코드를 복사했어요.");return}throw Error("clipboard")}catch{try{fallback.focus();fallback.select();if(document.execCommand("copy")){toast("비교 코드를 복사했어요.");return}}catch{}toast("자동 복사가 제한되어 있어요. 선택된 코드를 직접 복사해 주세요.")}}
function renderShare(){if(!complete()){setPage("home");return}let r=edition(),n=countRounds(),shops=getShops(),own=summarize(state.records),friend=state.friend?summarize(state.friend):null;main.innerHTML=`<section class="screen"><div class="section-head"><div><div class="eyebrow">친구 비교 · ${esc(r.name)} · ${esc(challengeLabel(r))}</div><h2>같은 골목, 다른 선택</h2><p class="sub">친구와 동일한 상황을 체험하고 결과를 나란히 비교하세요.</p></div><button class="btn outline" id="backFromShare">내 결과</button></div><div class="share-layout"><div class="panel"><h3>내 비교 코드</h3><p class="sub">친구에게 <a href="${esc(shareHomeUrl())}" target="_blank" rel="noopener">RankRipple 주소</a>와 아래 코드를 보내세요. 첫 화면의 ‘친구 코드로 시작’에서 같은 매장 조합을 체험할 수 있어요.</p><textarea id="myCode" readonly class="share-code" aria-label="내 비교 코드">${encode(state.records)}</textarea><button class="btn primary" id="copyCode">코드 복사하기</button><p class="meta">선택만 담긴 코드입니다. 서버로 전송하지 않습니다.</p></div><div class="panel"><h3>친구의 코드 입력</h3><p class="sub">친구가 체험하고 받은 RR2 코드를 입력하세요.</p><input id="friendCode" type="text" class="share-code" style="min-height:48px" placeholder="RR2-…" maxlength="80" value="${esc(state.shareValue)}" aria-label="친구 비교 코드"><button id="compareFriend" class="btn primary">결과 비교</button><p id="codeError" role="status" style="font-size:12px;color:#aa4b36">${esc(state.friendError)}</p>${state.friendError&&challengeForCode(state.shareValue)&&challengeForCode(state.shareValue).edition!==r.edition?'<button class="btn outline" id="matchFriendChallenge">친구 조합 시작</button>':""}</div></div>${friend?`<div class="panel" style="margin-top:16px"><h3>두 사람의 선택 변화</h3><div class="compare-persons" style="margin:16px 0"><div class="person-card"><span>나 · 선택 변경</span><b>${own.changed}/${n}</b></div><div class="person-card"><span>친구 · 선택 변경</span><b>${friend.changed}/${n}</b></div></div><div class="friend-summary"><span>첫 선택이 같았던 상황</span><b>${state.records.filter((v,i)=>v.before===state.friend[i].before).length}/${n}</b></div><div class="friend-summary"><span>최종 선택이 같았던 상황</span><b>${state.records.filter((v,i)=>v.after===state.friend[i].after).length}/${n}</b></div>${scenarios().map((s,i)=>`<div class="friend-summary"><span>${esc(s.label)}</span><span><b style="font-size:13px">${esc(shops[state.records[i].after].name)}</b> · ${esc(shops[state.friend[i].after].name)}</span></div>`).join("")}</div>`:""}<div class="after-actions"><button class="btn outline" id="openGroupShare">우리의 골목 열기</button><button class="btn primary" id="again">다른 조합으로 실험 →</button></div></section>`;
 $("#backFromShare").onclick=()=>setPage("result");$("#copyCode").onclick=()=>copyText(encode(state.records),$("#myCode"));$("#friendCode").oninput=e=>{state.shareValue=e.target.value;$("#codeError").textContent="";state.friendError=""};
 function compare(){let v=$("#friendCode").value.trim();state.shareValue=v;let decoded=decode(v);if(!decoded){state.friend=null;state.friendError=challengeForCode(v)?"다른 매장 조합의 코드예요. 같은 조합으로 체험해야 비교할 수 있어요.":"코드가 올바르지 않거나 지역·데이터 회차가 다릅니다.";renderShare();return}state.friend=decoded;state.friendError="";renderShare()}
 if($("#matchFriendChallenge"))$("#matchFriendChallenge").onclick=()=>{const v=state.shareValue,r=challengeForCode(v);if(r)confirmFriendChallenge(r,v)};$("#compareFriend").onclick=compare;$("#friendCode").onkeydown=e=>{if(e.key==="Enter")compare()};$("#again").onclick=start;$("#openGroupShare").onclick=openGroup;
}
// Canvas-based 2.5D diorama. Positions are schematic, not geographic coordinates.
function countsToTargets(counts){return counts.flatMap((n,id)=>Array(n).fill(id))}
function colorShade(hex,amount){let n=parseInt(hex.slice(1),16),clamp=x=>Math.max(0,Math.min(255,x));return "rgb("+[clamp((n>>16)+amount),clamp(((n>>8)&255)+amount),clamp((n&255)+amount)].join(",")+")"}
function mountCity(canvas,shops,initial,opts={}){
 let ctx=null;try{ctx=canvas?.getContext("2d")}catch(e){}
 const noop=()=>{};
 if(!ctx){opts.onError?.();return{update:noop,setChanged:noop,replayFrom:noop,refresh:noop,stop:noop}}
 let targets=[...initial],previous=opts.from?[...opts.from]:null,changed=opts.changed??[],w=0,h=0,dpr=1,frame=0,stopped=false,lastTime=performance.now(),progress=0,failed=false;
 let layout=opts.layout??(shops.length>6?{maxX:12,maxY:12}:{maxX:10,maxY:8}),mx=layout.maxX,my=layout.maxY;
 const reduce=!motion(),duration=opts.hero?1700:1050;
 function fail(error){failed=true;if(frame)cancelAnimationFrame(frame);frame=0;console.warn("RankRipple 도시 그림을 표시할 수 없습니다.",error);opts.onError?.()}
 function schedule(){if(!reduce&&!stopped&&!failed&&!frame&&w>0&&h>0&&(progress<1||opts.hero))frame=requestAnimationFrame(loop)}
 function replayFrom(from,target){if(stopped||failed)return;previous=[...from];targets=[...target];lastTime=performance.now();progress=reduce?1:0;drawNow();schedule()}
 function start(target){if(target.length===targets.length&&target.every((id,i)=>id===targets[i]))return;replayFrom(targets,target)}
 function counts(arr){let result=shops.map(()=>0);arr.forEach(x=>{if(result[x]!==undefined)result[x]++});return result}
 function size(){
   if(stopped||failed)return;
   const rect=canvas.getBoundingClientRect(),nw=Math.round(rect.width),nh=Math.round(rect.height);
   // display:none / collapsed layout returns 0×0. Never compute a negative map scale.
   const minW=opts.hero?34:18,minH=opts.hero?106:26;
   if(!Number.isFinite(nw)||!Number.isFinite(nh)||nw<=minW||nh<=minH){w=h=0;if(frame)cancelAnimationFrame(frame);frame=0;return}
   let nextDpr=Math.max(1,Math.min(window.devicePixelRatio||1,2));
   if(nw!==w||nh!==h||nextDpr!==dpr||canvas.width!==Math.round(nw*nextDpr)||canvas.height!==Math.round(nh*nextDpr)){w=nw;h=nh;dpr=nextDpr;canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);try{ctx.setTransform(dpr,0,0,dpr,0,0)}catch(e){fail(e);return}}
   drawNow();schedule();
 }
 const observer=typeof ResizeObserver==="function"?new ResizeObserver(size):null;
 if(observer)observer.observe(canvas);else window.addEventListener?.("resize",size);
 function drawNow(now=performance.now()){if(stopped||failed||!w||!h)return;const elapsed=Math.max(0,now-lastTime);progress=reduce?1:Math.min(1,elapsed/duration);try{draw(progress,now)}catch(e){fail(e)}}
 function loop(ts){frame=0;drawNow(ts);schedule()}
 function draw(p,ts){ctx.clearRect(0,0,w,h);ctx.fillStyle="#e5ebdf";ctx.fillRect(0,0,w,h);
 const marginX=opts.hero?16:8,marginY=opts.hero?52:12,scale=Math.min((w-marginX*2)/(mx+my+1),(h-marginY*2)/((mx+my)*.49+3.1));if(!Number.isFinite(scale)||scale<=0)return;
 const ox=w/2-(mx-my)*scale/2,oy=(h-((mx+my)*.49)*scale)/2+scale*.7+(opts.hero?18:0);
 const P=(x,y,z=0)=>[ox+(x-y)*scale,oy+(x+y)*scale*.49-z*scale];
 const poly=(pts,fill,stroke=null,lw=1)=>{ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=lw;ctx.stroke()}};
 const ground=(x,y,ww,dd,fill,stroke=null)=>poly([P(x,y),P(x+ww,y),P(x+ww,y+dd),P(x,y+dd)],fill,stroke);
 function cuboid(x,y,ww,dd,z,base,roof){let A=P(x,y,z),B=P(x+ww,y,z),C=P(x+ww,y+dd,z),D=P(x,y+dd,z),b=P(x+ww,y,0),c=P(x+ww,y+dd,0),d=P(x,y+dd,0);
  poly([D,C,c,d],colorShade(base,-16));poly([B,C,c,b],colorShade(base,-38));poly([A,B,C,D],roof);return{A,B,C,D,b,c,d};}
 const groundPts=[P(-.1,-.1),P(mx+.1,-.1),P(mx+.1,my+.1),P(-.1,my+.1)];
 ctx.save();ctx.shadowColor="#32473c22";ctx.shadowBlur=18;ctx.shadowOffsetY=7;poly(groundPts,"#b7c9ac");ctx.restore();
 ground(0,0,mx,my,"#dddcc7");
 for(let x=.05;x<mx;x+=3)ground(x,0,.92,my,"#f7f5e8");
 for(let y=.05;y<my;y+=4)ground(0,y,mx,.92,"#f7f5e8");
 // block lawns, pavements and dashed street centers
 for(let x=1;x<mx-.4;x+=3)for(let y=1;y<my-.4;y+=4)ground(x,y,Math.min(1.95,mx-x),Math.min(2.85,my-y),"#cad4b9");
 ctx.strokeStyle="#a6afa1";ctx.lineWidth=Math.max(.6,scale*.025);ctx.setLineDash([scale*.16,scale*.18]);
 for(let x=.52;x<mx;x+=3){ctx.beginPath();let a=P(x,.1),b=P(x,my-.1);ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke()}
 for(let y=.52;y<my;y+=4){ctx.beginPath();let a=P(.1,y),b=P(mx-.1,y);ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke()}ctx.setLineDash([]);
 const buildings=shops.map((s,i)=>({s,i,x:s.loc[0],y:s.loc[1]})).sort((a,b)=>(a.x+a.y)-(b.x+b.y));
 const trees=[];
 function tree(x,y){let [px,py]=P(x,y);ctx.fillStyle="#627e631f";ctx.beginPath();ctx.ellipse(px+scale*.11,py+scale*.04,scale*.25,scale*.1,0,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#88765a";ctx.lineWidth=scale*.055;ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(px,py-scale*.35);ctx.stroke();ctx.fillStyle="#789b70";ctx.beginPath();ctx.arc(px,py-scale*.39,scale*.18,0,Math.PI*2);ctx.fill();ctx.fillStyle="#90b084";ctx.beginPath();ctx.arc(px-scale*.065,py-scale*.46,scale*.135,0,Math.PI*2);ctx.fill()}
 for(let x=1;x<mx-.2;x+=3)for(let y=1;y<my-.1;y+=4){trees.push([x+1.58,y+.28]);if(y+2.45<my)trees.push([x+.37,y+2.45]);}
 // Draw buildings and street furniture in depth order.
 const scene=[...buildings.map(b=>({...b,kind:"building"})),...trees.filter(([x,y])=>x<mx&&y<my).map(([x,y])=>({x,y,kind:"tree"}))].sort((a,b)=>(a.x+a.y)-(b.x+b.y));
 scene.forEach(item=>{if(item.kind==="tree"){tree(item.x,item.y);return}const {s,i,x,y}=item;
   let ww=1.45,dd=1.57,z=opts.small?.87+(i%3)*.16:1.02+(i%3)*.16;
   if(Array.isArray(opts.rateValues)){const to=opts.rateValues[i]??0,from=opts.fromRates?.[i]??to,t=p*p*(3-2*p);z=.6+1.8*(from+(to-from)*t)/100;}
   ground(x+.13,y+.15,ww+.15,dd+.22,"#b7c3ad");
   cuboid(x,y,ww,dd,z,s.color,s.roof);
   let roofTop=P(x+.18,y+.18,z+.055),roofB=P(x+ww-.18,y+.18,z+.055),roofC=P(x+ww-.18,y+dd-.18,z+.055),roofD=P(x+.18,y+dd-.18,z+.055);poly([roofTop,roofB,roofC,roofD],colorShade(s.roof,12));
   // Storefront on the visible face.
   function frontWindow(offs,len,z0,z1,fill){poly([P(x+offs,y+dd,z1),P(x+offs+len,y+dd,z1),P(x+offs+len,y+dd,z0),P(x+offs,y+dd,z0)],fill)}
   frontWindow(.12,.46,.13,z*.64,"#46675f");frontWindow(.64,.26,0,z*.63,"#38584f");frontWindow(.97,.33,.13,z*.64,"#668778");
   let awningColor=i%2?"#f6e9cf":"#b7d8a7";poly([P(x+.02,y+dd,z*.78),P(x+ww-.02,y+dd,z*.78),P(x+ww-.02,y+dd+.22,z*.66),P(x+.02,y+dd+.22,z*.66)],awningColor);
   poly([P(x+ww,y+.22,z*.7),P(x+ww,y+.73,z*.7),P(x+ww,y+.73,z*.22),P(x+ww,y+.22,z*.22)],"#526e61");
   let [tx,ty]=P(x+.72,y+.78,z+.1);ctx.font=`800 ${Math.max(8,Math.min(12,scale*.4))}px system-ui, sans-serif`;ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillStyle="#29433a";ctx.fillText(String(i+1),tx,ty);
 });
 // Each person is placed at an entrance. Stable indices make movements comparable.
 const smooth=p*p*(3-2*p);const currentCount=counts(targets),oldCount=previous?counts(previous):null;
 const slots=(arr)=>{let seen=shops.map(()=>0);return arr.map(id=>{let n=seen[id]++,s=shops[id];return [s.loc[0]+.15+(n%8)*.19,s.loc[1]+1.82+Math.floor(n/8)%4*.16+Math.floor(n/32)*.06]})};
 const dests=slots(targets),orig=previous&&previous.length===targets.length?slots(previous):null;
 let points=dests.map((d,i)=>{let a=orig?orig[i]:[.4+(i%8)*1.28,.33],t=smooth;
 if(opts.hero&&!orig){t=1;let wobble=Math.sin(ts/1100+i*1.6)*.045;return {x:d[0]+wobble,y:d[1]+Math.cos(ts/1300+i)*.045,i}}
 let x=a[0]+(d[0]-a[0])*t,y=a[1]+(d[1]-a[1])*t;
 if(orig&&previous[i]!==targets[i]&&p<1&&p>0){
   // Route toward the adjacent street first, then along the street.
   let midY=Math.min(a[1],d[1])-.5;
   if(p<.25){x=a[0];y=a[1]+(midY-a[1])*(p/.25)}else if(p<.75){x=a[0]+(d[0]-a[0])*((p-.25)/.5);y=midY}else{x=d[0];y=midY+(d[1]-midY)*((p-.75)/.25)}
 }return{x,y,i};}).sort((a,b)=>a.x+a.y-b.x-b.y);
 for(let dot of points){let [px,py]=P(dot.x,dot.y),rr=Math.max(opts.personal?3:1.45,Math.min(opts.personal?5.7:3.8,scale*(opts.personal?.16:.085)));
  ctx.fillStyle="#28433721";ctx.beginPath();ctx.ellipse(px,py+rr*.7,rr*1.2,rr*.5,0,0,Math.PI*2);ctx.fill();
  ctx.fillStyle=changed[dot.i]||opts.personal?"#d87750":"#287868";ctx.beginPath();ctx.arc(px,py-rr*.6,rr,0,Math.PI*2);ctx.fill();
  if(opts.personal){ctx.strokeStyle="#fffdf5";ctx.lineWidth=1.4;ctx.stroke()}
 }
 if(opts.personal||opts.small){for(const {s,i} of buildings){let [px,py]=P(s.loc[0]+.73,s.loc[1]+.75,opts.small?1.75:1.95);
   let count=currentCount[i];if(!count)continue;
   const txt=String(count)+(opts.personal?"표":"");ctx.font=`800 ${Math.max(9,Math.min(13,scale*.41))}px system-ui, sans-serif`;let ww=ctx.measureText(txt).width+10,hh=opts.small?15:19;ctx.fillStyle=opts.personal?"#c96843":"#305f51";ctx.beginPath();if(typeof ctx.roundRect==="function")ctx.roundRect(px-ww/2,py-hh/2,ww,hh,5);else ctx.rect(px-ww/2,py-hh/2,ww,hh);ctx.fill();ctx.fillStyle="#fff";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(txt,px,py);
 }}
}
size();
 function stop(){stopped=true;observer?.disconnect();if(!observer)window.removeEventListener?.("resize",size);if(frame)cancelAnimationFrame(frame);frame=0}
 anims.push(stop);return{update:start,setChanged:a=>{changed=[...a];drawNow()},replayFrom,refresh:size,stop};
}
// A public question page can open the correct region, without revealing AI data in the experiment.
try{if(window.location?.href){const requested=new URL(window.location.href).searchParams.get("region");if(VALID.some(r=>r.id===requested))state.regionId=requested}}catch{}
render();
initGroupEntry();
