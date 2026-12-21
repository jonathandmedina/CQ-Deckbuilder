/* Riverstead service worker (Dec 19): offline play.
   Online, every request still goes to the network (through the browser's normal cache), exactly as without this file;
   each response the page gets is also saved, so the saved copy keeps up with the site. With no connection, the saved copy answers.
   A sync (asked for by assets/offline.js after the page loads) downloads every file listed in offline-files.json that isn't saved yet,
   refreshes the saved code (.html .js .css .md .json), and drops saved files the list no longer has. Sounds: only the format
   this browser plays (.ogg or .mp3). Account data (Supabase) and other sites are never touched here.
   Saved copies are keyed by path without the ?v= part; images and sounds remember which ?v= they came with, and a newer one
   loaded online replaces them. Bump CACHE only to throw every saved file away (players then download everything again). */
"use strict";
const CACHE="riverstead-offline-v1";
const LIST="offline-files.json";
const STATUS_KEY="__offline-status";
const CODE=/\.(html|js|css|md|json|webmanifest)$/i;
const AUDIO=/\.(ogg|mp3)$/i;
const SCOPE=new URL(self.registration.scope);
const NAV_WAIT=6000; /* a page load on a connection that hangs falls back to the saved copy after this long */
const SYNC_GAP=10*60*1000; /* syncs at most this often unless the page asks again on purpose */

const abs=p=>new URL(p,SCOPE).href;
function keyOf(url){const u=new URL(url);let p=u.pathname;if(p.endsWith("/"))p+="index.html";return u.origin+p}
const sameSite=url=>new URL(url).origin===SCOPE.origin;
const skipPath=url=>{const p=new URL(url).pathname;return p.endsWith("/sw.js")||p.endsWith("/"+LIST)};

self.addEventListener("install",()=>self.skipWaiting());
self.addEventListener("activate",e=>e.waitUntil((async()=>{
  for(const k of await caches.keys())if(k.startsWith("riverstead-offline-")&&k!==CACHE)await caches.delete(k);
  await self.clients.claim();
})()));

/* ---------- saving ---------- */
async function save(cache,url,res){
  if(!res||res.status!==200||res.type==="opaque")return false;
  const key=keyOf(url),q=new URL(url).search;
  if(!CODE.test(key)){const old=await cache.match(key);if(old&&old.headers.get("x-rs-v")===q)return true}
  const h=new Headers(res.headers);h.set("x-rs-v",q);h.set("x-rs-at",String(Date.now()));
  await cache.put(key,new Response(await res.blob(),{status:200,statusText:res.statusText,headers:h}));
  return true;
}
async function savedCopy(url){const c=await caches.open(CACHE);return c.match(keyOf(url))}

/* ---------- answering requests ---------- */
self.addEventListener("fetch",e=>{
  const r=e.request;
  if(r.method!=="GET"||!sameSite(r.url)||skipPath(r.url))return;
  if(r.mode==="navigate"){e.respondWith(page(e));return}
  if(r.headers.has("range")){e.respondWith(ranged(r));return}
  e.respondWith(networkFirst(e));
});
async function networkFirst(e){
  const r=e.request;
  try{const res=await fetch(r);if(res.status===200&&res.type==="basic")e.waitUntil(caches.open(CACHE).then(c=>save(c,r.url,res.clone())).catch(()=>{}));return res}
  catch(err){const hit=await savedCopy(r.url);if(hit)return hit;throw err}
}
async function page(e){
  const r=e.request,net=fetch(r).then(res=>{if(res.status===200&&res.type==="basic")e.waitUntil(caches.open(CACHE).then(c=>save(c,r.url,res.clone())).catch(()=>{}));return res});
  net.catch(()=>{});
  const hit=savedCopy(r.url).catch(()=>null);
  const slow=new Promise(ok=>setTimeout(ok,NAV_WAIT,"slow"));
  try{const first=await Promise.race([net,slow]);if(first!=="slow")return first;const h=await hit;if(h)return h;return await net}
  catch(err){const h=await hit;if(h)return h;throw err}
}
/* <audio> asks for byte ranges: online it goes to the network; offline the saved file is cut to the range asked for */
async function ranged(r){
  try{return await fetch(r)}catch(err){
    const hit=await savedCopy(r.url);if(!hit)throw err;
    const buf=await hit.arrayBuffer(),len=buf.byteLength,m=/bytes=(\d*)-(\d*)/.exec(r.headers.get("range")||"");
    let a=0,b=len-1;if(m){if(m[1]===""&&m[2]){a=Math.max(0,len-Number(m[2]))}else{a=Number(m[1]||0);if(m[2])b=Math.min(len-1,Number(m[2]))}}
    if(a>=len)return new Response(null,{status:416,headers:{"Content-Range":`bytes */${len}`}});
    return new Response(buf.slice(a,b+1),{status:206,headers:{"Content-Type":hit.headers.get("Content-Type")||"audio/mpeg","Content-Range":`bytes ${a}-${b}/${len}`,"Content-Length":String(b-a+1),"Accept-Ranges":"bytes"}});
  }
}

