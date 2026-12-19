'use strict'
// Geometry in millimetres. Internal cuts always reserve the full transparent gap.
const PAPER_W=90,PAPER_H=160
const limit=(v,min,max)=>Math.max(min,Math.min(max,v))
const copyTree=t=>t?JSON.parse(JSON.stringify(t)):null
function leafCount(t){return t.a?leafCount(t.a)+leafCount(t.b):1}
function minimum(t,g,m){
 if(!t.a)return [m,m]
 const a=minimum(t.a,g,m),b=minimum(t.b,g,m)
 return t.axis==='x'?[a[0]+g+b[0],Math.max(a[1],b[1])]:[Math.max(a[0],b[0]),a[1]+g+b[1]]
}
// The tree is independent of the photos. Swapping photos therefore preserves all cuts.
function cutGeometry(tree,g,b,w=PAPER_W,h=PAPER_H){
 let cells=[],edges=[],m=2*b+4
 function visit(t,x,y,W,H,path){
  if(!t.a){cells.push({x,y,W,H,path});return}
  const i=t.axis==='x'?0:1,span=i===0?W:H,free=span-g
  const a=minimum(t.a,g,m)[i],bb=minimum(t.b,g,m)[i],low=a/free,high=1-bb/free
  const f=low<=high?limit(t.f,low,high):a/(a+bb)
  const A=free*f,B=free-A
  edges.push({path,axis:t.axis,x:i===0?x+A+g/2:x,y:i===0?y:y+A+g/2,W:i===0?0:W,H:i===0?H:0,span:free,origin:i===0?x:y,low,high,f})
  if(i===0){visit(t.a,x,y,A,H,path+'a');visit(t.b,x+A+g,y,B,H,path+'b')}
  else{visit(t.a,x,y,W,A,path+'a');visit(t.b,x,y+A+g,W,B,path+'b')}
 }
 if(tree)visit(tree,0,0,w,h,'')
 return {cells,edges}
}
function natural(p){return limit(p.img.width/p.img.height,.45,2.4)}
function partitions(n,groups,bias=0){
 const counts=Array.from({length:groups},(_,i)=>Math.floor(n/groups)+Number(i<n%groups))
 if(bias&&groups>1&&counts[0]>1&&counts.at(-1)>0){
  if(bias>0){counts[0]--;counts[counts.length-1]++}
  else if(counts.at(-1)>1){counts[0]++;counts[counts.length-1]--}
 }
 return counts
}
function joinTrees(trees,weights,axis,span,g){
 if(trees.length===1)return trees[0]
 const free=span-g*(trees.length-1),total=weights.reduce((a,b)=>a+b,0)
 const A=free*weights[0]/total
 return {axis,f:A/(span-g),a:trees[0],b:joinTrees(trees.slice(1),weights.slice(1),axis,span-A-g,g)}
}
function rowsTree(list,g,w,h,b,columns=false,groups=3,bias=0){
 const lengths=partitions(list.length,groups,bias),lines=[];let pos=0
 const across=columns?h:w,along=columns?w:h
 for(const n of lengths){
  const row=list.slice(pos,pos+n);pos+=n
  const weights=row.map(p=>columns?1/natural(p):natural(p))
  // Desired cross dimension with the correct image proportions.
  const height=Math.max(2*b+4,(across-g*(n-1)-2*b*n)/weights.reduce((a,b)=>a+b,0)+2*b)
  const widths=weights.map(r=>Math.max(1,(height-2*b)*r+2*b))
  lines.push({tree:joinTrees(row.map(()=>({})),widths,columns?'y':'x',across,g),height})
 }
 return joinTrees(lines.map(r=>r.tree),lines.map(r=>r.height),columns?'x':'y',along,g)
}
function quality(t,list,g,b){
 const min=minimum(t,g,2*b+4)
 if(min[0]>PAPER_W||min[1]>PAPER_H)return Infinity
 const cells=cutGeometry(t,g,b).cells,average=PAPER_W*PAPER_H/list.length
 return cells.reduce((score,c,i)=>{
  const w=c.W-2*b,h=c.H-2*b,aspect=w/h,area=c.W*c.H
  return score+Math.abs(Math.log(aspect/natural(list[i])))**1.55+
    .22*Math.log(area/average)**2+1.5*Math.max(0,Math.log(average/area)-1.2)**2
 },0)
}
function mixedTree(list,g,b,seed,style=0){
 let rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
 function build(arr,w,h,depth=0){
  if(arr.length===1)return {}
  let n=arr.length,axis=w/h>(.85+rand()*.5)?'x':'y'
  if(depth===0&&style)axis=style===1?'y':'x'
  else if(rand()<.25)axis=axis==='x'?'y':'x'
  let span=axis==='x'?w:h,other=axis==='x'?h:w,free=span-g
  let k=Math.max(1,Math.min(n-1,Math.round(n*(.3+rand()*.4))))
  if(depth===0&&style===1&&n>2)k=1
  let f=limit(k/n+(rand()-.5)*.24,.15,.85)
  if(depth===0&&style===1)f=limit(Math.max(.26,1/n),.26,.60)
  let a=free*f,bb=free-a
  return {axis,f,a:build(arr.slice(0,k),axis==='x'?a:other,axis==='x'?other:a,depth+1),b:build(arr.slice(k),axis==='x'?bb:other,axis==='x'?other:bb,depth+1)}
 }
 return build(list,PAPER_W,PAPER_H)
}
function fingerprint(t){return t.a?t.axis+'('+fingerprint(t.a)+','+fingerprint(t.b)+')':'o'}
function variants(list,g,b){
 if(!list.length)return []
 if(list.length===1)return [{name:'Einzelfoto',tree:{}}]
 let pool=[],add=(tree,group)=>{let q=quality(tree,list,g,b);if(Number.isFinite(q))pool.push({tree,group,q})}
 for(let i=1;i<=Math.min(list.length,8);i++)for(let bias of [-1,0,1]){
  add(rowsTree(list,g,PAPER_W,PAPER_H,b,false,i,bias),'Zeilen')
  add(rowsTree(list,g,PAPER_W,PAPER_H,b,true,i,bias),'Spalten')
 }
 for(let i=1;i<=96;i++)add(mixedTree(list,g,b,i*98791,i%5===0?1:i%5===1?2:0),i%5===0?'Großes Foto':'Mosaik')
 pool.sort((a,b)=>a.q-b.q)
 const selected=[],seen=new Set()
 function take(v,name){if(!v)return;const sig=fingerprint(v.tree);if(seen.has(sig))return;seen.add(sig);selected.push({name,tree:v.tree})}
 take(pool[0],'Optimal')
 for(const group of ['Mosaik','Zeilen','Spalten','Großes Foto']){
  take(pool.find(v=>v.group===group&&!seen.has(fingerprint(v.tree))),group)
 }
 for(const v of pool){if(selected.length>=5)break;take(v,'Variante '+(selected.length+1))}
 return selected.slice(0,5)
}
function fixedGrid(list,g,b,ratio){
 const n=list.length;let best=null
 for(let cols=1;cols<=n;cols++){
  const rows=Math.ceil(n/cols)
  const Wmax=(PAPER_W-(cols-1)*g)/cols,Hmax=(PAPER_H-(rows-1)*g)/rows
  const H=Math.min(Hmax,(Wmax-2*b)/ratio+2*b),W=(H-2*b)*ratio+2*b
  if(H<=2*b||W<=2*b)continue
  if(!best||W*H>best.W*best.H)best={W,H,cols,rows}
 }
 if(!best)return []
 const {W,H,cols,rows}=best
 return list.map((p,i)=>{
  let row=Math.floor(i/cols),col=i%cols,count=Math.min(cols,n-row*cols)
  return {p,W,H,x:(PAPER_W-count*W-(count-1)*g)/2+col*(W+g),y:(PAPER_H-rows*H-(rows-1)*g)/2+row*(H+g)}
 })
}
