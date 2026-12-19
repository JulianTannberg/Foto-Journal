'use strict'
const $=id=>document.getElementById(id), pages=[...document.querySelectorAll('article canvas')]
const months='Januar Februar März April Mai Juni Juli August September Oktober November Dezember'.split(' ')
months.forEach((m,i)=>$('month').add(new Option(m,String(i+1))))
$('month').value=new Date().getMonth()+1
const clamp=(v,l,h)=>Math.max(l,Math.min(v,h)),mm=n=>n.toFixed(1).replace('.',',')+' mm'
let state,chosen=null,printing=false,side=0,historyList=[],db,key,loading=false
const fresh=()=>({b:1.5,g:1,r:2,format:0,items:[],trees:[null,null]})
let mode='swap',variantCache=[null,null],uiSignature='',dragGhost=null,edgePlans=[[],[]]
function clearPositions(k){for(let p of state.items)if(k===undefined||p.side===k){delete p.x;delete p.y}}
function resetTrees(){state.trees=[null,null];variantCache=[null,null]}
function backup(){
 historyList.push({...state,trees:state.trees.map(copyTree),items:state.items.map(p=>({...p}))})
 if(historyList.length>8)historyList.shift()
}
function save(){
 if(!db||loading)return
 try{
 let t=db.transaction('months','readwrite'),id=key
 t.objectStore('months').put({...state,items:state.items.map(({img,...rest})=>rest)},id)
 $('status').textContent='Speichert …'
 t.oncomplete=()=>{if(id===key)$('status').textContent='✓ Lokal gespeichert'}
 t.onabort=()=>{$('status').textContent='Speichern fehlgeschlagen – Speicher prüfen'}
 }catch{$('status').textContent='Nicht gespeichert'}
}
function busy(v){loading=v;for(let i of ['month','year','add','book','sheet','swap','edges','place','left','right','shape'])$(i).disabled=v;$('edit').parentElement.inert=v;$('layouts').inert=v}
async function decode(blob){
 const img=new Image(),url=URL.createObjectURL(blob)
 try{img.src=url;await img.decode();return img}finally{URL.revokeObjectURL(url)}
}
async function openMonth(){
 busy(true);key=$('year').value+'-'+$('month').value.padStart(2,'0')
 chosen=null;historyList=[];state=fresh();$('msg').textContent=''
 try{
 if(db){
 let obj=await new Promise((ok,no)=>{let q=db.transaction('months').objectStore('months').get(key);q.onsuccess=()=>ok(q.result);q.onerror=no})
 if(obj){for(let p of obj.items)p.img=await decode(p.blob);state={...fresh(),...obj}}
 variantCache=[null,null];uiSignature='';setMode('swap',false)
 $('status').textContent=obj?'✓ Lokal gespeichert':'Nur auf diesem Gerät'
 }
 }catch{$('status').textContent='Laden fehlgeschlagen · bitte neu öffnen';db=null}
 busy(false);showSide(0);refresh(false)
}
$('month').onchange=openMonth
$('year').onchange=()=>{$('year').value=clamp(Math.round(+$('year').value||2026),1900,2200);openMonth()}
$('add').onclick=()=>$('pick').click()
$('pick').onchange=async e=>{
 let files=[...e.target.files];e.target.value='';if(!files.length)return
 busy(true);backup();let fail=0
 for(let [i,file] of files.entries()){
 $('msg').textContent='Foto '+(i+1)+' von '+files.length
 try{
 if(state.items.length>=40){fail++;continue}
 let img=await decode(file),s=Math.min(1,1800/Math.max(img.width,img.height)),c=document.createElement('canvas')
 c.width=Math.round(img.width*s);c.height=Math.round(img.height*s)
 c.getContext('2d').drawImage(img,0,0,c.width,c.height)
 let blob=await new Promise(ok=>c.toBlob(ok,'image/jpeg',.92))
 c.width=0;img=await decode(blob)
 state.items.push({img,blob,u:.5,v:.5,z:1})
 }catch{fail++}
 }
 distribute();busy(false);refresh()
 if(fail)$('msg').textContent=fail+' übersprungen. Maximal 40 Fotos pro Monat, bitte JPG oder PNG verwenden.'
}
function distribute(){state.items.forEach((p,i)=>{p.side=+(i>=Math.ceil(state.items.length/2))});clearPositions();resetTrees();chosen=null;showSide(0)}
function showSide(n){side=n;pages.forEach((c,i)=>{c.classList.toggle('off',i!==n);c.classList.toggle('active',i===n);$(i?'right':'left').classList.toggle('on',i===n)})}
$('left').onclick=()=>{showSide(0);chosen=null;refresh(false)}
$('right').onclick=()=>{showSide(1);chosen=null;refresh(false)}
const bookOffset=[29,24]
function getVariants(k){
 let list=state.items.filter(p=>p.side===k)
 let sig=JSON.stringify([state.g,state.b,list.map(natural)])
 let cached=variantCache[k]
 if(!cached||cached.sig!==sig){cached={sig,list:variants(list,state.g,state.b)};variantCache[k]=cached}
 return cached.list
}
function layout(k){
 let list=state.items.filter(p=>p.side===k),n=list.length,{b,g}=state
 edgePlans[k]=[]
 if(!n)return []
 let boxes
 if(state.format===0){
  let tree=state.trees[k]
  if(!tree||leafCount(tree)!==n||minimum(tree,g,2*b+4).some((v,i)=>v>[PAPER_W,PAPER_H][i])){
   tree=copyTree(getVariants(k)[0]?.tree);state.trees[k]=tree
  }
  if(tree){let result=cutGeometry(tree,g,b);edgePlans[k]=result.edges;boxes=result.cells.map((c,i)=>({...c,p:list[i]}))}
 }
 if(!boxes)boxes=fixedGrid(list,g,b,[1,1,1.5,2/3][state.format])
 return boxes.map(t=>({...t,jx:t.x+bookOffset[0],jy:t.y+bookOffset[1]}))
}
function coords(t){return [clamp(t.p.x??t.jx,1,147-t.W),clamp(t.p.y??t.jy,1,209-t.H)]}
function drawShape(ctx,W,H,d,kind,r){
 const w=W-2*d,h=H-2*d
 const x=d,y=d
 ctx.beginPath()
 if(kind==='circle'||kind==='heart'){
  const size=Math.min(w,h),cx=W/2,cy=H/2
  if(kind==='circle')ctx.arc(cx,cy,size/2,0,Math.PI*2)
  else{
   const l=cx-size/2,t=cy-size/2
   ctx.moveTo(cx,t+size*.22)
   ctx.bezierCurveTo(l+size*.18,t,l,t+size*.02,l,t+size*.32)
   ctx.bezierCurveTo(l,t+size*.56,l+size*.25,t+size*.78,cx,t+size*.98)
   ctx.bezierCurveTo(l+size*.75,t+size*.78,l+size,t+size*.56,l+size,t+size*.32)
   ctx.bezierCurveTo(l+size,t+size*.02,l+size*.82,t,cx,t+size*.22)
   ctx.closePath()
  }
 }else if(kind==='oval')ctx.ellipse(W/2,H/2,w/2,h/2,0,0,Math.PI*2)
 else ctx.roundRect(x,y,w,h,Math.min(w/2,h/2,Math.max(0,(kind==='rect'?0:kind==='round'?Math.max(3,r):r)-d)))
}
function paint(ctx,t,sheet,exporting){
 let {W,H,p}=t,[x,y]=sheet?[t.x,t.y]:coords(t),{b,r}=state
 ctx.save();ctx.translate(x,y)
 function shape(d){drawShape(ctx,W,H,d,p.shape||'default',r)}
 shape(0);ctx.fillStyle='#fff';ctx.fill()
 if(!sheet){ctx.strokeStyle='#d3d8d1';ctx.lineWidth=.2;ctx.stroke()}
 ctx.save();shape(b);ctx.clip()
 let w=W-2*b,h=H-2*b
 if(p.shape==='circle'||p.shape==='heart')w=h=Math.min(w,h)
 let s=Math.max(w/p.img.width,h/p.img.height)*p.z,iw=p.img.width*s,ih=p.img.height*s
 ctx.drawImage(p.img,(W-w)/2+(w-iw)*p.u,(H-h)/2+(h-ih)*p.v,iw,ih);ctx.restore()
 if(!exporting&&p===chosen){shape(0);ctx.lineWidth=.8;ctx.strokeStyle='#d68838';ctx.stroke()}
 ctx.restore()
}
function draw(c,k,sheet,exporting=false){
 let w=sheet?90:148,h=sheet?160:210
 c.width=sheet?1063:1184;c.height=sheet?1890:1680
 let ctx=c.getContext('2d');ctx.scale(c.width/w,c.height/h)
 if(!sheet){
 ctx.fillStyle='#fffef9';ctx.fillRect(0,0,w,h);ctx.fillStyle='#c2cdc4'
 for(let i=4;i<w;i+=5)for(let j=5;j<h;j+=5){ctx.beginPath();ctx.arc(i,j,.22,0,7);ctx.fill()}
 ctx.fillStyle='#376854';ctx.font='italic 10px Georgia';ctx.fillText(k?$('year').value:months[$('month').selectedIndex],9,15)
 }
 let boxes=layout(k)
 if(!boxes.length&&!sheet){ctx.textAlign='center';ctx.font='5px system-ui';ctx.fillStyle='#607f70';ctx.fillText(k?'Rechte Seite':'Wähle deine Fotos',74,105)}
 for(let t of boxes)paint(ctx,t,sheet,exporting)
 if(!exporting&&sheet&&mode==='edges'&&state.format===0){
  for(const e of edgePlans[k]){
   ctx.beginPath();ctx.moveTo(e.x,e.y);ctx.lineTo(e.x+e.W,e.y+e.H);ctx.lineWidth=.6;ctx.strokeStyle='#e49a42';ctx.stroke()
   const x=e.x+e.W/2,y=e.y+e.H/2
   ctx.beginPath();ctx.roundRect(x-(e.axis==='x'?1.5:5),y-(e.axis==='x'?5:1.5),e.axis==='x'?3:10,e.axis==='x'?10:3,1.5);ctx.fillStyle='#214e43';ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=.3;ctx.stroke()
  }
 }
 if(!exporting&&dragGhost&&dragGhost.k===k&&mode==='swap'){
  const {p,x,y,t}=dragGhost,tw=Math.min(32,t.W),th=tw*t.H/t.W
  ctx.save();ctx.globalAlpha=.82;ctx.fillStyle='#fff';ctx.fillRect(x-tw/2-1,y-th/2-1,tw+2,th+2);ctx.drawImage(p.img,x-tw/2,y-th/2,tw,th);ctx.restore()
 }
 return boxes
}
let plans=[]
function render(){plans=pages.map((c,k)=>draw(c,k,printing))}
function updateLayouts(){
 const list=state.items.filter(p=>p.side===side)
 $('layoutPanel').hidden=state.format!==0||!list.length
 $('layoutSide').textContent=side?'Rechts':'Links'
 const holder=$('layouts')
 if($('layoutPanel').hidden)return
 const options=getVariants(side)
 const signature=JSON.stringify([side,state.b,state.g,list.map(natural),state.trees[side]])
 if(signature===uiSignature)return
 uiSignature=signature;holder.replaceChildren()
 for(const v of options){
  const button=document.createElement('button'),c=document.createElement('canvas'),span=document.createElement('span')
  button.type='button';button.setAttribute('aria-label',v.name+' für '+(side?'rechte':'linke')+' Seite')
  button.classList.toggle('on',JSON.stringify(v.tree)===JSON.stringify(state.trees[side]))
  c.width=90;c.height=160
  const ctx=c.getContext('2d')
  cutGeometry(v.tree,state.g,state.b).cells.forEach((t,i)=>{
   ctx.fillStyle=['#7b9d8b','#b8cdbb','#a1b6ab','#4e796c'][i%4];ctx.fillRect(t.x,t.y,t.W,t.H)
  })
  span.textContent=v.name;button.append(c,span);holder.append(button)
  button.onclick=()=>{backup();state.trees[side]=copyTree(v.tree);clearPositions(side);chosen=null;refresh()}
 }
}
function setMode(m,repaint=true){
 mode=m
 for(let x of ['swap','edges','place']){$(x).classList.toggle('on',x===m);$(x).setAttribute('aria-pressed',String(x===m))}
 if(m==='edges'&&!printing)setView(true)
 if(m==='place'&&printing)setView(false)
 if(repaint)refresh(false)
}
function setView(sheet){
 printing=sheet;$('sheet').classList.toggle('on',sheet);$('book').classList.toggle('on',!sheet)
 document.querySelector('article').classList.toggle('print',sheet)
}
$('swap').onclick=()=>setMode('swap')
$('edges').onclick=()=>setMode('edges')
$('place').onclick=()=>setMode('place')
$('shape').onchange=()=>{if(chosen){backup();chosen.shape=$('shape').value;refresh()}}

