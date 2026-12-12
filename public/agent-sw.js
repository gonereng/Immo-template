/* Service worker for the agent app (/agent).
 * - the app page: network first, cached copy when offline
 * - static assets (/_next/static, icons): cache first
 * - API calls are never cached here (the app keeps its last data in localStorage)
 */
const VERSION = 'agent-v2'
const SHELL = ['/agent', '/agent/manifest.webmanifest', '/agent/icon-192.png']

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).catch(() => {}))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('agent-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return

  if (req.mode === 'navigate' && url.pathname.startsWith('/agent')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          // only keep real app pages, not the login redirect
          if (res.ok && !res.redirected) caches.open(VERSION).then((c) => c.put('/agent', res.clone()))
          return res
        })
        .catch(() => caches.match('/agent', { ignoreVary: true }).then((r) => r || new Response('Offline', { status: 503 }))),
    )
    return
  }

  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/agent/')) {
    event.respondWith(
      caches.match(req, { ignoreVary: true }).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) caches.open(VERSION).then((c) => c.put(req, res.clone()))
            return res
          }),
      ),
    )
  }
})

// the app sends the files it already loaded, so the next start works offline too
self.addEventListener('message', (event) => {
  const data = event.data || {}
  if (data.type !== 'precache' || !Array.isArray(data.urls)) return
  const urls = data.urls.filter((u) => typeof u === 'string' && u.startsWith(self.location.origin) && !u.includes('/api/')).slice(0, 200)
  event.waitUntil(caches.open(VERSION).then((c) => Promise.all(urls.map((u) => c.add(u).catch(() => {})))))
})
