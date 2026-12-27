// Keeps First Class working without internet.
const V='fc-95c49a6c',A=["./", "index.html", "three.min.js", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png", "onest-latin-ext.woff2", "onest-latin.woff2"];
addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(A)).then(()=>skipWaiting())));
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('fc-')&&x!==V).map(x=>caches.delete(x)))).then(()=>clients.claim())));
addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
 if(r.mode==='navigate')e.respondWith(fetch(r).catch(()=>caches.match('index.html')));
 else e.respondWith(caches.match(r).then(m=>m||fetch(r)))});
