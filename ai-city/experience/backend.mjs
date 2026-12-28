import {randomBytes,createHash} from 'node:crypto';
import GroupCore from './group_core.cjs';
import CityCore from './city_core.cjs';
const ROOM_TTL=14*24*3600*1000,MAX_ROOMS=200,MAX_BODY=4096;
const codePattern=/^[A-F0-9]{12}$/, tokenPattern=/^[a-f0-9]{64}$/;
const hash=s=>createHash('sha256').update(s).digest('hex');
const issueToken=()=>randomBytes(32).toString('hex');
class Problem extends Error{constructor(status,code){super(code);this.status=status;this.code=code}}
const problem=(status,code)=>{throw new Problem(status,code)};
function json(status,body){
 return new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
}
async function readJSON(req){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||''))problem(415,'JSON_REQUIRED');
 const declared=Number(req.headers.get('content-length'));if(Number.isFinite(declared)&&declared>MAX_BODY)problem(413,'BODY_TOO_LARGE');
 if(!req.body)problem(400,'BAD_JSON');
 const reader=req.body.getReader();let total=0,parts=[];
 try{
  while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX_BODY){await reader.cancel();problem(413,'BODY_TOO_LARGE')}parts.push(value)}
 }finally{reader.releaseLock()}
 const bytes=new Uint8Array(total);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.byteLength}
 try{const data=JSON.parse(new TextDecoder().decode(bytes));if(!data||typeof data!=='object'||Array.isArray(data))throw Error();return data}catch{problem(400,'BAD_JSON')}
}
// All persistence and request semantics are shared across Node and Cloudflare.
export function createBackend({bundle,db,atomic,clock=()=>Date.now(),enableRateLimit=true,legacyMigration=true,cleanupIntervalMs=0,cacheMs=0}){
 const bases=bundle.regions.filter(r=>!r.unavailable&&GroupCore.validSelectionPolicy(r)),variants=Array.isArray(bundle.challenges)?bundle.challenges.filter(c=>c&&!c.unavailable&&GroupCore.validSelectionPolicy(c)&&bases.some(b=>b.id===c.id&&b.edition===c.datasetEdition&&b.week===c.week&&b.from_week===c.from_week&&b.trials===c.trials&&b.selectionPolicy===c.selectionPolicy)):[];
 const catalog=[...bases,...variants];
 // Scope a public city to the complete exact candidate catalog, not just a
 // week label. Edited/replaced rotations must not silently absorb old records.
 const studies=bases.filter(b=>b.selectionPolicy===GroupCore.CONTRAST_POLICY).map(base=>{
  const regions=[base,...variants.filter(v=>v.id===base.id&&v.datasetEdition===base.edition&&v.selectionPolicy===base.selectionPolicy)];
  const id=hash(JSON.stringify([base.id,base.edition,...regions.map(r=>r.edition).sort()]));
  return {id,base,regions};
 });
 db.exec(`
 CREATE TABLE IF NOT EXISTS rooms(code TEXT PRIMARY KEY,region_id TEXT NOT NULL,edition TEXT NOT NULL,snapshot TEXT NOT NULL,created INTEGER NOT NULL,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS members(token_hash TEXT PRIMARY KEY,room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,joined INTEGER NOT NULL,submission TEXT,submitted INTEGER,community_opt_in INTEGER NOT NULL DEFAULT 0);
 CREATE INDEX IF NOT EXISTS room_members ON members(room_code);
 CREATE INDEX IF NOT EXISTS room_expiry ON rooms(expires);
 CREATE TABLE IF NOT EXISTS city_choices(
  token_hash TEXT NOT NULL, study_id TEXT NOT NULL, edition TEXT NOT NULL,
  submission TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL, week_start TEXT NOT NULL,
  PRIMARY KEY(token_hash,study_id,week_start)
 );
 CREATE TABLE IF NOT EXISTS city_studies(study_id TEXT PRIMARY KEY,region_id TEXT NOT NULL,snapshot TEXT NOT NULL);
 
 `);
 // v0.8 had a first-record-per-catalog key. Preserve every row and derive its original KST submission week.
 if(legacyMigration&&!db.prepare("PRAGMA table_info(city_choices)").all().some(c=>c.name==="week_start")){
  atomic(()=>{
   db.exec('ALTER TABLE city_choices RENAME TO city_choices_v08; CREATE TABLE city_choices(token_hash TEXT NOT NULL, study_id TEXT NOT NULL, edition TEXT NOT NULL, submission TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL, week_start TEXT NOT NULL, PRIMARY KEY(token_hash,study_id,week_start));');
   const add=db.prepare('INSERT INTO city_choices VALUES(?,?,?,?,?,?,?)');
   for(const row of db.prepare('SELECT * FROM city_choices_v08').all())add.run(row.token_hash,row.study_id,row.edition,row.submission,row.created,row.expires,CityCore.weekStart(row.created));
   db.exec('DROP TABLE city_choices_v08');
  });
 }
 db.exec('CREATE INDEX IF NOT EXISTS city_study ON city_choices(study_id,week_start); CREATE INDEX IF NOT EXISTS city_expiry ON city_choices(expires); CREATE INDEX IF NOT EXISTS city_week ON city_choices(week_start,study_id); CREATE INDEX IF NOT EXISTS city_study_region ON city_studies(region_id);');
 // Keep catalog definitions for retained choices across deployments. No new user data is copied to snapshots.
 for(const study of studies)db.prepare('INSERT INTO city_studies VALUES(?,?,?) ON CONFLICT(study_id) DO NOTHING').run(study.id,study.base.id,JSON.stringify({base:study.base,regions:study.regions}));
 if(legacyMigration&&!db.prepare("PRAGMA table_info(members)").all().some(c=>c.name==="community_opt_in"))db.exec("ALTER TABLE members ADD COLUMN community_opt_in INTEGER NOT NULL DEFAULT 0");
 db.exec("CREATE INDEX IF NOT EXISTS community_rooms ON rooms(region_id,edition);");
 const cache=new Map();const invalidatePublic=()=>cache.clear();
 function cached(key,fn){if(!cacheMs)return fn();const now=clock(),entry=cache.get(key);if(entry&&entry.until>now)return entry.value;
  const value=fn();if(cache.size>=64)cache.clear();cache.set(key,{until:now+cacheMs,value});return value
 }
 let lastClean=-Infinity;
 const clean=(force=false)=>{const now=clock();if(!force&&now-lastClean<cleanupIntervalMs)return;db.prepare('DELETE FROM rooms WHERE expires<=?').run(now);db.prepare('DELETE FROM city_choices WHERE expires<=?').run(now);
  const activeIds=new Set(studies.map(s=>s.id));
  for(const row of db.prepare('SELECT study_id FROM city_studies WHERE NOT EXISTS (SELECT 1 FROM city_choices WHERE city_choices.study_id=city_studies.study_id)').all())if(!activeIds.has(row.study_id))db.prepare('DELETE FROM city_studies WHERE study_id=?').run(row.study_id);
  lastClean=now;invalidatePublic();
 };
 clean(true);
 const rate=new Map();
 const limiter=(clientIp,kind)=>{
  if(!enableRateLimit)return;
  const now=clock(),ip=clientIp||'unknown',key=ip+':'+kind,limit=kind==='write'?35:180;
  if(rate.size>10000)for(const [k,v] of rate)if(v.until<=now)rate.delete(k);
  if(rate.size>12000&&!rate.has(key))problem(429,'RATE_LIMIT');
  let entry=rate.get(key);if(!entry||entry.until<=now){entry={n:0,until:now+60000};rate.set(key,entry)}
  if(++entry.n>limit)problem(429,'RATE_LIMIT');
 };
 function room(code){const r=db.prepare('SELECT * FROM rooms WHERE code=? AND expires>?').get(code,clock());if(!r)problem(404,'ROOM_NOT_FOUND');return r}
 function member(req,code){
  const token=(req.headers.get('authorization')||'').match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if(!token||!tokenPattern.test(token))problem(401,'MEMBER_REQUIRED');
  const u=db.prepare('SELECT * FROM members WHERE room_code=? AND token_hash=?').get(code,hash(token));if(!u)problem(401,'MEMBER_REQUIRED');return u;
 }
 function meta(r){
  const region=JSON.parse(r.snapshot);
  return{code:r.code,region,edition:r.edition,createdAt:r.created,expiresAt:r.expires,maxMembers:GroupCore.MAX_MEMBERS};
 }
 function community(r,u,completed,region){
  const minimumRecords=GroupCore.MIN_COMMUNITY_RECORDS,minimumRooms=GroupCore.MIN_COMMUNITY_ROOMS;
  const base={minimumRecords,minimumRooms};
  if(u.community_opt_in!==1||u.submission===null)return {...base,status:'not_opted_in'};
  if(completed<2)return {...base,status:'waiting_room'};
  const eligible=db.prepare(`SELECT m.submission,m.room_code FROM members m JOIN rooms rr ON rr.code=m.room_code
    WHERE rr.region_id=? AND rr.edition=? AND rr.code<>? AND rr.expires>? AND m.community_opt_in=1 AND m.submission IS NOT NULL`).all(r.region_id,r.edition,r.code,clock());
  const rooms=new Set(eligible.map(x=>x.room_code)).size;
  if(eligible.length<minimumRecords||rooms<minimumRooms)return {...base,status:'waiting'};
  return {...base,status:'ready',records:eligible.length,rooms,rates:GroupCore.communityRates(region,eligible.map(x=>JSON.parse(x.submission)))};
 }
 function state(r,u){
  const completed=db.prepare('SELECT submission FROM members WHERE room_code=? AND submission IS NOT NULL ORDER BY token_hash').all(r.code);
  const joined=db.prepare('SELECT COUNT(*) AS n FROM members WHERE room_code=?').get(r.code).n;
  const region=JSON.parse(r.snapshot);
  return{...meta(r),joined,completed:completed.length,submitted:u.submission!==null,
   aggregate:u.submission!==null&&completed.length>=2?GroupCore.aggregate(region,completed.map(x=>JSON.parse(x.submission))):null,
   communityOptIn:u.community_opt_in===1,community:community(r,u,completed.length,region)};
 }
 function newMember(r){
  const count=db.prepare('SELECT COUNT(*) AS n FROM members WHERE room_code=?').get(r.code).n;
  if(count>=GroupCore.MAX_MEMBERS)problem(409,'ROOM_FULL');
  const token=issueToken(),tokenHash=hash(token);
  db.prepare('INSERT INTO members(token_hash,room_code,joined) VALUES(?,?,?)').run(tokenHash,r.code,clock());
  return{token,room:state(r,{submission:null})};
 }
 function consent(body){if(body.consent!==true)problem(400,'CONSENT_REQUIRED');}
 function cityToken(req,optional=false){
  if(optional&&!req.headers.get('authorization'))return null;
  const token=(req.headers.get('authorization')||'').match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if(!token||!tokenPattern.test(token))problem(401,'CITY_TOKEN_REQUIRED');
  return hash(token);
 }
 function cityStudy(regionId,baseEdition){
  const study=studies.find(s=>s.base.id===regionId&&s.base.edition===baseEdition);
  if(!study)problem(409,'EDITION_MISMATCH');return study;
 }
 function cityState(study,tokenHash,now=clock()){
  const weekStart=CityCore.weekStart(now);
  const submitted=!!tokenHash&&!!db.prepare('SELECT 1 FROM city_choices WHERE token_hash=? AND study_id=? AND week_start=? AND expires>?').get(tokenHash,study.id,weekStart,now);
  const result=cached('city:'+study.id+':'+weekStart,()=>{
   const rows=db.prepare('SELECT edition,submission FROM city_choices WHERE study_id=? AND week_start=? AND expires>?').all(study.id,weekStart,now);
   return CityCore.summarize(study.regions,rows.map(r=>({edition:r.edition,records:JSON.parse(r.submission)})));
  });
  return {regionId:study.base.id,datasetEdition:study.base.edition,weekStart,retentionDays:CityCore.RETENTION_DAYS,submitted,...result};
 }
 function cityHistory(regionId){
  if(!bases.some(b=>b.id===regionId))problem(404,'REGION_NOT_FOUND');
  const now=clock(),weeks=CityCore.retainedWeeks(now),currentWeek=weeks[0];
  return cached('history:'+regionId+':'+weeks.join('|'),()=>{
  const out={regionId,currentWeek,retentionDays:CityCore.RETENTION_DAYS,weeks:weeks.map(weekStart=>({weekStart,status:'waiting',studies:[],omitted:false}))};
  // A week with partially expired data is intentionally not reported. Each distinct candidate catalog is separate.
  const groups=db.prepare(`SELECT c.week_start,c.study_id,COUNT(*) AS n,MAX(c.created) AS latest
   FROM city_choices c JOIN city_studies s ON s.study_id=c.study_id WHERE s.region_id=? AND c.expires>?
   AND c.week_start>=? AND c.week_start<=? GROUP BY c.week_start,c.study_id HAVING COUNT(*)>=?
   ORDER BY c.week_start DESC,latest DESC,c.study_id`).all(regionId,now,weeks.at(-1),currentWeek,CityCore.MIN_RECORDS);
  for(const g of groups){
   const w=out.weeks.find(w=>w.weekStart===g.week_start);if(!w)continue;
   if(w.studies.length>=8){w.omitted=true;continue}
   const stored=db.prepare('SELECT snapshot FROM city_studies WHERE study_id=?').get(g.study_id);if(!stored)continue;
   const {base,regions}=JSON.parse(stored.snapshot);
   const rows=db.prepare('SELECT edition,submission FROM city_choices WHERE study_id=? AND week_start=? AND expires>?').all(g.study_id,g.week_start,now);
   const summary=CityCore.summarize(regions,rows.map(r=>({edition:r.edition,records:JSON.parse(r.submission)})));
   if(summary.status!=='ready')continue;
   w.studies.push({studyId:g.study_id,datasetEdition:base.edition,datasetWeek:base.week,fromWeek:base.from_week,...summary});w.status='ready';
  }
  return out;
  });
 }
 async function handle(req,clientIp){
  try{
   const url=new URL(req.url),method=req.method;
   if(!url.pathname.startsWith('/api/'))return json(404,{error:'NOT_FOUND'});
   // The health endpoint is cheap and does not consume per-client quotas or scan rows.
   if(method==='GET'&&url.pathname==='/api/health')return json(200,{service:'rankripple-rooms',version:2});
   limiter(clientIp,method==='GET'?'read':'write');clean();
   if(method==='GET'&&url.pathname==='/api/city/history'){return json(200,cityHistory(url.searchParams.get('regionId')));}
   if(url.pathname==='/api/city'){
    if(method==='GET'){
     const study=cityStudy(url.searchParams.get('regionId'),url.searchParams.get('datasetEdition'));
     return json(200,cityState(study,cityToken(req,true)));
    }
    if(method==='POST'){
     const body=await readJSON(req);consent(body);const tokenHash=cityToken(req);
     const study=studies.find(s=>s.base.id===body.regionId&&s.regions.some(r=>r.edition===body.edition));
     if(!study)problem(409,'EDITION_MISMATCH');
     const region=study.regions.find(r=>r.edition===body.edition);
     if(!GroupCore.validRecords(region,body.records))problem(400,'INVALID_CHOICES');
     const submission=JSON.stringify(GroupCore.normalizeRecords(region,body.records));
     const result=atomic(()=>{
      const now=clock(),weekStart=CityCore.weekStart(now);
      const existing=db.prepare('SELECT edition,submission FROM city_choices WHERE token_hash=? AND study_id=? AND week_start=? AND expires>?').get(tokenHash,study.id,weekStart,now);
      if(existing){
       if(existing.edition!==region.edition||existing.submission!==submission)problem(409,'CITY_ALREADY_SUBMITTED');
       return cityState(study,tokenHash,now); // identical retry does not increment counts
      }
      if(db.prepare('SELECT COUNT(*) AS n FROM city_choices').get().n>=CityCore.MAX_RECORDS)problem(503,'CITY_LIMIT');
      db.prepare('INSERT INTO city_choices VALUES(?,?,?,?,?,?,?)').run(tokenHash,study.id,region.edition,submission,now,now+CityCore.RETENTION_DAYS*CityCore.DAY,weekStart);
      invalidatePublic();return cityState(study,tokenHash,now);
     });return json(200,result);
    }
    if(method==='DELETE'){
     const tokenHash=cityToken(req);atomic(()=>db.prepare('DELETE FROM city_choices WHERE token_hash=?').run(tokenHash));invalidatePublic();
     return json(200,{withdrawn:true});
    }
    problem(405,'METHOD_NOT_ALLOWED');
   }
   if(method==='POST'&&url.pathname==='/api/rooms'){
    const body=await readJSON(req);consent(body);const region=catalog.find(r=>r.id===body.regionId&&r.edition===body.edition);
    if(!region)problem(409,'EDITION_MISMATCH');
    const result=atomic(()=>{
     if(db.prepare('SELECT COUNT(*) AS n FROM rooms').get().n>=MAX_ROOMS)problem(503,'ROOM_LIMIT');
     let code;do{code=randomBytes(6).toString('hex').toUpperCase()}while(db.prepare('SELECT 1 FROM rooms WHERE code=?').get(code));
     const now=clock();db.prepare('INSERT INTO rooms VALUES(?,?,?,?,?,?)').run(code,region.id,region.edition,JSON.stringify(region),now,now+ROOM_TTL);
     return newMember(room(code));
    });return json(201,result);
   }
   const match=url.pathname.match(/^\/api\/rooms\/([A-F0-9]{12})(?:\/(join|submit|member|community))?$/);
   if(!match||!codePattern.test(match[1]))problem(404,'NOT_FOUND');
   const [,code,action]=match;
   if(method==='GET'&&!action){const r=room(code);return json(200,req.headers.get('authorization')?state(r,member(req,code)):meta(r));}
   if(method==='POST'&&action==='join'){const body=await readJSON(req);consent(body);const result=atomic(()=>{const r=room(code);if(body.edition!==r.edition)problem(409,'EDITION_MISMATCH');return newMember(r)});return json(201,result);}
   if(method==='POST'&&action==='submit'){
    const body=await readJSON(req);
    const result=atomic(()=>{const r=room(code),u=member(req,code),region=JSON.parse(r.snapshot);
     if(body.edition!==r.edition)problem(409,'EDITION_MISMATCH');
     if(!GroupCore.validRecords(region,body.records))problem(400,'INVALID_CHOICES');
     const submission=JSON.stringify(GroupCore.normalizeRecords(region,body.records));
     if(u.submission!==null&&u.submission!==submission)problem(409,'ALREADY_SUBMITTED');
     if(u.submission===null)db.prepare('UPDATE members SET submission=?,submitted=? WHERE token_hash=?').run(submission,clock(),u.token_hash);
     return state(r,{...u,submission});
    });return json(200,result);
   }
   if(method==='POST'&&action==='community'){
    const body=await readJSON(req);
    const result=atomic(()=>{const r=room(code),u=member(req,code);
     if(body.edition!==r.edition)problem(409,'EDITION_MISMATCH');
     if(u.submission===null)problem(409,'SUBMISSION_REQUIRED');
     if(typeof body.optIn!=='boolean')problem(400,'CONSENT_REQUIRED');
     const flag=body.optIn?1:0;
     db.prepare('UPDATE members SET community_opt_in=? WHERE token_hash=?').run(flag,u.token_hash);
     return state(r,{...u,community_opt_in:flag});
    });return json(200,result);
   }
   if(method==='DELETE'&&action==='member'){atomic(()=>{room(code);const u=member(req,code);db.prepare('DELETE FROM members WHERE token_hash=?').run(u.token_hash)});return json(200,{withdrawn:true});}
   problem(405,'METHOD_NOT_ALLOWED');
  }catch(e){if(e instanceof Problem)return json(e.status,{error:e.code});console.error('Room server internal error',e?.name);return json(500,{error:'INTERNAL_ERROR'})}
 }
 return {handle,clean};
}
