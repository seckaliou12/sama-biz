const CACHE = 'sama-biz-v104';
/* v81: HEIC decoder is lazy-loaded only when a HEIC photo is picked;
   it is cached after that first use in its own cache so app version
   bumps do not force a re-download on low-end phones. It is never
   precached. */
const HEIC_CACHE = 'sama-biz-heic-v1';
const ASSETS = ['/', '/index.html', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/gambia/', '/senegal/', '/pricing/', '/faq/', '/about/', '/contact/', '/privacy/', '/terms/', '/delete-account/', '/d/'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== HEIC_CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  /* v68 ROOT-CAUSE FIX: never intercept cross-origin requests.
     Before, every non-page GET was cache-first, including Supabase
     REST polls (conversations/messages/orders). The cache key is the
     URL only, ignoring Authorization, so the first inbox/thread
     response was served forever: incoming messages never appeared
     until a version bump, and a cached response could cross
     accounts on a shared phone. API traffic goes straight to
     network now; only our own static assets are cached. */
  if (url.origin !== self.location.origin) return;
  /* v79: never cache the multi-MB how-to video text files; caching
     them (v76) pressured origin storage on low-end phones. */
  if (url.pathname.startsWith('/video/')) return;
  if (url.pathname.startsWith('/js/')) {
    e.respondWith(
      caches.open(HEIC_CACHE).then((c) => c.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
        if (res.ok) c.put(e.request, res.clone()).catch(() => {});
        return res;
      })))
    );
    return;
  }
  /* v37: network-first for pages so returning phones get the new
     version on the next open instead of stale cache-first HTML
     (a cause of 'no animation yet'). Cache is offline fallback. */
  const isPage = e.request.mode === 'navigate' || url.pathname === '/' ||
    url.pathname.endsWith('.html') || url.pathname.endsWith('/');
  if (isPage) {
    e.respondWith(
      fetch(e.request).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
        return res;
      }).catch(() => caches.match(e.request).then((hit) => hit || caches.match('/index.html')))
    );
    return;
  }
  e.respondWith(
    caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
      return res;
    }).catch(() => caches.match('/index.html')))
  );
});

/* v63 push notifications: generic text only, tap opens the right screen. */
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = {}; }
  const title = d.title || 'Sama Biz';
  const opts = {
    body: d.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: 'sama-biz-' + (d.kind || 'alert'),
    data: { url: d.url || '/' },
  };
  e.waitUntil(self.registration.showNotification(title, opts));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ('focus' in c) {
          if ('navigate' in c) c.navigate(target).catch(() => {});
          return c.focus();
        }
      }
      return self.clients.openWindow(target);
    })
  );
});
