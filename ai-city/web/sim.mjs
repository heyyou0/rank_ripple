// A paired Monte Carlo experiment, not a forecast. No network / DOM dependence.
export const DEFAULTS = Object.freeze({seed:20261220,n:100,adoption:60,explore:0,strength:1.6,capacity:15,unknownRate:0});
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function normalizeOptions(o={}) {
  const number=(k,min,max)=>clamp(Number.isFinite(Number(o[k]))&&o[k]!==null&&o[k]!==''?Number(o[k]):DEFAULTS[k],min,max);
  return {seed:Math.round(number('seed',0,4294967295)),n:Math.round(number('n',50,300)),adoption:Math.round(number('adoption',0,100)),explore:Math.round(number('explore',0,100)),strength:number('strength',0,3),capacity:Math.round(number('capacity',5,50)),unknownRate:Math.round(number('unknownRate',0,100))};
}
export function rng(seed) {
  let t=seed>>>0;
  return ()=>{t=(t+0x6D2B79F5)>>>0;let x=t;x=Math.imul(x^(x>>>15),x|1);x^=x+Math.imul(x^(x>>>7),x|61);return ((x^(x>>>14))>>>0)/4294967296;};
}
export function validateRegion(region) {
  if(!region||!Array.isArray(region.shops)||region.shops.length<3||region.shops.length>20||!Number.isInteger(region.trials)||region.trials<=0) throw new Error('유효한 자료가 없습니다.');
  if(new Set(region.shops.map(s=>s.id)).size!==region.shops.length||region.shops.some(s=>typeof s.id!=='string'||typeof s.name!=='string'||!(s.mentions===null&&s.group==='comparison'&&s.observation==='unverified')&&(!Number.isInteger(s.mentions)||s.mentions<0||s.mentions>region.trials))||(!region.recommendation_source&&!region.shops.some(s=>s.mentions>0))) throw new Error('언급 집계 오류');
  if(region.reference_trials!==undefined&&(!Number.isInteger(region.reference_trials)||region.reference_trials<region.trials))throw new Error('비교 분모 오류');
  return region;
}
// Validate an untransformed stored API snapshot before it can be displayed.
export function validateStoredRegion(region){
 validateRegion(region);
 if(region.shops.length>10||region.shops.some(s=>!s.id||!s.name.trim()||!Number.isInteger(s.mentions)||s.mentions<=0))throw new Error('상위 후보 집계 오류');
 if(![region.source_url,region.question_url].every(u=>typeof u==='string'&&u.startsWith('https://www.genrank.com/')))throw new Error('GenRank 출처 주소 오류');
 if(region.source_type!=='genrank_api_v2')return region;
 if(!Array.isArray(region.models)||!region.models.length||new Set(region.models.map(m=>m.id)).size!==region.models.length||
    region.models.some(m=>typeof m.id!=='string'||!m.id||typeof m.name!=='string'||!Number.isInteger(m.trials)||m.trials<0))throw new Error('저장 모델 카탈로그 오류');
 const panel=region.models.filter(m=>m.in_question_panel);
 if(region.models.reduce((a,m)=>a+m.trials,0)!==region.trials||panel.reduce((a,m)=>a+m.trials,0)!==region.panel_trials||region.panel_trials<=0)throw new Error('저장 답변 분모 오류');
 const check=s=>s.model_mentions&&Object.keys(s.model_mentions).length===region.models.length&&region.models.every(m=>Number.isInteger(s.model_mentions[m.id])&&s.model_mentions[m.id]>=0&&s.model_mentions[m.id]<=m.trials)&&region.models.reduce((a,m)=>a+s.model_mentions[m.id],0)===s.mentions&&panel.reduce((a,m)=>a+s.model_mentions[m.id],0)===s.panel_mentions;
 if(!region.shops.every(check))throw new Error('저장 매장별 모델 집계 오류');
 if(region.observed_entities!==undefined){
  if(!Array.isArray(region.observed_entities)||new Set(region.observed_entities.map(s=>s.id)).size!==region.observed_entities.length||!region.observed_entities.every(s=>typeof s.id==='string'&&s.id&&typeof s.name==='string'&&s.name.trim()&&check(s)))
   throw new Error('저장 전체 관측 집계 오류');
  const lookup=new Map(region.observed_entities.map(s=>[s.id,s]));
  if(!region.shops.every(s=>{const o=lookup.get(s.id);return o&&o.name===s.name&&o.mentions===s.mentions&&o.panel_mentions===s.panel_mentions&&region.models.every(m=>o.model_mentions[m.id]===s.model_mentions[m.id]);}))throw new Error('저장 상위 후보 / 전체 집계 불일치');
 }
 return region;
}
// All sources use the same candidate order, consumer draws and reference sample size.
export function recommendationSources(region){
  validateRegion(region);
  const out=[{id:'all',name:'전체 4주 집계',trials:region.trials}];
  if(region.source_type!=='genrank_api_v2'||!Array.isArray(region.models))return out;
  const panel=region.models.filter(m=>m.in_question_panel);
  const valid=(trials,counts)=>Number.isInteger(trials)&&trials>0&&counts.every(c=>Number.isInteger(c)&&c>=0&&c<=trials);
  if(valid(region.panel_trials,region.shops.filter(s=>s.mentions!==null).map(s=>s.panel_mentions)))out.push({id:'panel',name:'현재 질문 패널',trials:region.panel_trials});
  for(const m of panel)if(valid(m.trials,region.shops.filter(s=>s.mentions!==null).map(s=>s.model_mentions?.[m.id])))out.push({id:m.id,name:m.name,trials:m.trials});
  return out;
}
export function selectRecommendationSource(region,id='all'){
  const source=recommendationSources(region).find(s=>s.id===id);
  if(!source)throw new Error('선택한 추천 출처를 사용할 수 없습니다.');
  const shops=region.shops.map(s=>({...s,mentions:s.mentions===null?null:id==='all'?s.mentions:id==='panel'?s.panel_mentions:s.model_mentions[id]}));
  return validateRegion({...region,shops,trials:source.trials,reference_trials:region.trials,recommendation_source:source});
}
export function compareRecommendationSources(region,o){
  return recommendationSources(region).map(source=>{
    const e=experiment(selectRecommendationSource(region,source.id),o);
    return {...source,mentions:e.observedTotal,top3:e.b.metrics.top3,delta:e.b.metrics.top3-e.a.metrics.top3,hhi:e.b.metrics.hhi,comparisonShare:e.b.metrics.comparisonShare,comparisonDelta:e.b.metrics.comparisonShare-e.a.metrics.comparisonShare};
  });
}
// Attach the independently sourced map positions by stable GenRank ID, region and name.
const normName=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const geoSources=new Set(['place_web','building_web','complex_web','public_data_mirror','public_csv']);
export function validLocation(loc){
 return !!loc&&typeof loc.shop_id==='string'&&typeof loc.name==='string'&&typeof loc.address==='string'&&loc.address.length>0
   &&Number.isFinite(loc.lat)&&loc.lat>37.4&&loc.lat<37.7&&Number.isFinite(loc.lon)&&loc.lon>126.8&&loc.lon<127.2
   &&geoSources.has(loc.source_type)
   && (loc.source_type!=='public_csv'||['exact_name_address','same_name_address_shared_point','address_only_building','public_comparison_record','unique_name_region_nearby','unique_name_region'].includes(loc.match_method))
   &&[loc.address_url,loc.coordinate_url].every(u=>typeof u==='string'&&u.startsWith('https://'));
}
export function attachLocations(region,catalog){
 validateRegion(region);
 if(catalog?.schema!==1||!Array.isArray(catalog.locations))throw new Error('위치 자료 형식 오류');
 const seen=new Set(),byId=new Map();
 for(const loc of catalog.locations){
  if(!validLocation(loc)||seen.has(loc.shop_id))throw new Error('위치 좌표 또는 중복 검증 실패');
  seen.add(loc.shop_id);byId.set(loc.shop_id,loc);
 }
 const shops=region.shops.map(s=>{
  const loc=byId.get(s.id);
  if(loc?.region_id!==region.id||normName(loc.name)!==normName(s.name))return {...s};
  return {...s,location:loc};
 });
 const matched=shops.filter(s=>s.location).length;
 return {...region,shops,geoMatched:matched,geometry_mode:matched===shops.length?'geo':'synthetic'};
}
// Only stable GenRank ID + reviewed location can identify a measured non-top entity.
// A public CSV business with no verified crosswalk has null mentions, never observed 0.
export function buildPool(region,locations,comparisonCatalog,mode='expanded'){
 const reviewed=attachLocations(region,locations);
 const pool=comparisonCatalog?.regions?.find(p=>p.id===region.id);
 const tentative=[...(pool?.primary_locations??[]),...(pool?.measured_locations??[])].filter(l=>validLocation(l)&&l.region_id===region.id);
 const byRegion=[...locations.locations.filter(l=>l.region_id===region.id),...tentative];
 const findLocation=s=>byRegion.find(l=>l.shop_id===s.id&&normName(l.name)===normName(s.name)&&validLocation(l));
 // A previously lower-ranked tentative match can be promoted if ID and name still agree.
 const top=reviewed.shops.map(s=>({...s,location:s.location??findLocation(s),group:'primary',observation:'measured'}));
 const topIds=new Set(top.map(s=>s.id));
 const topLocs=top.map(s=>s.location).filter(validLocation);
 const topIncomplete=topLocs.length!==top.length;
 const names=new Set(top.flatMap(s=>[normName(s.name),...(s.location?.aliases??[]).map(normName)]));
 const addresses=new Set(topLocs.map(l=>normAddress(l.address)));
 const usedRecords=new Set(topLocs.flatMap(l=>l.source_record_ids??[]));
 const usedIds=new Set(topIds),extras=[];
 const use=(shop,allowUnlocated=false)=>{
   const l=shop.location,key=normName(shop.name),adr=l?normAddress(l.address):'';
   const candidates=[key,normName(l?.source_name),...(l?.aliases??[]).map(normName)].filter(Boolean);
   const records=l?.source_record_ids??[];
   if(!key||(!allowUnlocated&&!adr)||usedIds.has(shop.id)||candidates.some(n=>names.has(n))||(adr&&addresses.has(adr))||records.some(i=>usedRecords.has(i))||extras.length>=10)return;
   extras.push(shop);usedIds.add(shop.id);candidates.forEach(n=>names.add(n));if(adr)addresses.add(adr);records.forEach(i=>usedRecords.add(i));
 };
 if(mode==='expanded'){
   const observed=Array.isArray(region.observed_entities)?region.observed_entities:[];
   const measured=observed.filter(s=>!topIds.has(s.id)).sort((a,b)=>b.mentions-a.mentions||a.id.localeCompare(b.id));
   const measuredValid=s=>Number.isInteger(s.mentions)&&s.mentions>=0&&s.mentions<=region.trials&&Number.isInteger(s.panel_mentions)
       &&Array.isArray(region.models)&&region.models.every(m=>Number.isInteger(s.model_mentions?.[m.id])&&s.model_mentions[m.id]>=0&&s.model_mentions[m.id]<=m.trials)
       &&region.models.reduce((sum,m)=>sum+s.model_mentions[m.id],0)===s.mentions
       &&region.models.filter(m=>m.in_question_panel).reduce((sum,m)=>sum+s.model_mentions[m.id],0)===s.panel_mentions;
   for(const s of measured){
     const l=findLocation(s);
     if(l&&measuredValid(s))use({...s,group:'comparison',observation:'measured',location:l});
   }
   const observedNames=new Set(observed.map(s=>normName(s.name)));
   for(const s of pool?.shops??[]){
     // Old comparison data must still be anchored to a located current primary store.
     const anchor=top.find(x=>x.id===s.anchor_id&&validLocation(x.location));
     if(!anchor)continue;
     const d=distanceMetres(anchor.location,s);
     // Rounded public coordinates can differ by up to ~1 m from exact source coordinates.
     if(!Number.isFinite(d)||d<13||d>252)continue;
     const id='csv:'+s.record_id;
     const l={shop_id:id,region_id:region.id,name:s.name,source_name:s.source_name,aliases:[s.source_name].filter(Boolean),address:s.address,lat:s.lat,lon:s.lon,
       source_type:'public_csv',match_method:'public_comparison_record',source_batch:comparisonCatalog.batch,
       source_record_ids:[s.record_id],address_url:comparisonCatalog.source_url,coordinate_url:comparisonCatalog.source_url};
     if(validLocation(l)&&![s.name,s.source_name].some(n=>observedNames.has(normName(n))))use({id,name:s.name,mentions:null,panel_mentions:null,model_mentions:null,group:'comparison',observation:'unverified',location:l,anchor_id:s.anchor_id,anchor_distance_m:s.anchor_distance_m});
   }
   // If the pool must already be synthetic, keep useful actually observed lower
   // candidates rather than incorrectly dropping them solely for lack of coordinates.
   if(topIncomplete)for(const s of measured){
     if(s.mentions>0&&!findLocation(s)&&measuredValid(s))use({...s,group:'comparison',observation:'measured'},true);
   }
 }
 const shops=[...top,...extras],matched=shops.filter(s=>validLocation(s.location)).length;
 return validateRegion({...reviewed,shops,geoMatched:matched,geometry_mode:matched===shops.length?'geo':'synthetic',
  pool_mode:mode,primary_count:top.length,comparison_count:extras.length,unknown_count:extras.filter(s=>s.observation==='unverified').length,
  comparison_batch:comparisonCatalog?.batch??null,comparison_anchor_week:pool?.anchor_week??null});
}
function distanceMetres(a,b){
 const lat0=(a.lat+b.lat)/2*Math.PI/180;
 return 111195*Math.hypot(a.lat-b.lat,(a.lon-b.lon)*Math.cos(lat0));
}
// Detect changed candidate content even when the edition/batch dates remain the same.
export function poolSignature(region){
 const payload=JSON.stringify([region.id,region.week,region.trials,region.models?.map(m=>[m.id,m.trials,m.in_question_panel]),
  region.shops.map(s=>[s.id,s.name,s.mentions,s.panel_mentions,region.models?.map(m=>s.model_mentions?.[m.id]??null),s.group,s.location?.lat??null,s.location?.lon??null,s.location?.address??null])]);
 let h=2166136261;for(let i=0;i<payload.length;i++)h=Math.imul(h^payload.charCodeAt(i),16777619);
 return (h>>>0).toString(16).padStart(8,'0');
}
const normAddress=s=>normName(String(s??'').replace(/서울특별시|서울시/g,'서울'));
export function validateComparisonCatalog(c){
 if(c?.schema!==1||!Array.isArray(c.regions)||!/^https:\/\/www\.data\.go\.kr\//.test(c.source_url)||!/^\d{4}-\d{2}-\d{2}$/.test(c.batch))throw new Error('비교 매장 자료 형식 오류');
 const regions=new Set(),records=new Set(),measuredIds=new Set();
 for(const p of c.regions){
  if(typeof p.id!=='string'||regions.has(p.id)||!Array.isArray(p.shops)||p.shops.length>10)throw new Error('비교 매장 지역 오류');
  regions.add(p.id);
  if(!Array.isArray(p.anchor_ids)||new Set(p.anchor_ids).size!==p.anchor_ids.length||p.anchor_ids.length>10||p.anchor_ids.some(i=>typeof i!=='string'||!i))throw new Error('비교 매장 기준점 오류');
  if(p.primary_locations!==undefined){
   if(!Array.isArray(p.primary_locations)||p.primary_locations.length>10)throw new Error('신규 상위 매장 위치 형식 오류');
   for(const l of p.primary_locations){
    if(!validLocation(l)||l.match_method!=='unique_name_region'||l.region_id!==p.id||measuredIds.has(l.shop_id)||!p.anchor_ids.includes(l.shop_id)||
      !Array.isArray(l.source_record_ids)||l.source_record_ids.length!==1||typeof l.source_record_ids[0]!=='string'||!l.source_record_ids[0]||records.has(l.source_record_ids[0])||
      l.source_batch!==c.batch||l.address_url!==c.source_url||l.coordinate_url!==c.source_url||
      !Array.isArray(l.aliases)||!l.aliases.some(n=>normName(n)===normName(l.name)))throw new Error('신규 상위 매장 위치 값 오류');
    measuredIds.add(l.shop_id);records.add(l.source_record_ids[0]);
   }
  }
  if(p.measured_locations!==undefined){
   if(!Array.isArray(p.measured_locations)||p.measured_locations.length>6)throw new Error('추가 관측 매장 형식 오류');
   for(const l of p.measured_locations){
    if(!validLocation(l)||l.match_method!=='unique_name_region_nearby'||l.region_id!==p.id||measuredIds.has(l.shop_id)||
      !Array.isArray(l.source_record_ids)||l.source_record_ids.length!==1||typeof l.source_record_ids[0]!=='string'||!l.source_record_ids[0]||records.has(l.source_record_ids[0])||
      l.source_batch!==c.batch||l.address_url!==c.source_url||l.coordinate_url!==c.source_url||
      !Array.isArray(p.anchor_ids)||!p.anchor_ids.includes(l.anchor_id)||!Number.isFinite(l.anchor_distance_m)||l.anchor_distance_m<0||l.anchor_distance_m>250||
      !Array.isArray(l.aliases)||!l.aliases.some(n=>normName(n)===normName(l.name)))throw new Error('추가 관측 매장 값 오류');
    measuredIds.add(l.shop_id);records.add(l.source_record_ids[0]);
   }
  }
  for(const s of p.shops){
   if(typeof s.record_id!=='string'||!s.record_id||records.has(s.record_id)||typeof s.name!=='string'||!s.name.trim()||typeof s.address!=='string'||!s.address.trim()||
     s.industry_code!=='I21201'||!Number.isFinite(s.lat)||s.lat<=37.4||s.lat>=37.7||!Number.isFinite(s.lon)||s.lon<=126.8||s.lon>=127.2||
     !p.anchor_ids.includes(s.anchor_id)||!Number.isFinite(s.anchor_distance_m)||s.anchor_distance_m<15||s.anchor_distance_m>250)throw new Error('비교 매장 값 또는 중복 오류');
   records.add(s.record_id);
  }
 }
 return c;
}
// Locally projected geographic positions; x/y share a common scale in meters.
export function spatialLayout(region){
 const useGeo=region.geometry_mode==='geo'&&region.shops.every(s=>validLocation(s.location));
 if(!useGeo)return {mode:'synthetic',positions:region.shops.length<=10?region.shops.map((_,i)=>slots[i]):region.shops.map((_,i)=>[(i%5+1)/6,(Math.floor(i/5)+1)/(Math.ceil(region.shops.length/5)+1)]),spanMeters:null};
 const locs=region.shops.map(s=>s.location),n=locs.length;
 const lat0=locs.reduce((s,l)=>s+l.lat,0)/n,lon0=locs.reduce((s,l)=>s+l.lon,0)/n;
 const cos=Math.cos(lat0*Math.PI/180), R=111195;
 const xy=locs.map(l=>[(l.lon-lon0)*R*cos,(lat0-l.lat)*R]);
 const minX=Math.min(...xy.map(p=>p[0])),maxX=Math.max(...xy.map(p=>p[0]));
 const minY=Math.min(...xy.map(p=>p[1])),maxY=Math.max(...xy.map(p=>p[1]));
 const span=Math.max(maxX-minX,maxY-minY,200)*1.28;
 const cx=(minX+maxX)/2,cy=(minY+maxY)/2;
 return {mode:'geo',spanMeters:span,centerLat:lat0,centerLon:lon0,positions:xy.map(([x,y])=>[.5+(x-cx)/span,.5+(y-cy)/span])};
}
// Synthetic layout remains an explicit fallback. No real and fabricated points are mixed.
const slots=[[.20,.23],[.40,.23],[.60,.23],[.80,.23],[.20,.50],[.40,.50],[.60,.50],[.80,.50],[.35,.77],[.65,.77]];
export function setup(region,options) {
  validateRegion(region); const o=normalizeOptions(options), r=rng(o.seed);
  const geometry=spatialLayout(region);
  const s=region.shops.map((shop,i)=>({...shop,x:geometry.positions[i][0],y:geometry.positions[i][1],capacity:o.capacity,recommendationSignal:shop.mentions===null?(region.reference_trials??region.trials)*o.unknownRate/100:shop.mentions*(region.reference_trials??region.trials)/region.trials}));
  const agents=Array.from({length:o.n},(_,i)=>({id:i,x:.05+.90*r(),y:.06+.87*r(),threshold:r(),choice:r(),taste:r(),distanceSensitivity:.8+1.4*r(), preferences:s.map(()=>r())}));
  return {shops:s,agents,options:o,geometry};
}
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function softmax(values){const max=Math.max(...values);const v=values.map(x=>Math.exp(x-max)),sum=v.reduce((a,b)=>a+b,0);return v.map(x=>x/sum);}
function sample(p,u){let sum=0;for(let j=0;j<p.length;j++){sum+=p[j];if(u<sum)return j;}return p.length-1;}
export function run(world,adoption,explore) {
  const {shops,agents,options:o,geometry}=world;
  // For the geographic mode use kilometer-scale physical straight-line distances.
  const distance=(a,b)=>dist(a,b)*(geometry.mode==='geo'?geometry.spanMeters/1000:1);
  const counts=shops.map(()=>0);let totalDistance=0,aiCount=0;
  const choices=agents.map(a=>{
    const usesAI=a.threshold<adoption/100;
    if(usesAI)aiCount++;
    const raw=shops.map((s,j)=>-3*a.distanceSensitivity*distance(a,s)+1.5*(a.preferences[j]-.5));
    const organic=softmax(raw);
    // The AI-aware distribution weights original local preference by log mentions.
    // Add-one smoothing avoids zero likelihood. This is a hypothetical behavioral coefficient.
    const guided=softmax(raw.map((v,j)=>v+o.strength*Math.log(1+shops[j].recommendationSignal)));
    const p=usesAI?guided.map((g,j)=>(1-explore/100)*g+explore/100*organic[j]):organic;
    const j=sample(p,a.choice);counts[j]++;totalDistance+=distance(a,shops[j]);
    return {id:a.id,x:a.x,y:a.y,shop:j,usesAI};
  });
  const N=agents.length,sorted=[...counts].sort((a,b)=>b-a),shares=counts.map(c=>c/N);
  const comparisonCount=counts.reduce((sum,c,i)=>sum+(shops[i].group==='comparison'?c:0),0);
  const unknownCount=counts.reduce((sum,c,i)=>sum+(shops[i].observation==='unverified'?c:0),0);
  return {counts,choices,aiCount,metrics:{top3:sorted.slice(0,3).reduce((a,b)=>a+b,0)/N,
    maxShare:sorted[0]/N,hhi:shares.reduce((s,p)=>s+p*p,0)*10000,
    excess:counts.reduce((s,c,j)=>s+Math.max(0,c-shops[j].capacity),0),
    meanDistance:totalDistance/N,primaryShare:1-comparisonCount/N,comparisonShare:comparisonCount/N,comparisonCount,unknownShare:unknownCount/N,zeroShops:counts.filter(c=>c===0).length}};
}
export function experiment(region,o){
  const world=setup(region,o);const a=run(world,0,0),b=run(world,world.options.adoption,world.options.explore);
  const unmitigated=run(world,world.options.adoption,0);
  const observed=world.shops.filter(s=>s.mentions!==null);
  const observedTotal=observed.reduce((n,s)=>n+s.mentions,0);
  const observedTop3=[...observed].sort((a,b)=>b.mentions-a.mentions).slice(0,3).reduce((n,s)=>n+s.mentions,0)/(observedTotal||1);
  return {world,a,b,unmitigated,observedTotal,observedTop3};
}
// Same paired worlds across repeated seeds; range is not a statistical CI.
export function sensitivity(region,o,repetitions=20){
 const options=normalizeOptions(o);const runs=[];
 for(let i=0;i<repetitions;i++){
  const seed=(options.seed+Math.imul(i,2654435761))>>>0;
  const e=experiment(region,{...options,seed});
  runs.push({seed,baselineTop3:e.a.metrics.top3,scenarioTop3:e.b.metrics.top3,
     difference:e.b.metrics.top3-e.a.metrics.top3,
     unmitigatedTop3:e.unmitigated.metrics.top3,baselineComparison:e.a.metrics.comparisonShare,scenarioComparison:e.b.metrics.comparisonShare,
     comparisonDifference:e.b.metrics.comparisonShare-e.a.metrics.comparisonShare,unmitigatedComparison:e.unmitigated.metrics.comparisonShare,
     baselineUnknown:e.a.metrics.unknownShare,scenarioUnknown:e.b.metrics.unknownShare});
 }
 const mean=k=>runs.reduce((s,r)=>s+r[k],0)/runs.length;
 return {repetitions,unknownBaselineMean:mean('baselineUnknown'),unknownScenarioMean:mean('scenarioUnknown'),comparisonBaselineMean:mean("baselineComparison"),comparisonScenarioMean:mean("scenarioComparison"),comparisonMeanDifference:mean("comparisonDifference"),comparisonUnmitigatedMean:mean("unmitigatedComparison"),baselineMean:mean('baselineTop3'),scenarioMean:mean('scenarioTop3'),meanDifference:mean('difference'),
  unmitigatedMean:mean('unmitigatedTop3'),minDifference:Math.min(...runs.map(r=>r.difference)),maxDifference:Math.max(...runs.map(r=>r.difference)),runs};
}

// Search the smallest tested intervention meeting both recovery targets and a distance budget.
// Fixed paired seed worlds, 5%-point grid; no claims about real customers.
export function optimizePolicy(region,o,{recovery=50,distanceBudget=5,repetitions=20}={}){
 const opt=normalizeOptions(o);
 const goal=clamp(Number.isFinite(+recovery)?+recovery:50,0,100)/100;
 const budget=clamp(Number.isFinite(+distanceBudget)?+distanceBudget:5,0,100)/100;
 const n=clamp(Number.isInteger(repetitions)?repetitions:20,1,50);
 const grid=Array.from({length:21},(_,i)=>i*5);
 const keys=['hhi','comparisonShare','meanDistance','top3','excess'];
 const tally=()=>Object.fromEntries(keys.map(k=>[k,0]));
 const base=tally(), rows=grid.map(explore=>({explore,...tally(),hhiImprovedSeeds:0}));
 const add=(a,b)=>{for(const k of keys)a[k]+=b[k]/n;};
 for(let i=0;i<n;i++){
  const world=setup(region,{...opt,seed:(opt.seed+Math.imul(i,2654435761))>>>0});
  add(base,run(world,0,0).metrics);
  const no=run(world,opt.adoption,0).metrics;
  for(const row of rows){
   const m=row.explore===0?no:run(world,opt.adoption,row.explore).metrics;
   add(row,m);if(m.hhi<no.hhi-1e-9)row.hhiImprovedSeeds++;
  }
 }
 const no=rows[0],hhiHarm=Math.max(0,no.hhi-base.hhi),shareHarm=Math.max(0,base.comparisonShare-no.comparisonShare);
 const targetHHI=no.hhi-hhiHarm*goal,targetShare=no.comparisonShare+shareHarm*goal,
       maxDistance=no.meanDistance*(1+budget),hasComparison=region.shops.some(s=>s.group==='comparison');
 const eps=1e-9;
 for(const row of rows){
  row.distanceChangePct=no.meanDistance>0?100*(row.meanDistance/no.meanDistance-1):0;
  row.hhiRecoveryPct=hhiHarm>eps?100*(no.hhi-row.hhi)/hhiHarm:null;
  row.shareRecoveryPct=hasComparison&&shareHarm>eps?100*(row.comparisonShare-no.comparisonShare)/shareHarm:null;
  row.passesHHI=row.hhi<=targetHHI+eps;
  row.passesShare=!hasComparison||row.comparisonShare>=targetShare-eps;
  row.passesDistance=row.meanDistance<=maxDistance+eps;
  row.feasible=row.passesHHI&&row.passesShare&&row.passesDistance;
 }
 return {repetitions:n,recovery:goal*100,distanceBudget:budget*100,hasComparison,baseline:base,unmitigated:no,
  targetHHI,targetShare,maxDistance,hhiHarm,shareHarm,rows,recommended:rows.find(r=>r.feasible)??null};
}
