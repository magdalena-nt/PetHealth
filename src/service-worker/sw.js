// Opens the app without a connection. Stores only the build's own files and the account-neutral /offline page, never an
// API response or a page rendered for someone. integrations/service-worker.mjs adds BUILD, with the build's id and files.

const STORAGE_PREFIX = "pet-health.";
const STORAGE_NAME = STORAGE_PREFIX + BUILD.id;
const OFFLINE_PAGE = "/offline";
const NAVIGATION_TIMEOUT_MS = 5_000;

async function storeBuild() {
  const storage = await caches.open(STORAGE_NAME);
  // Without credentials, so that the stored page belongs to nobody. Past the HTTP cache, which may hold older icons.
  await storage.addAll(
    [OFFLINE_PAGE, ...BUILD.assets].map((path) => new Request(path, { cache: "reload", credentials: "omit" })),
  );
}

async function removeOlderBuilds() {
  const names = await caches.keys();
  const older = names.filter((name) => name.startsWith(STORAGE_PREFIX) && name !== STORAGE_NAME);
  await Promise.all(older.map((name) => caches.delete(name)));
}

/** Looks only in this build's storage, so that files of different builds never mix. */
async function findStored(path) {
  const storage = await caches.open(STORAGE_NAME);
  return storage.match(path);
}

async function openPage(network) {
  const timeout = new Promise((resolve) => {
    setTimeout(resolve, NAVIGATION_TIMEOUT_MS);
  });
  const response = await Promise.race([network, timeout]).catch(() => undefined);
  // A redirect arrives here with status 0, and the browser follows it itself.
  if (response && response.status < 500) return response;
  // The browser may have evicted the storage; then the network's own answer or error is all there is.
  return (await findStored(OFFLINE_PAGE)) ?? network;
}

async function loadAsset(request, path) {
  return (await findStored(path)) ?? fetch(request);
}

// No skipWaiting(): a new version takes over, and removes the older files, only after every page using them is closed.
self.addEventListener("install", (event) => {
  event.waitUntil(storeBuild());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(removeOlderBuilds());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  // Whatever is not answered here goes to the network as if there were no service worker.
  if (request.method !== "GET" || origin !== self.location.origin || pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    const network = fetch(request);
    // Not aborted after the timeout: a late response may still carry the renewed sign-in cookies.
    event.waitUntil(network.catch(() => undefined));
    event.respondWith(openPage(network));
  } else if (BUILD.assets.includes(pathname)) {
    event.respondWith(loadAsset(request, pathname));
  }
});
