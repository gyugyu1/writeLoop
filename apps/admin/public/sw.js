// 앱 셸만 캐시하는 서비스워커. API 응답은 개인정보가 들어 있어 절대 저장하지 않는다.
const CACHE = "writeloop-admin-shell-v2";
const SHELL = ["/admin/", "/admin/manifest.webmanifest", "/admin/icon.svg", "/admin/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => {
        const obsolete = keys.filter((key) => key.startsWith("writeloop-admin-shell-") && key !== CACHE);
        return Promise.all(obsolete.map((key) => caches.delete(key)));
      })
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // 다른 오리진(운영 API 포함)과 /api 요청은 손대지 않고 브라우저에 맡긴다.
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname !== "/admin" && !url.pathname.startsWith("/admin/")) return;

  // 화면 이동: 항상 새 index.html을 먼저 받고, 오프라인일 때만 저장본을 쓴다.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            event.waitUntil(caches.open(CACHE).then((cache) => cache.put("/admin/", copy)));
          }
          return response;
        })
        .catch(() => caches.match("/admin/", { cacheName: CACHE }).then((cached) => cached || Response.error()))
    );
    return;
  }

  // 해시가 붙은 빌드 자산과 셸 파일만 저장본을 쓴다.
  if (url.pathname.startsWith("/admin/assets/") || SHELL.includes(url.pathname)) {
    event.respondWith(
      caches.match(request, { cacheName: CACHE }).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
            }
            return response;
          })
      )
    );
  }
});
