// Group rooms support real shared HTTP storage and a clearly labeled offline code collection.
const groupState={mode:window.location?.protocol?.startsWith("http")?"live":"local",online:null,localRegion:null,codes:[],room:null,invite:null,token:"",busy:false,error:"",notice:"",round:-1,after:true,poll:null,storageOK:true,joinInput:"",demo:false};
const storeGet=key=>{try{return window.localStorage?.getItem(key)??null}catch{groupState.storageOK=false;return null}};
function storeSet(key,value){try{if(!window.localStorage)throw Error();window.localStorage.setItem(key,value);return true}catch{groupState.storageOK=false;return false}}
function storeDel(key){try{window.localStorage?.removeItem(key)}catch{groupState.storageOK=false}}
const tokenKey=code=>"rankripple.room.token."+code;
const codeKey=region=>"rankripple.local.group."+region.edition;
const normalizedRoomCode=s=>String(s??"").trim().toUpperCase().replace(/^RR-?/,"").replace(/[-\s]/g,"");
const groupShops=r=>r.shops.map((s,i)=>({...s,color:COLORS[i%6][0],roof:COLORS[i%6][1],loc:POS[i]}));
const sameEdition=r=>!!r&&complete()&&edition().edition===r.edition&&edition().id===r.id;
function loadLocal(r){groupState.demo=false;groupState.localRegion=r;groupState.round=-1;let values;try{values=JSON.parse(storeGet(codeKey(r))||"[]")}catch{values=[]}groupState.codes=Array.isArray(values)?[...new Set(values.filter(c=>GroupCore.decode(r,c)))].slice(0,GroupCore.MAX_MEMBERS):[];groupState.after=true}
function saveLocal(){storeSet(codeKey(groupState.localRegion),JSON.stringify(groupState.codes))}
function stopGroupPoll(){if(groupState.poll!==null){clearTimeout(groupState.poll);groupState.poll=null}}
function openGroup(){groupState.error="";groupState.notice="";if(!groupState.localRegion||groupState.localRegion.edition!==edition().edition)loadLocal(edition());setPage("group");if(groupState.mode==="live"&&groupState.online===null)probeGroupServer().then(ok=>{if(!ok&&state.page==="group"&&groupState.mode==="live"&&!groupState.joinInput&&!groupState.room){groupState.mode="local";groupState.notice="공유 서버에 연결할 수 없어 기기 내 모아보기로 전환했어요.";rerenderGroup()}});}
function rerenderGroup(){if(state.page==="group")render()}
function setGroupMode(mode){groupState.mode=mode;groupState.error="";groupState.notice="";groupState.round=-1;groupState.after=true;if(mode==="local"&&(!groupState.localRegion||groupState.localRegion.edition!==edition().edition))loadLocal(edition());rerenderGroup();if(mode==="live"&&groupState.online===null)probeGroupServer()}
const groupErrors={SUBMISSION_REQUIRED:"내 선택을 제출한 뒤 비교 참여 여부를 정할 수 있어요.",ROOM_NOT_FOUND:"존재하지 않거나 14일 보관 기간이 지난 방이에요.",MEMBER_REQUIRED:"참여 권한이 없거나 이미 탈퇴한 방이에요.",CONSENT_REQUIRED:"참여 동의를 먼저 확인해 주세요.",ROOM_FULL:"이 방은 최대 참여 인원에 도달했어요.",ROOM_LIMIT:"현재 생성 가능한 방이 가득 찼어요.",EDITION_MISMATCH:"실험 회차 또는 매장 조합이 다릅니다. 방에 지정된 조합으로 다시 참여해 주세요.",INVALID_CHOICES:"완료된 선택 기록이 올바르지 않아요.",ALREADY_SUBMITTED:"이미 제출한 기록입니다. 한 참여 권한으로는 한 번만 제출할 수 있어요.",RATE_LIMIT:"요청이 많습니다. 잠시 뒤 다시 시도해 주세요.",BAD_ROOM:"방 코드는 12자리 영문 A–F 또는 숫자입니다.",STORAGE_UNAVAILABLE:"공유 저장소가 잠시 응답하지 않아요. 잠시 후 다시 시도해 주세요.",NETWORK:"공유 서버에 연결할 수 없습니다. 연결 상태를 확인하거나 기기 내 모아보기를 이용하세요."};
async function roomAPI(url,options={}){
 const headers={Accept:"application/json"};if(options.body!==undefined)headers["Content-Type"]="application/json";if(options.token)headers.Authorization="Bearer "+options.token;
 let controller=typeof AbortController!=="undefined"?new AbortController():null,timer=controller?setTimeout(()=>controller.abort(),8000):null;
 try{
  const response=await fetch(url,{method:options.method||"GET",headers,body:options.body===undefined?undefined:JSON.stringify(options.body),cache:"no-store",signal:controller?.signal});
  const data=await response.json().catch(()=>null);
  if(!response.ok){const err=new Error(data?.error||"NETWORK");err.code=data?.error||"NETWORK";throw err}
  if(!data)throw Error("NETWORK");return data;
 }finally{if(timer!==null)clearTimeout(timer)}
}
function checkRoom(data,member=false){
 if(!data||!/^[A-F0-9]{12}$/.test(data.code)||!validate(data.region)||data.edition!==data.region.edition||!Number.isFinite(data.expiresAt)||data.maxMembers!==GroupCore.MAX_MEMBERS)throw Error("NETWORK");
 if(member){if(!Number.isInteger(data.joined)||!Number.isInteger(data.completed)||data.completed<0||data.joined<data.completed||data.joined>GroupCore.MAX_MEMBERS||typeof data.submitted!=="boolean")throw Error("NETWORK");
  if(data.aggregate!==null){if(!data.submitted||data.completed<2||data.aggregate.members!==data.completed)throw Error("NETWORK");GroupCore.summarize(data.region,data.aggregate)}
  const c=data.community;
  if(c!==undefined){
   if(typeof data.communityOptIn!=="boolean"||!c||!["not_opted_in","waiting_room","waiting","ready"].includes(c.status)||c.minimumRecords!==GroupCore.MIN_COMMUNITY_RECORDS||c.minimumRooms!==GroupCore.MIN_COMMUNITY_ROOMS||data.communityOptIn!==(c.status!=="not_opted_in")||(data.communityOptIn&&!data.submitted))throw Error("NETWORK");
   if(c.status==="ready"&&(!data.aggregate||!Number.isInteger(c.records)||c.records<c.minimumRecords||!Number.isInteger(c.rooms)||c.rooms<c.minimumRooms||c.rooms>c.records||!c.rates||!["changed","toward","away","outsideAfter"].every(k=>Number.isInteger(c.rates[k])&&c.rates[k]>=0&&c.rates[k]<=100&&c.rates[k]%5===0)))throw Error("NETWORK");
  }
 }
 return data;
}
async function probeGroupServer(){
 if(!window.location?.protocol?.startsWith("http")||typeof fetch!=="function"){groupState.online=false;rerenderGroup();return false}
 try{const data=await roomAPI("/api/health");groupState.online=data.service==="rankripple-rooms"&&[1,2].includes(data.version)}catch{groupState.online=false}
 if(state.page==="group"&&groupState.mode==="live")rerenderGroup();return groupState.online;
}
function showGroupError(e){groupState.error=groupErrors[e?.code||e?.message]||groupErrors.NETWORK}
async function groupAction(operation){if(groupState.busy)return;groupState.busy=true;groupState.error="";groupState.notice="";rerenderGroup();try{await operation()}catch(e){showGroupError(e)}finally{groupState.busy=false;rerenderGroup()}}
function acceptRoom(result){
 const data=checkRoom(result.room,true);if(typeof result.token!=="string"||!/^[a-f0-9]{64}$/.test(result.token))throw Error("NETWORK");
 groupState.online=true;groupState.mode="live";groupState.room=data;groupState.token=result.token;groupState.invite=null;groupState.round=-1;groupState.after=true;
 storeSet(tokenKey(data.code),result.token);storeSet("rankripple.room.last",data.code);
}
function openRoomCode(value){groupState.joinInput=normalizedRoomCode(value);return groupAction(async()=>{
 const code=groupState.joinInput;if(!/^[A-F0-9]{12}$/.test(code))throw Error("BAD_ROOM");
 const token=storeGet(tokenKey(code));
 if(token&&/^[a-f0-9]{64}$/.test(token)){try{acceptRoom({room:await roomAPI("/api/rooms/"+code,{token}),token});return}catch(e){if(e.code!=="MEMBER_REQUIRED")throw e;storeDel(tokenKey(code));}}
 const data=checkRoom(await roomAPI("/api/rooms/"+code));groupState.room=null;groupState.token="";groupState.invite=data;groupState.online=true;groupState.mode="live";
 })}
