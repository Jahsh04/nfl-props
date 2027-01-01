// Always try the network first, so new stats show up; use the saved copy when offline.
const C = "nfl-props-9", SHELL = ["./", "style.css", "bets.css", "banner.jpg", "app.js", "best.js", "bets.js", "data/app.json", "data/lines.json"];
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(SHELL))); });
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  if (new URL(e.request.url).pathname.includes("/logos/")) {   // logos rarely change: show the saved copy at once, refresh it quietly
    e.respondWith(caches.open(C).then(async c => {
      const old = await c.match(e.request), get = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
      if (old) { get.catch(() => {}); return old; }
      return get;
    }));
    return;
  }
  // no-cache asks the server every time; otherwise GitHub's 10-minute cache can mix old and new files
  e.respondWith(fetch(e.request.url, {cache: "no-cache"}).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(C).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(async () => (await caches.match(e.request, {ignoreSearch: true})) || Response.error()));
});
