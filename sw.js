// Keeps the app working with no signal. Only the app's own files are cached, never receipts. Only this app's caches are touched (BP Money shares the site).
const VERSION = 'pex-v10';
const CORE = ['./', './index.html', './manifest.json', './lib/jspdf.umd.min.js', './lib/opencv.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/logo.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.indexOf('pex-') === 0 && k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('index.html')) {
    // newest page when online, saved copy when offline
    e.respondWith(fetch(req).then(r => { const c = r.clone(); caches.open(VERSION).then(x => x.put('./index.html', c)); return r; })
      .catch(() => caches.match('./index.html')));
    return;
  }
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
    if (r.ok) { const c = r.clone(); caches.open(VERSION).then(x => x.put(req, c)); }
    return r;
  })));
});

// Phone alerts. The sheet sends an empty "check now" signal; we ask the sheet what is waiting and show it.
self.addEventListener('push', e => {
  e.waitUntil((async () => {
    let title = 'Bills to approve', body = 'Open Expenses to check them.', n = -1;
    try {
      const hit = await (await caches.open('pexcfg')).match('cfg');
      const cfg = hit && await hit.json();
      if (cfg && cfg.url && cfg.key) {
        const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 8000);
        const r = await fetch(cfg.url, { method: 'POST', body: JSON.stringify({ action: 'pending', key: cfg.key }), redirect: 'follow', signal: ctl.signal });
        clearTimeout(tm);
        const j = await r.json();
        if (j && typeof j.n === 'number') {
          n = j.n;
          if (n) { title = n + (n > 1 ? ' bills' : ' bill') + ' to approve'; body = j.text || body; }
          else { title = 'Expenses'; body = 'All bills are approved.'; }
        }
      }
    } catch (err) { /* no answer in time: the plain alert still shows */ }
    try { if (self.navigator.setAppBadge && n >= 0) { if (n) await self.navigator.setAppBadge(n); else await self.navigator.clearAppBadge(); } } catch (err) {}
    await self.registration.showNotification(title, { body, icon: 'icons/icon-192.png', tag: 'pex-approve', data: { go: 'approve' } });
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const w = list.find(c => c.url.indexOf(self.registration.scope) === 0);
    if (w) { w.postMessage({ go: 'approve' }); return w.focus(); }
    return self.clients.openWindow(self.registration.scope + '?go=approve');
  }));
});
