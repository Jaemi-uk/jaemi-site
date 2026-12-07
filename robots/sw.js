// Jaemi Robot Guide service worker: lets the site install as an app.
// Pages always come from the network so prices stay current; the home page is kept only as an offline fallback.
const C="jrg-v1";
self.addEventListener("install",e=>{e.waitUntil(caches.open(C).then(c=>c.add("/robots/")).then(()=>self.skipWaiting()));});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()));});
self.addEventListener("fetch",e=>{if(e.request.mode!=="navigate")return;e.respondWith(fetch(e.request).catch(()=>caches.match("/robots/")));});
