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
  if(new Set(region.shops.map(s=>s.id)).size!==region.shops.length||region.shops.some(s=>typeof s.id!=='string'||typeof s.name!=='string'||!Number.isInteger(s.mentions)||s.mentions<0||s.mentions>region.trials)||!region.shops.some(s=>s.mentions>0)) throw new Error('언급 집계 오류');
  return region;
}
// Positions are deliberately synthetic: same simple layout for every region.
const slots=[[.20,.23],[.40,.23],[.60,.23],[.80,.23],[.20,.50],[.40,.50],[.60,.50],[.80,.50],[.35,.77],[.65,.77]];
export function setup(region,options) {
  validateRegion(region); const o=normalizeOptions(options), r=rng(o.seed);
  const s=region.shops.map((shop,i)=>({...shop,x:slots[i][0],y:slots[i][1],capacity:o.capacity}));
  const agents=Array.from({length:o.n},(_,i)=>({id:i,x:.05+.90*r(),y:.06+.87*r(),threshold:r(),choice:r(),taste:r(),distanceSensitivity:.8+1.4*r(), preferences:s.map(()=>r())}));
  return {shops:s,agents,options:o};
}
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function softmax(values){const max=Math.max(...values);const v=values.map(x=>Math.exp(x-max)),sum=v.reduce((a,b)=>a+b,0);return v.map(x=>x/sum);}
function sample(p,u){let sum=0;for(let j=0;j<p.length;j++){sum+=p[j];if(u<sum)return j;}return p.length-1;}
export function run(world,adoption,explore) {
  const {shops,agents,options:o}=world;
  const counts=shops.map(()=>0);let totalDistance=0,aiCount=0;
  const choices=agents.map(a=>{
    const usesAI=a.threshold<adoption/100;
    if(usesAI)aiCount++;
    const raw=shops.map((s,j)=>-3*a.distanceSensitivity*dist(a,s)+1.5*(a.preferences[j]-.5));
    const organic=softmax(raw);
    // The AI-aware distribution weights original local preference by log mentions.
    // Add-one smoothing avoids zero likelihood. This is a hypothetical behavioral coefficient.
    const guided=softmax(raw.map((v,j)=>v+o.strength*Math.log(1+shops[j].mentions)));
    const p=usesAI?guided.map((g,j)=>(1-explore/100)*g+explore/100*organic[j]):organic;
    const j=sample(p,a.choice);counts[j]++;totalDistance+=dist(a,shops[j]);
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
  const observedTop3=[...world.shops].sort((a,b)=>b.mentions-a.mentions).slice(0,3).reduce((n,s)=>n+s.mentions,0)/observedTotal;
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
