import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,createHash} from 'node:crypto';
import {readFileSync,mkdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import GroupCore from './group_core.cjs';
const HERE=path.dirname(fileURLToPath(import.meta.url));
const ROOM_TTL=14*24*3600*1000,MAX_ROOMS=200,MAX_BODY=4096;
const codePattern=/^[A-F0-9]{12}$/, tokenPattern=/^[a-f0-9]{64}$/;
const hash=s=>createHash('sha256').update(s).digest('hex');
const issueToken=()=>randomBytes(32).toString('hex');
class Problem extends Error{constructor(status,code){super(code);this.status=status;this.code=code}}
const problem=(status,code)=>{throw new Problem(status,code)};
function send(res,status,body){
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});res.end(JSON.stringify(body));
}
async function readJSON(req){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))problem(415,'JSON_REQUIRED');
 const declared=Number(req.headers['content-length']);if(Number.isFinite(declared)&&declared>MAX_BODY)problem(413,'BODY_TOO_LARGE');
 let total=0,parts=[];for await(const chunk of req){total+=chunk.length;if(total>MAX_BODY)problem(413,'BODY_TOO_LARGE');parts.push(chunk)}
 try{const data=JSON.parse(Buffer.concat(parts).toString('utf8'));if(!data||typeof data!=='object'||Array.isArray(data))throw Error();return data}catch{problem(400,'BAD_JSON')}
}
export function createRoomServer({database=':memory:',editionPath=path.join(HERE,'edition.json'),previewPath=path.join(HERE,'preview.html'),clock=()=>Date.now(),enableRateLimit=true}={}){
 const catalog=JSON.parse(readFileSync(editionPath,'utf8')).regions.filter(r=>!r.unavailable);
 const preview=readFileSync(previewPath);
 const db=new DatabaseSync(database);
 db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
 if(database!==':memory:')db.exec('PRAGMA journal_mode=WAL;');
 db.exec(`
 CREATE TABLE IF NOT EXISTS rooms(code TEXT PRIMARY KEY,region_id TEXT NOT NULL,edition TEXT NOT NULL,snapshot TEXT NOT NULL,created INTEGER NOT NULL,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS members(token_hash TEXT PRIMARY KEY,room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,joined INTEGER NOT NULL,submission TEXT,submitted INTEGER);
 CREATE INDEX IF NOT EXISTS room_members ON members(room_code);
 CREATE INDEX IF NOT EXISTS room_expiry ON rooms(expires);
 `);
 const clean=()=>db.prepare('DELETE FROM rooms WHERE expires<=?').run(clock());
 clean();const timer=setInterval(clean,60*60*1000);timer.unref();
 const rate=new Map();
 const limiter=(req,kind)=>{
  if(!enableRateLimit)return;
  const now=clock(),ip=req.socket.remoteAddress||'unknown',key=ip+':'+kind,limit=kind==='write'?35:180;
  if(rate.size>10000)for(const [k,v] of rate)if(v.until<=now)rate.delete(k);
  if(rate.size>12000&&!rate.has(key))problem(429,'RATE_LIMIT');
  let entry=rate.get(key);if(!entry||entry.until<=now){entry={n:0,until:now+60000};rate.set(key,entry)}
  if(++entry.n>limit)problem(429,'RATE_LIMIT');
 };
 function room(code){const r=db.prepare('SELECT * FROM rooms WHERE code=? AND expires>?').get(code,clock());if(!r)problem(404,'ROOM_NOT_FOUND');return r}
 function member(req,code){
  const token=(req.headers.authorization||'').match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if(!token||!tokenPattern.test(token))problem(401,'MEMBER_REQUIRED');
  const u=db.prepare('SELECT * FROM members WHERE room_code=? AND token_hash=?').get(code,hash(token));if(!u)problem(401,'MEMBER_REQUIRED');return u;
 }
 function meta(r){
  const region=JSON.parse(r.snapshot);
  return{code:r.code,region,edition:r.edition,createdAt:r.created,expiresAt:r.expires,maxMembers:GroupCore.MAX_MEMBERS};
 }
 function state(r,u){
  const completed=db.prepare('SELECT submission FROM members WHERE room_code=? AND submission IS NOT NULL ORDER BY token_hash').all(r.code);
  const joined=db.prepare('SELECT COUNT(*) AS n FROM members WHERE room_code=?').get(r.code).n;
  const region=JSON.parse(r.snapshot);
  return{...meta(r),joined,completed:completed.length,submitted:u.submission!==null,
   aggregate:u.submission!==null&&completed.length>=2?GroupCore.aggregate(region,completed.map(x=>JSON.parse(x.submission))):null};
 }
 function newMember(r){
  const count=db.prepare('SELECT COUNT(*) AS n FROM members WHERE room_code=?').get(r.code).n;
  if(count>=GroupCore.MAX_MEMBERS)problem(409,'ROOM_FULL');
  const token=issueToken(),tokenHash=hash(token);
  db.prepare('INSERT INTO members(token_hash,room_code,joined) VALUES(?,?,?)').run(tokenHash,r.code,clock());
  return{token,room:state(r,{submission:null})};
 }
 function atomic(fn){db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v}catch(e){db.exec('ROLLBACK');throw e}}
 function consent(body){if(body.consent!==true)problem(400,'CONSENT_REQUIRED');}
 const server=http.createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://localhost'),method=req.method;
   if(method==='GET'&&(url.pathname==='/'||url.pathname==='/preview.html')){
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"});res.end(preview);return;
   }
   if(!url.pathname.startsWith('/api/')){send(res,404,{error:'NOT_FOUND'});return}
   limiter(req,method==='GET'?'read':'write');clean();
   if(method==='GET'&&url.pathname==='/api/health'){send(res,200,{service:'rankripple-rooms',version:1});return}
   if(method==='POST'&&url.pathname==='/api/rooms'){
    const body=await readJSON(req);consent(body);const region=catalog.find(r=>r.id===body.regionId&&r.edition===body.edition);
    if(!region)problem(409,'EDITION_MISMATCH');
    const result=atomic(()=>{
     if(db.prepare('SELECT COUNT(*) AS n FROM rooms').get().n>=MAX_ROOMS)problem(503,'ROOM_LIMIT');
     let code;do{code=randomBytes(6).toString('hex').toUpperCase()}while(db.prepare('SELECT 1 FROM rooms WHERE code=?').get(code));
     const now=clock();db.prepare('INSERT INTO rooms VALUES(?,?,?,?,?,?)').run(code,region.id,region.edition,JSON.stringify(region),now,now+ROOM_TTL);
     return newMember(room(code));
    });send(res,201,result);return;
   }
   const match=url.pathname.match(/^\/api\/rooms\/([A-F0-9]{12})(?:\/(join|submit|member))?$/);
   if(!match||!codePattern.test(match[1]))problem(404,'NOT_FOUND');
   const [,code,action]=match;
   if(method==='GET'&&!action){const r=room(code);send(res,200,req.headers.authorization?state(r,member(req,code)):meta(r));return}
   if(method==='POST'&&action==='join'){const body=await readJSON(req);consent(body);const result=atomic(()=>{const r=room(code);if(body.edition!==r.edition)problem(409,'EDITION_MISMATCH');return newMember(r)});send(res,201,result);return}
   if(method==='POST'&&action==='submit'){
    const body=await readJSON(req);
    const result=atomic(()=>{const r=room(code),u=member(req,code),region=JSON.parse(r.snapshot);
     if(body.edition!==r.edition)problem(409,'EDITION_MISMATCH');
     if(!GroupCore.validRecords(region,body.records))problem(400,'INVALID_CHOICES');
     const submission=JSON.stringify(GroupCore.normalizeRecords(region,body.records));
     if(u.submission!==null&&u.submission!==submission)problem(409,'ALREADY_SUBMITTED');
     if(u.submission===null)db.prepare('UPDATE members SET submission=?,submitted=? WHERE token_hash=?').run(submission,clock(),u.token_hash);
     return state(r,{...u,submission});
    });send(res,200,result);return;
   }
   if(method==='DELETE'&&action==='member'){atomic(()=>{room(code);const u=member(req,code);db.prepare('DELETE FROM members WHERE token_hash=?').run(u.token_hash)});send(res,200,{withdrawn:true});return}
   problem(405,'METHOD_NOT_ALLOWED');
  }catch(e){if(e instanceof Problem){if(!res.headersSent)send(res,e.status,{error:e.code})}else{console.error('Room server internal error',e?.name);if(!res.headersSent)send(res,500,{error:'INTERNAL_ERROR'})}}
 });
 server.requestTimeout=15000;server.headersTimeout=10000;
 server.on('close',()=>{clearInterval(timer);db.close()});
 return server;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const dataDir=process.env.DATA_DIR||path.join(HERE,'data');mkdirSync(dataDir,{recursive:true});
 const server=createRoomServer({database:path.join(dataDir,'rooms.sqlite')});
 const port=Number(process.env.PORT||8000);
 server.listen(port,'0.0.0.0',()=>console.log('RankRipple room server listening on port '+port));
 for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>server.close(()=>process.exit(0)));
}
