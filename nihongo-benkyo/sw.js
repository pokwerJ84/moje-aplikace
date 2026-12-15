const CACHE='nihongo-benkyo-v64';
const ASSETS=['./','./index.html','./app.js','./style.css','./manifest.webmanifest','./icon.svg','./apple-touch-icon.png','./lessons.json'];
const PDFS=Array.from({length:17},(_,index)=>'./PDF/Japanese_Lesson_'+String(index+1).padStart(2,'0')+'_Color_Cards.pdf');
ASSETS.push(...PDFS);
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS.map(a=>new Request(a,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('message',e=>{if(e.data?.type==='SKIP_WAITING')self.skipWaiting()});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('nihongo-benkyo-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return; e.respondWith((async()=>{const cache=await caches.open(CACHE);if(e.request.url.startsWith(new URL("audio/",self.registration.scope).href)){const saved=await cache.match(e.request);if(saved)return saved;}try{const r=await fetch(e.request,{cache:'no-cache'});if(r.ok&&r.type==='basic'){await cache.put(e.request,r.clone()).catch(()=>{});return r}return (await cache.match(e.request))||r}catch(err){return (await cache.match(e.request))||(e.request.mode==='navigate'&&!e.request.url.endsWith('.pdf')?await cache.match('./index.html'):undefined)||Response.error()}})())});
