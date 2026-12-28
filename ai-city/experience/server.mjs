import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,mkdirSync} from 'node:fs';
import {Readable} from 'node:stream';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createBackend} from './backend.mjs';
const HERE=path.dirname(fileURLToPath(import.meta.url));
const pageHeaders={'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"};
export function createRoomServer({database=':memory:',editionPath=path.join(HERE,'edition.json'),previewPath=path.join(HERE,'preview.html'),clock=()=>Date.now(),enableRateLimit=true}={}){
 const bundle=JSON.parse(readFileSync(editionPath,'utf8')),preview=readFileSync(previewPath),db=new DatabaseSync(database);
 db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
 if(database!==':memory:')db.exec('PRAGMA journal_mode=WAL;');
 const atomic=fn=>{db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v}catch(e){db.exec('ROLLBACK');throw e}};
 const backend=createBackend({bundle,db,atomic,clock,enableRateLimit});
 const timer=setInterval(()=>backend.clean(true),60*60*1000);timer.unref();
 const server=http.createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://localhost');
   if(req.method==='GET'&&(url.pathname==='/'||url.pathname==='/preview.html')){res.writeHead(200,pageHeaders);res.end(preview);return}
   const options={method:req.method,headers:req.headers};
   if(req.method!=='GET'&&req.method!=='HEAD'){options.body=Readable.toWeb(req);options.duplex='half'}
   const response=await backend.handle(new Request(url,options),req.socket.remoteAddress);
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }catch(e){console.error('HTTP adapter error',e?.name);if(!res.headersSent){res.writeHead(500,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({error:'INTERNAL_ERROR'}))}else res.destroy()}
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
