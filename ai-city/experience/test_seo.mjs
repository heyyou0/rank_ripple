import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {evidence,homeMarkup,metadata,homeMeta,writeSeo,ORIGIN} from './seo.mjs';
const bundle=JSON.parse(fs.readFileSync(new URL('./edition.json',import.meta.url),'utf8'));
test('SEO: static pages, unique measured evidence, crawlable links and per-page share images',async()=>{
 const out=fs.mkdtempSync(path.join(os.tmpdir(),'rr-seo-'));
 try{
  const regions=evidence(bundle),count=regions.reduce((n,r)=>n+r.shops.length,0);
  await writeSeo(out,bundle);
  const read=p=>fs.readFileSync(path.join(out,p),'utf8');
  const sitemap=read('sitemap.xml'),urls=[...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]);
  assert.equal(urls.length,2+regions.length+count);assert.equal(new Set(urls).size,urls.length);
  assert.match(read('robots.txt'),/Allow: \/\nDisallow: \/api\/\nSitemap: https:\/\//);
  const home=homeMarkup(bundle),rootMeta=metadata(homeMeta);
  assert.match(home,/<h1>내가 고른 골목/);assert.match(home,/GenRank/);
  assert.match(rootMeta,/<link rel="canonical" href="https:\/\//);
  const preview=fs.readFileSync(new URL('./preview.html',import.meta.url),'utf8').split('<script>')[0];
  assert.match(preview,/<main id="main"[^>]*><section/);assert.match(preview,/<h1>내가 고른 골목/);
  assert.match(preview,/\/cafes\//);assert.doesNotMatch(preview,/__SEO_META__|__STATIC_HOME__/);
  const titles=new Set(),descriptions=new Set(),images=new Set();
  for(const url of urls){
   assert.ok(url.startsWith(ORIGIN+'/'));
   const html=url===ORIGIN+'/'?rootMeta+home:read(new URL(url).pathname.slice(1)+'index.html');
   const title=html.match(/<title>(.*?)<\/title>/)[1],description=html.match(/name="description" content="([^"]+)"/)[1];
   assert.ok(!titles.has(title));assert.ok(!descriptions.has(description));titles.add(title);descriptions.add(description);
   assert.ok(html.includes('rel="canonical" href="'+url+'"'));assert.match(html,/<h1>/);assert.match(html,/출처: GenRank.com/);assert.doesNotMatch(html,/noindex/);
   const image=html.match(/property="og:image" content="([^"]+)"/)[1];
   assert.ok(!images.has(image));images.add(image);
   const png=fs.readFileSync(path.join(out,new URL(image).pathname.slice(1)));
   assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.equal(png.readUInt32BE(16),1200);assert.equal(png.readUInt32BE(20),630);
   for(const hit of html.matchAll(/href="(\/cafes\/[a-zA-Z0-9\/-]*)"/g))assert.ok(urls.includes(ORIGIN+hit[1]),hit[1]);
  }
  for(const r of regions){
   assert.equal(r.shops.length,new Set(r.shops.map(s=>s.genrankId)).size);
   const regional=read('cafes/'+r.id+'/index.html');
   assert.ok(regional.includes(r.week)&&regional.includes(r.from_week));
   for(const s of r.shops){
    const page=read('cafes/'+r.id+'/shops/'+s.genrankId+'/index.html');
    assert.ok(page.includes(s.mentions+'/'+r.trials+'건'));assert.ok(page.includes(r.week));
    assert.ok(page.includes('지역')||page.includes(r.name));
    assert.ok(page.includes(r.question_url));assert.ok(s.appearances>=s.aiAppearances);
   }
  }
  assert.ok(!sitemap.includes('/api/')&&!sitemap.includes('/preview.html'));
 }finally{fs.rmSync(out,{recursive:true,force:true})}
});
test('SEO: updated catalogs deduplicate candidates, exclude unavailable regions and safely encode text',()=>{
 const clone=structuredClone(bundle);clone.regions[1].unavailable=true;
 assert.equal(evidence(clone).length,1);
 const html=metadata({title:'<x>"',description:'<&"',url:'/'});
 assert.ok(html.includes('&lt;x&gt;&quot;'));assert.ok(!html.includes('<x>'));
});
