// Build klien web CATETAMU untuk versi mandiri.
//
// Membundel client/src (lewat salinan .build-src) menjadi public/
// dengan Bun.build + plugin Tailwind — impor "@hatch/space-sdk/client"
// dan makro "@hatch/space-sdk/fields" terselesaikan ke paket shim
// lokal di shims/space-sdk lewat tautan node_modules. Hasilnya aplikasi
// web statis yang sama persis tampilannya dengan versi Muse.

import { copyFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import tailwindPlugin from "bun-plugin-tailwind";
import { DIR_MANDIRI, siapkanSemua } from "./setup.mjs";

siapkanSemua();

const dirPublic = join(DIR_MANDIRI, "public");
rmSync(dirPublic, { recursive: true, force: true });

const hasil = await Bun.build({
  entrypoints: [join(DIR_MANDIRI, ".build-src/client/src/main.tsx")],
  outdir: dirPublic,
  target: "browser",
  minify: true,
  naming: { entry: "main.[ext]", asset: "assets/[name]-[hash].[ext]" },
  plugins: [tailwindPlugin],
});

if (!hasil.success) {
  for (const log of hasil.logs) console.error(log);
  process.exit(1);
}

copyFileSync(join(DIR_MANDIRI, "index.html"), join(dirPublic, "index.html"));
console.log(
  `Klien mandiri ter-bundel ke public/ (${hasil.outputs.length} berkas).`,
);
