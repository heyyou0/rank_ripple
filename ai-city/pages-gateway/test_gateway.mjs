import assert from 'node:assert/strict';
import test from 'node:test';
import gateway from './public/_worker.js';
const origin='https://rank-ripple.pages.dev', old='https://rankripple.sooinkim2084.workers.dev';
const req=(p,opts)=>new Request(origin+p,opts);
const binding=fn=>({RANKRIPPLE_ORIGIN:{fetch:fn}});
test('all app/SEO links and canonical address rewritten, CSP retained, stale entity headers removed',async()=>{
 const r=await gateway.fetch(req('/?room=ABC',{headers:{'If-None-Match':'"old"'}}),binding(async q=>{
  assert.equal(q.url,origin+'/?room=ABC');
  assert.equal(q.headers.get('if-none-match'),null);
  return new Response('<link rel="canonical" href="'+old+'/"><a href="'+old+'/cafes/">AI</a>',{headers:{'content-type':'text/html','etag':'"old"','content-length':'100','content-security-policy':"frame-ancestors 'none'"}});
 }));
 assert.equal(r.status,200);
 const html=await r.text();assert.ok(html.includes(origin+'/cafes/'));assert.ok(!html.includes(old));
 assert.equal(r.headers.get('etag'),null);assert.equal(r.headers.get('content-length'),null);
 assert.equal(r.headers.get('content-security-policy'),"frame-ancestors 'none'");
});
test('API methods, bearer tokens, query and payload reach the existing Worker unchanged; forged internal header removed',async()=>{
 const response=new Response('{"private":true}',{status:201,headers:{'cache-control':'no-store','content-type':'application/json'}});
 const r=await gateway.fetch(req('/api/rooms?foo=1',{method:'POST',headers:{authorization:'Bearer fake-token','content-type':'application/json','cf-connecting-ip':'192.0.2.1','x-rankripple-client-ip':'forged'},body:'{"consent":true}'}),binding(async q=>{
  assert.equal(q.url,origin+'/api/rooms?foo=1');assert.equal(q.method,'POST');assert.equal(q.headers.get('authorization'),'Bearer fake-token');
  assert.equal(q.headers.get('cf-connecting-ip'),'192.0.2.1');assert.equal(q.headers.get('x-rankripple-client-ip'),null);
  assert.equal(await q.text(),'{"consent":true}');return response;
 }));
 assert.equal(r,response);assert.equal(r.status,201);assert.equal(await r.text(),'{"private":true}');
});
test('preview URLs blocked before any upstream call, missing service fails closed',async()=>{
 const env=binding(()=>{throw Error('should not call')});
 assert.equal((await gateway.fetch(new Request('https://preview.rank-ripple.pages.dev/api/rooms',{method:'POST'}),env)).status,404);
 assert.equal((await gateway.fetch(req('/'),{})).status,503);
 assert.equal((await gateway.fetch(req('/api/health'),env)).status,503);
});
test('release and binary assets stay byte-for-byte unmodified; legacy-origin redirects stay on Pages',async()=>{
 const release=new Response('{"sha":"abc"}',{headers:{'content-type':'application/json'}});
 assert.equal(await gateway.fetch(req('/release.json'),binding(()=>release)),release);
 const image=new Response(new Uint8Array([1,2,3]),{headers:{'content-type':'image/png'}});
 assert.equal(await gateway.fetch(req('/og/home.png'),binding(()=>image)),image);
 const redirect=await gateway.fetch(req('/cafes'),binding(()=>new Response(null,{status:301,headers:{location:old+'/cafes/'}})));
 assert.equal(redirect.headers.get('location'),origin+'/cafes/');
 const xml=await gateway.fetch(req('/sitemap.xml'),binding(()=>new Response('<loc>'+old+'/</loc>',{headers:{'content-type':'application/xml'}})));
 assert.equal(await xml.text(),'<loc>'+origin+'/</loc>');
});
