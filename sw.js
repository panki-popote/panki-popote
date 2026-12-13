const CACHE = "panki-v36";
const FICHIERS = ["./", "index.html", "config.js", "style.css", "app.js", "data.js", "recettes_carnet.js", "nutrition.js", "qrcode.js", "prix_openprices.js", "manifest.json", "icon.svg", "mascottes.js", "icon-192.png", "icon-512.png", "apple-touch-icon.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHIERS))));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== CACHE).map(n => caches.delete(n))))));
self.addEventListener("fetch", e => e.respondWith(fetch(e.request).catch(() => caches.match(e.request))));
