/* Public-city counts: summarize only exact, server-validated experiment records. */
const CityCore=(()=>{
 const Core=typeof module!=="undefined"&&module.exports?require("./group_core.cjs"):GroupCore;
 const MIN_RECORDS=10,MIN_EXPOSURES=10,MAX_RECORDS=10000,RETENTION_DAYS=30,ROUND_STEP=5;
 const DAY=86400000, KST=9*3600000;
 // Monday 00:00 Asia/Seoul; do not confuse participation weeks with GenRank measurement weeks.
 function weekStart(now){const d=new Date(now+KST);const day=Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate());return new Date(day-((d.getUTCDay()+6)%7)*DAY).toISOString().slice(0,10)}
 function weekEpoch(key){return /^\d{4}-\d{2}-\d{2}$/.test(key||"")?Date.parse(key+"T00:00:00+09:00"):NaN}
 function validWeek(key){const n=weekEpoch(key);return Number.isFinite(n)&&weekStart(n)===key}
 function retainedWeeks(now){const first=weekEpoch(weekStart(now)),result=[];for(let n=first;n>=now-RETENTION_DAYS*DAY;n-=7*DAY)result.push(weekStart(n));return result}
 const percent=(n,d)=>d>0?Math.max(0,Math.min(100,Math.round(n/d*100/ROUND_STEP)*ROUND_STEP)):null;
 const empty=()=>({before:0,after:0,n:0});
 const reviewValid=r=>r&&Number.isFinite(r.rating)&&r.rating>=1&&r.rating<=5&&Number.isInteger(r.count)&&r.count>0;
 function summarize(regions,entries){
  if(!Array.isArray(regions)||!regions.length||!Array.isArray(entries)||entries.length>MAX_RECORDS)throw Error("INVALID_CITY");
  const byEdition=new Map(regions.map(r=>[r.edition,r])),shops=new Map(),used=new Set();
  const ai=empty(),nearest=empty(),review=empty();let decisions=0,changed=0,distBefore=0,distAfter=0,reviewRecords=0;
  for(const e of entries){
   const r=byEdition.get(e.edition);
   if(!r||r.selectionPolicy!==Core.CONTRAST_POLICY||!Core.validRecords(r,e.records))throw Error("INVALID_CITY_RECORD");
   used.add(e.edition);let hasCompleteReview=false;
   e.records.forEach((v,i)=>{
    const g=r.rounds[i],ids=g.options,minDistance=Math.min(...g.distance),completeReview=ids.every(id=>reviewValid(r.shops[id].review));
    const highReview=completeReview?Math.max(...ids.map(id=>r.shops[id].review.rating)):null;
    for(const id of ids){
     const s=r.shops[id],key=s.genrankId;let t=shops.get(key);
     if(!t){t={id:key,name:s.name,exposures:0,before:0,after:0};shops.set(key,t)}
     if(t.name!==s.name)throw Error("CITY_SHOP_MISMATCH");
     t.exposures++;if(id===v.before)t.before++;if(id===v.after)t.after++;
    }
    decisions++;if(v.before!==v.after)changed++;
    ai.n++;nearest.n++;if(completeReview){review.n++;hasCompleteReview=true}
    for(const phase of ["before","after"]){
     const id=v[phase],d=g.distance[ids.indexOf(id)];
     if(id===g.aiOption)ai[phase]++;
     if(d===minDistance)nearest[phase]++;
     if(completeReview&&r.shops[id].review.rating===highReview)review[phase]++;
     if(phase==="before")distBefore+=d;else distAfter+=d;
    }
   });
   if(hasCompleteReview)reviewRecords++;
  }
  const base={minimumRecords:MIN_RECORDS,minimumExposures:MIN_EXPOSURES};
  if(entries.length<MIN_RECORDS)return {...base,status:"waiting"};
  function pair(x){return x.n<MIN_RECORDS?null:{n:x.n,before:percent(x.before,x.n),after:percent(x.after,x.n)}}
  return {...base,status:"ready",records:entries.length,decisions,combinations:used.size,
   factors:{ai:pair(ai),nearest:pair(nearest),review:reviewRecords>=MIN_RECORDS?pair(review):null},changed:percent(changed,decisions),
   // Round aggregate distance to 10 meters, not false individual precision.
   distance:{before:Math.round(distBefore/decisions/10)*10,after:Math.round(distAfter/decisions/10)*10},
   shops:[...shops.values()].filter(s=>s.exposures>=MIN_EXPOSURES).sort((a,b)=>a.id.localeCompare(b.id)).map(s=>({id:s.id,name:s.name,exposures:s.exposures,before:percent(s.before,s.exposures),after:percent(s.after,s.exposures)})),
   hiddenShops:[...shops.values()].filter(s=>s.exposures<MIN_EXPOSURES).length};
 }
 return Object.freeze({MIN_RECORDS,MIN_EXPOSURES,MAX_RECORDS,RETENTION_DAYS,ROUND_STEP,DAY,weekStart,weekEpoch,validWeek,retainedWeeks,summarize});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=CityCore;