function createGroup(consent){return groupAction(async()=>{
 if(!consent)throw Error("CONSENT_REQUIRED");const r=edition();
 acceptRoom(await roomAPI("/api/rooms",{method:"POST",body:{regionId:r.id,edition:r.edition,consent:true}}));
 })}
function joinGroup(consent){return groupAction(async()=>{if(!consent)throw Error("CONSENT_REQUIRED");const r=groupState.invite;if(!r)throw Error("BAD_ROOM");acceptRoom(await roomAPI("/api/rooms/"+r.code+"/join",{method:"POST",body:{edition:r.edition,consent:true}}))})}
function submitRoom(){return groupAction(async()=>{const r=groupState.room;if(!r||!sameEdition(r.region)||r.submitted)throw Error("INVALID_CHOICES");groupState.room=checkRoom(await roomAPI("/api/rooms/"+r.code+"/submit",{method:"POST",token:groupState.token,body:{edition:r.edition,records:state.records}}),true);groupState.notice="선택 기록을 제출했어요. 이제 친구들의 제출을 기다려 볼까요?"})}
function setCommunityOptIn(optIn,confirmed=false){return groupAction(async()=>{
 const r=groupState.room;if(!r?.submitted)throw Error("SUBMISSION_REQUIRED");
 if(optIn&&!confirmed)throw Error("CONSENT_REQUIRED");
 groupState.room=checkRoom(await roomAPI("/api/rooms/"+r.code+"/community",{method:"POST",token:groupState.token,body:{edition:r.edition,optIn}}),true);
 groupState.notice=optIn?"다른 방과 비교하는 실험에 참여했어요.":"전체 방 비교 동의를 철회했어요. 내 응답은 다른 방 비교 집계에서 제외됩니다.";
})}
async function refreshRoom(silent=false){
 if(groupState.busy||!groupState.room||!groupState.token)return;
 const prior=groupState.room,code=prior.code,token=groupState.token;
 const consentChecked=$("#communityConsent")?.checked===true;
 try{
  const next=checkRoom(await roomAPI("/api/rooms/"+code,{token}),true);
  if(groupState.room!==prior||groupState.token!==token||groupState.busy)return;
  const changed=JSON.stringify(next)!==JSON.stringify(groupState.room);
  groupState.room=next;if(!silent||changed||groupState.error){groupState.error="";rerenderGroup();if(consentChecked&&$("#communityConsent"))$("#communityConsent").checked=true}else scheduleGroupPoll();
 }catch(e){if(groupState.room!==prior||groupState.token!==token||groupState.busy)return;showGroupError(e);rerenderGroup()}
}
function scheduleGroupPoll(){
 stopGroupPoll();if(state.page==="group"&&groupState.mode==="live"&&groupState.room&&!groupState.busy)groupState.poll=setTimeout(()=>{groupState.poll=null;refreshRoom(true)},8000);
}
function leaveRoom(){return groupAction(async()=>{
 const r=groupState.room;if(!r)return;
 await roomAPI("/api/rooms/"+r.code+"/member",{method:"DELETE",token:groupState.token});
 storeDel(tokenKey(r.code));if(storeGet("rankripple.room.last")===r.code)storeDel("rankripple.room.last");
 groupState.room=null;groupState.token="";groupState.invite=null;groupState.notice="내 참여 기록을 운영 DB에서 삭제했습니다.";
 })}
