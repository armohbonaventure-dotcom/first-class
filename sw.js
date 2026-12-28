// Keeps First Class working without internet.
const V='fc-c21f779c',A=["./", "index.html", "three.min.js", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png", "onest-latin-ext.woff2", "onest-latin.woff2", "pic/alg.webp", "pic/ele.webp", "pic/org.webp", "pic/ino.webp", "pic/par.webp", "pic/ai.webp", "pic/com.webp", "pic/td.webp"];
// 'reload' skips the browser's own short-term copy, so an old page is never saved as the new one
addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(A.map(u=>new Request(u,{cache:'reload'})))).then(()=>skipWaiting())));
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('fc-')&&x!==V).map(x=>caches.delete(x)))).then(()=>clients.claim())));
addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
 // the saved page opens at once, even on weak internet. A newer version is fetched behind it and shows the next time
 const home=[new URL('./',registration.scope).pathname,new URL('index.html',registration.scope).pathname].includes(new URL(r.url).pathname);
 if(r.mode==='navigate')e.respondWith(home?caches.match('index.html').then(m=>m||fetch(r)):fetch(r));
 else e.respondWith(caches.match(r).then(m=>m||fetch(r)))});
// the daily reminder. The message is made here, from a list that stays on the phone
addEventListener('push',e=>e.waitUntil((async()=>{let n=0;try{const d=await(await(await caches.open('due')).match('due.json')).json(),t=new Date(),k=[t.getFullYear(),t.getMonth()+1,t.getDate()].map(x=>String(x).padStart(2,'0')).join('-');n=d.filter(x=>x<=k).length}catch{}
 await registration.showNotification('First Class',{body:n?n+(n===1?' question is':' questions are')+' due today. It takes a few minutes.':'Learn one short lesson today.',icon:'icon-192.png',badge:'icon-192.png',tag:'daily',data:n?'#practice':'#today'})})()));
addEventListener('notificationclick',e=>{e.notification.close();const u=new URL('index.html'+(e.notification.data||''),registration.scope).href;e.waitUntil(clients.matchAll({type:'window'}).then(async a=>{for(const c of a)try{await c.navigate(u);return await c.focus()}catch{}return clients.openWindow(u)}))});
