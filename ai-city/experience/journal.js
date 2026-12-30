// Local, opt-in first-attempt journal. No network calls or room tokens.
const JOURNAL_KEY="rankripple.journal.v1", JOURNAL_LIMIT=24;
const journalState={region:"",notice:""};
const journalDate=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const journalText=(s,n=240)=>typeof s==="string"&&s.length>0&&s.length<=n;
function journalChoice(c,trials){return c&&journalText(c.id,160)&&journalText(c.name)&&Number.isInteger(c.mentions)&&c.mentions>=0&&c.mentions<=trials;}
function validJournalEntry(e){
 return !!e&&journalText(e.regionId,100)&&journalText(e.regionName,80)&&/^[0-9A-F]{12}$/.test(e.edition)&&(e.datasetEdition===undefined||/^[0-9A-F]{12}$/.test(e.datasetEdition))&&(e.challengeNumber===undefined||Number.isInteger(e.challengeNumber)&&e.challengeNumber>=1&&e.challengeNumber<=8)&&journalDate(e.from)&&journalDate(e.week)&&e.from<=e.week&&Number.isSafeInteger(e.trials)&&e.trials>0&&Number.isSafeInteger(e.savedAt)&&e.savedAt>0&&e.savedAt<=8640000000000000&&Array.isArray(e.choices)&&e.choices.length>=1&&e.choices.length<=3&&e.choices.every(x=>x&&journalText(x.label,100)&&journalChoice(x.before,e.trials)&&journalChoice(x.after,e.trials)&&(x.before.id!==x.after.id||x.before.mentions===x.after.mentions));
}
function journalKey(e){return e.regionId+"/"+e.edition}
function readJournal(){
 try{
  const raw=window.localStorage?.getItem(JOURNAL_KEY);
  if(!window.localStorage)return {entries:[],ok:false,reason:"저장소를 사용할 수 없어요."};
  if(raw===null||raw===undefined)return {entries:[],ok:true};
  if(raw.length>250000)throw Error("invalid");
  const data=JSON.parse(raw);
  if(!data||data.schema!==1||!Array.isArray(data.entries)||data.entries.length>JOURNAL_LIMIT||!data.entries.every(validJournalEntry)||new Set(data.entries.map(journalKey)).size!==data.entries.length)throw Error("invalid");
  return {entries:data.entries,ok:true};
 }catch{return {entries:[],ok:false,reason:"저장된 일지를 읽을 수 없어요. 저장소를 확인하거나 일지를 초기화해 주세요."}}
}
function writeJournal(entries){
 if(!Array.isArray(entries)||entries.length>JOURNAL_LIMIT||!entries.every(validJournalEntry)||new Set(entries.map(journalKey)).size!==entries.length)return false;
 try{if(!window.localStorage)return false;window.localStorage.setItem(JOURNAL_KEY,JSON.stringify({schema:1,entries}));return true}catch{return false}
}
function createJournalEntry(region,records,savedAt=Date.now()){
 if(!GroupCore.validRecords(region,records))throw Error("INVALID_CHOICES");
 const shop=id=>{const s=region.shops[id];return{id:s.genrankId,name:s.name,mentions:s.mentions}};
 const e={regionId:region.id,regionName:region.name,edition:region.edition,datasetEdition:baseEditionOf(region),challengeNumber:region.challengeNumber??1,from:region.from_week,week:region.week,trials:region.trials,savedAt,choices:records.map((v,i)=>({label:region.rounds[i].label,before:shop(v.before),after:shop(v.after)}))};
 if(!validJournalEntry(e))throw Error("INVALID_JOURNAL");
 return e;
}
function journalSummary(e){
 if(!validJournalEntry(e))throw Error("INVALID_JOURNAL");
 let changed=0,toward=0,away=0,equal=0;
 for(const {before,after} of e.choices){if(before.id!==after.id){changed++;if(after.mentions>before.mentions)toward++;else if(after.mentions<before.mentions)away++;else equal++;}}
 return {n:e.choices.length,changed,toward,away,equal,kept:e.choices.length-changed};
}
function journalExact(region,entries){return entries.find(e=>e.regionId===region.id&&e.edition===region.edition)||null}
function journalCurrent(region,entries){return entries.filter(e=>e.regionId===region.id&&(e.datasetEdition??e.edition)===baseEditionOf(region)).sort((a,b)=>b.savedAt-a.savedAt)[0]||null}
function journalProgress(region,entries){const current=new Set(challengeSets(region).map(c=>c.edition));return entries.filter(e=>e.regionId===region.id&&current.has(e.edition)).length}
function journalPrevious(region,entries){return entries.filter(e=>e.regionId===region.id&&(e.datasetEdition??e.edition)!==baseEditionOf(region)&&(e.week<region.week||(e.week===region.week&&e.from<=region.from_week))).sort((a,b)=>b.week.localeCompare(a.week)||b.from.localeCompare(a.from)||b.savedAt-a.savedAt)[0]||null}
function journalStatus(region,entries){
 if(journalCurrent(region,entries))return "saved";
 const old=journalPrevious(region,entries);
 if(old)return old.week<region.week||old.from<region.from_week?"new_period":"revised";
 return "untried";
}
function journalExposureDelta(entry,region){
 if(!validJournalEntry(entry)||!region||entry.regionId!==region.id||(entry.datasetEdition??entry.edition)===baseEditionOf(region)||!Number.isInteger(region.trials)||region.trials<=0)return [];
 return [...new Map(entry.choices.map(x=>[x.after.id,x.after])).values()].map(old=>{
  const candidate=region.shops.find(s=>s.genrankId===old.id);
  const observed=Array.isArray(region.observations)?region.observations.filter(o=>o?.id===old.id&&Number.isInteger(o.mentions)&&o.mentions>=0&&o.mentions<=region.trials):[];
  const now=candidate??(observed.length===1?observed[0]:null);
  return {id:old.id,name:old.name,old:old.mentions,oldTrials:entry.trials,now:now?now.mentions:null,nowTrials:now?region.trials:null,delta:now?((now.mentions/region.trials)-(old.mentions/entry.trials))*100:null};
 });
}
function saveCurrentJournal(){
 if(!complete())return;
 const data=readJournal(),r=edition();
 if(!data.ok){toast(data.reason);return}
 if(journalExact(r,data.entries)){toast("이 매장 조합의 첫 기록은 이미 저장했어요.");return}
 try{
  const item=createJournalEntry(r,state.records),next=[item,...data.entries].slice(0,JOURNAL_LIMIT);
  if(!writeJournal(next)){toast("이 브라우저에 기록을 저장하지 못했어요.");return}
  journalState.region=r.id;journalState.notice="이번 매장 조합의 첫 결과를 이 기기에 기록했어요.";
  setPage("journal");
 }catch{toast("올바른 실험 결과를 저장하지 못했어요.")}
}
const JOURNAL_STATUS={saved:"이번 회차 기록 완료",untried:"아직 저장한 기록 없음",new_period:"새 측정 기간 도착",revised:"후보·데이터 회차 갱신"};
function journalHomeHTML(region){
 const data=readJournal(),status=journalStatus(region,data.entries);
 return `<button type="button" class="journal-home-cta" id="openJournalHome"><span class="journal-icon" aria-hidden="true">≋</span><span><b>나의 파동 일지</b><small>${data.ok?data.entries.length?esc(JOURNAL_STATUS[status])+" · "+data.entries.length+"개 저장 기록":"이번 결과를 저장하고 다음 측정 기간에 비교해요.":"기기 내 저장소 확인 필요"}</small></span><span aria-hidden="true">→</span></button>`;
}
function journalResultHTML(region){
 const data=readJournal(),saved=journalExact(region,data.entries);
 return `<div class="panel journal-result-cta"><div><h3>${saved?"이번 매장 조합의 첫 결과가 기록되어 있어요":"오늘의 선택을 기록할까요?"}</h3><p class="meta">같은 조합의 첫 결과만 보관해요. 서버로 보내지 않고 이 브라우저에 최대 ${JOURNAL_LIMIT}개 보관합니다. ${saved?"반복 실험 결과로 덮어쓰지 않아요.":"다음 회차와 비교할 수 있어요."}</p></div><button class="btn ${saved?"outline":"primary"}" id="${saved?"openJournalResult":"saveJournal"}" ${data.ok?"":"disabled"}>${saved?"내 일지 보기":"첫 결과 저장하기"} →</button>${!data.ok?'<button class="small-btn" id="openJournalResult">저장소 확인</button>':""}</div>`;
}
function journalOpen(region=edition()){journalState.region=region?.id??"";journalState.notice="";setPage("journal")}
function journalStart(regionId){if(!VALID.some(r=>r.id===regionId))return;state.regionId=regionId;state.experimentRegion=null;start()}
function journalRemove(key){const d=readJournal();if(!d.ok)return;const next=d.entries.filter(e=>journalKey(e)!==key);if(!writeJournal(next)){toast("삭제하지 못했어요.");return}journalState.notice="선택 기록 하나를 삭제했어요.";render()}
function journalClear(){try{if(!window.localStorage)throw Error();window.localStorage.removeItem(JOURNAL_KEY);if(window.localStorage.getItem(JOURNAL_KEY)!==null)throw Error();journalState.notice="이 기기의 일지를 모두 지웠어요.";render()}catch{toast("저장소에 접근할 수 없어 삭제하지 못했어요.")}}
function journalRate(count,n){return Math.round(count/n*100)}
function journalCard(e,index){
 const s=journalSummary(e);
 return `<article class="panel journal-card"><div class="journal-card-head"><div><span class="meta">${esc(e.from)} ~ ${esc(e.week)} · 조합 ${e.challengeNumber??1} · ${esc(e.edition)}</span><h3>${esc(e.regionName)}</h3></div></div><div class="journal-card-metric"><strong>${s.changed}<small> / ${s.n}</small></strong><div><b>목적지 변경</b><p class="meta">더 많은 언급 ${s.toward}회 · 더 적은 언급 ${s.away}회</p></div></div><div class="journal-card-bar"><i style="width:${journalRate(s.changed,s.n)}%"></i></div><details><summary>당시 고른 카페와 언급 확인</summary><div class="journal-choices">${e.choices.map(x=>`<div><span class="meta">${esc(x.label)}</span><b>${esc(x.before.name)} ${x.before.id===x.after.id?"＝":"→"} ${esc(x.after.name)}</b><span class="meta">당시 답변 언급 ${x.before.mentions}/${e.trials} → ${x.after.mentions}/${e.trials}건</span></div>`).join("")}</div></details><p class="meta">저장일 ${esc(new Date(e.savedAt).toLocaleDateString("ko-KR"))} · <a href="https://www.genrank.com/ko-kr/" target="_blank" rel="noopener">출처: GenRank.com</a></p><details class="record-management"><summary>이 기록 관리</summary><button class="small-btn" id="journalDelete${index}" aria-label="${esc(e.regionName)} ${esc(e.week)} 기록 삭제">이 기기의 기록 삭제</button></details></article>`;
}
function journalCompare(current,previous){
 if(!current||!previous)return "";
 const a=journalSummary(previous),b=journalSummary(current);
 return `<div class="panel journal-comparison"><h3>이전 회차와 이번 회차</h3><p class="meta">같은 지역에서 기록한 서로 다른 실험입니다. 후보나 측정 기간이 다를 수 있어 직접적인 성향 변화·인과효과로 해석할 수 없어요.</p><div class="journal-pair">${[[previous,a],[current,b]].map(([e,s])=>`<div><span class="meta">${esc(e.from)} ~ ${esc(e.week)}</span><b>${s.changed}/${s.n}회</b><div class="journal-card-bar"><i style="width:${journalRate(s.changed,s.n)}%"></i></div></div>`).join("")}</div></div>`;
}
function journalPreviousPanel(region,previous){
 if(!previous)return "";
 const rows=journalExposureDelta(previous,region).map(x=>({...x,delta:x.delta===null?null:Math.round(x.delta*10)/10}));
 return `<div class="panel journal-comparison"><h3>전에 고른 카페, 이번 데이터에서는?</h3><p class="meta">${esc(previous.from)} ~ ${esc(previous.week)} → ${esc(region.from_week)} ~ ${esc(region.week)} · GenRank 답변에서 언급된 비율 비교</p><div class="journal-deltas">${rows.map(x=>`<div><b>${esc(x.name)}</b>${x.now===null?'<span class="meta">이번 관측 목록에서 확인되지 않음 · 언급 0으로 간주하지 않음</span>':`<span>${(x.old/x.oldTrials*100).toFixed(1)}% → ${(x.now/x.nowTrials*100).toFixed(1)}% <strong class="journal-delta ${x.delta>0?"positive":x.delta<0?"negative":""}">${x.delta>0?"+":""}${(Math.round(x.delta*10)/10).toFixed(1)}%p</strong></span><span class="meta">${x.old}/${x.oldTrials} → ${x.now}/${x.nowTrials}건</span>`}</div>`).join("")}</div><p class="meta">같은 GenRank 매장 ID로 일치하는 관측 기록을 비교합니다. 실험 후보가 아니어도 관측되었다면 포함합니다. 기간은 겹칠 수 있으며 순위나 실제 방문객 변화가 아닙니다.</p></div>`;
}
function renderJournal(){
 const data=readJournal(),all=data.entries,r=VALID.find(x=>x.id===journalState.region)||VALID[0],current=journalCurrent(r,all),previous=journalPrevious(r,all),status=journalStatus(r,all),entries=all.filter(x=>x.regionId===r.id).sort((a,b)=>b.week.localeCompare(a.week)||b.savedAt-a.savedAt);
 const regionsDone=VALID.filter(v=>journalCurrent(v,all)).length;
 main.innerHTML=`<section class="screen journal-screen"><div class="section-head"><div><div class="eyebrow">내 선택의 기록</div><h2>나의 파동 일지</h2><p class="sub">다른 후보와 새로운 AI 측정 결과로 선택이 어떻게 달라지는지 기록해요.</p></div><div class="button-row">${complete()?'<button class="btn outline" id="journalBackResult">내 결과</button>':""}</div></div>
 <div class="journal-summary"><div><span class="eyebrow">이번 측정 기간</span><h3>${regionsDone} / ${VALID.length}개 골목 기록 완료</h3><p>현재 측정 데이터 기준 · ${all.length}개 저장 기록</p></div><div class="journal-progress"><i style="width:${regionsDone/VALID.length*100}%"></i></div></div>
 <div class="journal-regions">${VALID.map((v,i)=>`<button type="button" class="journal-region ${v.id===r.id?"active":""}" id="journalRegion${i}" aria-pressed="${v.id===r.id}"><b>${esc(v.name)}</b><span>${esc(JOURNAL_STATUS[journalStatus(v,all)])}</span></button>`).join("")}</div>
 ${journalState.notice?`<p class="notice" role="status">${esc(journalState.notice)}</p>`:""}${!data.ok?`<p class="notice" role="status">${esc(data.reason)}</p>`:""}
 <div class="panel journal-challenge"><div><div class="eyebrow">${esc(JOURNAL_STATUS[status])}</div><h3>${esc(r.name)}의 현재 선택 실험</h3><p class="meta">제공 데이터 ${esc(r.from_week)} ~ ${esc(r.week)} · ${journalProgress(r,all)}/${challengeSets(r).length}개 조합 기록</p><p class="sub">${status==="saved"?"이번 회차의 다른 매장 조합에도 도전해 보세요.":status==="new_period"?"새 측정 기간의 실제 응답을 바탕으로 다시 선택해 보세요.":status==="revised"?"측정 기간이 같아도 후보나 데이터가 갱신되었어요.": "이 골목에서 첫 결과를 저장하면 다음 데이터 회차와 비교할 수 있어요."}</p></div><button class="btn primary" id="journalStart">${status==="saved"?"다시 체험하기":"선택 실험 시작"} →</button></div>
 ${journalCompare(current,previous)}${journalPreviousPanel(r,previous)}
 <div class="journal-history-head"><h3>${esc(r.name)}의 저장 기록</h3>${all.length||!data.ok?'<details class="record-management"><summary>일지 관리</summary><p class="meta">이 기기의 일지만 삭제하며, 실험방 제출에는 영향을 주지 않습니다.</p><button class="small-btn danger-btn" id="journalClear">일지 전체 삭제</button></details>':""}</div>
 ${entries.length?`<div class="journal-history">${entries.map(journalCard).join("")}</div>`:'<div class="panel journal-empty"><b>아직 저장한 결과가 없어요.</b><p class="meta">선택을 끝낸 뒤 결과 화면에서 직접 저장해 주세요. 자동 저장하지 않습니다.</p></div>'}
 <p class="journal-footnote">이 기기에만 저장됩니다. 지역·데이터 회차·매장 조합별 첫 저장 결과만 유지하고 최대 ${JOURNAL_LIMIT}개를 넘으면 가장 오래 전에 저장한 기록을 지웁니다. 브라우저 저장소를 지우면 복구되지 않습니다. 같은 조합을 다시 해도 기존 결과는 덮어쓰지 않습니다. 데이터가 새로 제공되면 이 화면에서 확인할 수 있어요.</p></section>`;
 if($("#journalBackResult"))$("#journalBackResult").onclick=()=>setPage("result");$("#journalStart").onclick=()=>journalStart(r.id);
 VALID.forEach((v,i)=>$("#journalRegion"+i).onclick=()=>{journalState.region=v.id;journalState.notice="";render()});
 entries.forEach((e,i)=>$("#journalDelete"+i).onclick=()=>showDialog("이 기록을 삭제할까요?","선택한 기록은 이 기기에서 삭제됩니다.",[{label:"취소",action:closeDialog},{label:"삭제",primary:true,action:()=>{closeDialog();journalRemove(journalKey(e))}}]));
 if($("#journalClear"))$("#journalClear").onclick=()=>showDialog("일지를 모두 삭제할까요?","이 기기에 저장된 모든 지역의 파동 일지가 지워집니다. 공유 실험방의 서버 기록은 변경되지 않습니다.",[{label:"취소",action:closeDialog},{label:"모두 삭제",primary:true,action:()=>{closeDialog();journalClear()}}]);
}
