// 아기별 마을: 홈 화면 앱용 서비스 워커. 항상 최신 파일을 쓰고, 오프라인일 때만 저장본을 보여줘요.
const CACHE = 'bv-v1';
self.addEventListener('install', e => { self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith(fetch(r).then(res => { if (res.ok && /\.(html|js|css|png|webmanifest)$|\/$/.test(new URL(r.url).pathname)) { const c = res.clone(); caches.open(CACHE).then(cc => cc.put(r, c)); } return res; }).catch(() => caches.match(r)));
});
