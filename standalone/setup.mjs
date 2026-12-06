// Persiapan sumber untuk CATETAMU versi mandiri.
//
// Dua hal disiapkan sebelum build / menjalankan server mandiri:
//
// 1. Salinan sumber aplikasi ke .build-src/ — server/src dan client/src
//    disalin apa adanya (tidak diubah sehuruf pun), supaya resolusi
//    modul dari dalam standalone/ menemukan dependensi standalone
//    (node_modules/@hatch/space-sdk shim, drizzle-orm, zod, dst.)
//    dan bukan dependensi lingkungan Muse di folder induk.
//
// 2. Tautan node_modules/@hatch/space-sdk -> shims/space-sdk, paket
//    pengganti lokal untuk impor "@hatch/space-sdk*" di kode aplikasi.
//
// Jalankan otomatis oleh build-client.ts dan server.ts; dapat juga
// dijalankan manual: `bun run setup` atau `node setup.mjs`.

import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const DIR_MANDIRI = dirname(fileURLToPath(import.meta.url));
export const DIR_INDUK = join(DIR_MANDIRI, "..");
export const DIR_BUILD_SRC = join(DIR_MANDIRI, ".build-src");

export function siapkanSumber() {
  const sumberServer = join(DIR_INDUK, "server", "src");
  const sumberKlien = join(DIR_INDUK, "client", "src");
  if (!existsSync(sumberServer) || !existsSync(sumberKlien)) {
    throw new Error(
      "Folder server/src dan client/src tidak ditemukan di folder induk. " +
        "Pastikan folder standalone/ berada di akar repositori CATETAMU.",
    );
  }
  rmSync(DIR_BUILD_SRC, { recursive: true, force: true });
  mkdirSync(join(DIR_BUILD_SRC, "server"), { recursive: true });
  mkdirSync(join(DIR_BUILD_SRC, "client"), { recursive: true });
  cpSync(sumberServer, join(DIR_BUILD_SRC, "server", "src"), {
    recursive: true,
  });
  cpSync(sumberKlien, join(DIR_BUILD_SRC, "client", "src"), {
    recursive: true,
  });
}

export function siapkanTautanSdk() {
  const dirHatch = join(DIR_MANDIRI, "node_modules", "@hatch");
  const tautan = join(dirHatch, "space-sdk");
  const target = join(DIR_MANDIRI, "shims", "space-sdk");
  mkdirSync(dirHatch, { recursive: true });
  try {
    const st = lstatSync(tautan);
    if (st.isSymbolicLink() || st.isDirectory()) return;
    rmSync(tautan, { recursive: true, force: true });
  } catch {
    // Belum ada — buat baru di bawah.
  }
  try {
    symlinkSync(target, tautan, "junction");
  } catch {
    // Sistem berkas tidak mengizinkan symlink: salin paketnya.
    cpSync(target, tautan, { recursive: true });
  }
}

export function siapkanSemua() {
  siapkanSumber();
  siapkanTautanSdk();
}

if (process.argv[1]?.endsWith("setup.mjs")) {
  siapkanSemua();
  console.log("Sumber .build-src dan tautan @hatch/space-sdk siap.");
}
