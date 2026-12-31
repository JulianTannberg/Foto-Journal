const prefix='fotojournal-'+self.registration.scope+'-',key=prefix+'4.0.1'
const paths=['./','index.html','app.js','layout.js','manifest.webmanifest','icon.png','small.png']
self.addEventListener('install',e=>e.waitUntil(caches.open(key).then(c=>c.addAll(paths.map(p=>new Request(new URL(p,self.registration.scope),{cache:'reload'})))).then(()=>self.skipWaiting())))
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==key).map(k=>caches.delete(k)))).then(()=>clients.claim())))
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return
 e.respondWith(caches.open(key).then(async c=>await c.match(e.request,{ignoreSearch:true})||fetch(e.request)))
})
