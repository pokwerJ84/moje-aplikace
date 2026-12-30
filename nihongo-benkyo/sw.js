// Nihongo Benkyo 3.3.69: atomic shell updates, cache-first study, on-demand PDFs.
const CACHE='nihongo-benkyo-v100';
const PDF_CACHE='nihongo-benkyo-pdfs-v93';
const SCOPE=new URL(self.registration.scope);
const url=path=>new URL(path,SCOPE).href;
const CORE=['./','./index.html','./app.js','./style.css','./manifest.webmanifest','./icon.svg','./apple-touch-icon.png','./lessons.json'];
const CORE_URLS=new Set(CORE.map(url));
const PDFS=Array.from({length:20},(_,i)=>url('PDF/Japanese_Lesson_'+String(i+1).padStart(2,'0')+'_Color_Cards.pdf'));
const PDF_URLS=new Set(PDFS);
function valid(response, path){
  // Do not store Cloudflare Access redirects, error pages, or partial files.
  if(!response||response.status!==200||response.redirected||response.type==='opaqueredirect')return false;
  const type=response.headers.get('Content-Type')||'';
  if(PDF_URLS.has(path))return /application\/pdf/i.test(type);
  if(path.endsWith('lessons.json'))return /json/i.test(type);
  if(path.endsWith('app.js'))return /javascript|ecmascript/i.test(type);
  if(path.endsWith('style.css'))return /text\/css/i.test(type);
  if(path.endsWith('.png'))return /image\/png/i.test(type);
  if(path.endsWith('.svg'))return /image\/svg/i.test(type);
  if(path.endsWith('.webmanifest'))return /json|manifest/i.test(type);
  return /text\/html/i.test(type);
}
async function fetchComplete(path,timeout=40000){
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),timeout);
  try{
    const response=await fetch(path,{cache:'reload',credentials:'same-origin',redirect:'error',signal:controller.signal});
    if(!valid(response,path))throw Error('Invalid resource: '+path);
    // Complete the body before declaring this version ready.
    const bytes=await response.arrayBuffer();
    const headers=new Headers(response.headers);
    headers.delete('content-encoding');headers.delete('content-length');
    return new Response(bytes,{status:200,headers});
  }finally{clearTimeout(timer)}
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  try{
    // Only the small essential application and lessons gate installation.
    // Never block the next version on twenty optional PDF downloads.
    await Promise.all(CORE.map(async path=>{const absolute=url(path);await cache.put(absolute,await fetchComplete(absolute))}));
    await self.skipWaiting();
  }catch(error){await caches.delete(CACHE);throw error}
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  const keys=await caches.keys();
  // Retain PDFs the device already downloaded in previous releases, without
  // re-downloading them or mixing old JavaScript with the new shell.
  try{
    const pdfCache=await caches.open(PDF_CACHE);
    for(const key of keys.filter(k=>k.startsWith('nihongo-benkyo-')&&k!==CACHE&&k!==PDF_CACHE)){
      const old=await caches.open(key);
      for(const path of PDFS){
        if(await pdfCache.match(path))continue;
        const saved=await old.match(path);
        if(valid(saved,path))await pdfCache.put(path,saved);
      }
    }
  }catch(error){/* Cache quota must not stop the new shell from activating. */}
  await Promise.all(keys.filter(k=>k.startsWith('nihongo-benkyo-')&&k!==CACHE&&k!==PDF_CACHE).map(k=>caches.delete(k)));
  await self.clients.claim();
})()));
let pdfDownload=null;
async function getPdf(path){
  const cache=await caches.open(PDF_CACHE);
  const saved=await cache.match(path);
  if(valid(saved,path))return saved;
  const response=await fetchComplete(path,20000);
  await cache.put(path,response.clone()).catch(()=>{});
  return response;
}
async function downloadPdfs(port){
  const cache=await caches.open(PDF_CACHE);
  let saved=0;
  for(const path of PDFS){
    try{await getPdf(path);if(valid(await cache.match(path),path))saved++}catch(error){}
    port?.postMessage({type:'PDF_PROGRESS',saved,total:PDFS.length,done:false});
  }
  port?.postMessage({type:'PDF_PROGRESS',saved,total:PDFS.length,done:true});
}
self.addEventListener('message',event=>{
  if(event.data?.type==='SKIP_WAITING')event.waitUntil(self.skipWaiting());
  if(event.data?.type==='CACHE_PDFS'){
    const port=event.ports[0];
    if(pdfDownload){port?.postMessage({type:'PDF_PROGRESS',saved:0,total:PDFS.length,done:true});return}
    pdfDownload=downloadPdfs(port).catch(()=>port?.postMessage({type:'PDF_PROGRESS',saved:0,total:PDFS.length,done:true})).finally(()=>{pdfDownload=null});
    event.waitUntil(pdfDownload);
  }
});
async function pdfResponse(request,path){
  try{
    const response=await getPdf(path);
    const range=request.headers.get('range');
    if(!range)return response;
    const bytes=await response.arrayBuffer();
    const match=/^bytes=(\d*)-(\d*)$/.exec(range);
    const size=bytes.byteLength;
    if(!match||(!match[1]&&!match[2]))return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
    const start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2]));
    const end=match[1]&&match[2]?Math.min(size-1,Number(match[2])):size-1;
    if(start>=size||start>end)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
    return new Response(bytes.slice(start,end+1),{status:206,headers:{'Content-Type':'application/pdf','Content-Range':'bytes '+start+'-'+end+'/'+size,'Content-Length':String(end-start+1),'Accept-Ranges':'bytes'}});
  }catch(error){return fetch(request).catch(()=>new Response('PDF not saved offline yet. Download it once while online.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}}))}
}
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const requested=new URL(request.url);
  if(requested.origin!==SCOPE.origin||!requested.href.startsWith(SCOPE.href))return;
  if(PDF_URLS.has(requested.href)){event.respondWith(pdfResponse(request,requested.href));return}
  // Serve this complete installed version immediately, regardless of signal.
  const key=request.mode==='navigate'&&(requested.pathname===SCOPE.pathname||requested.pathname===new URL('index.html',SCOPE).pathname)?url('./'):requested.href;
  if(CORE_URLS.has(key)){
    event.respondWith((async()=>{
      const cache=await caches.open(CACHE);
      return await cache.match(key)||fetch(request);
    })());
  }
  // Never intercept Cloudflare Access authentication or unrelated requests.
});

