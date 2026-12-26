/* Application-wide resilience cache for the static GitHub Pages build. */
const CACHE_PREFIX = "izmail-directory-";
const STATIC_CACHE = CACHE_PREFIX + "static-v61" + "-directory-folders-2";
const RUNTIME_CACHE = CACHE_PREFIX + "runtime-v61" + "-directory-folders-2";
const OFFLINE_HOME = "./main-v2/index.html";

/* Store every user-facing document under its own folder URL. Serving the
   home document for a failed folder request breaks relative CSS and scripts
   and makes the desktop browser display a file-like, unstyled page. */
const OFFLINE_DOCUMENTS = [
  "./",
  "./main-v2/",
  "./health-care/",
  "./transport/",
  "./transport/bus-schedule/",
  "./transport/city-schedule/",
  "./transport/odessa-schedule/",
  "./services-masters/",
  "./products-food/",
  "./communal-services/",
  "./recreation/",
  "./zags/",
  "./our-groups-menu/",
  "./bessarabia-online/",
  "./ukrytia/",
  "./soglashenie/",
];

const APP_SHELL = [
  ...OFFLINE_DOCUMENTS,
  OFFLINE_HOME,
  "./main-v2/main.css?v=44",
  "./main-v2/desktop-resize.js?v=2",
  "./main-v2/main.js?v=22",
  "./welcome.js?v=2",
  "./main-v2/settings.js?v=20261008-5",
  "./main-v2/stage-lock.js?v=1",
  "./home-info.css?v=24",
  "./home-weather.css?v=6",
  "./brand-watermark.css?v=1",
  "./navigation.js?v=8",
  "./directory-search.js?v=34",
  "./directory-model.js?v=1",
  "./directory-live.js?v=2",
  "./directory-entry.css?v=1",
  "./directory-search.css?v=3",
  "./weather-source.js?v=2",
  "./weather-profile.js?v=2",
  "./home-feedback.js?v=1",
  "./search-hints.js?v=1",
  "./view-counter.js?v=7",
  "./main-v2/frank-rates.js?v=8",
  "./assets/izmail-home-summer-day.webp",
  "./assets/izmail-desktop-blue-hour.webp",
];

function cacheKey(request) {
  const url = new URL(request.url);
  if (request.mode === "navigate") url.search = "";
  else {
    const version = url.searchParams.get("v");
    url.search = version ? "?v=" + encodeURIComponent(version) : "";
  }
  return new Request(url.href, { method: "GET" });
}

async function put(cacheName, request, response) {
  if (!response || !response.ok || response.type === "opaque") return response;
  const cache = await caches.open(cacheName);
  await cache.put(cacheKey(request), response.clone());
  return response;
}

async function cached(request) {
  const key = cacheKey(request);
  const runtime = await caches.open(RUNTIME_CACHE);
  const current = await runtime.match(key);
  if (current) return current;
  const installed = await caches.open(STATIC_CACHE);
  return installed.match(key);
}

async function networkWithTimeout(request, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(request, { signal: controller.signal, cache: "no-cache" });
  } finally {
    clearTimeout(timer);
  }
}

async function networkFirst(request) {
  try {
    const response = await networkWithTimeout(request, 4500);
    if (!response.ok) throw new Error("HTTP " + response.status);
    return await put(RUNTIME_CACHE, request, response);
  } catch (_) {
    const exactDocument = await cached(request);
    if (exactDocument) return exactDocument;

    /* Keep URL and document base aligned. Never inject main-v2/index.html
       into another folder address. */
    return Response.redirect(new URL(OFFLINE_HOME, self.registration.scope).href, 302);
  }
}

/* Show each saved current-release document immediately. Catalog JSON, dated
   schedules and exchange rates retain their separate network-first rules. */
async function homeNavigation(request, event) {
  const hit = await cached(request);
  if (!hit) return networkFirst(request);
  event.waitUntil(networkWithTimeout(request, 4500)
    .then(response => put(RUNTIME_CACHE, request, response)).catch(() => null));
  return hit;
}

/* Search must receive current contacts on its first online request. Preserve
   the last successful catalog only as a fallback when the network fails. */
async function currentCatalog(request) {
  try {
    const response = await networkWithTimeout(request, 4500);
    if (!response.ok) throw new Error("HTTP " + response.status);
    return await put(RUNTIME_CACHE, request, response);
  } catch (_) {
    return (await cached(request)) || Response.error();
  }
}

// Dated schedules must not return yesterday's cache before checking the network.
async function currentSchedule(request) {
  try {
    const response = await networkWithTimeout(request, 8000);
    if (!response.ok) throw new Error("HTTP " + response.status);
    return await put(RUNTIME_CACHE, request, response);
  } catch (_) {
    return (await cached(request)) || Response.error();
  }
}

async function staleWhileRevalidate(request, event) {
  const hit = await cached(request);
  const update = fetch(request, { cache: "no-cache" })
    .then(response => put(RUNTIME_CACHE, request, response))
    .catch(() => null);
  if (event) event.waitUntil(update);
  return hit || (await update) || Response.error();
}

async function cacheFirst(request) {
  const hit = await cached(request);
  if (hit) return hit;
  const response = await fetch(request);
  return put(RUNTIME_CACHE, request, response);
}

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(STATIC_CACHE);
    await Promise.allSettled(APP_SHELL.map(async path => {
      const request = new Request(path, { cache: "reload" });
      const response = await fetch(request);
      if (response.ok) await cache.put(cacheKey(request), response);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter(name => name.startsWith(CACHE_PREFIX) && name !== STATIC_CACHE && name !== RUNTIME_CACHE)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    // Fetch the current launch router for Telegram's direct links.
    const start = url.searchParams.get("tgWebAppStartParam");
    if ((start === "administration" || start === "vets") &&
        url.pathname === new URL(self.registration.scope).pathname) {
      event.respondWith(networkFirst(request));
      return;
    }
    event.respondWith(homeNavigation(request, event));
    return;
  }

  if (url.pathname.endsWith(".json")) {
    if (url.pathname.endsWith("/data/frank-rates.json")) {
      event.respondWith(currentCatalog(request));
      return;
    }
    if (/\/transport\/(?:schedule-search|city-schedule\/data\/(?:regional-routes|kyiv|villages)|(?:bus|odessa)-schedule\/schedule-data)\.json$/.test(url.pathname)) {
      event.respondWith(currentSchedule(request));
      return;
    }

    if (/\/(?:health-care\/(?:data|pharmacies)|directory-search-extra|transport\/intercity)\.json$/.test(url.pathname)) {
      event.respondWith(currentCatalog(request));
      return;
    }
    event.respondWith(staleWhileRevalidate(request, event));
    return;
  }

  if (request.destination === "image" || /\.(?:webp|png|jpe?g|svg|gif|ico)$/i.test(url.pathname)) {
    event.respondWith(cacheFirst(request));
    return;
  }

  // Versioned code/styles are immutable within this release. Revalidating
  // every dependency on every transition competes with the visible page.
  if (/\.(?:js|css)$/i.test(url.pathname) && url.searchParams.has("v")) {
    event.respondWith(cacheFirst(request));
    return;
  }

  event.respondWith(staleWhileRevalidate(request, event));
});
