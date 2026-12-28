const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
const core=require("./group_core.cjs");
const base=path.resolve(process.argv[2]||path.join(__dirname,"../web"));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),"rr-build-test-")),copy=path.join(temp,"web"),out=path.join(temp,"preview.html"),script=path.join(temp,"build_experience.mjs");
for(const f of ["build_experience.mjs","seo.mjs","template.html","experience.js","group_core.cjs","city_core.cjs","group_ui.js","journal.js","city_ui.js","review_ratings.json"])fs.copyFileSync(path.join(__dirname,f),path.join(temp,f));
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
 // A real candidate can be in reviewed locations OR the refreshed comparison catalog.
 const first=baseline.regions[0],allSets=[first,...baseline.challenges.filter(c=>c.id===first.id)];
 const originalLocations=read(base,"locations"),originalComparisons=read(base,"comparisons");
 const loc=structuredClone(originalLocations),cmp=structuredClone(originalComparisons);
 const candidate=first.shops[0].genrankId;
 const occurrences=[...loc.locations,...cmp.regions.flatMap(r=>[...(r.primary_locations??[]),...(r.measured_locations??[])])].filter(l=>l.shop_id===candidate);
 assert.ok(occurrences.length);occurrences.forEach(l=>l.lat+=.0001);
 write(copy,"locations",loc);write(copy,"comparisons",cmp);
 res=run();assert.equal(res.status,0,res.stderr);assert.notEqual(bundle().regions[0].edition,first.edition);
 // Retain only the exact three locations of one verified real trio; keep both
 // possible source catalogs intact in shape, with no unverified comparison records.
 function keepLocations(ids){
  const l=structuredClone(originalLocations),c=structuredClone(originalComparisons);
  l.locations=l.locations.filter(x=>ids.includes(x.shop_id));
  for(const r of c.regions){r.primary_locations=(r.primary_locations??[]).filter(x=>ids.includes(x.shop_id));r.measured_locations=(r.measured_locations??[]).filter(x=>ids.includes(x.shop_id));r.shops=[]}
  write(copy,"locations",l);write(copy,"comparisons",c);
 }
 const keep=first.rounds[0].options.map(i=>first.shops[i].genrankId);
 keepLocations(keep);res=run();assert.equal(res.status,0,res.stderr);const partial=bundle();
 assert.equal(partial.regions[0].shops.length,3);assert.equal(partial.regions[0].rounds.length,1);assert.equal(partial.regions[1].unavailable,true);assert.equal(partial.challenges.length,0);
 // Data loss and insufficient contrast must leave the generated preview untouched.
 const old=fs.readFileSync(out);
 const weakIds=[...new Set(allSets.flatMap(r=>r.shops.filter(s=>core.isWeakComparison(s.mentions,r.trials)).map(s=>s.genrankId)))];
 assert.ok(weakIds.length>=2);keepLocations(weakIds);res=run();assert.notEqual(res.status,0);assert.deepEqual(fs.readFileSync(out),old);
 keepLocations([]);res=run();assert.notEqual(res.status,0);assert.deepEqual(fs.readFileSync(out),old);
 console.log("PASS contrast thresholds, all combinations, deterministic builds, changed edition, insufficient contrast rejection, shrinking to 1 round, atomic preservation");
}finally{fs.rmSync(temp,{recursive:true,force:true})}
