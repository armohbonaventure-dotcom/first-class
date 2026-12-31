// Keeps First Class working without internet.
const V='fc-e5385204',A=["./", "index.html", "lessons.js", "welcome.html", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png", "onest-latin-ext.woff2", "onest-latin.woff2", "look/alg-t.webp", "look/ele-t.webp", "look/org-t.webp", "look/ino-t.webp", "look/par-t.webp", "look/ai-t.webp", "look/com-t.webp", "look/td-t.webp", "look/own-t.webp", "look/hall-t.webp", "look/ready-t.webp", "look/done-t.webp", "look/hall-w.webp", "look/page-w.webp"];
// 'reload' skips the browser's own short-term copy, so an old page is never saved as the new one
addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(A.filter(u=>!/^look/.test(u)).map(u=>new Request(u,{cache:'reload'}))).then(()=>Promise.all(A.filter(u=>/^look/.test(u)).map(u=>c.add(u).catch(()=>{}))))).then(()=>skipWaiting())));
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('fc-')&&x!==V).map(x=>caches.delete(x)))).then(()=>clients.claim())));
addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin||/\.mp4$/.test(new URL(r.url).pathname))return;
 // the saved page opens at once, even on weak internet. A newer version is fetched behind it and shows the next time
 const home=[new URL('./',registration.scope).pathname,new URL('index.html',registration.scope).pathname].includes(new URL(r.url).pathname);
 if(r.mode==='navigate')e.respondWith(/\/welcome\.html$/.test(new URL(r.url).pathname)?caches.match('welcome.html').then(m=>m||fetch(r)):home?caches.match('index.html').then(m=>m||fetch(r)):fetch(r));
 // the larger pictures are saved the first time they are seen
 else e.respondWith(caches.match(r).then(m=>m||fetch(r).then(n=>{if(n.ok&&/\/(look|wel|pdf|ocr)\//.test(r.url)){const k=n.clone();caches.open(/\/(ocr|pdf)\//.test(r.url)?'keep-1':V).then(c=>c.put(r,k))}return n})))});
// the daily reminder. The message is made here, from a list that stays on the phone
addEventListener('push',e=>e.waitUntil((async()=>{let n=0;
 // a study time or a class from the student's own plan comes first
 try{const c=await caches.open('due'),q=Math.floor(Date.now()/9e5),x=(await(await c.match('plan.json')).json()).filter(x=>x.q<=q&&x.q>q-5).pop(),id=x&&x.q+x.n,was=await c.match('told');
  if(x&&(!was||await was.text()!==id)){await c.put('told',new Response(id));return registration.showNotification(x.k?'Test reminder':x.c?x.n+' at '+x.a:x.g?x.n+'':'Time to study '+x.n,{body:x.k?'It works. Your reminders will look and sound like this.':x.c?'Your class starts soon.':(x.t?x.t+'. ':'')+x.a+' to '+x.b+'.',icon:'icon-192.png',badge:'icon-192.png',tag:'plan',renotify:true,silent:false,requireInteraction:!x.c,vibrate:[600,250,600,250,600],data:'#plan'})}}catch{}
 try{const d=await(await(await caches.open('due')).match('due.json')).json(),t=new Date(),k=[t.getFullYear(),t.getMonth()+1,t.getDate()].map(x=>String(x).padStart(2,'0')).join('-');n=d.filter(x=>x<=k).length}catch{}
 // the story of the day, when the student has not hidden the news
 let N='';try{const c=await caches.open('due'),g=await(await c.match('news.json')).json(),r=await Promise.race([fetch(g.u,{method:'POST',headers:{apikey:g.k,'content-type':'application/json'},body:JSON.stringify({field:g.f})}),new Promise((_,x)=>setTimeout(x,5000))]),s=(await r.json())[0];if(s&&s.t&&Date.now()-Date.parse(s.day)<36*36e5)N='News in '+g.n+': '+s.t+' ('+s.s+')'}catch{}
 await registration.showNotification('First Class',{body:N?(n?n+(n===1?' question is':' questions are')+' due today. ':'')+N:n?n+(n===1?' question is':' questions are')+' due today. It takes a few minutes.':'Learn one short lesson today.',icon:'icon-192.png',badge:'icon-192.png',tag:'daily',renotify:true,silent:false,vibrate:[400,200,400],data:n?'#practice':'#today'})})()));
addEventListener('notificationclick',e=>{e.notification.close();const u=new URL('index.html'+(e.notification.data||''),registration.scope).href;e.waitUntil(clients.matchAll({type:'window'}).then(async a=>{for(const c of a)try{await c.navigate(u);return await c.focus()}catch{}return clients.openWindow(u)}))});
