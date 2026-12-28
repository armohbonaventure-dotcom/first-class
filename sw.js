// Keeps First Class working without internet.
const V='fc-73c70654',A=["./", "index.html", "three.min.js", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png", "onest-latin-ext.woff2", "onest-latin.woff2", "pic/alg.webp", "pic/ele.webp", "pic/org.webp", "pic/ino.webp", "pic/par.webp", "pic/ai.webp", "pic/com.webp", "pic/td.webp"];
addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(A)).then(()=>skipWaiting())));
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('fc-')&&x!==V).map(x=>caches.delete(x)))).then(()=>clients.claim())));
addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
 if(r.mode==='navigate')e.respondWith(fetch(r).catch(()=>caches.match('index.html')));
 else e.respondWith(caches.match(r).then(m=>m||fetch(r)))});
// the daily reminder. The message is made here, from a list that stays on the phone
addEventListener('push',e=>e.waitUntil((async()=>{let n=0;try{const d=await(await(await caches.open('due')).match('due.json')).json(),t=new Date(),k=[t.getFullYear(),t.getMonth()+1,t.getDate()].map(x=>String(x).padStart(2,'0')).join('-');n=d.filter(x=>x<=k).length}catch{}
 await registration.showNotification('First Class',{body:n?n+(n===1?' question is':' questions are')+' due today. It takes a few minutes.':'Learn one short lesson today.',icon:'icon-192.png',badge:'icon-192.png',tag:'daily',data:n?'#practice':'#today'})})()));
addEventListener('notificationclick',e=>{e.notification.close();const u=new URL('index.html'+(e.notification.data||''),registration.scope).href;e.waitUntil(clients.matchAll({type:'window'}).then(async a=>{for(const c of a)try{await c.navigate(u);return await c.focus()}catch{}return clients.openWindow(u)}))});
