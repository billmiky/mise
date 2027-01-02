// Retires the old app's offline worker on devices that still have it installed.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => /^mise-(pages|images)-/.test(k)).map((k) => caches.delete(k)));
    await self.registration.unregister();
  })());
});
