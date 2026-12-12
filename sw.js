const C='santalsabad-v102';const F=['./','index.html','words.csv','slides.json','manifest.json','grammar.json','en_ipa.json','pics.json','icon.svg','icon-192.png','img/demo/d01.webp'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(F)));self.skipWaiting()});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C&&x!=='santalsabad-offline').map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
const tell=()=>self.clients.matchAll({type:'window'}).then(L=>L.forEach(c=>c.postMessage('ss-upd')));
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
 const put=res=>{if(res&&res.ok){const cp=res.clone();caches.open(C).then(c=>c.put(r,cp))}return res};
 if(r.mode==='navigate'||/\/(index\.html)?$/.test(new URL(r.url).pathname)){
  /* v89: page opens instantly from cache; the new version downloads in background and the user gets a reload button */
  const cached=caches.match(r,{ignoreSearch:true}).then(m=>m||caches.match('index.html'));
  const net=fetch(r,{cache:'no-cache'});
  e.waitUntil(Promise.all([cached,net]).then(async([m,res])=>{if(!res||!res.ok)return;const c1=res.clone(),c2=res.clone(),c3=res.clone();
   const a=await c1.text(),b=m?await m.clone().text():null;const c=await caches.open(C);await c.put(r,c2);await c.put('index.html',c3);if(b!==null&&a!==b)await tell()}).catch(()=>{}));
  e.respondWith(cached.then(m=>m||net.then(x=>x.clone())).catch(()=>caches.match('index.html')));return}
 e.respondWith(caches.match(r,{ignoreSearch:/\.(svg|webp|png|jpg|mp3|m4a|ogg)$/.test(r.url)}).then(m=>{const net=fetch(r).then(put).catch(()=>m);if(m){try{e.waitUntil(net)}catch(_){}return m}return net}))});
self.addEventListener('periodicsync',e=>{if(e.tag==='wotd')e.waitUntil(self.registration.showNotification('SantalSabad: आज का शब्द',{body:'आज का नया संताली शब्द देखिए',icon:'icon-192.png',tag:'wotd',data:{url:'./'}}))});
self.addEventListener('notificationclick',e=>{e.notification.close();const u=(e.notification.data&&e.notification.data.url)||'./';e.waitUntil(self.clients.matchAll({type:'window'}).then(L=>{for(const c of L){if('focus' in c){c.navigate&&c.navigate(u.startsWith('#')?'./'+u:u);return c.focus()}}return self.clients.openWindow(u.startsWith('#')?'./'+u:u)}))});
