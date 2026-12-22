
const CACHE_NAME = "caladium-app-v1";

const APP_FILES = [
  "./",
  "./index.html",
  "./styles.css?v=19",
  "./app.js?v=18",
  "./zoom.js?v=1",
  "./manifest.json",
  "./assets/logo-caladium.png",
  "./assets/referencia.png"
];

// Instalar y guardar los archivos principales.
self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_FILES))
      .then(() => self.skipWaiting())
  );
});

// Activar la nueva versión y eliminar cachés anteriores.
self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key !== CACHE_NAME)
          .map(key => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

// Navegación: intentar obtener la versión actual de internet.
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== "GET") return;
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(response => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => {
            cache.put("./index.html", copy);
          });
          return response;
        })
        .catch(async () => {
          return await caches.match("./index.html")
            || await caches.match("./");
        })
    );
    return;
  }

  // Para los archivos de la aplicación:
  // primero intenta internet y, si no hay conexión, usa la copia guardada.
  event.respondWith(
    fetch(request)
      .then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => {
            cache.put(request, copy);
          });
        }
        return response;
      })
      .catch(async () => {
        return await caches.match(request);
      })
  );
});