function refresh(persist=true){
 render()
 $('count').textContent=state.items.length+' '+(state.items.length===1?'Foto':'Fotos')
 $('side').textContent=(printing?'PixCut · 90 × 160 mm':'A5 · 5 mm Punktraster')+'   /   '+plans[0].length+' links · '+plans[1].length+' rechts'
 $('undo').disabled=!historyList.length
 $('format').selectedIndex=state.format
 for(let i of ['b','g','r']){$(i).value=state[i];$(i+'o').textContent=mm(state[i])}
 $('distance').textContent='Zwischen Bildkanten liegen '+mm(2*state.b+state.g)+' inklusive beider weißer Ränder.'
 $('edit').hidden=!chosen
 $('shape').disabled=!chosen
 $('edges').hidden=state.format!==0
 $('coverage').textContent='Belegte Rahmenfläche: '+plans.map(p=>Math.round(p.reduce((a,t)=>a+t.W*t.H,0)/(90*160)*100)+' %').join(' / ')+' (links / rechts)'
 $('shape').value=chosen?.shape||'default'
 updateLayouts()
 if(chosen){
 for(let i of ['u','v','z'])$(i).value=chosen[i]
 let t=plans.flat().find(t=>t.p===chosen)
 let W=t?.W,H=t?.H;if(chosen.shape==='circle'||chosen.shape==='heart')W=H=Math.min(W,H)
 $('size').textContent=t?'Sticker · '+mm(W)+' × '+mm(H):'Kein Platz'
 }
 let overlap=plans.some(list=>list.some((a,i)=>list.slice(i+1).some(b=>{let [x,y]=coords(a),[u,v]=coords(b);return x<u+b.W&&x+a.W>u&&y<v+b.H&&y+a.H>v})))
 $('msg').textContent=mode==='edges'?'Ziehe die grünen Griffe oder die orangefarbenen Trennlinien. Der eingestellte Abstand bleibt erhalten.':mode==='place'?(overlap?'Fotos überlappen sich im Journal. Verschiebe sie oder wähle das Layout neu.':'Fotos frei zum Kleben platzieren. Die Druckanordnung bleibt unverändert.'):printing?'Ziehe ein Foto auf ein anderes, um beide zu tauschen. Transparente Bereiche bleiben unbedruckt.':'Ziehe ein Foto auf ein anderes, um beide zu tauschen. Tippe darauf für Form und Ausschnitt.'
 plans.forEach((p,i)=>$('dl'+i).disabled=!p.length)
 if(persist)save()
}
for(let name of ['book','sheet'])$(name).onclick=()=>{
 setView(name==='sheet');if((mode==='edges'&&!printing)||(mode==='place'&&printing))setMode('swap',false);refresh(false)
}
for(let i of ['b','g','r','z','u','v']){
 let started=false
 $(i).oninput=()=>{if(!started)backup();started=true;('bgr'.includes(i)?state:chosen)[i]=+$(i).value;if('bg'.includes(i))clearPositions();refresh(false)}
 $(i).onchange=()=>{started=false;save()}
}
$('format').onchange=()=>{backup();state.format=$('format').selectedIndex;clearPositions();if(state.format!==0&&mode==='edges')setMode('swap',false);refresh()}
$('undo').onclick=()=>{state=historyList.pop();chosen=null;refresh()}
$('auto').onclick=()=>{backup();distribute();refresh()}
$('remove').onclick=()=>{backup();let k=chosen.side;state.items.splice(state.items.indexOf(chosen),1);state.trees[k]=null;clearPositions(k);chosen=null;refresh()}
$('move').onclick=()=>{
 if(plans[1-chosen.side].length>=20){$('msg').textContent='Höchstens 20 Fotos pro Seite.';return}
 backup();chosen.side=1-chosen.side;clearPositions();resetTrees();showSide(chosen.side);refresh()
}
function swapPhotos(a,b){
 if(!a||!b||a===b)return
 const i=state.items.indexOf(a),j=state.items.indexOf(b)
 const posA=[a.x,a.y,a.side],posB=[b.x,b.y,b.side]
 ;[state.items[i],state.items[j]]=[state.items[j],state.items[i]]
 ;[a.x,a.y,a.side]=posB;[b.x,b.y,b.side]=posA
}
for(let d of [-1,1])$(d<0?'prev':'next').onclick=()=>{
 let a=state.items,i=a.indexOf(chosen),j=i+d
 while(a[j]&&a[j].side!==chosen.side)j+=d
 if(a[j]){backup();swapPhotos(a[i],a[j]);refresh()}
}
pages.forEach((c,k)=>{
 let drag
 function point(e){let r=c.getBoundingClientRect();return [(e.clientX-r.left)/r.width*(printing?90:148),(e.clientY-r.top)/r.height*(printing?160:210)]}
 function hit(x,y){return plans[k].slice().reverse().find(t=>{let [a,b]=printing?[t.x,t.y]:coords(t);return x>=a&&x<=a+t.W&&y>=b&&y<=b+t.H})}
 function hitEdge(x,y){
  const r=c.getBoundingClientRect(),tol=clamp(11*90/r.width,1.2,5)
  return edgePlans[k].map(e=>({...e,d:e.axis==='x'?Math.abs(x-e.x):Math.abs(y-e.y),along:e.axis==='x'?y-e.y:x-e.x})).filter(e=>e.d<=tol&&e.along>=-tol&&e.along<=(e.axis==='x'?e.H:e.W)+tol).sort((a,b)=>a.d-b.d)[0]
 }
 c.style.touchAction='none'
 c.onpointerdown=e=>{
 if(loading||!e.isPrimary||e.button!==0)return
 showSide(k)
 let [x,y]=point(e);drag=null;dragGhost=null
 if(mode==='edges'&&printing){
  let edge=hitEdge(x,y)
  if(edge){drag={type:'edge',edge,start:edge.axis==='x'?x:y,original:edge.f};chosen=null;c.setPointerCapture(e.pointerId)}
 }else{
  let t=hit(x,y);chosen=t?.p||null
  if(t){
   let [a,b]=printing?[t.x,t.y]:coords(t)
   drag={type:mode,t,startX:x,startY:y,dx:x-a,dy:y-b};c.setPointerCapture(e.pointerId)
  }
 }
 refresh(false)
 }
 c.onpointermove=e=>{
 if(!drag||!e.isPrimary)return
 let [x,y]=point(e)
 if(drag.type==='edge'){
  let ed=drag.edge,delta=(ed.axis==='x'?x:y)-drag.start
  if(!drag.moved&&Math.abs(delta)<.3)return
  if(!drag.moved){backup();clearPositions(k);drag.moved=true}
  let node=state.trees[k]
  for(let a of ed.path)node=node[a]
  node.f=clamp(drag.original+delta/ed.span,ed.low,ed.high);render()
 }else{
  if(!drag.moved&&Math.hypot(x-drag.startX,y-drag.startY)<1.3)return
  if(!drag.moved&&drag.type==='place')backup()
  drag.moved=true
  if(drag.type==='place'){chosen.x=clamp(x-drag.dx,1,147-drag.t.W);chosen.y=clamp(y-drag.dy,1,209-drag.t.H)}
  else if(drag.type==='swap')dragGhost={k,p:chosen,t:drag.t,x,y}
  render()
 }
 }
 c.onpointerup=e=>{
 if(drag?.moved&&drag.type==='swap'){
  const [x,y]=point(e),target=hit(x,y)
  if(target&&target.p!==chosen){backup();swapPhotos(chosen,target.p);drag.saved=true}
 }
 const persist=drag?.moved&&(drag.type!=='swap'||drag.saved)
 drag=null;dragGhost=null;refresh(!!persist)
 }
 c.onpointercancel=()=>{const persist=drag?.moved&&drag.type!=='swap';drag=null;dragGhost=null;refresh(!!persist)}
})
// Replace browser PNG density with 11811 pixels per metre (300 dpi).
async function png(c){
 let buf=await (await new Promise(ok=>c.toBlob(ok))).arrayBuffer(),dv=new DataView(buf)
 let a=new Uint8Array([0,0,0,9,112,72,89,115,0,0,46,35,0,0,46,35,1,0,0,0,0]),crc=-1
 for(let v of a.slice(4,17)){crc^=v;for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}
 new DataView(a.buffer).setUint32(17,~crc)
 let chunks=[buf.slice(0,33),a]
 for(let i=33;i<buf.byteLength;){let end=i+12+dv.getUint32(i);if(dv.getUint32(i+4)!==0x70485973)chunks.push(buf.slice(i,end));i=end}
 return new Blob(chunks,{type:'image/png'})
}
for(let k of [0,1])$('dl'+k).onclick=async()=>{
 let c=document.createElement('canvas'),link=document.createElement('a')
 link.download=key+(k?'-rechts':'-links')+'.png';draw(c,k,true,true)
 link.href=URL.createObjectURL(await png(c));document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),60000)
}
window.onbeforeinstallprompt=e=>{e.preventDefault();$('install').hidden=false;$('install').onclick=()=>{e.prompt();$('install').hidden=true}}
if('serviceWorker' in navigator){
 let controlled=!!navigator.serviceWorker.controller
 navigator.serviceWorker.addEventListener('controllerchange',()=>{if(controlled){$('status').textContent='Update bereit · App neu öffnen'}controlled=true})
 navigator.serviceWorker.register('./sw.js').then(reg=>reg.update()).catch(()=>$('msg').textContent='Offlinebetrieb nicht verfügbar')
}
busy(true)
function fallback(){$('status').textContent='Nur für diese Sitzung';openMonth()}
try{
 let req=indexedDB.open('FotoJournal-'+location.pathname.replace(/index.html$/,''),1)
 req.onupgradeneeded=()=>req.result.createObjectStore('months')
 req.onsuccess=()=>{db=req.result;openMonth()}
 req.onerror=fallback
}catch{fallback()}

