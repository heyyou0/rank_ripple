// A paired Monte Carlo experiment, not a forecast. No network / DOM dependence.
export const DEFAULTS = Object.freeze({seed:20261220,n:100,adoption:60,explore:0,strength:1.6,capacity:15});
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function normalizeOptions(o={}) {
  const number=(k,min,max)=>clamp(Number.isFinite(Number(o[k]))&&o[k]!==null&&o[k]!==''?Number(o[k]):DEFAULTS[k],min,max);
  return {seed:Math.round(number('seed',0,4294967295)),n:Math.round(number('n',50,300)),adoption:Math.round(number('adoption',0,100)),explore:Math.round(number('explore',0,100)),strength:number('strength',0,3),capacity:Math.round(number('capacity',5,50))};
}
export function rng(seed) {
  let t=seed>>>0;
  return ()=>{t=(t+0x6D2B79F5)>>>0;let x=t;x=Math.imul(x^(x>>>15),x|1);x^=x+Math.imul(x^(x>>>7),x|61);return ((x^(x>>>14))>>>0)/4294967296;};
}
export function validateRegion(region) {
  if(!region||!Array.isArray(region.shops)||region.shops.length<3||region.shops.length>10||!Number.isInteger(region.trials)||region.trials<=0) throw new Error('유효한 자료가 없습니다.');
  if(new Set(region.shops.map(s=>s.id)).size!==region.shops.length||region.shops.some(s=>typeof s.id!=='string'||typeof s.name!=='string'||!Number.isInteger(s.mentions)||s.mentions<0||s.mentions>region.trials)||(!region.recommendation_source&&!region.shops.some(s=>s.mentions>0))) throw new Error('언급 집계 오류');
  if(region.reference_trials!==undefined&&(!Number.isInteger(region.reference_trials)||region.reference_trials<region.trials))throw new Error('비교 분모 오류');
  return region;
}
// All sources use the same candidate order, consumer draws and reference sample size.
export function recommendationSources(region){
  validateRegion(region);
  const out=[{id:'all',name:'전체 4주 집계',trials:region.trials}];
  if(region.source_type!=='genrank_api_v2'||!Array.isArray(region.models))return out;
  const panel=region.models.filter(m=>m.in_question_panel);
  const valid=(trials,counts)=>Number.isInteger(trials)&&trials>0&&counts.every(c=>Number.isInteger(c)&&c>=0&&c<=trials);
  if(valid(region.panel_trials,region.shops.map(s=>s.panel_mentions)))out.push({id:'panel',name:'현재 질문 패널',trials:region.panel_trials});
  for(const m of panel)if(valid(m.trials,region.shops.map(s=>s.model_mentions?.[m.id])))out.push({id:m.id,name:m.name,trials:m.trials});
  return out;
}
export function selectRecommendationSource(region,id='all'){
  const source=recommendationSources(region).find(s=>s.id===id);
  if(!source)throw new Error('선택한 추천 출처를 사용할 수 없습니다.');
  const shops=region.shops.map(s=>({...s,mentions:id==='all'?s.mentions:id==='panel'?s.panel_mentions:s.model_mentions[id]}));
  return validateRegion({...region,shops,trials:source.trials,reference_trials:region.trials,recommendation_source:source});
}
export function compareRecommendationSources(region,o){
  return recommendationSources(region).map(source=>{
    const e=experiment(selectRecommendationSource(region,source.id),o);
    return {...source,mentions:e.observedTotal,top3:e.b.metrics.top3,delta:e.b.metrics.top3-e.a.metrics.top3,hhi:e.b.metrics.hhi};
  });
}
// Attach the independently sourced map positions by stable GenRank ID, region and name.
const normName=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const geoSources=new Set(['place_web','building_web','complex_web','public_data_mirror','public_csv']);
export function validLocation(loc){
 return !!loc&&typeof loc.shop_id==='string'&&typeof loc.name==='string'&&typeof loc.address==='string'&&loc.address.length>0
   &&Number.isFinite(loc.lat)&&loc.lat>37.4&&loc.lat<37.7&&Number.isFinite(loc.lon)&&loc.lon>126.8&&loc.lon<127.2
   &&geoSources.has(loc.source_type)
   && (loc.source_type!=='public_csv'||['exact_name_address','same_name_address_shared_point','address_only_building'].includes(loc.match_method))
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
// Locally projected geographic positions; x/y share a common scale in meters.
export function spatialLayout(region){
 const useGeo=region.geometry_mode==='geo'&&region.shops.every(s=>validLocation(s.location));
 if(!useGeo)return {mode:'synthetic',positions:region.shops.map((_,i)=>slots[i]),spanMeters:null};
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
  const s=region.shops.map((shop,i)=>({...shop,x:geometry.positions[i][0],y:geometry.positions[i][1],capacity:o.capacity,recommendationSignal:shop.mentions*(region.reference_trials??region.trials)/region.trials}));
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
  return {counts,choices,aiCount,metrics:{top3:sorted.slice(0,3).reduce((a,b)=>a+b,0)/N,
    maxShare:sorted[0]/N,hhi:shares.reduce((s,p)=>s+p*p,0)*10000,
    excess:counts.reduce((s,c,j)=>s+Math.max(0,c-shops[j].capacity),0),
    meanDistance:totalDistance/N,zeroShops:counts.filter(c=>c===0).length}};
}
export function experiment(region,o){
  const world=setup(region,o);const a=run(world,0,0),b=run(world,world.options.adoption,world.options.explore);
  const unmitigated=run(world,world.options.adoption,0);
  const observedTotal=world.shops.reduce((n,s)=>n+s.mentions,0);
  const observedTop3=[...world.shops].sort((a,b)=>b.mentions-a.mentions).slice(0,3).reduce((n,s)=>n+s.mentions,0)/(observedTotal||1);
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
     unmitigatedTop3:e.unmitigated.metrics.top3});
 }
 const mean=k=>runs.reduce((s,r)=>s+r[k],0)/runs.length;
 return {repetitions,baselineMean:mean('baselineTop3'),scenarioMean:mean('scenarioTop3'),meanDifference:mean('difference'),
  unmitigatedMean:mean('unmitigatedTop3'),minDifference:Math.min(...runs.map(r=>r.difference)),maxDifference:Math.max(...runs.map(r=>r.difference)),runs};
}
