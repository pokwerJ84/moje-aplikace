const vm=require('vm'),fs=require('fs'),assert=require('assert');
const path=require('node:path'),base=path.resolve(__dirname,'..');
const root='https://nihongo.test/pro/';
class Cache{
 constructor(){this.map=new Map}
 async put(k,v){this.map.set(typeof k==='string'?k:k.url,v.clone())}
 async match(k){return this.map.get(typeof k==='string'?k:k.url)?.clone()}
}
const cacheMap=new Map();
const caches={async open(k){if(!cacheMap.has(k))cacheMap.set(k,new Cache);return cacheMap.get(k)},async keys(){return [...cacheMap.keys()]},async delete(k){return cacheMap.delete(k)}};
const handlers={};let network='ok',calls=0,activated=false,skipped=false;
const data={'index.html':fs.readFileSync(path.join(base,'index.html'),'utf8'),'manifest.webmanifest':fs.readFileSync(path.join(base,'manifest.webmanifest'),'utf8'),'icon.svg':fs.readFileSync(path.join(base,'icon.svg'),'utf8'),'apple-touch-icon.png':fs.readFileSync(path.join(base,'apple-touch-icon.png'))};
const fetch=async req=>{
 calls++;const u=typeof req==='string'?req:req.url;const f=new URL(u).pathname.slice('/pro/'.length)||'index.html';
 if(network==='offline')throw Error('offline');
 if(network==='bad'&&f==='lessons.json')return new Response('Unavailable',{status:503});
 if(network==='login'&&f==='lessons.json')return new Response('<html>Log in</html>',{headers:{'content-type':'text/html'}});
 const types={html:'text/html',js:'application/javascript',css:'text/css',json:'application/json',webmanifest:'application/manifest+json',svg:'image/svg+xml',png:'image/png',pdf:'application/pdf'};
 let body=Object.hasOwn(data,f)?data[f]:fs.readFileSync(path.join(base,f));
 return new Response(body,{headers:{'content-type':types[f.split('.').pop()]}});
};
const self={registration:{scope:root},skipWaiting:async()=>{skipped=true},clients:{claim:async()=>{activated=true}},addEventListener:(type,fn)=>handlers[type]=fn};
vm.runInNewContext(fs.readFileSync(path.join(base,'sw.js'),'utf8'),{self,caches,URL,Headers,Response,Request,AbortController,fetch,setTimeout,clearTimeout,Promise,Error,console});
async function event(type,data={}){let promise;handlers[type]({...data,waitUntil(p){promise=p},respondWith(p){promise=p}});return await promise}
(async()=>{
 const oldApp=await caches.open('nihongo-benkyo-v101');await oldApp.put('https://nihongo.test/index.html',new Response('Original app'));const previous=await caches.open('benkyo-pro-v0');await previous.put(root+'index.html',new Response('old'));const pdfs=await caches.open('benkyo-pro-pdfs-v1');await pdfs.put(root+'PDF/Japanese_Lesson_01_Color_Cards.pdf',new Response('previous-pdf',{headers:{'content-type':'application/pdf'}}));
 network='bad';await assert.rejects(event('install'));assert(!skipped);assert(await previous.match(root+'index.html'));assert(cacheMap.has('benkyo-pro-v0'));
 network='login';await assert.rejects(event('install'));assert(!skipped);assert(cacheMap.has('benkyo-pro-v0'));
 console.log('PASS: partial update and login HTML never replace installed version.');
 network='ok';calls=0;await event('install');assert(skipped);assert.equal(calls,8);await event('activate');assert(activated);assert(!cacheMap.has('benkyo-pro-v0'));assert(cacheMap.has('nihongo-benkyo-v101'));assert(await oldApp.match('https://nihongo.test/index.html'));
 network='offline';calls=0;
 for(const file of ['','app.js','style.css','lessons.json']){const r=await event('fetch',{request:new Request(root+file)});assert.equal(r.status,200);if(file==='')assert((await r.text()).includes('<title>Benkyo Pro · Japanese journey</title>'));if(file==='lessons.json'){const p=await r.json();assert.equal(p.lessons.length,20);assert.equal(p.lessons.flatMap(l=>l.exercises).length,287)}}
 assert.equal(calls,0);
 console.log('PASS: atomic automatic update; all 20 revised lessons / 287 exercises available offline; zero network fetches.');
 const response=await event('fetch',{request:new Request(root+'PDF/Japanese_Lesson_01_Color_Cards.pdf',{headers:{range:'bytes=0-7'}})});assert.equal(response.status,206);assert.equal(await response.text(),'previous');
 assert.equal(await event('fetch',{request:new Request(root+'cdn-cgi/access/login')}),undefined);
 console.log('PASS: stored PDFs retained; auth requests not intercepted.');
})().catch(e=>{console.error(e);process.exit(1)});
