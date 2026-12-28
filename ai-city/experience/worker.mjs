import {DurableObject} from 'cloudflare:workers';
import edition from './edition.json';
import {createBackend} from './backend.mjs';

// A single stable, SQLite-backed object keeps the current room/city quotas and
// withdrawal semantics globally consistent. Never change the object name on deploy.
const OBJECT_NAME='rankripple-store-v1';
const CLEANUP_MS=60*60*1000;
const ipPattern=/^[0-9a-fA-F:.]{1,64}$/;
const allowedAPI=/^\/api\/(?:health|city(?:\/history)?|rooms(?:\/[A-F0-9]{12}(?:\/(?:join|submit|member|community))?)?)$/;
function error(status,code){
 return Response.json({error:code},{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
}

// Consume every cursor before returning, and use transactionSync rather than
// raw BEGIN/COMMIT (Cloudflare's SQL API does not permit explicit SQL transactions).
function sqlAdapter(storage){
 const sql=storage.sql;
 return {
  exec(query){sql.exec(query).toArray()},
  prepare(query){return {
   all(...params){return sql.exec(query,...params).toArray()},
   get(...params){return sql.exec(query,...params).toArray()[0]},
   run(...params){sql.exec(query,...params).toArray()}
  }}
 };
}
export class RankRippleStore extends DurableObject{
 constructor(ctx,env){
  super(ctx,env);this.ctx=ctx;
  ctx.blockConcurrencyWhile(async()=>{
   const db=sqlAdapter(ctx.storage),atomic=fn=>ctx.storage.transactionSync(fn);
   // Only the Node adapter imports databases older than this Worker deployment.
   // Durable Object data starts with the current schema and is preserved by the
   // same class, migration tag, and object identity on subsequent deployments.
   this.backend=atomic(()=>createBackend({bundle:edition,db,atomic,legacyMigration:false,cleanupIntervalMs:60000,cacheMs:15000}));
   if(await ctx.storage.getAlarm()===null)await ctx.storage.setAlarm(Date.now()+CLEANUP_MS);
  });
 }
 async fetch(request){
  // Internal header is overwritten by the public ingress Worker. No raw IP is stored on disk.
  const ip=request.headers.get('x-rankripple-client-ip')||'';
  return this.backend.handle(request,ipPattern.test(ip)?ip:'unknown');
 }
 async alarm(){
  this.backend.clean(true);
  await this.ctx.storage.setAlarm(Date.now()+CLEANUP_MS);
 }
}

export default {
 async fetch(request,env){
  const url=new URL(request.url);
  if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(request);
  if(!allowedAPI.test(url.pathname))return error(404,'NOT_FOUND');
  // Do not allow browser-supplied X-Forwarded-For or internal header to bypass the limiter.
  const headers=new Headers(request.headers),ip=headers.get('CF-Connecting-IP')||'';
  headers.set('x-rankripple-client-ip',ipPattern.test(ip)?ip:'unknown');
  const id=env.RANKRIPPLE_STORE.idFromName(OBJECT_NAME);
  const stub=env.RANKRIPPLE_STORE.get(id);
  try{return await stub.fetch(new Request(request,{headers}))}
  catch(e){console.error('RankRipple storage unavailable',e?.name);return error(503,'STORAGE_UNAVAILABLE')}
 }
};
