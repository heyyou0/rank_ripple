const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
const base=path.resolve(process.argv[2]||path.join(__dirname,"../web"));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),"rr-build-test-")),copy=path.join(temp,"web"),out=path.join(temp,"preview.html"),script=path.join(temp,"build_experience.mjs");
for(const f of ["build_experience.mjs","template.html","experience.js","group_core.cjs","group_ui.js"])fs.copyFileSync(path.join(__dirname,f),path.join(temp,f));
fs.cpSync(base,copy,{recursive:true});
const read=(p,f)=>JSON.parse(fs.readFileSync(path.join(p,"data",f+".json"),"utf8"));
const write=(p,f,x)=>fs.writeFileSync(path.join(p,"data",f+".json"),JSON.stringify(x));
function run(){return spawnSync(process.execPath,[script,copy,out],{encoding:"utf8"})}
const bundle=()=>JSON.parse(fs.readFileSync(path.join(temp,"edition.json"),"utf8"));
try{
 let res=run();assert.equal(res.status,0,res.stderr);const baseline=bundle(),html=fs.readFileSync(out);res=run();assert.equal(res.status,0,res.stderr);assert.deepEqual(bundle(),baseline);assert.deepEqual(fs.readFileSync(out),html);
 // A revised verified coordinate forces edition change and never silently reuses friend codes.
 const loc=read(copy,"locations"),p=loc.locations.find(l=>l.shop_id===baseline.regions[0].shops.find(s=>loc.locations.some(l=>l.shop_id===s.genrankId)).genrankId);
 p.lat+=.0001;write(copy,"locations",loc);res=run();assert.equal(res.status,0,res.stderr);assert.notEqual(bundle().regions[0].edition,baseline.regions[0].edition);
 // Only 3 located, measured stores remain in one region; another correctly becomes unavailable.
 const originalLocations=read(base,"locations"),source=read(base,"regions"),keep=source.regions[0].shops.slice(0,3).map(s=>s.id);originalLocations.locations=originalLocations.locations.filter(l=>keep.includes(l.shop_id));write(copy,"locations",originalLocations);write(copy,"comparisons",{schema:1,source_url:"https://www.data.go.kr/data/15083033/fileData.do",batch:"2026-09-30",regions:[]});
 res=run();assert.equal(res.status,0,res.stderr);let partial=bundle();assert.equal(partial.regions[0].shops.length,3);assert.equal(partial.regions[0].rounds.length,1);assert.equal(partial.regions[1].unavailable,true);
 // Data loss must leave the previously generated preview untouched.
 const old=fs.readFileSync(out);originalLocations.locations=[];write(copy,"locations",originalLocations);res=run();assert.notEqual(res.status,0);assert.deepEqual(fs.readFileSync(out),old);
 console.log("PASS deterministic builds, changed edition, shrinking to 1 round, unavailable region, atomic preservation");
}finally{fs.rmSync(temp,{recursive:true,force:true})}
