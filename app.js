'use strict'
const $=id=>document.getElementById(id), pages=[...document.querySelectorAll('canvas')]
const months='Januar Februar März April Mai Juni Juli August September Oktober November Dezember'.split(' ')
months.forEach((m,i)=>$('month').add(new Option(m,String(i+1))))
$('month').value=new Date().getMonth()+1
const clamp=(v,l,h)=>Math.max(l,Math.min(v,h)),mm=n=>n.toFixed(1).replace('.',',')+' mm'
let state,chosen=null,printing=false,side=0,historyList=[],db,key,loading=false
const fresh=()=>({b:1.5,g:1,r:2,format:0,items:[]})
function backup(){
 historyList.push({...state,items:state.items.map(p=>({...p}))})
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
function busy(v){loading=v;for(let i of ['month','year','add'])$(i).disabled=v;$('edit').parentElement.inert=v}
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
 if(obj){for(let p of obj.items)p.img=await decode(p.blob);state=obj}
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
function distribute(){state.items.forEach((p,i)=>{p.side=+(i>=Math.ceil(state.items.length/2));delete p.x;delete p.y});chosen=null;showSide(0)}
function showSide(n){side=n;pages.forEach((c,i)=>{c.classList.toggle('off',i!==n);$(i?'right':'left').classList.toggle('on',i===n)})}
$('left').onclick=()=>showSide(0);$('right').onclick=()=>showSide(1)
function ratio(p){return [clamp(p.img.width/p.img.height,.56,1.8),1,1.5,2/3][state.format]}
// Compare row counts, balancing the natural aspect ratios in each row.
function layout(k){
 let list=state.items.filter(p=>p.side===k),n=list.length,{b,g}=state,best=-Infinity,result=[]
 for(let count=1;count<=Math.min(8,n);count++){
 let rows=[],rest=list.slice(),score=0,boxes=[]
 for(let j=count;j;j--){
 let target=rest.reduce((s,p)=>s+ratio(p),0)/j,a=0,row=[]
 do{let p=rest.shift();row.push(p);a+=ratio(p)}while(rest.length>=j&&(j===1||a+ratio(rest[0])/2<target))
 let h=(90-g*(row.length-1)-2*b*row.length)/a
 rows.push({row,h,a})
 }
 let free=160-(count-1)*g-2*b*count
 if(rows.some(r=>r.h<=0)||free<=0)continue
 let total=rows.reduce((s,r)=>s+r.h,0),y=0
 for(let {row,h,a} of rows){
 let ih=h*free/total,H=ih+2*b,x=0
 for(let p of row){
 let w=h*ratio(p),W=w+2*b
 score+=Math.log(Math.max(.001,w*ih))-1.6*Math.abs(Math.log(h/ih))
 if(Math.min(w,ih)<6)score-=10
 boxes.push({p,x,y,W,H,jx:x+(148-90+g)*(row.indexOf(p)+1)/(row.length+1)-g*row.indexOf(p),jy:20+y+(24+g)*(rows.findIndex(t=>t.row===row)+1)/(count+1)-g*rows.findIndex(t=>t.row===row)})
 x+=W+g
 }
 y+=H+g
 }
 if(score>best){best=score;result=boxes}
 }
 return result
}
function coords(t){return [clamp(t.p.x??t.jx,1,147-t.W),clamp(t.p.y??t.jy,1,209-t.H)]}
function paint(ctx,t,sheet,exporting){
 let {W,H,p}=t,[x,y]=sheet?[t.x,t.y]:coords(t),{b,r}=state
 ctx.save();ctx.translate(x,y)
 function shape(d){ctx.beginPath();ctx.roundRect(d,d,W-2*d,H-2*d,Math.max(0,r-d))}
 shape(0);ctx.fillStyle='#fff';ctx.fill()
 if(!sheet){ctx.strokeStyle='#d3d8d1';ctx.lineWidth=.2;ctx.stroke()}
 ctx.save();shape(b);ctx.clip()
 let w=W-2*b,h=H-2*b,s=Math.max(w/p.img.width,h/p.img.height)*p.z,iw=p.img.width*s,ih=p.img.height*s
 ctx.drawImage(p.img,b+(w-iw)*p.u,b+(h-ih)*p.v,iw,ih);ctx.restore()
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
 return boxes
}
let plans=[]
function render(){plans=pages.map((c,k)=>draw(c,k,printing))}
function refresh(persist=true){
 render()
 $('count').textContent=state.items.length+' '+(state.items.length===1?'Foto':'Fotos')
 $('side').textContent=(printing?'PixCut · 90 × 160 mm':'A5 · 5 mm Punktraster')+'   /   '+plans[0].length+' links · '+plans[1].length+' rechts'
 $('undo').disabled=!historyList.length
 $('format').selectedIndex=state.format
 for(let i of ['b','g','r']){$(i).value=state[i];$(i+'o').textContent=mm(state[i])}
 $('distance').textContent='Zwischen Bildkanten liegen '+mm(2*state.b+state.g)+' inklusive beider weißer Ränder.'
 $('edit').hidden=!chosen
 if(chosen){
 for(let i of ['u','v','z'])$(i).value=chosen[i]
 let t=plans.flat().find(t=>t.p===chosen)
 $('size').textContent=t?'Sticker · '+mm(t.W)+' × '+mm(t.H):'Kein Platz'
 }
 let overlap=plans.some(list=>list.some((a,i)=>list.slice(i+1).some(b=>{let [x,y]=coords(a),[u,v]=coords(b);return x<u+b.W&&x+a.W>u&&y<v+b.H&&y+a.H>v})))
 $('msg').textContent=overlap?'Fotos überlappen sich im Journal. Verschiebe sie oder verteile neu.':printing?'Schachbrett = transparent. Prüfe vor dem Druck die Schnittlinien.':'Foto antippen und im Journal verschieben. Platz für deine Handschrift bleibt zwischen den Reihen.'
 plans.forEach((p,i)=>$('dl'+i).disabled=!p.length)
 if(persist)save()
}
for(let name of ['book','sheet'])$(name).onclick=()=>{
 printing=name==='sheet';$('sheet').classList.toggle('on',printing);$('book').classList.toggle('on',!printing)
 document.querySelector('article').classList.toggle('print',printing);refresh(false)
}
for(let i of ['b','g','r','z','u','v']){
 let started=false
 $(i).oninput=()=>{if(!started)backup();started=true;('bgr'.includes(i)?state:chosen)[i]=+$(i).value;refresh(false)}
 $(i).onchange=()=>{started=false;save()}
}
$('format').onchange=()=>{backup();state.format=$('format').selectedIndex;refresh()}
$('undo').onclick=()=>{state=historyList.pop();chosen=null;refresh()}
$('auto').onclick=()=>{backup();distribute();refresh()}
$('remove').onclick=()=>{backup();state.items.splice(state.items.indexOf(chosen),1);chosen=null;refresh()}
$('move').onclick=()=>{
 if(plans[1-chosen.side].length>=20){$('msg').textContent='Höchstens 20 Fotos pro Seite.';return}
 backup();chosen.side=1-chosen.side;delete chosen.x;delete chosen.y;showSide(chosen.side);refresh()
}
for(let d of [-1,1])$(d<0?'prev':'next').onclick=()=>{
 let a=state.items,i=a.indexOf(chosen),j=i+d
 while(a[j]&&a[j].side!==chosen.side)j+=d
 if(a[j]){backup();[a[i],a[j]]=[a[j],a[i]];for(let p of [a[i],a[j]]){delete p.x;delete p.y}refresh()}
}
pages.forEach((c,k)=>{
 let drag
 function point(e){let r=c.getBoundingClientRect();return [(e.clientX-r.left)/r.width*(printing?90:148),(e.clientY-r.top)/r.height*(printing?160:210)]}
 c.style.touchAction='none'
 c.onpointerdown=e=>{
 if(loading||!e.isPrimary)return
 let [x,y]=point(e),t=plans[k].slice().reverse().find(t=>{let [a,b]=printing?[t.x,t.y]:coords(t);return x>=a&&x<=a+t.W&&y>=b&&y<=b+t.H})
 chosen=t?.p;drag=null
 if(t&&!printing){let [a,b]=coords(t);drag={dx:x-a,dy:y-b,t};c.setPointerCapture(e.pointerId)}
 refresh(false)
 }
 c.onpointermove=e=>{
 if(!drag||!e.isPrimary)return
 if(!drag.moved){backup();drag.moved=true}
 let [x,y]=point(e);chosen.x=clamp(x-drag.dx,1,147-drag.t.W);chosen.y=clamp(y-drag.dy,1,209-drag.t.H);render()
 }
 c.onpointerup=c.onpointercancel=()=>{if(drag?.moved)refresh();drag=null}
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
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>$('msg').textContent='Offlinebetrieb nicht verfügbar')
busy(true)
function fallback(){$('status').textContent='Nur für diese Sitzung';openMonth()}
try{
 let req=indexedDB.open('FotoJournal-'+location.pathname.replace(/index.html$/,''),1)
 req.onupgradeneeded=()=>req.result.createObjectStore('months')
 req.onsuccess=()=>{db=req.result;openMonth()}
 req.onerror=fallback
}catch{fallback()}
