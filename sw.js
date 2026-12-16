// Change V every time any file below changes, or devices keep the old version.
const V='checklist-1';
const FILES=['./','style.css','app.js','manifest.webmanifest','img/plate.webp','img/stone.webp','img/bm.svg','img/favicon.svg','img/icon-180.png','img/icon-192.png','fonts/Anton-Regular.woff2','fonts/Manrope-Regular.woff2','fonts/Manrope-Bold.woff2','fonts/RockSalt-Regular.woff2'];
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting())));
// Other projects share this address, so only remove this app's own old copies.
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('checklist-')&&k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  e.respondWith(caches.open(V).then(c=>c.match(e.request.mode==='navigate'?'./':e.request,{ignoreSearch:true})).then(hit=>hit||fetch(e.request)));
});
