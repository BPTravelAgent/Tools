const CACHE_NAME = 'bp-tools-v85';

const ASSETS_TO_CACHE = [
  '.',
  './index.html',
  './tour_costing.html',
  './booking_confirmation.html',
  './js/booking_confirmation_assets.js?v=1.0',
  './js/booking_confirmation_sheets.js?v=1.5',
  './js/booking_confirmation_pdf_studio.js?v=1.1',
  './js/booking_confirmation_importer.js?v=1.0',
  './js/booking_confirmation_app.js?v=3.3',
  './slw_learning_engine.js?v=1.2',
  './slw_excel_generator.js?v=50',
  './js/costing/costing_state.js?v=45',
  './js/costing/costing_master_db.js?v=47',
  './js/costing/costing_ui.js?v=47',
  './js/costing/costing_itinerary_sync.js?v=50',
  './js/costing/costing_calculator.js?v=46',
  './js/costing/costing_presets.js?v=46',
  './js/costing/costing_workspace.js?v=1',
  './js/costing/costing_inq_hub.js?v=55',
  './js/costing/costing_sheets.js?v=54',
  './js/costing/costing_sheet_pull.js?v=2',
  './js/costing/costing_options.js?v=47',
  './js/costing/costing_init.js?v=46',
  './Domarco_Itinerary.html',
  './Evago_Smart_Itinerary.html',
  './archives/Itinerary_Builder_App New.html',
  './archives/html2canvas.min.js',
  './archives/jspdf.umd.min.js',
  './Dp/Image.png',
  './TravaNora/Logo.png',
  './manifest.json',
  './firebase_init.js?v=3.0',
  './team_chat.css',
  './team_chat.css?v=3.6',
  './team_chat.js',
  './team_chat.js?v=3.6',
  './auth_security.js',
  './auth_security.js?v=1.0',
  './js/cloud_vault_radar.js?v=1.1',
  './cloud_radar.html',
  './travanora_social_plan.html'
];

// Install event: cache basic assets
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS_TO_CACHE).catch((error) => {
        console.error('Caching failed:', error);
      });
    })
  );
  self.skipWaiting();
});

// Activate event: clean up old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheName !== CACHE_NAME) {
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
  self.clients.claim();
});

// Fetch event: safe network-first strategy (never returns undefined -> no net::ERR_FAILED)
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const reqUrl = new URL(event.request.url);
  if (!reqUrl.protocol.startsWith('http')) return;

  event.respondWith((async () => {
    try {
      const networkResponse = await fetch(event.request);
      if (networkResponse && networkResponse.ok && reqUrl.origin === self.location.origin) {
        const responseClone = networkResponse.clone();
        caches.open(CACHE_NAME).then((cache) => {
          cache.put(event.request, responseClone).catch(() => {});
        });
      }
      return networkResponse;
    } catch (err) {
      // Offline or transient network failure -> try exact cache, then ignoreSearch cache
      const cached = await caches.match(event.request) || await caches.match(event.request, { ignoreSearch: true });
      if (cached) return cached;
      if (event.request.mode === 'navigate') {
        const fallback = await caches.match('./index.html');
        if (fallback) return fallback;
      }
      return Response.error();
    }
  })());
});

// Notification click event: focus existing tab or open index.html
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow('./index.html');
      }
    })
  );
});
