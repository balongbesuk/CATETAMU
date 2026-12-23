// Build server CATETAMU versi mandiri menjadi satu berkas JS
// (dist/server.mjs) yang dapat dijalankan Node.js 22+ maupun Bun,
// untuk dipakai PM2 / Supervisor di VPS.
//
// Paket dengan bagian native atau yang berat (libsql, drizzle, zod,
// exceljs, pdf-lib) dibiarkan eksternal — dibaca dari node_modules
// folder standalone saat proses berjalan.

import { join } from "node:path";
import { DIR_MANDIRI, siapkanSemua } from "./setup.mjs";

siapkanSemua();

const hasil = await Bun.build({
  entrypoints: [join(DIR_MANDIRI, "server.ts")],
  outdir: join(DIR_MANDIRI, "dist"),
  target: "node",
  format: "esm",
  minify: false,
  naming: { entry: "server.mjs" },
  define: { __CATETAMU_TERBUNDEL__: "true" },
  external: [
    "@libsql/client",
    "@libsql/*",
    "libsql",
    "drizzle-orm",
    "drizzle-orm/*",
    "zod",
    "exceljs",
    "pdf-lib",
    "nodemailer",
    "@pdf-lib/*",
  ],
});

if (!hasil.success) {
  for (const log of hasil.logs) console.error(log);
  process.exit(1);
}
console.log("Server mandiri ter-bundel ke dist/server.mjs.");
