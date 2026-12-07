// Service worker CATETAMU (versi mandiri).
//
// Hanya meng-cache shell aplikasi (berkas statis: JS/CSS/gambar/
// manifest). Data TIDAK pernah di-cache: permintaan selain GET,
// permintaan ke /files/ (foto & bukti transfer), endpoint status
// sesi/pemilik (/mode-pemilik, /mode-server), dan navigasi selalu
// lewat jaringan dulu — jadi data tamu selalu terbaru dari server
// dan tidak tersimpan di cache peramban.
//
// Versi cache dinaikkan setiap kali perilaku worker ini berubah.
const VERSI_CACHE = "catetamu-v2";
const SHELL = ["/", "/manifest.webmanifest", "/ikon-daun.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSI_CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((kunci) =>
        Promise.all(
          kunci
            .filter((k) => k !== VERSI_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  // Hanya GET sesama origin; API/aksi (POST), berkas unggahan,
  // endpoint status sesi/pemilik, dan origin lain tidak disentuh
  // worker ini — jawaban /mode-pemilik yang lama (false) tidak boleh
  // disajikan lagi setelah pemilik baru saja masuk.
  if (
    req.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/files/") ||
    url.pathname === "/mode-pemilik" ||
    url.pathname === "/mode-server"
  ) {
    return;
  }
  if (req.mode === "navigate") {
    // Navigasi: jaringan dulu, cache hanya bila offline.
    event.respondWith(
      fetch(req)
        .then((res) => {
          const salinan = res.clone();
          caches.open(VERSI_CACHE).then((cache) => cache.put("/", salinan));
          return res;
        })
        .catch(() => caches.match("/")),
    );
    return;
  }
  // Berkas statis (JS/CSS/gambar/manifest): cache dulu, lalu
  // perbarui cache di latar belakang.
  event.respondWith(
    caches.match(req).then((cached) => {
      const ambil = fetch(req).then((res) => {
        if (res.ok) {
          const salinan = res.clone();
          caches.open(VERSI_CACHE).then((cache) => cache.put(req, salinan));
        }
        return res;
      });
      return cached || ambil;
    }),
  );
});
