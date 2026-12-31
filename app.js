'use strict'
const $=id=>document.getElementById(id), pages=[...document.querySelectorAll('article canvas')]
const months='Januar Februar März April Mai Juni Juli August September Oktober November Dezember'.split(' ')
months.forEach((m,i)=>$('month').add(new Option(m,String(i+1))))
$('month').value=new Date().getMonth()+1
const clamp=(v,l,h)=>Math.max(l,Math.min(v,h)),mm=n=>n.toFixed(1).replace('.',',')+' mm'
let state,chosen=null,printing=true,side=0,historyList=[],futureList=[],db,key,loading=false
const fresh=()=>({paperW:90,paperH:170,b:0,g:3.5,r:2,format:0,items:[],trees:[null,null]})
let variantCache=[null,null],uiSignature='',dragGhost=null,edgePlans=[[],[]],activeEdge=null,flashTimer,editorDraft=null,editorTarget=null,editorBox=null,renderFrame=0
function clearPositions(k){for(let p of state.items)if(k===undefined||p.side===k){delete p.x;delete p.y}}
function resetTrees(){state.trees=[null,null];variantCache=[null,null]}
function snapshot(){return {...state,trees:state.trees.map(copyTree),items:state.items.map(p=>({...p}))}}
function backup(){
 historyList.push(snapshot());futureList=[]
 if(historyList.length>30)historyList.shift()
 historyButtons()
}
function historyButtons(){ $('undo').disabled=loading||!historyList.length; $('redo').disabled=loading||!futureList.length }
function restore(from,to){
 if(!from.length||loading||editorDraft)return
 to.push(snapshot());state=from.pop();chosen=null;activeEdge=null;dragGhost=null;refresh()
}
function save(){
 if(!db||loading)return
 try{
 let t=db.transaction('months','readwrite'),id=key
 t.objectStore('months').put({...state,items:state.items.map(({img,...rest})=>rest)},id)
 setStatus('…','Speichert …')
 t.oncomplete=()=>{if(id===key)setStatus('✓ Lokal','Lokal gespeichert')}
 t.onabort=()=>{setStatus('⚠ Speicher','Speichern fehlgeschlagen – Speicher prüfen')}
 }catch{setStatus('⚠ Speicher','Nicht gespeichert')}
}
function setStatus(short,full){$('status').textContent=short;$('status').title=full}
function flash(text){clearTimeout(flashTimer);$('msg').textContent=text;flashTimer=setTimeout(()=>{if(state&&!loading)updateInfo()},3000)}
function busy(v){loading=v;for(let i of ['month','year','add','book','sheet','left','right','more','layoutBtn','rimBtn','exportBtn','photoBtn'])$(i).disabled=v;historyButtons()}
async function decode(blob){
 const img=new Image(),url=URL.createObjectURL(blob)
 try{img.src=url;await img.decode();return img}finally{URL.revokeObjectURL(url)}
}
async function preparePhoto(file){
 let img=await decode(file),s=Math.min(1,1800/Math.max(img.width,img.height)),c=document.createElement('canvas')
 c.width=Math.round(img.width*s);c.height=Math.round(img.height*s)
 c.getContext('2d').drawImage(img,0,0,c.width,c.height)
 const blob=await new Promise(ok=>c.toBlob(ok,'image/jpeg',.92));c.width=0;img=await decode(blob)
 return {img,blob,u:0,v:0,z:1,rotation:0,flip:false}
}
async function openMonth(){
 busy(true);key=$('year').value+'-'+$('month').value.padStart(2,'0')
 chosen=null;historyList=[];futureList=[];state=fresh();$('msg').textContent=''
 try{
 if(db){
 let obj=await new Promise((ok,no)=>{let q=db.transaction('months').objectStore('months').get(key);q.onsuccess=()=>ok(q.result);q.onerror=no})
 if(obj){for(let p of obj.items)p.img=await decode(p.blob);state={...fresh(),...obj}}
 variantCache=[null,null];uiSignature='';activeEdge=null
 setStatus(obj?'✓ Lokal':'Lokal',obj?'Lokal gespeichert':'Nur auf diesem Gerät')
 }
 }catch{setStatus('⚠ Laden','Laden fehlgeschlagen · bitte neu öffnen');db=null}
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
 state.items.push(await preparePhoto(file))
 }catch{fail++}
 }
 distribute();busy(false);refresh()
 if(fail)flash(fail+' übersprungen (max. 40 Fotos)')
}
function distribute(){state.items.forEach((p,i)=>{p.side=+(i>=Math.ceil(state.items.length/2))});clearPositions();resetTrees();chosen=null;showSide(0)}
function showSide(n){side=n;activeEdge=null;pages.forEach((c,i)=>{c.classList.toggle('off',i!==n);c.classList.toggle('active',i===n);$(i?'right':'left').classList.toggle('on',i===n)})}
$('left').onclick=()=>{showSide(0);chosen=null;refresh(false)}
$('right').onclick=()=>{showSide(1);chosen=null;refresh(false)}
let bookOffset=[29,24]
function syncPaper(){
 PAPER_W=clamp(Number(state.paperW)||90,85,100)
 PAPER_H=clamp(Number(state.paperH)||170,150,170)
 bookOffset=[(148-PAPER_W)/2,24]
}
function paperLabel(){return PAPER_W.toLocaleString('de-DE')+' × '+PAPER_H.toLocaleString('de-DE')+' mm'}
function shapeKind(p){return ['default','rect','round','concave'].includes(p.shape||'default')?'box':p.shape}
function cornerOf(p){
 if(Number.isFinite(p.corner))return p.corner
 if(p.shape==='concave')return -(p.cutRadius??3)
 if(p.shape==='rect')return 0
 return p.shape==='round'?Math.max(3,state.r||2):(state.r||2)
}
function getVariants(k){
 let list=state.items.filter(p=>p.side===k)
 let sig=JSON.stringify([PAPER_W,PAPER_H,state.g,state.b,list.map(natural)])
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
 }else if(state.format===4){
  const fallback=fixedGrid(list,g,b,1)
  boxes=list.map((p,i)=>{
   const base=fallback[i]||{x:0,y:i*20,W:30,H:20}
   const W=clamp(Number(p.fw)||base.W,8,PAPER_W),H=clamp(Number(p.fh)||base.H,8,PAPER_H)
   const x=clamp(Number.isFinite(p.fx)?p.fx:base.x,0,PAPER_W-W),y=clamp(Number.isFinite(p.fy)?p.fy:base.y,0,PAPER_H-H)
   return {p,W,H,x,y}
  })
 }
 if(!boxes)boxes=fixedGrid(list,g,b,[1,1,1.5,2/3][state.format])
 return boxes.map(t=>({...t,jx:t.x+bookOffset[0],jy:t.y+bookOffset[1]}))
}
function coords(t){return [t.jx,t.jy]}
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
 }else if(kind==='box'&&r<0){
  const R=Math.min(w/2,h/2,Math.max(0,-r-d))
  ctx.moveTo(x+R,y);ctx.lineTo(x+w-R,y);ctx.arc(x+w,y,R,Math.PI,Math.PI/2,true)
  ctx.lineTo(x+w,y+h-R);ctx.arc(x+w,y+h,R,-Math.PI/2,-Math.PI,true)
  ctx.lineTo(x+R,y+h);ctx.arc(x,y+h,R,0,-Math.PI/2,true)
  ctx.lineTo(x,y+R);ctx.arc(x,y,R,Math.PI/2,0,true);ctx.closePath()
 }else if(kind==='star'){
  const cx=W/2,cy=H/2,outer=Math.min(w,h)/2,inner=outer*.45
  for(let i=0;i<10;i++){
   const a=-Math.PI/2+i*Math.PI/5,rad=i%2?inner:outer,px=cx+Math.cos(a)*rad,py=cy+Math.sin(a)*rad
   if(i)ctx.lineTo(px,py);else ctx.moveTo(px,py)
  }
  ctx.closePath()
 }else if(kind==='triangle'){
  ctx.moveTo(W/2,y);ctx.lineTo(x+w,y+h);ctx.lineTo(x,y+h);ctx.closePath()
 }else if(kind==='diamond'){
  ctx.moveTo(W/2,y);ctx.lineTo(x+w,H/2);ctx.lineTo(W/2,y+h);ctx.lineTo(x,H/2);ctx.closePath()
 }else if(kind==='hexagon'){
  ctx.moveTo(x+w*.25,y);ctx.lineTo(x+w*.75,y);ctx.lineTo(x+w,H/2);ctx.lineTo(x+w*.75,y+h);ctx.lineTo(x+w*.25,y+h);ctx.lineTo(x,H/2);ctx.closePath()
 }else if(kind==='oval')ctx.ellipse(W/2,H/2,w/2,h/2,0,0,Math.PI*2)
 else ctx.roundRect(x,y,w,h,Math.min(w/2,h/2,Math.max(0,r-d)))
}
function cropBounds(t,p=t.p){
 if(p.shape==='polaroid'){
  const edge=Math.min(1.5,t.W*.08,t.H*.08),bottom=Math.min(t.H-edge-1,10,Math.max(edge*2.7,t.H*.18))
  return {w:t.W-2*edge,h:t.H-edge-bottom,x:edge,y:edge}
 }
 let w=t.W-2*state.b,h=t.H-2*state.b
 if(['circle','heart','star','triangle','diamond','hexagon'].includes(shapeKind(p)))w=h=Math.min(w,h)
 return {w,h,x:(t.W-w)/2,y:(t.H-h)/2}
}
function cropGeometry(bounds,photo,zoom=photo.z||1){
 const angle=(photo.rotation||0)*Math.PI/180
 const cos=Math.cos(angle),sin=Math.sin(angle)
 const needW=bounds.w*Math.abs(cos)+bounds.h*Math.abs(sin)
 const needH=bounds.w*Math.abs(sin)+bounds.h*Math.abs(cos)
 const scale=Math.max(needW/photo.img.width,needH/photo.img.height)*zoom
 const iw=photo.img.width*scale,ih=photo.img.height*scale
 return {
  angle,cos,sin,needW,needH,iw,ih,
  cx:bounds.x+bounds.w/2,cy:bounds.y+bounds.h/2,
  gapX:needW-iw,gapY:needH-ih
 }
}
function paint(ctx,t,sheet,exporting){
 let {W,H,p}=t,[x,y]=sheet?[t.x,t.y]:coords(t),{b,r}=state
 ctx.save();ctx.translate(x,y)
 function shape(d){drawShape(ctx,W,H,d,shapeKind(p),cornerOf(p))}
 shape(0);ctx.fillStyle='#fff';ctx.fill()
 if(!sheet){ctx.strokeStyle='#d3d8d1';ctx.lineWidth=.2;ctx.stroke()}
 const bounds=cropBounds(t,p),{w,h,x:ox,y:oy}=bounds
 ctx.save()
 if(shapeKind(p)==='polaroid'){ctx.beginPath();ctx.roundRect(ox,oy,w,h,Math.min(1,w/2,h/2))}
 else shape(b)
 ctx.clip()
 const {angle,cx,cy,iw,ih,gapX,gapY}=cropGeometry(bounds,p)
 ctx.translate(cx,cy);ctx.rotate(angle);if(p.flip)ctx.scale(-1,1)
 ctx.drawImage(p.img,-iw/2+gapX*(p.u??.5),-ih/2+gapY*(p.v??.5),iw,ih);ctx.restore()
 if(!exporting&&p===chosen){shape(0);ctx.lineWidth=.8;ctx.strokeStyle='#d68838';ctx.stroke()}
 ctx.restore()
}
function draw(c,k,sheet,exporting=false,boxes=null){
 let w=sheet?PAPER_W:148,h=sheet?PAPER_H:210
 let rect=c.getBoundingClientRect?.(),scale=rect?.width?Math.min(3,globalThis.devicePixelRatio||1)*rect.width/w:8
 const targetW=exporting?Math.round(PAPER_W*300/25.4):Math.max(1,Math.round(w*scale)),targetH=exporting?Math.round(PAPER_H*300/25.4):Math.max(1,Math.round(h*scale))
 if(c.width!==targetW)c.width=targetW
 if(c.height!==targetH)c.height=targetH
 let ctx=c.getContext('2d');ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,c.width,c.height);ctx.scale(c.width/w,c.height/h)
 if(!sheet){
 ctx.fillStyle='#fffef9';ctx.fillRect(0,0,w,h);ctx.fillStyle='#c2cdc4'
 for(let i=4;i<w;i+=5)for(let j=5;j<h;j+=5){ctx.beginPath();ctx.arc(i,j,.22,0,7);ctx.fill()}
 ctx.fillStyle='#376854';ctx.font='italic 10px Georgia';ctx.fillText(k?$('year').value:months[$('month').selectedIndex],9,15)
 }
 boxes=boxes||layout(k)
 for(let t of boxes)paint(ctx,t,sheet,exporting)
 if(!exporting&&state.format===0){
  const [ox,oy]=sheet?[0,0]:bookOffset
  let selected=boxes.find(t=>t.p===chosen)
  for(const e of edgePlans[k]){
   const isActive=activeEdge?.k===k&&activeEdge.path===e.path
   const near=selected&&(e.axis==='x'?
    (Math.abs(e.x-selected.x-state.g/2-selected.W)<.05||Math.abs(e.x-selected.x+state.g/2)<.05)&&selected.y+selected.H>e.y&&selected.y<e.y+e.H:
    (Math.abs(e.y-selected.y-state.g/2-selected.H)<.05||Math.abs(e.y-selected.y+state.g/2)<.05)&&selected.x+selected.W>e.x&&selected.x<e.x+e.W)
   if(!isActive&&!near)continue
   ctx.beginPath();ctx.moveTo(e.x+ox,e.y+oy);ctx.lineTo(e.x+ox+e.W,e.y+oy+e.H);ctx.lineWidth=isActive?.85:.45;ctx.strokeStyle=isActive?'#e59a47':'#79a38e';ctx.stroke()
   const x=e.x+ox+e.W/2,y=e.y+oy+e.H/2
   ctx.beginPath();ctx.roundRect(x-(e.axis==='x'?1.5:4),y-(e.axis==='x'?4:1.5),e.axis==='x'?3:8,e.axis==='x'?8:3,1.5);ctx.fillStyle=isActive?'#d68838':'#214e43';ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=.25;ctx.stroke()
  }
 }
 if(!exporting&&state.format===4){
  const selected=boxes.find(t=>t.p===chosen),[ox,oy]=sheet?[0,0]:bookOffset
  if(selected){
   const x=selected.x+ox+selected.W,y=selected.y+oy+selected.H
   ctx.beginPath();ctx.roundRect(x-2.2,y-2.2,4.4,4.4,1);ctx.fillStyle='#214e43';ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=.35;ctx.stroke()
  }
 }
 if(!exporting&&dragGhost&&dragGhost.k===k){
  const {p,x,y,t}=dragGhost,tw=Math.min(32,t.W),th=tw*t.H/t.W
  ctx.save();ctx.globalAlpha=.88;ctx.fillStyle='#fff';ctx.fillRect(x-tw/2-1,y-th/2-1,tw+2,th+2);ctx.drawImage(p.img,x-tw/2,y-th/2,tw,th);ctx.restore()
 }
 return boxes
}
let plans=[[],[]]
function render(){if(!state)return;syncPaper();plans=[layout(0),layout(1)];pages.forEach((c,k)=>{if(!c.classList.contains('off')||$('stage').classList.contains('spread'))draw(c,k,printing,false,plans[k])})}
function scheduleRender(){if(!renderFrame)renderFrame=requestAnimationFrame(()=>{renderFrame=0;render()})}
function sizeStage(){
 const stage=$('stage'),w=printing?PAPER_W:148,h=printing?PAPER_H:210
 const W=stage.clientWidth-12,H=stage.clientHeight-14
 if(W<=0||H<=0)return
 const spread=W>=690&&W/H>1.25
 stage.classList.toggle('spread',spread)
 const scale=Math.min(H/h,(W-(spread?6:0))/(w*(spread?2:1)))
 pages.forEach(c=>{c.style.width=w*scale+'px';c.style.height=h*scale+'px'})
 scheduleRender()
}
if(typeof ResizeObserver!=='undefined')new ResizeObserver(sizeStage).observe($('stage'))
window.addEventListener('resize',sizeStage)
function updateLayouts(){
 const list=state.items.filter(p=>p.side===side)
 $('layoutPanel').hidden=state.format!==0||!list.length
 $('layoutSide').textContent=side?'Rechts':'Links'
 $('layoutHint').textContent=state.format===4?'Fotos direkt verschieben. Den Griff unten rechts zum Vergrößern oder Verkleinern ziehen.':'Trennkanten direkt am Bogen ziehen.'
 const holder=$('layouts')
 if($('layoutPanel').hidden)return
 const options=getVariants(side)
 const signature=JSON.stringify([side,PAPER_W,PAPER_H,state.b,state.g,list.map(natural),state.trees[side]])
 if(signature===uiSignature)return
 uiSignature=signature;holder.replaceChildren()
 for(const v of options){
  const button=document.createElement('button'),c=document.createElement('canvas'),span=document.createElement('span')
  button.type='button';button.setAttribute('aria-label',v.name+' für '+(side?'rechte':'linke')+' Seite')
  button.classList.toggle('on',JSON.stringify(v.tree)===JSON.stringify(state.trees[side]))
  c.width=Math.round(PAPER_W*2);c.height=Math.round(PAPER_H*2)
  const ctx=c.getContext('2d');ctx.scale(c.width/PAPER_W,c.height/PAPER_H);c.style.aspectRatio=PAPER_W+'/'+PAPER_H
  cutGeometry(v.tree,state.g,state.b).cells.forEach((t,i)=>{
   ctx.fillStyle=['#7b9d8b','#b8cdbb','#a1b6ab','#4e796c'][i%4];ctx.fillRect(t.x,t.y,t.W,t.H)
  })
  span.textContent=v.name;button.append(c,span);holder.append(button)
  button.onclick=()=>{backup();state.trees[side]=copyTree(v.tree);clearPositions(side);chosen=null;activeEdge=null;refresh();$('layoutDialog').close()}
 }
}
function setView(sheet){
 printing=sheet;$('sheet').classList.toggle('on',sheet);$('book').classList.toggle('on',!sheet)
 $('stage').classList.toggle('print',sheet);activeEdge=null;sizeStage();refresh(false)
}
function updateInfo(){
 $('count').textContent=plans[side].length+' / '+state.items.length+' Fotos'
 let t=chosen&&plans.flat().find(t=>t.p===chosen)
 $('msg').textContent=t?mm(t.W)+' × '+mm(t.H):(printing?paperLabel()+' · 300 dpi':'A5 · 5 mm Raster')
}
function refresh(persist=true){
 render();sizeStage();historyButtons()
 $('format').selectedIndex=state.format
 $('paperW').value=PAPER_W;$('paperH').value=PAPER_H;$('exportSize').textContent=paperLabel()+' · 300 dpi · PNG mit Transparenz'
 for(let i of ['b','g']){$(i).value=state[i];$(i+'o').textContent=mm(state[i])}
 $('allCornerVal').textContent=mm(+$('allCorner').value)
 $('allCornerRow').hidden=$('allShape').value!=='box'
 $('distance').textContent='Abstand zwischen Bildkanten: '+mm(2*state.b+state.g)+' inklusive beider weißer Ränder.'
 $('coverage').textContent='Rahmenfläche: '+plans.map(p=>Math.round(p.reduce((a,t)=>a+t.W*t.H,0)/(PAPER_W*PAPER_H)*100)+' %').join(' / ')+' (links / rechts)'
 $('photoBtn').disabled=!chosen||loading
 $('empty').hidden=!!plans[side].length
 $('dl0').disabled=!plans[0].length;$('dl1').disabled=!plans[1].length
 $('exportBtn').disabled=!state.items.length||loading
 if($('layoutDialog').open)updateLayouts()
 updateInfo()
 if(persist)save()
}
for(let name of ['book','sheet'])$(name).onclick=()=>setView(name==='sheet')
for(let [button,dialog] of [['layoutBtn','layoutDialog'],['rimBtn','rimDialog'],['more','moreDialog'],['exportBtn','exportDialog']]){
 $(button).onclick=()=>{if(loading)return;$(dialog).showModal();if(dialog==='layoutDialog')updateLayouts();if(dialog==='exportDialog')prepareExports()}
}
document.querySelectorAll('.close').forEach(button=>button.onclick=()=>button.closest('dialog').close())
for(let i of ['b','g']){
 let started=false
 $(i).oninput=()=>{if(!started){backup();started=true}state[i]=+$(i).value;refresh(false)}
 $(i).onchange=()=>{started=false;save()}
 $(i).onpointercancel=()=>{started=false;save()}
}
function changePaper(w,h){
 w=clamp(Math.round(w*2)/2,85,100);h=clamp(Math.round(h*2)/2,150,170)
 if(w===state.paperW&&h===state.paperH){refresh(false);return}
 backup();state.paperW=w;state.paperH=h;activeEdge=null;clearPositions();refresh()
}
for(const id of ['paperW','paperH'])$(id).onchange=()=>{
 const w=+$('paperW').value,h=+$('paperH').value
 changePaper(Number.isFinite(w)&&w>0?w:PAPER_W,Number.isFinite(h)&&h>0?h:PAPER_H)
}
$('paperSafe').onclick=()=>changePaper(90,160)
$('format').onchange=()=>{
 const next=$('format').selectedIndex;backup()
 if(next===4&&state.format!==4)for(const t of plans.flat()){Object.assign(t.p,{fx:t.x,fy:t.y,fw:t.W,fh:t.H})}
 state.format=next;activeEdge=null;refresh()
}
$('allShape').onchange=()=>{$('allCornerRow').hidden=$('allShape').value!=='box'}
$('allCorner').oninput=()=>{$('allCornerVal').textContent=mm(+$('allCorner').value)}
function applyShape(scope){
 const kind=$('allShape').value,corner=+$('allCorner').value;backup()
 for(const p of state.items)if(scope==='both'||p.side===side){p.shape=kind;if(kind==='box')p.corner=corner}
 refresh();flash('Form angewendet')
}
$('applyShapeSide').onclick=()=>applyShape('side')
$('applyShapeBoth').onclick=()=>applyShape('both')
$('undo').onclick=()=>restore(historyList,futureList)
$('redo').onclick=()=>restore(futureList,historyList)
$('auto').onclick=()=>{backup();distribute();refresh();$('layoutDialog').close()}
document.addEventListener('keydown',e=>{
 if(loading||editorDraft||e.target.matches?.('input,select,textarea'))return
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?$('redo').click():$('undo').click()}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();$('redo').click()}
})
function swapPhotos(a,b){
 if(!a||!b||a===b)return
 const i=state.items.indexOf(a),j=state.items.indexOf(b),s=a.side
 // The shape belongs to the existing frame, just like its size and location.
 // Keep it in the layout slot while the photo and its crop move together.
 ;[a.shape,b.shape]=[b.shape,a.shape]
 ;[a.corner,b.corner]=[b.corner,a.corner]
 ;[a.cutRadius,b.cutRadius]=[b.cutRadius,a.cutRadius]
 ;[state.items[i],state.items[j]]=[state.items[j],state.items[i]]
 a.side=b.side;b.side=s;clearPositions()
}
// A tap selects, a second tap opens the editor, a stationary long press starts a photo swap.
// Edges can be dragged immediately in either view. No mode switches necessary.
let lastTap=null
pages.forEach((c,k)=>{
 let drag=null,timer=null
 function point(e){
  let r=c.getBoundingClientRect()
  return [(e.clientX-r.left)/r.width*(printing?PAPER_W:148),(e.clientY-r.top)/r.height*(printing?PAPER_H:210)]
 }
 function hit(x,y,idx=k){
  return plans[idx].slice().reverse().find(t=>{let [a,b]=printing?[t.x,t.y]:coords(t);return x>=a&&x<=a+t.W&&y>=b&&y<=b+t.H})
 }
 function hitEdge(x,y){
  if(state.format!==0)return
  const r=c.getBoundingClientRect(),tol=clamp(7*(printing?PAPER_W:148)/r.width,.65,3.8)
  const [ox,oy]=printing?[0,0]:bookOffset
  x-=ox;y-=oy
  return edgePlans[k].map(e=>({...e,d:e.axis==='x'?Math.abs(x-e.x):Math.abs(y-e.y),along:e.axis==='x'?y-e.y:x-e.x})).filter(e=>e.d<=tol&&e.along>=-tol&&e.along<=(e.axis==='x'?e.H:e.W)+tol).sort((a,b)=>a.d-b.d)[0]
 }
 function onResizeHandle(x,y,t){
  if(state.format!==4||!t||t.p!==chosen)return false
  const [ox,oy]=printing?[0,0]:bookOffset,r=c.getBoundingClientRect(),tol=clamp(10*(printing?PAPER_W:148)/r.width,1.2,4)
  return Math.hypot(x-(t.x+ox+t.W),y-(t.y+oy+t.H))<=tol
 }
 function finish(){
  clearTimeout(timer);timer=null;drag=null;dragGhost=null
 }
 c.oncontextmenu=e=>e.preventDefault()
 c.onpointerdown=e=>{
  if(loading||editorDraft||!e.isPrimary||e.button!==0||drag)return
  e.preventDefault();showSide(k)
  const [x,y]=point(e),selected=plans[k].find(v=>v.p===chosen),resize=onResizeHandle(x,y,selected)
  const t=resize?selected:hit(x,y),edge=hitEdge(x,y)
  c.setPointerCapture(e.pointerId)
  drag={id:e.pointerId,x,y,clientX:e.clientX,clientY:e.clientY,moved:false,type:resize?'resize':edge?'edge':state.format===4&&t?'free':t?'pending':'empty',t,edge}
  if(resize){activeEdge=null;chosen=t.p;lastTap=null}
  else if(edge){
   activeEdge={k,path:edge.path};lastTap=null
   if(t)chosen=t.p
  }else if(t){
   activeEdge=null;chosen=t.p
   timer=setTimeout(()=>{
    if(!drag||drag.type!=='pending'||drag.moved)return
    drag.type='swap';lastTap=null
    dragGhost={k,p:t.p,t,x,y};try{navigator.vibrate?.(18)}catch{}
    scheduleRender()
   },420)
  }else{chosen=null;lastTap=null;activeEdge=null}
  refresh(false)
 }
 c.onpointermove=e=>{
  if(!drag||drag.id!==e.pointerId)return
  const [x,y]=point(e),distance=Math.hypot(e.clientX-drag.clientX,e.clientY-drag.clientY)
  if(drag.type==='edge'){
   const ed=drag.edge,delta=(ed.axis==='x'?x-drag.x:y-drag.y)
   if(!drag.moved&&distance<4)return
   if(!drag.moved){backup();clearPositions(k);drag.moved=true}
   let node=state.trees[k]
   for(let a of ed.path)node=node[a]
   node.f=clamp(ed.f+delta/ed.span,ed.low,ed.high);scheduleRender()
  }else if(drag.type==='free'||drag.type==='resize'){
   if(!drag.moved&&distance<4)return
   if(!drag.moved){backup();drag.moved=true;lastTap=null}
   const dx=x-drag.x,dy=y-drag.y,p=drag.t.p
   if(drag.type==='free'){
    p.fx=clamp(drag.t.x+dx,0,PAPER_W-drag.t.W);p.fy=clamp(drag.t.y+dy,0,PAPER_H-drag.t.H)
   }else{
    p.fw=clamp(drag.t.W+dx,8,PAPER_W-drag.t.x);p.fh=clamp(drag.t.H+dy,8,PAPER_H-drag.t.y)
   }
   scheduleRender()
  }else if(drag.type==='pending'&&distance>8){
   drag.moved=true;clearTimeout(timer);timer=null;lastTap=null
  }else if(drag.type==='swap'){
   drag.moved=true;dragGhost={k,p:drag.t.p,t:drag.t,x,y};scheduleRender()
  }
 }
 c.onpointerup=e=>{
  if(!drag||drag.id!==e.pointerId)return
  clearTimeout(timer)
  let persist=['edge','free','resize'].includes(drag.type)&&drag.moved,open=false
  if(drag.type==='swap'){
   let target=null
   for(let j=0;j<2;j++){
    const v=pages[j],r=v.getBoundingClientRect()
    if(!r.width||e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)continue
    target=hit((e.clientX-r.left)/r.width*(printing?PAPER_W:148),(e.clientY-r.top)/r.height*(printing?PAPER_H:210),j)
    if(target)break
   }
   if(target&&target.p!==drag.t.p){backup();swapPhotos(drag.t.p,target.p);persist=true;showSide(drag.t.p.side)}
  }else if((drag.type==='pending'||drag.type==='free')&&!drag.moved){
   const now=performance.now()
   if(lastTap?.p===drag.t.p&&now-lastTap.time<=360&&Math.hypot(lastTap.x-e.clientX,lastTap.y-e.clientY)<25){open=true;lastTap=null}
   else lastTap={p:drag.t.p,time:now,x:e.clientX,y:e.clientY}
  }
  finish();refresh(persist)
  if(open)openEditor()
 }
 c.onpointercancel=()=>{const persist=['edge','free','resize'].includes(drag?.type)&&drag?.moved;finish();lastTap=null;refresh(!!persist)}
 c.onlostpointercapture=()=>{if(drag)c.onpointercancel()}
 c.onkeydown=e=>{if((e.key==='Enter'||e.key===' ')&&chosen){e.preventDefault();openEditor()}}
})
// The enlarged view uses exactly the same shape and crop coordinates as the exported sticker.
const cropCanvas=$('cropCanvas'),cropStage=$('cropStage')
let cropPointers=new Map(),cropGesture=null
function openEditor(){
 if(!chosen||loading)return
 const t=plans.flat().find(t=>t.p===chosen)
 if(!t)return
 editorTarget=chosen;editorBox={...t,x:0,y:0,jx:0,jy:0}
 editorDraft={...chosen,z:chosen.z||1,u:chosen.u??.5,v:chosen.v??.5,shape:shapeKind(chosen),corner:cornerOf(chosen),rotation:chosen.rotation||0,flip:!!chosen.flip,fw:chosen.fw??t.W,fh:chosen.fh??t.H}
 $('editor').showModal();cropPointers.clear();cropGesture=null;drawCrop()
}
function closeEditor(commit=false){
 if(!editorDraft)return
 const draft=editorDraft,target=editorTarget
 const keys=['z','u','v','shape','corner','rotation','flip','fw','fh','img','blob']
 if(commit&&keys.some(k=>draft[k]!==target[k])){
  backup();for(const key of keys)target[key]=draft[key];save()
 }
 editorDraft=null;editorTarget=null;editorBox=null;cropPointers.clear();cropGesture=null
 if($('editor').open)$('editor').close()
 refresh(false)
}
function minCropZoom(draft){
 const {needW,needH}=cropGeometry(cropBounds(editorBox,draft),draft,1)
 const x=needW/draft.img.width,y=needH/draft.img.height
 return Math.max(.001,Math.min(x,y)/Math.max(x,y))
}
function drawCrop(){
 if(!editorDraft)return
 const t={...editorBox,p:editorDraft}
 const W=cropStage.clientWidth-24,H=cropStage.clientHeight-24
 const scale=Math.min(W/t.W,H/t.H)
 if(!(scale>0))return
 cropCanvas.style.width=t.W*scale+'px';cropCanvas.style.height=t.H*scale+'px'
 const density=Math.min(3,globalThis.devicePixelRatio||1)
 cropCanvas.width=Math.max(1,Math.round(t.W*scale*density));cropCanvas.height=Math.max(1,Math.round(t.H*scale*density))
 let ctx=cropCanvas.getContext('2d');ctx.scale(cropCanvas.width/t.W,cropCanvas.height/t.H);paint(ctx,t,true,true)
 $('shape').value=editorDraft.shape;$('z').min=minCropZoom(editorDraft);$('z').step='any';$('z').value=editorDraft.z;$('zoomVal').textContent=Math.round(editorDraft.z*100)+' %'
 $('cornerRow').hidden=editorDraft.shape!=='box';$('corner').value=editorDraft.corner;$('cornerVal').textContent=mm(editorDraft.corner)
 $('rotation').value=editorDraft.rotation;$('rotationVal').textContent=Math.round(editorDraft.rotation)+'°'
 $('freeSizeRow').hidden=state.format!==4;$('freeW').value=t.W;$('freeH').value=t.H;$('freeWVal').textContent=mm(t.W);$('freeHVal').textContent=mm(t.H)
 let w=t.W,h=t.H;if(['circle','heart','star','triangle','diamond','hexagon'].includes(editorDraft.shape))w=h=Math.min(w,h)
 $('size').textContent=mm(w)+' × '+mm(h)
 const b=cropBounds(t,editorDraft),a=(editorDraft.rotation||0)*Math.PI/180,needW=b.w*Math.abs(Math.cos(a))+b.h*Math.abs(Math.sin(a)),needH=b.w*Math.abs(Math.sin(a))+b.h*Math.abs(Math.cos(a)),dpi=Math.floor(Math.min(editorDraft.img.width/(needW/25.4),editorDraft.img.height/(needH/25.4))/(editorDraft.z||1))
 $('qualityWarning').hidden=dpi>=200;$('qualityWarning').textContent=dpi<200?'⚠ Nur etwa '+dpi+' dpi – könnte unscharf werden.':''
}
if(typeof ResizeObserver!=='undefined')new ResizeObserver(drawCrop).observe(cropStage)
function posInCrop(clientX,clientY){const r=cropCanvas.getBoundingClientRect();return {x:(clientX-r.left)*editorBox.W/r.width,y:(clientY-r.top)*editorBox.H/r.height}}
// Transform gestures into the rotated image axes before limiting the crop.
function transformCrop(original,start,end,factor){
 const bounds=cropBounds(editorBox,original)
 const old=cropGeometry(bounds,original)
 const zoom=clamp(original.z*factor,minCropZoom(original),5)
 const next=cropGeometry(bounds,original,zoom)
 const scale=zoom/original.z
 function imagePoint(point){
  const x=point.x-old.cx,y=point.y-old.cy
  return {
   x:(x*old.cos+y*old.sin)*(original.flip?-1:1),
   y:-x*old.sin+y*old.cos
  }
 }
 const from=imagePoint(start),to=imagePoint(end)
 const offsetX=to.x-(from.x-old.gapX*(original.u??.5))*scale
 const offsetY=to.y-(from.y-old.gapY*(original.v??.5))*scale
 editorDraft.z=zoom
 editorDraft.u=Math.abs(next.gapX)>1e-8?clamp(offsetX/next.gapX,-.5,.5):0
 editorDraft.v=Math.abs(next.gapY)>1e-8?clamp(offsetY/next.gapY,-.5,.5):0
 drawCrop()
}
function gesturePoints(){
 let pts=[...cropPointers.values()]
 if(!pts.length)return null
 const a=pts[0],b=pts[1]
 return b?{center:{x:(a.x+b.x)/2,y:(a.y+b.y)/2},distance:Math.max(.01,Math.hypot(a.x-b.x,a.y-b.y))}:{center:a,distance:0}
}
function startCropGesture(){const pts=gesturePoints();cropGesture=pts?{draft:{...editorDraft},...pts}:null}
cropCanvas.oncontextmenu=e=>e.preventDefault()
cropCanvas.onpointerdown=e=>{
 if(!editorDraft||e.button!==0||cropPointers.size>=2)return
 e.preventDefault();cropCanvas.setPointerCapture(e.pointerId);cropPointers.set(e.pointerId,posInCrop(e.clientX,e.clientY));startCropGesture()
}
cropCanvas.onpointermove=e=>{
 if(!cropPointers.has(e.pointerId)||!cropGesture)return
 cropPointers.set(e.pointerId,posInCrop(e.clientX,e.clientY));const p=gesturePoints()
 transformCrop(cropGesture.draft,cropGesture.center,p.center,cropGesture.distance?p.distance/cropGesture.distance:1)
}
function releaseCrop(e){if(cropPointers.delete(e.pointerId))startCropGesture()}
cropCanvas.onpointerup=releaseCrop;cropCanvas.onpointercancel=releaseCrop;cropCanvas.onlostpointercapture=releaseCrop
cropCanvas.addEventListener('wheel',e=>{
 if(!editorDraft)return
 e.preventDefault();let p=posInCrop(e.clientX,e.clientY);transformCrop({...editorDraft},p,p,Math.exp(-e.deltaY*.002))
},{passive:false})
$('photoBtn').onclick=openEditor
$('doneCrop').onclick=()=>closeEditor(true)
$('cancelCrop').onclick=()=>closeEditor(false)
$('editor').addEventListener('cancel',e=>{e.preventDefault();closeEditor(false)})
$('shape').onchange=()=>{if(editorDraft){editorDraft.shape=$('shape').value;editorDraft.z=Math.max(minCropZoom(editorDraft),editorDraft.z);drawCrop()}}
$('corner').oninput=()=>{if(editorDraft){editorDraft.corner=+$('corner').value;drawCrop()}}
$('rotation').oninput=()=>{if(editorDraft){editorDraft.rotation=+$('rotation').value;drawCrop()}}
$('rotateLeft').onclick=()=>{if(editorDraft){editorDraft.rotation=clamp(editorDraft.rotation-90,-180,180);drawCrop()}}
$('rotateRight').onclick=()=>{if(editorDraft){editorDraft.rotation=clamp(editorDraft.rotation+90,-180,180);drawCrop()}}
$('straighten').onclick=()=>{if(editorDraft){editorDraft.rotation=0;drawCrop()}}
$('flipPhoto').onclick=()=>{if(editorDraft){editorDraft.flip=!editorDraft.flip;drawCrop()}}
$('freeW').oninput=()=>{if(editorDraft){editorDraft.fw=editorBox.W=clamp(+$('freeW').value,8,PAPER_W-(editorTarget.fx||0));drawCrop()}}
$('freeH').oninput=()=>{if(editorDraft){editorDraft.fh=editorBox.H=clamp(+$('freeH').value,8,PAPER_H-(editorTarget.fy||0));drawCrop()}}
$('z').oninput=()=>{if(editorDraft){let p={x:editorBox.W/2,y:editorBox.H/2};transformCrop({...editorDraft},p,p,+$('z').value/editorDraft.z)}}
$('fitCrop').onclick=()=>{if(editorDraft){Object.assign(editorDraft,{u:0,v:0,z:minCropZoom(editorDraft)});drawCrop()}}
$('resetCrop').onclick=()=>{if(editorDraft){Object.assign(editorDraft,{u:0,v:0,z:1});drawCrop()}}
$('replacePhoto').onclick=()=>$('replacePick').click()
$('replacePick').onchange=async e=>{
 const file=e.target.files?.[0];e.target.value='';if(!file||!editorDraft)return
 try{const photo=await preparePhoto(file);Object.assign(editorDraft,photo);drawCrop()}catch{flash('Foto konnte nicht ersetzt werden')}
}
$('duplicatePhoto').onclick=()=>{
 if(!editorDraft)return
 const target=editorTarget,k=target.side,keys=['z','u','v','shape','corner','rotation','flip','fw','fh','img','blob']
 if(state.items.filter(p=>p.side===k).length>=20){$('size').textContent='Max. 20 Fotos pro Seite';return}
 const draft={...editorDraft};closeEditor(false);backup();for(const key of keys)target[key]=draft[key]
 const copy={...target,u:draft.u,v:draft.v,z:draft.z};state.items.splice(state.items.indexOf(target)+1,0,copy);state.trees[k]=null;chosen=copy;refresh()
}
$('remove').onclick=()=>{
 if(!editorDraft)return
 let target=editorTarget,k=target.side;closeEditor(false);backup();state.items.splice(state.items.indexOf(target),1)
 state.trees[k]=null;clearPositions(k);chosen=null;refresh()
}
$('move').onclick=()=>{
 if(!editorDraft)return
 let target=editorTarget
 if(plans[1-target.side].length>=20){$('size').textContent='Max. 20 Fotos pro Seite';return}
 const draft=editorDraft;closeEditor(false);backup()
 for(let k of ['z','u','v','shape','corner','rotation','flip','fw','fh','img','blob'])target[k]=draft[k]
 target.side=1-target.side;resetTrees();clearPositions();chosen=target;showSide(target.side);refresh()
}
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
// Prepare both PNG files before the action button is tapped. Native sharing and
// browser downloads can then be invoked directly in the user's click handler.
let exportFiles=[null,null],exportGeneration=0
function exportStatus(text){$('exportStatus').hidden=!text;$('exportStatus').textContent=text}
function setExportButtons(){
 $('dl0').disabled=!exportFiles[0];$('dl1').disabled=!exportFiles[1]
 $('dlBoth').disabled=!exportFiles.every(Boolean)
 const files=exportFiles.filter(Boolean)
 let supported=false
 try{supported=files.length>0&&typeof navigator.share==='function'&&typeof navigator.canShare==='function'&&navigator.canShare({files})}catch{}
 $('shareExport').hidden=!supported;$('shareExport').disabled=!supported
 $('shareExport').textContent=files.length===2?'↑ Beide teilen':'↑ Stickerbogen teilen'
}
async function prepareExports(){
 const generation=++exportGeneration;exportFiles=[null,null];setExportButtons()
 exportStatus('Stickerbögen werden vorbereitet …')
 const tasks=[0,1].map(async k=>{
  if(!plans[k].length)return null
  let c=document.createElement('canvas'),name=key+(k?'-rechts':'-links')+'-'+PAPER_W+'x'+PAPER_H+'.png'
  draw(c,k,true,true)
  const blob=await png(c);c.width=c.height=1
  return new File([blob],name,{type:'image/png'})
 })
 const results=await Promise.allSettled(tasks)
 if(generation!==exportGeneration||!$('exportDialog').open)return
 exportFiles=results.map(r=>r.status==='fulfilled'?r.value:null)
 setExportButtons()
 exportStatus(results.some(r=>r.status==='rejected')?'Mindestens ein Stickerbogen konnte nicht erstellt werden. Bitte erneut öffnen.':'')
}
function downloadFiles(files){
 for(const file of files){
  if(!file)continue
  let link=document.createElement('a'),url=URL.createObjectURL(file)
  link.download=file.name;link.href=url;document.body.append(link);link.click();link.remove()
  setTimeout(()=>URL.revokeObjectURL(url),60000)
 }
 exportStatus(files.length===2?'Zwei PNG-Downloads gestartet. Falls Chrome nachfragt, mehrere Downloads zulassen.':'PNG-Download gestartet.')
}
for(let k of [0,1])$('dl'+k).onclick=()=>{if(exportFiles[k])downloadFiles([exportFiles[k]])}
$('dlBoth').onclick=()=>{if(exportFiles.every(Boolean))downloadFiles(exportFiles)}
$('shareExport').onclick=async()=>{
 const files=exportFiles.filter(Boolean)
 if(!files.length)return
 try{
  await navigator.share({files})
  exportStatus('')
 }catch(err){
  if(err.name!=='AbortError')exportStatus('Direktes Teilen ist hier nicht möglich. Bitte PNGs herunterladen und aus Downloads teilen.')
 }
}
$('exportDialog').addEventListener('close',()=>{exportGeneration++;exportFiles=[null,null];setExportButtons()})
const BACKUP_MAGIC='FJBACKUP1\n',BACKUP_HEADER=23
function backupMessage(text,error=false){
 const el=$('backupStatus');el.hidden=!text;el.textContent=text;el.style.color=error?'#9e3b39':''
}
function dbRequest(request){return new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)})}
async function allMonths(){
 const store=db.transaction('months').objectStore('months')
 const keysRequest=store.getAllKeys(),valuesRequest=store.getAll()
 const [keys,values]=await Promise.all([dbRequest(keysRequest),dbRequest(valuesRequest)])
 return keys.map((id,i)=>({id:String(id),value:values[i]}))
}
async function createBackup(){
 if(!db){backupMessage('Lokaler Speicher ist nicht verfügbar.',true);return}
 $('backupAll').disabled=true;backupMessage('Sicherung wird erstellt …')
 try{
  const records=await allMonths(),files=[];let offset=0
  const months=records.map(({id,value})=>({id,data:{...value,items:(value.items||[]).map(item=>{
   const {blob,...rest}=item
   if(!(blob instanceof Blob))return rest
   const file={offset,size:blob.size,type:blob.type||'image/jpeg'};offset+=blob.size;files.push(blob)
   return {...rest,_file:file}
  })}}))
  const manifest=new TextEncoder().encode(JSON.stringify({format:'FotoJournalBackup',version:1,created:new Date().toISOString(),months}))
  const length=String(manifest.byteLength).padStart(12,'0')+'\n'
  const archive=new Blob([BACKUP_MAGIC,length,manifest,...files],{type:'application/octet-stream'})
  const link=document.createElement('a'),url=URL.createObjectURL(archive),date=new Date().toISOString().slice(0,10)
  link.href=url;link.download='Foto-Journal-Sicherung-'+date+'.fotojournal';document.body.append(link);link.click();link.remove()
  setTimeout(()=>URL.revokeObjectURL(url),60000)
  backupMessage(records.length+' Monate gesichert · '+(archive.size/1024/1024).toFixed(1).replace('.',',')+' MB')
 }catch(err){backupMessage('Sicherung konnte nicht erstellt werden.',true)}finally{$('backupAll').disabled=false}
}
async function restoreBackup(file){
 if(!db){backupMessage('Lokaler Speicher ist nicht verfügbar.',true);return}
 $('restoreAll').disabled=true;backupMessage('Sicherung wird geprüft …')
 try{
  if(file.size<BACKUP_HEADER)throw new Error('small')
  const header=await file.slice(0,BACKUP_HEADER).text()
  if(!header.startsWith(BACKUP_MAGIC))throw new Error('magic')
  const manifestLength=Number(header.slice(BACKUP_MAGIC.length,BACKUP_HEADER-1))
  if(!Number.isSafeInteger(manifestLength)||manifestLength<2||BACKUP_HEADER+manifestLength>file.size)throw new Error('length')
  const manifest=JSON.parse(await file.slice(BACKUP_HEADER,BACKUP_HEADER+manifestLength).text())
  if(manifest.format!=='FotoJournalBackup'||manifest.version!==1||!Array.isArray(manifest.months))throw new Error('format')
  const existing=new Set(await dbRequest(db.transaction('months').objectStore('months').getAllKeys()))
  const clashes=manifest.months.filter(m=>existing.has(m.id)).length
  if(clashes&&!confirm(clashes+' vorhandene Monate werden durch die Sicherung ersetzt. Fortfahren?')){backupMessage('Wiederherstellung abgebrochen.');return}
  const payload=BACKUP_HEADER+manifestLength,records=[]
  for(const month of manifest.months){
   if(!/^\d{4}-\d{2}$/.test(month.id)||!month.data||!Array.isArray(month.data.items))throw new Error('month')
   const items=month.data.items.map(item=>{
    const meta=item._file,{_file,...rest}=item
    if(!meta)return rest
    if(!Number.isSafeInteger(meta.offset)||!Number.isSafeInteger(meta.size)||meta.offset<0||meta.size<0||payload+meta.offset+meta.size>file.size)throw new Error('file')
    return {...rest,blob:file.slice(payload+meta.offset,payload+meta.offset+meta.size,meta.type||'image/jpeg')}
   })
   records.push({id:month.id,data:{...month.data,items}})
  }
  await new Promise((resolve,reject)=>{
   const tx=db.transaction('months','readwrite'),store=tx.objectStore('months')
   for(const record of records)store.put(record.data,record.id)
   tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)
  })
  backupMessage(records.length+' Monate wiederhergestellt.')
  await openMonth()
 }catch(err){backupMessage('Diese Sicherungsdatei ist ungültig oder beschädigt.',true)}finally{$('restoreAll').disabled=false;$('restorePick').value=''}
}
$('backupAll').onclick=createBackup
$('restoreAll').onclick=()=>$('restorePick').click()
$('restorePick').onchange=e=>{const file=e.target.files?.[0];if(file)restoreBackup(file)}
window.onbeforeinstallprompt=e=>{e.preventDefault();$('install').hidden=false;$('install').onclick=()=>{e.prompt();$('install').hidden=true}}
if('serviceWorker' in navigator){
 let controlled=!!navigator.serviceWorker.controller
 navigator.serviceWorker.addEventListener('controllerchange',()=>{if(controlled){setStatus('Update','Update bereit · App neu öffnen');flash('Update bereit · bitte neu öffnen')}controlled=true})
 navigator.serviceWorker.register('./sw.js').then(reg=>reg.update()).catch(()=>$('msg').textContent='Offlinebetrieb nicht verfügbar')
}
busy(true)
function fallback(){setStatus('Temporär','Nur für diese Sitzung');openMonth()}
try{
 let req=indexedDB.open('FotoJournal-'+location.pathname.replace(/index.html$/,''),1)
 req.onupgradeneeded=()=>req.result.createObjectStore('months')
 req.onsuccess=()=>{db=req.result;openMonth()}
 req.onerror=fallback
}catch{fallback()}

