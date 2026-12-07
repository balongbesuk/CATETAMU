// Build klien web CATETAMU untuk versi mandiri.
//
// Membundel client/src (lewat salinan .build-src) menjadi public/
// dengan Bun.build + plugin Tailwind — impor "@hatch/space-sdk/client"
// dan makro "@hatch/space-sdk/fields" terselesaikan ke paket shim
// lokal di shims/space-sdk lewat tautan node_modules. Hasilnya aplikasi
// web statis yang sama persis tampilannya dengan versi Muse.

import {
  copyFileSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import tailwindPlugin from "bun-plugin-tailwind";
import { DIR_MANDIRI, siapkanSemua } from "./setup.mjs";
import { buatIkon } from "./pwa/buat-ikon.mjs";

siapkanSemua();

const dirPublic = join(DIR_MANDIRI, "public");
rmSync(dirPublic, { recursive: true, force: true });

// Cache-busting lewat nama berkas: entri hasil build memakai hash
// konten ([hash]), sehingga setiap perubahan kode menghasilkan nama
// berkas baru. index.html di bawah ditulis ulang dengan nama-nama itu
// dan disajikan dengan no-cache — peramban tidak pernah lagi memakai
// bundle lama setelah deploy (tidak perlu tambalan ?v=... manual di
// server, yang akan tertimpa build berikutnya).
const hasil = await Bun.build({
  entrypoints: [join(DIR_MANDIRI, ".build-src/client/src/main.tsx")],
  outdir: dirPublic,
  target: "browser",
  minify: true,
  naming: { entry: "[name]-[hash].[ext]", asset: "assets/[name]-[hash].[ext]" },
  plugins: [tailwindPlugin],
});

if (!hasil.success) {
  for (const log of hasil.logs) console.error(log);
  process.exit(1);
}

const berkas = readdirSync(dirPublic);
const jsUtama = berkas.find((b) => /^main-[0-9a-z]+\.js$/.test(b));
const cssUtama = berkas.find((b) => /^main-[0-9a-z]+\.css$/.test(b));
if (!jsUtama || !cssUtama) {
  console.error(
    `Berkas hasil build berversi tidak ditemukan di public/: ${berkas.join(", ")}`,
  );
  process.exit(1);
}
const indexHtml = readFileSync(join(DIR_MANDIRI, "index.html"), "utf8")
  .replace("./main.css", `./${cssUtama}`)
  .replace("./main.js", `./${jsUtama}`);
writeFileSync(join(dirPublic, "index.html"), indexHtml);

// Berkas PWA (manifest, service worker, ikon) disalin apa adanya ke
// public/ supaya disajikan server mandiri bersama bundle. Service
// worker sengaja tidak di-hash: peramban memeriksanya di /sw.js.
// Ikon PNG dibuat ulang saat build (buat-ikon.mjs) karena berkas
// biner tidak bisa di-push lewat konektor GitHub (hanya teks UTF-8).
buatIkon(dirPublic);
for (const berkasPwa of [
  "manifest.webmanifest",
  "sw.js",
  "ikon-daun.svg",
]) {
  copyFileSync(
    join(DIR_MANDIRI, "pwa", berkasPwa),
    join(dirPublic, berkasPwa),
  );
}
console.log(
  `Klien mandiri ter-bundel ke public/ (${hasil.outputs.length} berkas): ${jsUtama}, ${cssUtama}.`,
);
