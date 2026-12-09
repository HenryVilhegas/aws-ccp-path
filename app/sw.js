// ===== Service Worker: modo offline do AWS Cloud Practitioner Path =====
// Estratégia "rede primeiro, cache como reserva": com internet você sempre recebe
// a versão mais nova (questões revisadas); sem internet, o app abre do cache.
const CACHE_NAME = "awsccp-v10";
const MODULES = ["plano", "base", "d1", "d2", "d3", "d4", "svc", "pil", "lab"];
const CORE_FILES = [
  "./", "./index.html", "./style.css", "./terminal.css",
  "./app.js", "./chat.js", "./terminal.js", "./pbq.js", "./overall.js",
  "./manifest.webmanifest", "./icon-192.png", "./icon-512.png",
];
const DATA_FILES = MODULES.flatMap((id) => [
  `./data/${id}.json`, `./data/${id}-study.json`, `./data/${id}-deep.json`,
  `./data/${id}-terminal.json`, `./data/${id}-pbq.json`,
]);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      // Um arquivo opcional ausente (404) não impede o resto do cache.
      Promise.all(CORE_FILES.concat(DATA_FILES).map((u) => cache.add(u).catch(() => {})))
    )
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET" || !event.request.url.startsWith(self.location.origin)) return;
  event.respondWith(
    fetch(event.request, { cache: "no-cache" })
      .then((resp) => {
        if (resp && resp.ok) {
          const copy = resp.clone();
          caches.open(CACHE_NAME).then((c) => c.put(event.request, copy));
        }
        return resp;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true }).then((c) => c || new Response("offline", { status: 503 })))
  );
});
