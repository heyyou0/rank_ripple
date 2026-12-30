// Public static evidence pages use only the same validated, pinned edition as the experiment.
// No private choice records, response text, simulated numbers or extra API requests.
import {mkdirSync,writeFileSync} from 'node:fs';
import path from 'node:path';
const publicUrl=new URL(process.env.RANKRIPPLE_PUBLIC_URL||'https://rankripple.sooinkim2084.workers.dev');
if(publicUrl.protocol!=='https:'||publicUrl.username||publicUrl.password||publicUrl.pathname!=='/'||publicUrl.search||publicUrl.hash)throw Error('RANKRIPPLE_PUBLIC_URL must be an HTTPS origin');
export const ORIGIN=publicUrl.origin;
const CATEGORY='/cafes/';
const shopId=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const regionId=/^[a-z0-9-]+$/;
const labels={'seoul-seongdong':'SEONGSU','seoul-gangnam':'GANGNAM'};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const absolute=p=>ORIGIN+p;
const regionPath=r=>CATEGORY+r.id+'/';
const shopPath=(r,s)=>regionPath(r)+'shops/'+s.genrankId.toLowerCase()+'/';
const picture=p=>p==='/'?'/og/home.png':'/og/'+p.slice(1,-1).replaceAll('/','-')+'.png';
const a=(p,t)=>'<a href="'+esc(p)+'">'+esc(t)+'</a>';
function external(s,hostname){
 try{const u=new URL(s);return u.protocol==='https:'&&(!hostname||u.hostname===hostname)?u.href:null}catch{return null}
}
function source(r){return a(external(r.question_url,'www.genrank.com')||external(r.source_url,'www.genrank.com')||'https://www.genrank.com/ko-kr/', '출처: GenRank.com')+' · '+a(external(r.source_url,'www.genrank.com')||'https://www.genrank.com/ko-kr/','카테고리 원문')}
const period=r=>esc(r.from_week)+' ~ '+esc(r.week);
const percent=(n,d)=>(100*n/d).toFixed(1)+'%';
export function metadata({title,description,url}){
 const image=absolute(picture(url));
 return `<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${absolute(url)}">
<meta name="robots" content="index, follow">
<meta property="og:type" content="website">
<meta property="og:locale" content="ko_KR">
<meta property="og:site_name" content="RankRipple">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${absolute(url)}">
<meta property="og:image" content="${image}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="RankRipple 도시와 AI 추천 관측 데이터">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${image}">`;
}
export const homeMeta={title:'RankRipple — 내가 고른 골목, AI가 바꾼 도시',description:'성수·강남 카페 선택에서 실제 GenRank AI 추천 정보를 보기 전후 비교하고, 나의 선택이 만드는 가상 도시와 동의 기반 주간 집계를 체험하세요.',url:'/'};
export function homeMarkup(bundle){
 const available=bundle.regions.filter(r=>!r.unavailable);
 return `<section class="screen hero"><div class="hero-copy"><span class="eyebrow">실제 AI 응답 · 실제 골목</span><h1>내가 고른 골목,<br><em>AI가 바꾼 도시.</em></h1><p class="sub">거리와 리뷰만 보고 카페를 고른 뒤, 실제 AI 추천 정보를 확인해 보세요. 당신의 선택은 달라질까요?</p><p>GenRank의 실제 AI 답변을 활용해 선택 전후의 결과를 가상 도시로 비교하고, 참여에 동의한 기록의 주간 변화도 확인할 수 있습니다.</p><p class="meta">검증한 지역: ${available.map(r=>esc(r.name)).join(' · ')} · 실제 AI 응답 측정 기간: ${available.map(r=>period(r)).filter((v,i,a)=>a.indexOf(v)===i).join(' / ')}</p><noscript><p>선택 실험을 이용하려면 JavaScript를 켜 주세요. 아래 측정 자료는 JavaScript 없이 확인할 수 있습니다.</p></noscript><p>${a(absolute(CATEGORY),'실험 후 측정 자료 살펴보기')} · ${a('https://www.genrank.com/ko-kr/','출처: GenRank.com')}</p></div></section>`;
}
// Deduplicate by stable GenRank ID, never by display name, and retain trial denominator.
export function evidence(bundle){
 return bundle.regions.filter(r=>!r.unavailable).map(r=>{
  if(!regionId.test(r.id))throw Error('Invalid region path');
  const entries=[r,...(bundle.challenges??[]).filter(c=>c.id===r.id&&c.datasetEdition===r.edition)];
  const shops=new Map();
  for(const e of entries){
   if(e.trials!==r.trials||e.week!==r.week||e.from_week!==r.from_week)throw Error('Mixed evidence editions');
   for(const s of e.shops){
    if(!shopId.test(s.genrankId))throw Error('Invalid shop path');
    const id=s.genrankId.toLowerCase(),existing=shops.get(id),q=e.rounds.find(q=>q.options.includes(s.id));
    if(!q)throw Error('Missing round');
    if(existing&&(existing.name!==s.name||existing.mentions!==s.mentions||JSON.stringify(existing.modelMentions)!==JSON.stringify(s.modelMentions)))throw Error('Conflicting shop observations');
    const item=existing??{...s,genrankId:id,appearances:0,aiAppearances:0};
    item.appearances++;if(q.aiOption===s.id)item.aiAppearances++;
    shops.set(id,item);
   }
  }
  return {...r,sets:entries.length,shops:[...shops.values()].sort((a,b)=>a.name.localeCompare(b.name,'ko')||a.genrankId.localeCompare(b.genrankId))};
 });
}
const css=`*{box-sizing:border-box}html{color-scheme:light}body{margin:0;background:#f5f3ec;color:#173c36;font:16px/1.65 Pretendard,"Noto Sans KR","Apple SD Gothic Neo",system-ui,sans-serif;overflow-wrap:anywhere}a{color:#186a58;text-underline-offset:3px}a:focus-visible{outline:3px solid #e28560;outline-offset:3px}header,main,footer{max-width:900px;margin:auto;padding:20px 24px}header{display:flex;align-items:center;justify-content:space-between;gap:16px;border-bottom:1px solid #dcded4}header a{font-weight:800;text-decoration:none}header strong{display:inline-flex;gap:9px;align-items:center}.mark{display:grid;place-items:center;border-radius:10px;width:34px;height:34px;background:#173c36;color:#cde77d;font-size:26px;line-height:1}.crumb{font-size:13px;color:#687871;margin-bottom:24px}h1{font-size:clamp(28px,5vw,44px);line-height:1.25;letter-spacing:-.045em;margin:10px 0 14px}h2{font-size:22px;letter-spacing:-.025em;margin:28px 0 12px}.lead{font-size:18px;margin:0 0 18px}.muted,footer{color:#60736b;font-size:14px}.notice{background:#e7eadf;padding:13px 16px;border-radius:12px;font-size:14px;margin:16px 0}.btn{display:inline-block;background:#173c36;color:#fff;text-decoration:none;font-weight:700;border-radius:12px;padding:12px 19px;margin:8px 0}.entry{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px 20px;align-items:center;border-bottom:1px solid #dcded4;padding:14px 0}.entry a{font-weight:700}.entry small{display:block;color:#60736b}.num{font-variant-numeric:tabular-nums;font-weight:750;text-align:right}.stats{display:flex;gap:14px;flex-wrap:wrap;margin:18px 0}.stat{padding:14px 18px;background:#fffcf6;border:1px solid #dcded4;border-radius:14px;flex:1;min-width:130px}.stat b{display:block;font-size:26px;line-height:1.3}.bar{height:8px;background:#e7eadf;border-radius:10px;overflow:hidden;margin:5px 0}.bar i{display:block;background:#186a58;height:100%}footer{border-top:1px solid #dcded4;margin-top:26px}footer p{margin:3px 0}@media(max-width:480px){header,main,footer{padding:15px}header{gap:8px}header>a{font-size:13px}.entry{gap:6px 10px}.lead{font-size:16px}}`;
function layout(meta,crumb,body){
 return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${metadata(meta)}<style>${css}</style></head><body><header><a href="/"><strong><span class="mark" aria-hidden="true">◎</span>RankRipple</strong></a><a href="/">선택 실험으로 돌아가기</a></header><main><nav class="crumb" aria-label="현재 위치">${crumb}</nav>${body}</main><footer><p>RankRipple · 실제 AI 응답 기반 선택 실험</p><p>${a('https://www.genrank.com/ko-kr/','출처: GenRank.com')} · ${a(CATEGORY,'카페 측정 자료')} · ${a('https://github.com/heyyou0/rank_ripple','공개 소스')}</p></footer></body></html>`;
}
const note='<p class="notice">이 자료는 AI 정보를 공개하는 페이지입니다. AI 추천 정보를 모르는 상태로 실험하고 싶다면 먼저 실험을 완료하세요. 언급률은 조사한 AI 답변에 매장이 등장한 비율입니다. 매장의 품질, 실제 방문객, 매출을 뜻하지 않습니다.</p>';
const homeLink=a('/','RankRipple');
const categoryLink=a(CATEGORY,'카페 측정 자료');
function regionBody(r){
 return `<h1>${esc(r.name)} 카페 추천 질문</h1><p class="lead">실제 GenRank 응답을 바탕으로 RankRipple의 카페 선택 실험에서 쓰는 후보와 언급 횟수를 확인합니다.</p><p class="muted">측정 기간: ${period(r)} · 전체 응답 ${r.trials}건 · 모델 ${r.models.length}종 · 실험 조합 ${r.sets}개 · 후보 ${r.shops.length}곳</p><p>${source(r)}</p><a class="btn" href="/?region=${r.id}">${esc(r.name)} 선택 실험 시작</a>${note}<h2>실험 후보 매장</h2><p class="muted">가나다순. 모든 관측 매장이 아닌 위치와 언급 조건을 충족한 실험 후보입니다. 매장 이름을 누르면 모델별 관측과 실험에서 제시된 횟수를 확인할 수 있습니다.</p>${r.shops.map(s=>`<div class="entry"><div>${a(shopPath(r,s),s.name)}<small>${esc(s.address)}</small></div><span class="num">${s.mentions}/${r.trials}건<br><small>${percent(s.mentions,r.trials)}</small></span></div>`).join('')}`;
}
function shopBody(r,s){
 const review=s.review,reviewUrl=external(review?.sourceUrl,'www.diningcode.com');
 return `<h1>${esc(s.name)} · ${esc(r.name)} 카페 실험 자료</h1><p class="lead">RankRipple의 ${esc(r.name)} 카페 선택 후보인 ${esc(s.name)}의 AI 언급 횟수와 비교 실험에서의 역할을 확인할 수 있습니다.</p><p class="muted">${esc(s.address)} · 측정 기간: ${period(r)}</p><p>${source(r)}</p><div class="stats"><div class="stat"><span>AI 답변 언급</span><b>${s.mentions}/${r.trials}건</b>${percent(s.mentions,r.trials)}</div><div class="stat"><span>실험 조합에 제시</span><b>${s.appearances}회</b>현재 후보 조합 기준</div><div class="stat"><span>언급 최다 후보 역할</span><b>${s.aiAppearances}회</b>제시된 상황 기준</div></div><h2>모델별 관측 언급</h2>${r.models.map((m,i)=>`<div class="entry"><div>${esc(m.name)}<div class="bar" aria-hidden="true"><i style="width:${100*s.modelMentions[i]/m.trials}%"></i></div></div><span class="num">${s.modelMentions[i]}/${m.trials}건</span></div>`).join('')}<h2>거리·리뷰 자료</h2><p>거리 계산은 세 후보의 가상 중심점과 확인된 위치를 사용합니다. 특정 도보 시간이나 실제 출발점 거리가 아닙니다.</p><p>${review&&reviewUrl?esc(review.provider)+' 공개 이용자 평점 '+review.rating.toFixed(1)+'/5 · '+review.count+'명 · '+a(reviewUrl,'원문')+' ('+esc(review.checkedOn)+' 확인)':'확인된 리뷰 평점 없음'}. ${external(s.coordinateUrl)?a(external(s.coordinateUrl),'위치 자료 출처'):''}</p>${note}<a class="btn" href="/?region=${r.id}">${esc(r.name)} 선택 실험 시작</a><p>${a(regionPath(r),'같은 질문의 다른 실험 후보 보기')}</p>`;
}
export async function writeSeo(out,bundle){
 const regions=evidence(bundle),pages=[{meta:homeMeta,kind:'home',label:'CHOICE EXPERIMENT'}];
 function put(rel,bytes){const target=path.join(out,rel);mkdirSync(path.dirname(target),{recursive:true});writeFileSync(target,bytes)}
 function add(meta,crumb,body,props){put(meta.url.slice(1)+'index.html',layout(meta,crumb,body));pages.push({meta,...props})}
 add({title:'카페 AI 추천 측정 자료 | RankRipple',description:'성수·강남 카페 추천 질문과 RankRipple 실제 실험 후보의 GenRank 4주 관측 자료를 확인합니다.',url:CATEGORY},homeLink+' / 카페 측정 자료',
  '<h1>카페 AI 추천 측정 자료</h1><p class="lead">카페를 고르기 전후의 선택이 어떻게 달라지는지 실험하기 위해 실제 GenRank 관측 데이터를 사용합니다.</p>'+note+regions.map(r=>`<div class="entry"><div>${a(regionPath(r),r.name+' 카페 추천 질문')}<small>${period(r)} · ${r.trials}응답 · 실험 후보 ${r.shops.length}곳</small></div><span aria-hidden="true">→</span></div>`).join('')+'<a class="btn" href="/">선택 실험 시작</a>',{kind:'category',label:'CAFE QUESTIONS'});
 for(const r of regions){
  const label=labels[r.id]||'CAFE DATA';
  add({title:r.name+' 카페 추천 질문 · 실제 AI 언급 | RankRipple',description:r.name+' 카페 추천 질문의 '+r.from_week+'~'+r.week+' GenRank 응답 '+r.trials+'건과 실험 후보 '+r.shops.length+'곳의 언급 자료입니다.',url:regionPath(r)},homeLink+' / '+categoryLink+' / '+esc(r.name),regionBody(r),{kind:'region',label,counts:r.shops.map(s=>s.mentions/r.trials),stat:r.shops.length+' CAFES'});
  for(const s of r.shops)add({title:s.name+' · '+r.name+' AI 추천 관측 | RankRipple',description:s.name+'의 '+r.from_week+'~'+r.week+' GenRank 관측 언급 '+s.mentions+'/'+r.trials+'건, 모델별 결과 및 RankRipple 선택 실험의 역할입니다.',url:shopPath(r,s)},homeLink+' / '+categoryLink+' / '+a(regionPath(r),r.name)+' / '+esc(s.name),shopBody(r,s),{kind:'shop',label,counts:s.modelMentions.map((n,i)=>n/r.models[i].trials),stat:s.mentions+' / '+r.trials+' MENTIONS'});
 }
 // Existing locked canvas dependency, already used by the UI tests. No remote font/image fetching.
 const {createCanvas}=await import('@napi-rs/canvas');
 for(const p of pages){
  const c=createCanvas(1200,630),ctx=c.getContext('2d');
  ctx.fillStyle='#f5f3ec';ctx.fillRect(0,0,1200,630);
  ctx.fillStyle='#173c36';ctx.fillRect(0,0,1200,13);
  ctx.strokeStyle='#dcded4';ctx.lineWidth=2;
  for(let y=85;y<630;y+=55){ctx.beginPath();ctx.moveTo(690,y);ctx.lineTo(1200,y);ctx.stroke()}
  ctx.fillStyle='#173c36';ctx.font='bold 56px sans-serif';ctx.fillText('RankRipple',60,106);
  ctx.fillStyle='#186a58';ctx.font='bold 32px sans-serif';ctx.fillText(p.label,63,196);
  ctx.fillStyle='#173c36';ctx.font='bold 42px sans-serif';ctx.fillText(p.stat||'AI + YOUR CHOICE',63,268);
  ctx.fillStyle='#60736b';ctx.font='26px sans-serif';ctx.fillText('GenRank data / Choice experiment',63,334);
  ctx.fillStyle='#173c36';ctx.fillRect(60,480,540,3);ctx.font='24px sans-serif';ctx.fillText(new URL(ORIGIN).hostname,63,523);
  const raw=p.counts?.length?p.counts:[.24,.47,.72,.38,.85,.56],series=raw.slice(0,8),width=Math.min(63,Math.floor(430/series.length)-7);
  series.forEach((v,i)=>{const x=720+i*(width+7),h=80+v*306,y=540-h;ctx.fillStyle=i%2?'#186a58':'#9eb76c';ctx.fillRect(x,y,width,h);ctx.fillStyle='#cde77d';ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+width/2,y-23);ctx.lineTo(x+width,y);ctx.fill();ctx.fillStyle='#f5f3ec';for(let j=y+30;j<520;j+=33)ctx.fillRect(x+12,j,Math.max(8,width-24),10)});
  put(picture(p.meta.url).slice(1),c.toBuffer('image/png'));
 }
 put('robots.txt','User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: '+absolute('/sitemap.xml')+'\n');
 put('sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+pages.map(p=>'<url><loc>'+esc(absolute(p.meta.url))+'</loc></url>').join('\n')+'\n</urlset>\n');
 console.log('SEO static pages:',pages.length,'(including home); actual candidate shops:',regions.reduce((n,r)=>n+r.shops.length,0));
}