/* ---------- sync: save every listed file ---------- */
let syncing=null,progress=null;
async function readStatus(){try{const c=await caches.open(CACHE),r=await c.match(abs(STATUS_KEY));return r?await r.json():null}catch(e){return null}}
async function writeStatus(st){const c=await caches.open(CACHE);await c.put(abs(STATUS_KEY),new Response(JSON.stringify(st),{headers:{"Content-Type":"application/json"}}))}
async function tell(msg){for(const cl of await self.clients.matchAll({includeUncontrolled:true}))cl.postMessage(Object.assign({type:"offline"},msg))}
async function status(){const st=await readStatus();return Object.assign({},st||{state:"none"},syncing?{state:"saving",done:progress.done,total:progress.total}:{})}

async function sync(audio,force){
  const last=await readStatus();
  if(!force&&last&&last.state==="ready"&&Date.now()-(last.at||0)<SYNC_GAP)return last;
  let files;
  try{const res=await fetch(abs(LIST),{cache:"no-store"});if(!res.ok)throw new Error("list "+res.status);files=(await res.json()).files}
  catch(e){return last||{state:"none"}} /* offline or the list is missing: keep what's saved */
  const want=files.filter(f=>!AUDIO.test(f)||f.toLowerCase().endsWith("."+(audio==="ogg"?"ogg":"mp3")));
  const cache=await caches.open(CACHE);
  const have=new Set((await cache.keys()).map(r=>r.url));
  const todo=want.filter(f=>CODE.test(f)||!have.has(abs(f)));
  progress={done:0,total:todo.length};let failed=0,lastTell=0;
  await tell({state:"saving",done:0,total:todo.length});
  let i=0;
  async function worker(){while(i<todo.length){const f=todo[i++];
    try{const res=await fetch(abs(f),{cache:CODE.test(f)?"no-cache":"default"});if(!await save(cache,abs(f),res))failed++}catch(e){failed++}
    progress.done++;if(Date.now()-lastTell>400){lastTell=Date.now();tell({state:"saving",done:progress.done,total:progress.total})}}}
  await Promise.all(Array.from({length:6},worker));
  /* drop saved files the list no longer has (and the other sound format) */
  const keep=new Set(want.map(abs).concat([abs(STATUS_KEY)]));
  for(const r of await cache.keys())if(!keep.has(r.url))await cache.delete(r);
  const st={state:failed?"partial":"ready",at:Date.now(),files:want.length,failed,first:!last||last.state!=="ready"};
  await writeStatus(st);
  return st;
}
self.addEventListener("message",e=>{
  const d=e.data||{};
  if(d.type==="offline-sync"){
    if(!syncing)syncing=sync(d.audio,!!d.force).catch(err=>({state:"error",error:String(err)})).then(async st=>{syncing=null;progress=null;await tell(st);return st});
    e.waitUntil(syncing);
  }else if(d.type==="offline-status"){
    e.waitUntil(status().then(st=>e.source&&e.source.postMessage(Object.assign({type:"offline"},st))));
  }
});
