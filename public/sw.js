const CACHE_NAME = "no-teen-shell-v1";
const CORE_FILES = ["/", "/index.html", "/no-teen.html", "/manifest.webmanifest", "/icons/no-teen-app.svg"];

async function cacheIfAvailable(cache, url) {
  try {
    const response = await fetch(url, { cache: "no-store" });
    if (response && response.ok && response.type !== "opaque") await cache.put(url, response.clone());
  } catch {}
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(CORE_FILES.map((url) => cacheIfAvailable(cache, url)));
    const shell = await cache.match("/");
    if (shell) {
      const html = await shell.clone().text();
      const assets = [...html.matchAll(/(?:src|href)=["']([^"']+\.(?:js|css)(?:\?[^"']*)?)["']/g)]
        .map((match) => new URL(match[1], self.location.origin).pathname);
      await Promise.all([...new Set(assets)].map((url) => cacheIfAvailable(cache, url)));
    }
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith("no-teen-shell-") && key !== CACHE_NAME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const cacheKey = new Request(url.origin + url.pathname, { method: "GET" });
  if (request.mode === "navigate") {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request);
        if (response && response.ok) await cache.put(cacheKey, response.clone());
        return response;
      } catch {
        return (await cache.match(cacheKey)) || (await cache.match("/")) || (await cache.match("/index.html")) || Response.error();
      }
    })());
    return;
  }

  if (/\.(?:js|mjs|css|svg|png|jpe?g|webp|ico|woff2?|ttf|otf)$/i.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(cacheKey);
      if (cached) {
        fetch(request).then((response) => {
          if (response && response.ok) cache.put(cacheKey, response.clone()).catch(() => {});
        }).catch(() => {});
        return cached;
      }
      try {
        const response = await fetch(request);
        if (response && response.ok) await cache.put(cacheKey, response.clone());
        return response;
      } catch {
        return Response.error();
      }
    })());
  }
});

self.addEventListener("push", (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch {}
  const title = payload.title || "NO TEEN — Game Invitation";
  const options = {
    body: payload.body || "A player invited you to an online game.",
    icon: payload.icon || "/icons/no-teen-app.svg",
    badge: payload.badge || "/icons/no-teen-app.svg",
    tag: payload.tag || "no-teen-game-invite",
    renotify: true,
    data: payload.data || {},
    actions: Array.isArray(payload.actions) ? payload.actions.slice(0, 2) : [
      { action: "accept", title: "Accept" },
      { action: "decline", title: "Decline" }
    ]
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const action = ["accept", "decline"].includes(event.action) ? event.action : "open";
  const isDailyReward = data.type === "daily-reward" || data.type === "daily-activity";
  const game = data.game === "little-chess" ? "little-chess" : "no-teen";
  const target = new URL(data.url || "/", self.location.origin);
  if (!isDailyReward) {
    target.searchParams.set("game", game);
    target.searchParams.set("mode", "online");
  }
  if (!isDailyReward && action !== "open" && data.inviteId) {
    target.searchParams.set("pushInvite", data.inviteId);
    target.searchParams.set("pushAction", action);
  }

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const existing = windows.find((client) => new URL(client.url).origin === self.location.origin);
    if (existing) {
      await existing.navigate(target.toString());
      await existing.focus();
      return;
    }
    await self.clients.openWindow(target.toString());
  })());
});
