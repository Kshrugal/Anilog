// Installed only on request. Online navigation always uses the current deployment.
const shell='anilog-shell-v1';
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  const request=event.request;
  const url=new URL(request.url);
  if (request.method!=='GET' || url.origin!==self.location.origin) return;
  // Only known share links may fall back to the same static shell. Never cache their URLs.
  if (url.search) {
    const keys = url.pathname === '/search' ? ['title'] : url.pathname === '/social' ? ['activity','reply'] : [];
    if (request.mode !== 'navigate' || !keys.length || [...url.searchParams.keys()].some(key=>!keys.includes(key))) return;
  }
  if (request.mode==='navigate' && /^\/(?:search|discover|schedule|social|stats|profile)?\/?$/.test(url.pathname)) {
    event.respondWith(fetch(request).catch(async()=>await caches.match('/offline-shell',{cacheName:shell}) || Response.error()));
  } else if (/^\/assets\/[\w-]+\.(js|css)$/.test(url.pathname)) {
    event.respondWith(caches.match(request,{cacheName:shell}).catch(()=>null).then(hit=>hit || fetch(request)));
  }
});
