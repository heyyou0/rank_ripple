// Lightweight integration smoke test with a mocked DOM/canvas. This is not a real-browser visual test.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('UI initializes, draws both maps, changes region, source, geometry, and resets',async()=>{
 const html=readFileSync(new URL('../web/index.html',import.meta.url),'utf8');
 class E {
  constructor(){this.children=[];this.events={};this.style={};this.width=520;this.height=390;this.option=new Proxy({},{});}
  append(...children){this.children.push(...children);}
  replaceChildren(...children){this.children=children;}
  setAttribute(){}
  querySelector(){return this.option;}
  addEventListener(event,callback){this.events[event]=callback;}
  focus(){}
  getContext(){return new Proxy({},{get:(_target,key)=>typeof key==='string'?()=>{}:undefined,set:()=>true});}
 }
 const elements=Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],new E()]));
 const data=filename=>JSON.parse(readFileSync(new URL('../web/data/'+filename,import.meta.url)));
 globalThis.document={getElementById:id=>elements[id],createElement:()=>new E(),createTextNode:text=>text,querySelectorAll:()=>[]};
 globalThis.location={search:'',href:'http://localhost:8000/'};
 globalThis.fetch=async path=>({ok:true,json:async()=>data(path.split('/').pop())});
 globalThis.cancelAnimationFrame=()=>{};
 globalThis.requestAnimationFrame=()=>1;
 globalThis.matchMedia=()=>({matches:true});
 await import('../web/app.mjs');
 assert.match(elements['data-status'].textContent,/GenRank API v2/);
 assert.equal(elements['model-rows'].children.length,elements.source.children.length);
 assert.equal(elements['shops'].children.length,10);
 elements.source.value=elements.source.children.at(-1).value;elements.source.events.change();
 assert.match(elements['data-status'].textContent,/답변/);
 elements.region.value='seoul-gangnam';elements.region.events.change();
 assert.match(elements.observation.textContent,/강남/);
 elements.geometry.value='synthetic';elements.geometry.events.change();
 assert.match(elements['geo-legend'].textContent,/아님/);
 assert.match(elements['metrics'].children[3].children[1].textContent,/가상 단위/);
 elements.reset.events.click();
 assert.equal(elements.source.value,'all');
 assert.match(elements['data-status'].textContent,/전체 4주 집계/);
 if(elements.geometry.value==='geo')assert.match(elements['metrics'].children[3].children[1].textContent,/m$/);
});
