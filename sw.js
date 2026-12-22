const CACHE_NAME = "controle-vida-v58";
const APP_ASSETS = [
  "./",
  "./index.html",
  "./app.css",
  "./app.js",
  "./manifest.json",
  "./shared/tokens.css",
  "./shared/v22-module.css",
  "./shared/theme.js",
  "./shared/backup.js",
  "./shared/icon.svg",
  "./shared/icon-192.png",
  "./shared/icon-512.png",
  "./modules/inicio/index.html",
  "./modules/inicio/style.css",
  "./modules/inicio/script.js",
  "./modules/trabalho/index.html",
  "./modules/trabalho/style.css",
  "./modules/trabalho/script.js",
  "./modules/financeiro/index.html",
  "./modules/financeiro/style.css",
  "./modules/financeiro/script.js",
  "./modules/financeiro/open-finance.js",
  "./modules/saude/index.html",
  "./modules/saude/style.css",
  "./modules/saude/script.js",
  "./modules/metas-notas/index.html",
  "./modules/metas-notas/style.css",
  "./modules/metas-notas/script.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true }))
  );
});
