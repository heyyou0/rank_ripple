/* Shared room validation and aggregation, used by both client and server. */
const GroupCore=(()=>{
 const MAX_MEMBERS=50;
 // Strong, disjoint exposure tiers. Integer comparisons avoid rounding errors.
 const CONTRAST_POLICY="strong-contrast-v1";
 function isStrongAI(mentions,trials){
  return Number.isSafeInteger(trials)&&trials>0&&Number.isSafeInteger(mentions)&&mentions>=0&&mentions<=trials&&mentions>=Math.ceil(trials/4);
 }
 function isWeakComparison(mentions,trials){
  return Number.isSafeInteger(trials)&&trials>0&&Number.isSafeInteger(mentions)&&mentions>=0&&mentions<=Math.floor(trials/6);
 }
 function strongContrast(high,low,trials){
  return isStrongAI(high,trials)&&isWeakComparison(low,trials)&&high>=low*2&&high-low>=Math.ceil(trials/5);
 }
 // Legacy snapshots lack a policy tag and keep their original semantics.
 function validSelectionPolicy(region){
  if(!region)return false;
  if(region.selectionPolicy===undefined)return true;
  if(region.selectionPolicy!==CONTRAST_POLICY||region.protocol!=="ai-distance-review-v1"||!Array.isArray(region.shops)||!Array.isArray(region.rounds)||!region.rounds.length)return false;
  return region.rounds.every(round=>{
   if(!Array.isArray(round.options)||round.options.length!==3||new Set(round.options).size!==3||!round.options.includes(round.aiOption)||!Array.isArray(round.distance)||round.distance.length!==3||!round.distance.every(n=>Number.isFinite(n)&&n>=0))return false;
   const h=region.shops[round.aiOption];return h?.group==="primary"&&round.options.every(id=>id===round.aiOption||strongContrast(h.mentions,region.shops[id]?.mentions,region.trials))&&round.distance[round.options.indexOf(round.aiOption)]>Math.min(...round.distance);
  });
 }
 function validRecords(region,records){
  return !!region&&Array.isArray(region.rounds)&&Array.isArray(records)&&records.length===region.rounds.length&&region.rounds.every((round,i)=>{const v=records[i];return v&&Number.isInteger(v.before)&&Number.isInteger(v.after)&&round.options.includes(v.before)&&round.options.includes(v.after)});
 }
 function normalizeRecords(region,records){if(!validRecords(region,records))throw Error("INVALID_CHOICES");return records.map(({before,after})=>({before,after}));}
 function encode(region,records){return validRecords(region,records)?"RR2-"+region.edition+"-"+records.map(v=>v.before.toString(36).toUpperCase()+v.after.toString(36).toUpperCase()).join("-"):"";}
 function decode(region,value){
  if(typeof value!=="string"||value.length>80||!region)return null;
  const p=value.trim().toUpperCase().split("-");
  if(p[0]!=="RR2"||p[1]!==region.edition||p.length!==region.rounds.length+2)return null;
  const records=p.slice(2).map(v=>/^[0-9A-Z]{2}$/.test(v)?{before:parseInt(v[0],36),after:parseInt(v[1],36)}:null);
  return validRecords(region,records)?records:null;
 }
 function aggregate(region,entries){
  if(!Array.isArray(entries)||entries.length>MAX_MEMBERS)throw Error("INVALID_ENTRIES");
  const m=region.shops.length,rounds=region.rounds.map((_,i)=>({round:i,flow:Array.from({length:m},()=>Array(m).fill(0))}));
  for(const records of entries){if(!validRecords(region,records))throw Error("INVALID_CHOICES");records.forEach((v,i)=>rounds[i].flow[v.before][v.after]++);}
  return {members:entries.length,rounds};
 }
 // The server returns aggregate flow matrices only, never individual records.
 function summarize(region,aggregate,round=-1){
  if(!aggregate||!Number.isInteger(aggregate.members)||aggregate.members<0||aggregate.members>MAX_MEMBERS||!Array.isArray(aggregate.rounds)||aggregate.rounds.length!==region.rounds.length)throw Error("INVALID_AGGREGATE");
  const m=region.shops.length,flow=Array.from({length:m},()=>Array(m).fill(0));
  if(!Number.isInteger(round)||round< -1||round>=region.rounds.length)throw Error("INVALID_ROUND");
  aggregate.rounds.forEach((entry,k)=>{
   if(entry.round!==k||!Array.isArray(entry.flow)||entry.flow.length!==m)throw Error("INVALID_FLOW");
   let total=0;
   entry.flow.forEach((row,i)=>{
    if(!Array.isArray(row)||row.length!==m)throw Error("INVALID_FLOW");
    row.forEach((v,j)=>{
     if(!Number.isInteger(v)||v<0||v>aggregate.members||(v>0&&(!region.rounds[k].options.includes(i)||!region.rounds[k].options.includes(j))))throw Error("INVALID_FLOW");
     total+=v;if(round===-1||round===k)flow[i][j]+=v;
    });
   });
   if(total!==aggregate.members)throw Error("INVALID_TOTAL");
  });
  const before=[],after=[],a=Array(m).fill(0),b=Array(m).fill(0);let changed=0,toward=0,away=0,equal=0;
  flow.forEach((row,i)=>row.forEach((n,j)=>{a[i]+=n;b[j]+=n;for(let k=0;k<n;k++){before.push(i);after.push(j)}if(i!==j){changed+=n;const d=region.shops[j].mentions-region.shops[i].mentions;if(d>0)toward+=n;else if(d<0)away+=n;else equal+=n;}}));
  const n=before.length,outer=(counts)=>counts.reduce((s,v,i)=>s+(region.shops[i].group==="comparison"?v:0),0);
  const candidates=round===-1?region.rounds.map((_,i)=>i):[round];
  const votes=candidates.map(k=>{const f=aggregate.rounds[k].flow,c=Array(m).fill(0);f.forEach(row=>row.forEach((v,j)=>c[j]+=v));const ids=region.rounds[k].options,max=Math.max(...ids.map(j=>c[j]));return{round:k,winners:max>0?ids.filter(j=>c[j]===max):[],votes:max};});
  return{n,members:aggregate.members,changed,kept:n-changed,toward,away,equal,a,b,before,after,flow,outside:{before:outer(a),after:outer(b)},votes};
 }
 const MIN_COMMUNITY_RECORDS=10,MIN_COMMUNITY_ROOMS=3;
 function rateSummary(n,counts,step=1){
  if(!Number.isInteger(n)||n<1||![1,5].includes(step))throw Error("INVALID_RATES");
  return Object.fromEntries(Object.entries(counts).map(([key,value])=>[key,Math.max(0,Math.min(100,Math.round(100*value/n/step)*step))]));
 }
 function ratesFromSummary(s,step=1){return rateSummary(s.n,{changed:s.changed,toward:s.toward,away:s.away,outsideAfter:s.outside.after},step)}
 function communityRates(region,entries){
  if(!Array.isArray(entries)||entries.length<1||entries.length>10000)throw Error("INVALID_ENTRIES");
  let n=0;const counts={changed:0,toward:0,away:0,outsideAfter:0};
  for(const records of entries){
   if(!validRecords(region,records))throw Error("INVALID_CHOICES");
   for(const {before,after} of records){n++;const a=region.shops[before],b=region.shops[after];if(before!==after){counts.changed++;if(b.mentions>a.mentions)counts.toward++;if(b.mentions<a.mentions)counts.away++;}if(b.group==="comparison")counts.outsideAfter++}
  }
  return rateSummary(n,counts,5);
 }
 return Object.freeze({CONTRAST_POLICY,isStrongAI,isWeakComparison,strongContrast,validSelectionPolicy,MAX_MEMBERS,MIN_COMMUNITY_RECORDS,MIN_COMMUNITY_ROOMS,validRecords,normalizeRecords,encode,decode,aggregate,summarize,ratesFromSummary,communityRates});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=GroupCore;
