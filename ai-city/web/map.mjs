// Presentation-only geometry. Never changes simulated locations or counts.
const mapClamp=(x,a,b)=>Math.min(b,Math.max(a,x));
export function mapLabel(shop,index){return (shop.group==='comparison'?'C':'')+String(index+1).padStart(2,'0');}
export function mapViewport(cssWidth,mobile=false){
 const width=Math.max(180,Math.round(cssWidth||520));
 const height=Math.max(350,Math.round(width*(mobile?1.02:.82)));
 return {width,height};
}
function mapFrame(width,height){
 const size=Math.min(width-24,height-64),left=(width-size)/2,top=26+(height-64-size)/2;
 return {size,left,top,right:left+size,bottom:top+size};
}
export function mapPoint(frame,p){return [frame.left+p.x*frame.size,frame.top+p.y*frame.size];}
const labelWidth=68,labelHeight=23,labelGap=3;
const overlaps=(a,b,gap=0)=>Math.abs(a.x-b.x)<(a.w+b.w)/2+gap&&Math.abs(a.y-b.y)<(a.h+b.h)/2+gap;
function labelSlot(x,y){return{x,y,w:labelWidth,h:labelHeight};}
function cost(p,l){return (p.x-l.x)**2+(p.y-l.y)**2;}
function validSlot(l,width,height,markers){
 return l.x-l.w/2>=5&&l.x+l.w/2<=width-5&&l.y-l.h/2>=25&&l.y+l.h/2<=height-34
  &&!markers.some(m=>overlaps(l,{...m,w:10,h:10},2));
}
// Every label has a leader to its exact marker. Positions are independent of
// counts/scenario, so mobile A/B toggles never reshuffle labels.
export function layoutMap(shops,width,height){
 const frame=mapFrame(width,height);
 const markers=shops.map((shop,index)=>{const [x,y]=mapPoint(frame,shop);return {index,x,y};});
 const slots=[];
 for(let y=25+labelHeight/2;y<=height-34-labelHeight/2;y+=labelHeight+labelGap){
  for(let x=5+labelWidth/2;x<=width-5-labelWidth/2;x+=labelWidth+labelGap){
   const l=labelSlot(x,y);if(validSlot(l,width,height,markers))slots.push(l);
  }
 }
 // Minimum total squared leader length when the grid can fit every shop.
 // Rectangular Hungarian matching: rows=markers, columns=available slots.
 const assigned=new Set(),used=new Set(),labels=[];
 if(slots.length>=markers.length&&markers.length){
  const n=markers.length,m=slots.length,u=Array(n+1).fill(0),v=Array(m+1).fill(0),p=Array(m+1).fill(0),way=Array(m+1).fill(0);
  for(let i=1;i<=n;i++){
   p[0]=i;let j0=0;const minv=Array(m+1).fill(Infinity),seen=Array(m+1).fill(false);
   do{
    seen[j0]=true;const i0=p[j0];let delta=Infinity,j1=0;
    for(let j=1;j<=m;j++)if(!seen[j]){
     const c=cost(markers[i0-1],slots[j-1])-u[i0]-v[j];
     if(c<minv[j]){minv[j]=c;way[j]=j0;}
     if(minv[j]<delta){delta=minv[j];j1=j;}
    }
    for(let j=0;j<=m;j++)if(seen[j]){u[p[j]]+=delta;v[j]-=delta;}else minv[j]-=delta;
    j0=j1;
   }while(p[j0]!==0);
   do{const j1=way[j0];p[j0]=p[j1];j0=j1;}while(j0!==0);
  }
  for(let j=1;j<=m;j++)if(p[j]){
   const index=p[j]-1;labels.push({...slots[j-1],index});assigned.add(index);
  }
 }else{
  const pairs=[];
  for(const m of markers)for(let k=0;k<slots.length;k++)pairs.push({index:m.index,k,d:cost(m,slots[k])});
  pairs.sort((a,b)=>a.d-b.d||a.index-b.index||a.k-b.k);
  for(const p of pairs){
   if(assigned.has(p.index)||used.has(p.k))continue;
   labels.push({...slots[p.k],index:p.index});assigned.add(p.index);used.add(p.k);
  }
 }
 // On unusually small or dense maps try additional positions, rejecting overlaps.
 for(const m of markers.filter(m=>!assigned.has(m.index))){
  const candidates=[];
  for(const r of [20,30,45,60,80,100,130])for(let i=0;i<16;i++){
   const a=i*Math.PI/8-Math.PI/2,l=labelSlot(m.x+r*Math.cos(a),m.y+r*Math.sin(a));
   if(validSlot(l,width,height,markers)&&!labels.some(p=>overlaps(p,l,labelGap)))candidates.push(l);
  }
  candidates.sort((a,b)=>cost(m,a)-cost(m,b));
  if(candidates.length){labels.push({...candidates[0],index:m.index});assigned.add(m.index);}
 }
 // Shorten leaders locally, starting with the most displaced marker.
 for(let pass=0;pass<2;pass++){
  const order=[...labels].sort((a,b)=>cost(markers[b.index],b)-cost(markers[a.index],a));
  for(const l of order){
   const m=markers[l.index],candidates=[];
   for(const r of [18,24,32,45,60,80,100,130])for(let i=0;i<16;i++){
    const angle=i*Math.PI/8,slot=labelSlot(m.x+r*Math.cos(angle),m.y+r*Math.sin(angle));
    if(cost(m,slot)<cost(m,l)&&validSlot(slot,width,height,markers)&&!labels.some(o=>o!==l&&overlaps(o,slot,labelGap)))candidates.push(slot);
   }
   candidates.sort((a,b)=>cost(m,a)-cost(m,b));
   if(candidates.length)Object.assign(l,candidates[0]);
  }
 }
 labels.sort((a,b)=>a.index-b.index);
 return {width,height,frame,markers,labels,omitted:markers.length-labels.length};
}
export function pickMapShop(layout,x,y){
 // Hit the displayed label first; otherwise the closest actual position within
 // a 44 CSS px touch area. A native selector also exposes every store.
 const label=layout.labels.find(l=>Math.abs(l.x-x)<=l.w/2+2&&Math.abs(l.y-y)<=l.h/2+2);
 if(label)return label.index;
 const nearest=layout.markers.map(m=>({index:m.index,d:(m.x-x)**2+(m.y-y)**2})).sort((a,b)=>a.d-b.d||a.index-b.index)[0];
 return nearest&&nearest.d<=22**2?nearest.index:null;
}
function mapScale(frame,spanMeters){
 const target=spanMeters/frame.size*64,base=10**Math.floor(Math.log10(target));
 const step=[1,2,5,10].map(n=>n*base).reduce((a,b)=>Math.abs(a-target)<Math.abs(b-target)?a:b);
 return {step,px:step/spanMeters*frame.size};
}
// The label rank is based only on the current scenario's simulated counts.
// Break ties by the existing shop order, without changing selection or layout.
const rankColors=['#9b761e','#667481','#986745'];
const rankFills=['#ead7a5','#d8dee4','#e3c5ad'];
export function renderFlowMap(ctx,layout,world,scenario,progress=1,selected=-1){
 const {width:W,height:H,frame,markers,labels}=layout;
 const geo=world.geometry.mode==='geo',point=p=>mapPoint(frame,p);
 const topThree=new Map(scenario.counts.map((n,i)=>({n,i})).sort((a,b)=>b.n-a.n||a.i-b.i).slice(0,3).map(({i},rank)=>[i,rank]));
 ctx.clearRect(0,0,W,H);ctx.fillStyle='#f8f5eb';ctx.fillRect(0,0,W,H);
 ctx.fillStyle=geo?'#efeddf':'#e6e2cf';ctx.fillRect(frame.left,frame.top,frame.size,frame.size);
 const scale=geo?mapScale(frame,world.geometry.spanMeters):null;
 const grid=geo?scale.px:frame.size/5;
 ctx.strokeStyle='#d1d3c5';ctx.lineWidth=1;
 for(let p=0;p<frame.size;p+=grid){
  ctx.beginPath();ctx.moveTo(frame.left+p,frame.top);ctx.lineTo(frame.left+p,frame.bottom);ctx.stroke();
  ctx.beginPath();ctx.moveTo(frame.left,frame.top+p);ctx.lineTo(frame.right,frame.top+p);ctx.stroke();
 }
 ctx.strokeStyle='#a8b09e';ctx.strokeRect(frame.left,frame.top,frame.size,frame.size);
 ctx.fillStyle='#20382d';ctx.font='600 12px system-ui';ctx.textAlign='left';
 ctx.fillText(geo?'↑ 북쪽':'가상 격자',10,17);
 ctx.fillText(geo?scale.step+'m':'가상 배치 · 거리 단위 없음',10,H-15);
 if(geo){
  ctx.strokeStyle='#20382d';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(10,H-9);ctx.lineTo(10+scale.px,H-9);ctx.stroke();
 }
 // Destination halos and consumer dots are visual encodings, not store footprints.
 for(const m of markers){
  const n=scenario.counts[m.index],s=world.shops[m.index],r=Math.min(30,7+Math.sqrt(n)*1.8);
  ctx.beginPath();ctx.arc(m.x,m.y,r,0,Math.PI*2);ctx.fillStyle=n>s.capacity?'#df9d7866':'#a8c3a872';ctx.fill();
  if(n>s.capacity){ctx.strokeStyle='#b84b29';ctx.lineWidth=1.6;ctx.stroke();}
 }
 const ordinal=world.shops.map(()=>0);
 for(const a of scenario.choices){
  const m=markers[a.shop],n=scenario.counts[a.shop],theta=ordinal[a.shop]*2.399963,radius=Math.min(28,6+Math.sqrt(++ordinal[a.shop])*3);
  const [ax,ay]=point(a),tx=mapClamp(m.x+Math.sin(theta)*radius,frame.left+2,frame.right-2),ty=mapClamp(m.y+Math.cos(theta)*radius,frame.top+2,frame.bottom-2);
  const phase=mapClamp((progress-(a.id%14)*.012)/.83,0,1),smooth=phase*phase*(3-2*phase);
  ctx.beginPath();ctx.arc(ax+(tx-ax)*smooth,ay+(ty-ay)*smooth,n>70?2:2.5,0,Math.PI*2);
  ctx.fillStyle=a.usesAI?'#b84b29':'#246b51';ctx.fill();
 }
 // Thin leaders below point and label surfaces. Highlight selected store in both A/B.
 for(const l of labels){
  const m=markers[l.index],on=l.index===selected;ctx.strokeStyle=on?'#20382d':'#748276';ctx.lineWidth=on?2:1;
  ctx.beginPath();ctx.moveTo(m.x,m.y);ctx.lineTo(l.x,l.y);ctx.stroke();
 }
 for(const m of markers){
  const s=world.shops[m.index],on=m.index===selected;
  if(on){ctx.beginPath();ctx.arc(m.x,m.y,11,0,Math.PI*2);ctx.strokeStyle='#20382d';ctx.lineWidth=2.5;ctx.stroke();}
  ctx.fillStyle=s.group==='comparison'?'#356c8a':'#20382d';ctx.strokeStyle='#fdfbf4';ctx.lineWidth=1.5;
  if(s.group==='comparison'){ctx.fillRect(m.x-4.5,m.y-4.5,9,9);ctx.strokeRect(m.x-4.5,m.y-4.5,9,9);}
  else{ctx.beginPath();ctx.arc(m.x,m.y,4.5,0,Math.PI*2);ctx.fill();ctx.stroke();}
 }
 for(const l of labels){
  const s=world.shops[l.index],n=scenario.counts[l.index],on=l.index===selected,rank=topThree.get(l.index);
  ctx.fillStyle=on?'#20382d':rank!==undefined?rankFills[rank]:'#fdfbf4';ctx.strokeStyle=rank!==undefined?rankColors[rank]:on?'#20382d':n>s.capacity?'#b84b29':s.group==='comparison'?'#356c8a':'#657469';
  ctx.lineWidth=on||rank!==undefined?2:1.1;ctx.fillRect(l.x-l.w/2,l.y-l.h/2,l.w,l.h);ctx.strokeRect(l.x-l.w/2,l.y-l.h/2,l.w,l.h);
  ctx.fillStyle=on?'#ffffff':'#20382d';ctx.font='600 12px system-ui';ctx.textAlign='center';
  ctx.fillText(mapLabel(s,l.index)+'·'+Math.round(n*progress)+'명',l.x,l.y+4,l.w-4);
 }
}
