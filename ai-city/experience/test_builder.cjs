const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
const core=require("./group_core.cjs");
const base=path.resolve(process.argv[2]||path.join(__dirname,"../web"));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),"rr-build-test-")),copy=path.join(temp,"web"),out=path.join(temp,"preview.html"),script=path.join(temp,"build_experience.mjs");
for(const f of ["build_experience.mjs","template.html","experience.js","group_core.cjs","city_core.cjs","group_ui.js","journal.js","city_ui.js","review_ratings.json"])fs.copyFileSync(path.join(__dirname,f),path.join(temp,f));
fs.cpSync(base,copy,{recursive:true});
const read=(p,f)=>JSON.parse(fs.readFileSync(path.join(p,"data",f+".json"),"utf8"));
const write=(p,f,x)=>fs.writeFileSync(path.join(p,"data",f+".json"),JSON.stringify(x));
function run(){return spawnSync(process.execPath,[script,copy,out],{encoding:"utf8"})}
const bundle=()=>JSON.parse(fs.readFileSync(path.join(temp,"edition.json"),"utf8"));
try{
 for(const [h,l,t,expected] of [[8,3,24,true],[8,4,24,false],[9,4,24,true],[12,5,24,false],[4,2,24,false],[6,1,24,true],[6,0,24,true],[0,0,24,false],[30,15,100,false],[37,16,100,true],[5,1,20,true],[6,1,25,false],[5,1,24,false],[12,-1,24,false],[25,1,24,false],[10,1,0,false]])assert.equal(core.strongContrast(h,l,t),expected,`${h}/${l} @ ${t}`);
 let res=run();assert.equal(res.status,0,res.stderr);const baseline=bundle(),html=fs.readFileSync(out);res=run();assert.equal(res.status,0,res.stderr);assert.deepEqual(bundle(),baseline);assert.deepEqual(fs.readFileSync(out),html);
 // Every triple and candidate is valid and distinct; preserve exact experiment IDs.
 for(const r of baseline.regions.filter(r=>!r.unavailable)){
  const sets=[r,...baseline.challenges.filter(c=>c.id===r.id)],trios=new Set(),ids=new Set(),setsOfIds=new Set();
  assert.ok(sets.length>=1&&sets.length<=8);
  for(const c of sets){assert.equal(c.selectionPolicy,core.CONTRAST_POLICY);assert.ok(core.validSelectionPolicy(c));assert.ok(!ids.has(c.edition));ids.add(c.edition);
   if(c!==r){assert.equal(c.datasetEdition,r.edition);assert.equal(c.trials,r.trials)}
   assert.equal(c.shops.length,c.rounds.length*3);assert.equal(new Set(c.shops.map(s=>s.genrankId)).size,c.shops.length);
   for(const g of c.rounds){assert.equal(g.options.length,3);assert.ok(g.options.includes(g.aiOption));assert.equal(c.shops[g.aiOption].group,'primary');assert.ok(g.options.filter(id=>id!==g.aiOption).every(id=>core.strongContrast(c.shops[g.aiOption].mentions,c.shops[id].mentions,c.trials)));assert.ok(g.distance[g.options.indexOf(g.aiOption)]>Math.min(...g.distance));const key=g.options.map(i=>c.shops[i].genrankId).sort().join('|');assert.ok(!trios.has(key));trios.add(key)}
  }
 }
 // A revised verified coordinate forces edition change and never silently reuses friend codes.
 const loc=read(copy,"locations"),p=loc.locations.find(l=>l.shop_id===baseline.regions[0].shops.find(s=>loc.locations.some(l=>l.shop_id===s.genrankId)).genrankId);
 p.lat+=.0001;write(copy,"locations",loc);res=run();assert.equal(res.status,0,res.stderr);assert.notEqual(bundle().regions[0].edition,baseline.regions[0].edition);
 // Only 3 located, measured stores remain in one region; another correctly becomes unavailable.
 const originalLocations=read(base,"locations"),source=read(base,"regions"),first=baseline.regions[0],eligible=[first,...baseline.challenges.filter(c=>c.id===first.id)].flatMap(c=>c.rounds.map(g=>g.options.map(i=>c.shops[i].genrankId))).find(ids=>ids.every(id=>source.regions[0].shops.some(s=>s.id===id)&&originalLocations.locations.some(l=>l.shop_id===id)));assert.ok(eligible);const keep=eligible;originalLocations.locations=originalLocations.locations.filter(l=>keep.includes(l.shop_id));write(copy,"locations",originalLocations);write(copy,"comparisons",{schema:1,source_url:"https://www.data.go.kr/data/15083033/fileData.do",batch:"2026-09-30",regions:[]});
 res=run();assert.equal(res.status,0,res.stderr);let partial=bundle();assert.equal(partial.regions[0].shops.length,3);assert.equal(partial.regions[0].rounds.length,1);assert.equal(partial.regions[1].unavailable,true);assert.equal(partial.challenges.length,0);
 // Data loss must leave the previously generated preview untouched.
 const old=fs.readFileSync(out);
 // Leave only real low-exposure located stores. Even if there are at least
 // three, no weak contrast may be emitted (and the previous preview survives).
 const weakIds=source.regions[0].shops.filter(s=>core.isWeakComparison(s.mentions,source.regions[0].trials)).map(s=>s.id);
 const weakLocations=read(base,"locations");weakLocations.locations=weakLocations.locations.filter(l=>weakIds.includes(l.shop_id));
 assert.ok(weakLocations.locations.length>=3);write(copy,"locations",weakLocations);res=run();assert.notEqual(res.status,0);assert.deepEqual(fs.readFileSync(out),old);
 originalLocations.locations=[];write(copy,"locations",originalLocations);res=run();assert.notEqual(res.status,0);assert.deepEqual(fs.readFileSync(out),old);
 console.log("PASS contrast thresholds, all combinations, deterministic builds, changed edition, insufficient contrast rejection, shrinking to 1 round, atomic preservation");
}finally{fs.rmSync(temp,{recursive:true,force:true})}
