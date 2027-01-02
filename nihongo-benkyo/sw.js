// Nihongo Benkyo 3.5.21: atomic shell updates, cache-first study, on-demand PDFs.
const CACHE='nihongo-benkyo-v124';
const VERSION='3.5.21';
const PDF_CACHE='nihongo-benkyo-pdfs-v93';
const SCOPE=new URL(self.registration.scope);
const url=path=>new URL(path,SCOPE).href;
const CORE=['./','./index.html','./app.js','./style.css','./manifest.webmanifest','./icon-512.png','./benkyo-icon-180.png','./lessons.json'];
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
async function fetchComplete(path,timeout=40000,build=false){
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),timeout);
  try{
    const target=build?path+'?nb-build='+VERSION:path;
    const response=await fetch(target,{cache:'no-store',credentials:'same-origin',redirect:'error',signal:controller.signal});
    if(!valid(response,path))throw Error('Invalid resource: '+path);
    // Complete the body before declaring this version ready.
    const bytes=await response.arrayBuffer();
    const headers=new Headers(response.headers);
    headers.delete('content-encoding');headers.delete('content-length');
    return new Response(bytes,{status:200,headers});
  }finally{clearTimeout(timer)}
}
// Known Git blob hashes identify unchanged resources exactly. Cache reuse is
// optional: if a byte differs or crypto is unavailable, fetch it normally.
const ASSET_HASHES={
  './index.html':'a13bacc29ed1b1989685d73b6119b3cd469eb06a',
  './style.css':'da3c1185fbb0c830874698ae66067a13e2acf905',
  './lessons.json':'b3ca42362f7940e694c5c7283ce596d71f7a0389',
  './manifest.webmanifest':'e36a22209a4094d82de05437aadcdf7e188cbd62',
  './icon-512.png':'87193a931f60a658dfe2c84f3985eb0bd5ef8194',
  './benkyo-icon-180.png':'247f3013162809d1898836883a6ffdbb72ba953d'
};
async function blobHash(response){
  const bytes=new Uint8Array(await response.arrayBuffer());
  const prefix=new TextEncoder().encode('blob '+bytes.length+'\0');
  const all=new Uint8Array(prefix.length+bytes.length);all.set(prefix);all.set(bytes,prefix.length);
  const digest=await crypto.subtle.digest('SHA-1',all);
  return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
async function previousResource(path,oldKeys){
  const hash=ASSET_HASHES[path];if(!hash||!globalThis.crypto?.subtle)return null;
  for(const key of oldKeys){
    try{const response=await(await caches.open(key)).match(url(path));
      if(valid(response,url(path))&&await blobHash(response.clone())===hash)return response;
    }catch(e){/* A damaged or inaccessible cache is not reused. */}
  }
  return null;
}
async function installResource(path,oldKeys){
  const reused=await previousResource(path,oldKeys);
  if(reused)return reused;
  // One retry covers brief connection drops without sacrificing the old version.
  for(let attempt=0;attempt<2;attempt++){
    try{
      const response=await fetchComplete(url(path),40000,true);
      if(path==='./app.js'&&!(await response.clone().text()).includes('const APP_VERSION="'+VERSION+'"'))throw Error('Wrong application version');
      return response;
    }catch(e){if(attempt===1)throw e}
  }
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const oldKeys=(await caches.keys()).filter(k=>k.startsWith('nihongo-benkyo-v')&&k!==CACHE);
  const cache=await caches.open(CACHE);
  try{
    // Never download unchanged lessons or static assets again when their cached
    // bytes match. Fetch index once and use it for both entry URLs.
    await Promise.all(CORE.filter(path=>path!=='./').map(async path=>{const response=await installResource(path,oldKeys);await cache.put(url(path),response.clone());if(path==='./index.html')await cache.put(url('./'),response)}));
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
  if(event.data?.type==='GET_VERSION'){event.ports?.[0]?.postMessage({version:VERSION});return}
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
  const key=requested.href===url('./apple-touch-icon.png')?url('./benkyo-icon-180.png'):request.mode==='navigate'&&(requested.pathname===SCOPE.pathname||requested.pathname===new URL('index.html',SCOPE).pathname)?url('./'):requested.href;
  if(CORE_URLS.has(key)){
    event.respondWith((async()=>{
      const cache=await caches.open(CACHE);
      return await cache.match(key)||fetch(request);
    })());
  }
  // Never intercept Cloudflare Access authentication or unrelated requests.
});