function beginGroupExperiment(r){rememberChallenge(r);state.experimentRegion=r;state.regionId=r.id;resetChoices();state.recordEdition=r.edition;setPage("mission")}
function localAdd(value){
 const r=groupState.localRegion,rec=GroupCore.decode(r,value);
 if(!rec){groupState.error="코드가 올바르지 않거나 실험 회차가 달라요.";rerenderGroup();return}
 const code=GroupCore.encode(r,rec);
 if(groupState.codes.includes(code)){groupState.error="이미 같은 선택 코드가 있어요. 동일한 코드는 별도 참가자로 검증할 수 없어 중복 집계하지 않아요.";rerenderGroup();return}
 if(groupState.codes.length>=GroupCore.MAX_MEMBERS){groupState.error="기기 내 기록은 50개까지 모을 수 있어요.";rerenderGroup();return}
 groupState.demo=false;groupState.codes.push(code);saveLocal();groupState.error="";groupState.notice="선택 기록을 추가했어요.";groupState.after=true;rerenderGroup();
}
function demoRecords(region){return Array.from({length:4},(_,i)=>region.rounds.map((r,j)=>({before:r.options[(i+j)%3],after:r.options[i%2===0?(i+j+1)%3:(i+j)%3]})))}
function localAggregate(){const r=groupState.localRegion;return GroupCore.aggregate(r,groupState.demo?demoRecords(r):groupState.codes.map(c=>GroupCore.decode(r,c)))}
function roomConsent(){return `<label class="group-consent"><input type="checkbox" id="roomConsent"><span><b>선택 정보를 저장하고 완료한 방 참여자에게 집계 결과를 공유하는 데 동의합니다.</b><span class="consent-detail">선택 전후의 매장 ID, 실험 회차, 참여 권한을 저장합니다. 방은 생성 후 14일간 이용할 수 있으며 만료 시 집계에서 제외하고 주기적으로 삭제합니다.</span><span class="consent-detail">탈퇴하면 내 기록이 삭제됩니다. Cloudflare 복구용 기록에는 삭제 후 최대 30일 더 남을 수 있습니다.</span><span class="consent-detail">이름과 연락처는 받지 않지만 소규모 방에서는 다른 사람의 선택을 추론할 수 있습니다.</span></span></label>`}
function groupStatus(){return `<div class="group-status" role="status">${groupState.error?`<div class="group-error">${esc(groupState.error)}</div>`:""}${groupState.notice?`<div class="group-notice">${esc(groupState.notice)}</div>`:""}${groupState.storageOK?"":'<div class="group-notice">이 브라우저의 저장소가 제한되어 새로고침하면 참여 권한 또는 로컬 기록을 잃을 수 있어요.</div>'}</div>`}
function inviteLink(code){try{const u=new URL(window.location.href);u.search="";u.hash="";u.searchParams.set("room",code);return u.href}catch{return ""}}
const communityMetrics=[["changed","목적지를 바꾼 비율"],["toward","더 많은 언급 매장으로 변경"],["away","더 적은 언급 매장으로 변경"],["outsideAfter","최종 상위 10위 밖 후보 선택"]];
function benchmarkRows(region,agg,rates){
 const own=GroupCore.ratesFromSummary(GroupCore.summarize(region,agg,-1));
 return `<div class="community-legend"><span><i></i> 우리 방</span><span><i></i> 다른 방 · 약</span></div><div class="community-rows">${communityMetrics.map(([k,label])=>`<div class="community-row"><b>${label}</b><div class="community-bars"><div><i style="width:${own[k]}%"></i><span>${own[k]}%</span></div><div><i style="width:${rates[k]}%"></i><span>약 ${rates[k]}%</span></div></div></div>`).join("")}</div>`;
}
function communityPanel(room){
 if(!room.submitted)return "";
 const c=room.community;
 if(!c)return '<section class="panel community-panel"><h3>우리 방은 다른 방과 어떻게 다를까?</h3><p class="meta">이 서버는 아직 전체 방 비교 기능을 지원하지 않습니다.</p></section>';
 const common='<p class="meta">모든 선택 상황 기준 · 같은 지역·같은 GenRank 회차·같은 조합 · 현재 방 제외</p>';
 const safety='<p class="meta">다른 방 비율은 5%p 단위로 반올림합니다. 참여 권한별 기록이며 고유 인원이나 전체 소비자의 행동을 뜻하지 않습니다. 반복 조회에 따른 추론 가능성이 있습니다.</p>';
 let content;
 if(!room.communityOptIn){
  content=`<p class="sub">친구들과의 선택 변화를 같은 회차에 참여한 다른 방과 비교해 보세요.</p><label class="group-consent"><input id="communityConsent" type="checkbox"><span>별도로 동의합니다. 내 방 제출 기록을 다른 방과의 비교 집계에 포함합니다. 다른 방에는 개별 기록이 아닌 합산 비율과 표본 규모만 표시되며, 언제든 철회할 수 있습니다. 운영 DB 기준 방 생성 후 최대 14일이며, Cloudflare 복구용 기록은 삭제 후 최대 30일 추가 보관될 수 있습니다. 반복 조회 시 집계 변화를 통해 일부 선택을 추론할 가능성이 있습니다.</span></label><button class="btn primary" id="communityOptIn">동의 후 비교</button>`;
 }else{
  const body=c.status==="ready"?`<div class="community-count"><b>${c.records}개</b> 비교 기록 · 다른 방 ${c.rooms}개</div>${benchmarkRows(room.region,room.aggregate,c.rates)}${safety}`:c.status==="waiting_room"?'<div class="community-wait"><strong>우리 방 제출을 기다리고 있어요</strong><p>우리 방에 2개 이상의 제출 기록이 생기면 비교를 시작할 수 있어요.</p></div>':`<div class="community-wait"><strong>다른 방의 참여 기록이 모이고 있어요</strong><p>같은 지역·회차에서 현재 방을 제외한 ${c.minimumRooms}개 이상의 방, 별도 동의 기록 ${c.minimumRecords}개 이상이 필요합니다. 조건을 충족하면 자동으로 열려요.</p></div>`;
  content=body+'<button class="small-btn" id="communityOptOut">비교 동의 철회</button>';
 }
 return `<section class="panel community-panel"><div class="eyebrow">함께 보는 선택</div><h3>우리 방은 다른 방과 어떻게 다를까?</h3>${common}${content}</section>`;
}
function communityDemoPanel(region,agg){
 const entries=Array.from({length:12},(_,i)=>region.rounds.map((r,j)=>({before:r.options[(i+j)%3],after:r.options[(i+j+(i%3===0?1:0))%3]})));
 return `<section class="panel community-panel"><div class="eyebrow">가상 비교 예시 · 실제 데이터 아님</div><h3>우리 방은 다른 방과 어떻게 다를까?</h3><p class="meta">예시 기록 4개와 가상의 다른 방 기록 12개 · 모든 상황 비교</p>${benchmarkRows(region,agg,GroupCore.communityRates(region,entries))}<p class="meta">실제 전체 방 비교는 공유 서버에서 별도 동의가 필요하며, 표본 조건 충족 후 표시됩니다.</p></section>`;
}
function renderGroup(){
 if(!groupState.localRegion)loadLocal(edition());
 const live=groupState.mode==="live",room=groupState.room,inv=groupState.invite,local=groupState.localRegion,region=live?(room?.region||inv?.region||edition()):local;
 let content="";
 if(!live){
  const own=sameEdition(local)?GroupCore.encode(local,state.records):"",agg=localAggregate();
  content=`<div class="group-local-banner"><b>기기 내 모아보기</b><span>서버에 저장하지 않고 이 기기에서 선택을 비교합니다. 친구가 보내 준 같은 회차의 RR2 코드를 추가하세요. 기록 수는 검증된 사람 수가 아닙니다.</span></div><div class="group-arrange"><div class="panel group-controls"><h3>선택 코드 모으기</h3><p class="meta">${esc(local.name)} · ${esc(local.week)} · ${esc(challengeLabel(local))} · 동일 조합만 합산</p>${own?`<textarea class="share-code" id="groupOwnCode" readonly aria-label="내 선택 코드">${own}</textarea><div class="button-row"><button class="btn outline" id="copyGroupOwn">내 코드 복사</button><button class="btn primary" id="addOwnGroup" ${groupState.codes.includes(own)?"disabled":""}>${groupState.codes.includes(own)?"내 기록 포함됨":"내 선택 추가"}</button></div>`:'<button class="btn primary" id="groupLocalStart">이 조합 시작</button>'}
  <label for="groupLocalCode">친구의 RR2 코드</label><input class="share-code" id="groupLocalCode" type="text" maxlength="80" placeholder="RR2-…" autocomplete="off"><button class="btn primary" id="addLocalRecord">선택 기록 추가</button><div class="group-local-list">${groupState.codes.map((c,i)=>`<div class="group-code-row"><span>기록 ${i+1}<small>${esc(c.slice(-12))}</small></span><button class="small-btn" id="removeLocal${i}">삭제</button></div>`).join("")}</div>${groupState.codes.length?'<button class="small-btn" id="clearLocal">로컬 기록 삭제</button>':'<button class="small-btn" id="toggleGroupDemo">'+(groupState.demo?"예시 종료":"예시 응답 4개 보기")+'</button>'}</div><div class="group-results-col">${groupResultHTML(local,agg,false,groupState.demo)}${groupState.demo?communityDemoPanel(local,agg):""}</div></div>`;
 }else if(groupState.online!==true){
  content=`<div class="panel group-connect"><h3>${groupState.online===null?"공유 서버 연결 확인 중":"공유 서버가 연결되지 않았어요"}</h3><p class="sub">실시간 방 생성 기능은 RankRipple 서버와 함께 실행해야 합니다. 지금은 기기 내 모아보기로 선택 기록을 모을 수 있어요.</p><div class="button-row"><button class="btn outline" id="retryGroupServer">연결 다시 확인</button><button class="btn primary" id="useLocalGroup">기기 내 모아보기</button></div></div>`;
 }else if(room){
  const link=inviteLink(room.code),canSubmit=!room.submitted&&sameEdition(room.region),date=new Date(room.expiresAt).toLocaleDateString("ko-KR");
  content=`<div class="room-summary"><div><span class="eyebrow">공유 실험방 · ${esc(room.region.name)}</span><h3>우리의 골목</h3><p class="meta">${esc(room.region.from_week)} ~ ${esc(room.region.week)} · ${esc(challengeLabel(room.region))} · ${esc(room.edition)} · ${esc(date)}까지</p></div><div class="room-stat"><b>${room.joined}</b><small>참여 권한</small></div><div class="room-stat"><b>${room.completed}</b><small>제출 완료</small></div></div>
  <div class="group-arrange"><aside class="panel group-controls"><h3>친구 초대하기</h3><div class="room-code"><span>방 코드</span><strong>${esc(room.code)}</strong></div><input class="share-code" id="roomInviteLink" readonly value="${esc(link)}" aria-label="방 초대 링크"><button class="btn primary" id="copyRoomLink">초대 링크 복사</button><p class="meta">초대 링크에는 개인 참여 권한이나 응답이 포함되지 않습니다.</p><div class="group-step"><b>${room.submitted?"내 선택 제출 완료":"내 선택 제출하기"}</b><p class="meta">${room.submitted?"새로운 친구의 결과를 기다릴 수 있어요.":canSubmit?"같은 회차에서 완료한 내 선택 기록을 방에 제출하세요.":"방에 지정된 회차의 선택 실험을 먼저 완료해야 합니다."}</p>${room.submitted?'<span class="group-check">✓ 제출 완료</span>':canSubmit?'<button class="btn primary" id="submitGroupChoices" type="button">내 선택 제출</button>':'<button class="btn primary" id="startRoomExperiment">방 실험 시작</button>'}</div><button class="small-btn" id="refreshRoom">결과 새로고침</button><p class="meta">방 화면에서 약 8초마다 자동 갱신합니다.</p><button class="small-btn" id="otherRoom">다른 방 열기</button><button class="small-btn danger-btn" id="withdrawRoom">방 탈퇴·기록 삭제</button></aside><div class="group-results-col">${room.aggregate?groupResultHTML(room.region,room.aggregate,true):`<div class="panel group-wait"><div class="wait-dot">◎</div><h3>${!room.submitted?"내 선택을 먼저 제출해 주세요":"친구의 선택을 기다리고 있어요"}</h3><p class="sub">${!room.submitted?"다른 참여자의 결과를 먼저 보지 않도록, 본인의 선택을 제출하기 전에는 집계가 공개되지 않습니다.":"2명 이상 제출하면 도시와 집단 선택 분포가 표시됩니다. 링크를 친구에게 보내 함께 실험해 보세요."}</p><div class="group-progress"><span>제출 완료 ${room.completed} / ${room.joined} 권한</span><div><i style="width:${room.joined?room.completed/room.joined*100:0}%"></i></div></div></div>`}${communityPanel(room)}</div></div>`;
 }else if(inv){
  content=`<div class="panel group-join"><div class="eyebrow">초대받은 방</div><h3>${esc(inv.region.name)} · 우리의 골목</h3><p class="sub">방 코드 ${esc(inv.code)} · ${esc(inv.region.week)} 회차 · ${esc(challengeLabel(inv.region))}</p><p class="meta">같은 후보·같은 GenRank 회차로 실험합니다. 참여 전에는 집단의 응답을 공개하지 않아요.</p>${roomConsent()}<div class="button-row"><button class="btn primary" id="confirmRoomJoin">동의하고 참여하기</button><button class="btn outline" id="cancelRoomJoin">돌아가기</button></div></div>`;
 }else{
  const last=storeGet("rankripple.room.last");
  content=`<div class="group-entry-grid"><div class="panel group-controls"><h3>새 실험방 만들기</h3><p class="sub">${esc(region.name)} · ${esc(region.week)} 회차 · ${esc(challengeLabel(region))}로 방을 만든 뒤 초대 링크를 공유하세요.</p>${roomConsent()}<button class="btn primary" id="createRoom">새 방 만들기</button></div><div class="panel group-controls"><h3>친구 방 참여하기</h3><p class="sub">친구가 전달한 12자리 방 코드를 입력하세요.</p><input id="roomJoinCode" class="share-code" type="text" maxlength="18" autocomplete="off" placeholder="예: 12AB34CD56EF" aria-label="친구 방 코드" value="${esc(groupState.joinInput)}"><button class="btn primary" id="inspectRoom">방 찾기</button>${last&&/^[A-F0-9]{12}$/.test(last)?`<button class="btn outline" id="resumeRoom">지난 방 · ${esc(last)}</button>`:""}</div></div>`;
 }
 main.innerHTML=`<section class="screen group-screen"><div class="section-head"><div><div class="eyebrow">함께 만드는 도시</div><h2>우리의 골목</h2><p class="sub">친구와 같은 카페를 비교하고 각자의 선택을 하나의 도시로 모아요.</p></div><div class="button-row">${complete()?'<button class="btn outline" id="groupBackResult">내 결과</button>':""}<button class="btn outline" id="groupHome">처음으로</button></div></div><div class="segmented group-mode" role="group" aria-label="그룹 방식"><button id="modeLiveGroup" class="${live?"active":""}" aria-pressed="${live}">공유 실험방</button><button id="modeLocalGroup" class="${!live?"active":""}" aria-pressed="${!live}">기기 내 모아보기</button></div>${groupStatus()}${content}<p class="group-footnote">선택 기록은 실제 방문이나 매출이 아닌 실험 응답입니다. 집단 결과는 대표성 또는 인과적 효과를 의미하지 않습니다. · <a href="${esc(safeUrl(region.source_url))}" target="_blank" rel="noopener">출처: GenRank.com</a></p></section>`;
 function on(id,fn){const el=$(id);if(el)el.onclick=fn}
 on("#groupHome",()=>setPage("home"));on("#groupBackResult",()=>setPage("result"));on("#modeLiveGroup",()=>setGroupMode("live"));on("#modeLocalGroup",()=>setGroupMode("local"));
 on("#retryGroupServer",()=>probeGroupServer());on("#useLocalGroup",()=>setGroupMode("local"));
 on("#createRoom",()=>createGroup($("#roomConsent")?.checked===true));on("#inspectRoom",()=>openRoomCode($("#roomJoinCode").value));on("#resumeRoom",()=>openRoomCode(storeGet("rankripple.room.last")));on("#confirmRoomJoin",()=>joinGroup($("#roomConsent")?.checked===true));on("#cancelRoomJoin",()=>{groupState.invite=null;rerenderGroup()});
 on("#copyRoomLink",()=>copyText($("#roomInviteLink").value,$("#roomInviteLink")));on("#startRoomExperiment",()=>beginGroupExperiment(room.region));on("#submitGroupChoices",submitRoom);on("#refreshRoom",()=>refreshRoom());on("#otherRoom",()=>{groupState.room=null;groupState.token="";groupState.invite=null;groupState.joinInput="";rerenderGroup()});
 on("#withdrawRoom",()=>showDialog("방에서 탈퇴할까요?","이 방에 제출한 내 선택 기록이 삭제되고 집단 결과도 갱신됩니다. 같은 권한으로 복구할 수 없습니다.",[{label:"취소",action:closeDialog},{label:"탈퇴 및 삭제",primary:true,action:()=>{closeDialog();leaveRoom()}}]));
 on("#communityOptIn",()=>setCommunityOptIn(true,$("#communityConsent")?.checked===true));on("#communityOptOut",()=>setCommunityOptIn(false));
 on("#groupLocalStart",()=>beginGroupExperiment(local));on("#copyGroupOwn",()=>copyText($("#groupOwnCode").value,$("#groupOwnCode")));on("#addOwnGroup",()=>localAdd($("#groupOwnCode").value));on("#addLocalRecord",()=>localAdd($("#groupLocalCode").value));on("#toggleGroupDemo",()=>{groupState.demo=!groupState.demo;groupState.error="";groupState.notice="";groupState.round=-1;rerenderGroup()});
 if(!live){groupState.codes.forEach((_,i)=>on("#removeLocal"+i,()=>{groupState.codes.splice(i,1);saveLocal();groupState.error="";groupState.notice="선택 기록을 삭제했어요.";rerenderGroup()}));on("#clearLocal",()=>showDialog("기록을 모두 지울까요?","이 브라우저에 모은 선택 기록이 삭제됩니다.",[{label:"취소",action:closeDialog},{label:"모두 삭제",primary:true,action:()=>{closeDialog();groupState.codes=[];saveLocal();rerenderGroup()}}]));}
 if(groupState.busy)$$(".group-controls button,.group-join button,.community-panel button").forEach(b=>b.disabled=true);
 const aggregate=live?room?.aggregate:localAggregate();
 if(aggregate?.members&&$("#groupCity"))mountGroupResult(region,aggregate,live);
 if(live&&room)scheduleGroupPoll();
}
function groupResultHTML(region,agg,live,demo=false){
 if(!agg?.members)return `<div class="panel group-wait"><div class="wait-dot">◎</div><h3>아직 모은 선택 기록이 없어요</h3><p class="sub">같은 회차의 선택 코드를 추가하면 실제로 입력한 기록의 도시가 만들어집니다.</p></div>`;
 if(groupState.round>=region.rounds.length)groupState.round=-1;
 const s=GroupCore.summarize(region,agg,groupState.round),shops=region.shops;
 return `<div class="panel group-result"><div class="group-result-head"><div><div class="eyebrow">${live?"실제 제출 집계":demo?"가상 예시 응답 · 실제 제출 아님":"입력한 선택 기록 집계"}</div><h3>${demo?"예시 응답으로 본 도시 변화":live?"친구들의 선택이 도시를 만들었어요":"모은 선택 기록이 만든 도시"}</h3></div><span class="group-sample">${agg.members}${live?"개 제출 권한":demo?"개 예시 기록":"개 서로 다른 코드"}</span></div><div class="group-result-metric"><strong>${s.changed}<small> / ${s.n}회</small></strong><div><b>목적지를 바꾼 응답</b><span>${s.kept}회는 선택 유지</span></div></div>
 <div class="group-round-select"><label for="groupRound">비교할 선택 상황</label><select id="groupRound"><option value="-1" ${groupState.round===-1?"selected":""}>모든 상황</option>${region.rounds.map((r,i)=>`<option value="${i}" ${i===groupState.round?"selected":""}>${esc(r.label)}</option>`).join("")}</select></div>
 <div class="segmented group-city-toggle"><button id="groupBefore" class="${groupState.after?"":"active"}" aria-pressed="${!groupState.after}">공개 전</button><button id="groupAfter" class="${groupState.after?"active":""}" aria-pressed="${groupState.after}">공개 후</button></div><div class="group-canvas-wrap"><canvas id="groupCity" aria-label="집계된 실제 선택 기록의 도시 모형"></canvas><div class="group-city-label" id="groupCityLabel">${groupState.after?"AI 정보 공개 후":"AI 정보 공개 전"} · ${s.n}개 선택</div></div><div class="group-city-footer"><p class="meta">점 하나는 선택 응답 1회 · 주황은 변경된 응답 · 가상 위치 도식</p><button class="small-btn" id="groupReplay">이동 다시 보기</button></div><p class="meta canvas-error hidden" id="groupCanvasError">도시 그림을 지원하지 않는 환경입니다. 아래 수치 비교는 이용할 수 있어요.</p></div>
 <div class="metrics"><div class="metric"><div class="meta">더 많은 언급 매장으로</div><b>${s.toward}<small>회</small></b></div><div class="metric"><div class="meta">더 적은 언급 매장으로</div><b>${s.away}<small>회</small></b><small>동일 언급 ${s.equal}회</small></div><div class="metric"><div class="meta">상위 10위 밖 후보 선택</div><b>${s.outside.before} → ${s.outside.after}</b><small>${deltaLabel(s.outside.after-s.outside.before,"회")}</small></div></div>
 <div class="panel"><h3>매장별 선택 횟수 전후</h3><div class="legend" style="margin-top:8px"><span><i class="dot" style="background:#a5b6ad"></i>공개 전</span><span><i class="dot"></i>공개 후</span></div><div class="compare-tiles">${shops.map((shop,i)=>`<div class="compare-line"><span class="compare-name">${i+1}. ${esc(shop.name)} ${shop.group==="comparison"?'<span class="meta">· 상위 밖</span>':""}</span><div class="mini-bars"><div class="mini-bar"><i style="width:${s.n?s.a[i]/s.n*100:0}%"></i></div><div class="mini-bar"><i class="after" style="width:${s.n?s.b[i]/s.n*100:0}%"></i></div></div><span class="delta ${s.b[i]>s.a[i]?"up":s.b[i]<s.a[i]?"down":""}">${s.a[i]}→${s.b[i]}</span></div>`).join("")}</div></div>
 <div class="panel"><h3>최종 선택 최다 매장</h3><p class="meta">친구들과 약속 장소를 고를 때 참고해 보세요. 동점이면 모두 표시합니다.</p><div class="group-votes">${s.votes.map(v=>`<div class="group-vote"><small>${esc(region.rounds[v.round].label)}</small><b>${v.winners.map(id=>esc(shops[id].name)).join(" · ")||"아직 선택 없음"}</b><span>${v.votes}표${v.winners.length>1?" · 동점":""}</span></div>`).join("")}</div></div>`;
}
function mountGroupResult(region,agg){
 const s=GroupCore.summarize(region,agg,groupState.round),shops=groupShops(region);
 const city=mountCity($("#groupCity"),shops,groupState.after?s.after:s.before,{animate:true,small:true,from:groupState.after?s.before:null,changed:groupState.after?s.before.map((v,i)=>v!==s.after[i]):[],onError:()=>$("#groupCanvasError")?.classList.remove("hidden")});
 function toggle(after){groupState.after=after;$("#groupBefore").classList.toggle("active",!after);$("#groupAfter").classList.toggle("active",after);$("#groupBefore").setAttribute("aria-pressed",!after);$("#groupAfter").setAttribute("aria-pressed",after);$("#groupCityLabel").textContent=(after?"AI 정보 공개 후":"AI 정보 공개 전")+" · "+s.n+"개 선택";city.setChanged(after?s.before.map((v,i)=>v!==s.after[i]):[]);city.replayFrom(after?s.before:s.after,after?s.after:s.before)}
 $("#groupBefore").onclick=()=>toggle(false);$("#groupAfter").onclick=()=>toggle(true);$("#groupReplay").onclick=()=>toggle(true);$("#groupRound").onchange=e=>{const val=Number(e.target.value);if(Number.isInteger(val)&&val>=-1&&val<region.rounds.length){groupState.round=val;rerenderGroup()}};
}
function initGroupEntry(){
 if(!window.location?.href)return;
 try{const code=normalizedRoomCode(new URL(window.location.href).searchParams.get("room"));if(/^[A-F0-9]{12}$/.test(code)){groupState.mode="live";groupState.joinInput=code;setPage("group");probeGroupServer().then(ok=>{if(ok&&state.page==="group")openRoomCode(code)})}}catch{}
}
