// Opens the app without a connection. Stores only the build's own files and the account-neutral /offline page, never an
// API response or a page rendered for someone. integrations/service-worker.mjs adds BUILD, with the build's id and files.

const STORAGE_PREFIX = "pet-health.";
const STORAGE_NAME = STORAGE_PREFIX + BUILD.id;
const OFFLINE_PAGE = "/offline";
/** The only page that /offline stands in for. Elsewhere it would hide sign-in errors and confirmation links. */
const DOGS_PAGE = "/dashboard";
const NAVIGATION_TIMEOUT_MS = 5_000;

/** Without credentials, so that the stored page belongs to nobody. Past the HTTP cache, which may hold older icons. */
function toRequest(path) {
  return new Request(path, { cache: "reload", credentials: "omit" });
}

/** Fails, for the browser to try again later, unless everything the offline page needs can be stored. */
async function storeBuild() {
  const storage = await caches.open(STORAGE_NAME);
  const page = await fetch(toRequest(OFFLINE_PAGE));
  const usedAssets = (await page.clone().text()).match(/\/_astro\/[^"'\s)&?]+/g) ?? [];
  // During a deployment the server may still answer with the page of another build, whose files are not stored. A page
  // without any build files is not the app's at all.
  if (!page.ok || usedAssets.length === 0 || !usedAssets.every((path) => BUILD.assets.includes(path))) {
    throw new Error("The offline page is unavailable or belongs to another build.");
  }
  await storage.addAll(BUILD.assets.map(toRequest));
  await storage.put(OFFLINE_PAGE, page);
}

async function removeOlderBuilds() {
  const names = await caches.keys();
  // One of them may belong to a newer build that is being stored. Its own activation will clean up.
  if (self.registration.installing || self.registration.waiting) return;
  const older = names.filter((name) => name.startsWith(STORAGE_PREFIX) && name !== STORAGE_NAME);
  await Promise.all(older.map((name) => caches.delete(name)));
}

/** Looks only in this build's storage, so that files of different builds never mix. */
async function findStored(path) {
  try {
    const storage = await caches.open(STORAGE_NAME);
    return await storage.match(path);
  } catch {
    // The browser's storage is failing, but the network may still answer.
    return undefined;
  }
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
    if (pathname !== DOGS_PAGE) return;
    const network = fetch(request);
    // Not aborted after the timeout: a late response may still carry the renewed sign-in cookies.
    event.waitUntil(network.catch(() => undefined));
    event.respondWith(openPage(network));
  } else if (BUILD.assets.includes(pathname)) {
    event.respondWith(loadAsset(request, pathname));
  }
});
