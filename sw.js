// 영업비서 — 앱 껍데기만 담아 둔다(홈 화면 앱으로 설치되게). 시트 데이터 · 구글 로그인은 담지 않는다 — 늘 새로 읽는다.
// 새 판을 올릴 때: CACHE 이름과 app.js?v= 를 index.html 과 같이 올린다. 늘 네트워크 먼저라 새 판이 바로 보이고, 끊겼을 때만 담아 둔 것을 쓴다.
var CACHE = 'sales-assistant-v78'
var SHELL = ['./', 'index.html', 'app.js?v=78', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'logo.png']
self.addEventListener('install', function (e) { e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL) })); self.skipWaiting() })
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== CACHE }).map(function (k) { return caches.delete(k) })) }).then(function () { return self.clients.claim() })) })
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin) return  // 구글 로그인 · 시트 API 는 건드리지 않는다
  // 먼저 네트워크(브라우저 캐시도 건너뛰어 새 판이 바로 보이게), 끊겼으면 담아 둔 것
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(function (r) {
    if (r && r.ok && r.type === 'basic') { var c = r.clone(); caches.open(CACHE).then(function (x) { x.put(e.request, c) }) }
    return r
  }).catch(function () { return caches.match(e.request, { ignoreSearch: e.request.mode === 'navigate' }) }))
})
