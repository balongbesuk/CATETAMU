// Shim makro untuk @hatch/space-sdk/fields pada CATETAMU versi mandiri.
//
// Di lingkungan Muse, makro actionFields membaca skema request setiap
// aksi dari server/src/actions.ts saat build dan menghasilkan atribut
// input HTML (maxLength, min, max, step, required, type) agar batas di
// halaman dan di server tidak pernah berbeda. Makro ini melakukan hal
// yang sama untuk build mandiri: saat bundling klien, ia memuat modul
// aksi dari salinan sumber (.build-src), mengubah setiap skema request
// zod menjadi JSON Schema, lalu menyusun pohon atribut per bidang.
//
// Bila modul aksi tidak dapat dimuat (mis. struktur folder berubah),
// makro beralih ke pemindaian jalur FIELDS.* di sumber klien dan
// menghasilkan pohon kosong — formulir tetap berfungsi penuh karena
// validasi sesungguhnya selalu dilakukan server.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

type Pohon = Record<string, unknown>;

function kandidatPathActions(): string[] {
  const daftar: string[] = [];
  const cwd = process.cwd();
  daftar.push(join(cwd, ".build-src/server/src/actions.ts"));
  daftar.push(join(cwd, "standalone/.build-src/server/src/actions.ts"));
  daftar.push(join(cwd, "server/src/actions.ts"));
  try {
    const dir = import.meta.dir;
    daftar.push(join(dir, "../../.build-src/server/src/actions.ts"));
    daftar.push(join(dir, "../../../.build-src/server/src/actions.ts"));
    daftar.push(join(dir, "../../../server/src/actions.ts"));
  } catch {
    // import.meta.dir tidak tersedia — kandidat cwd sudah cukup.
  }
  return daftar;
}

function kandidatDirKlien(): string[] {
  const cwd = process.cwd();
  const daftar = [
    join(cwd, ".build-src/client/src"),
    join(cwd, "standalone/.build-src/client/src"),
    join(cwd, "client/src"),
  ];
  try {
    const dir = import.meta.dir;
    daftar.push(join(dir, "../../.build-src/client/src"));
    daftar.push(join(dir, "../../../.build-src/client/src"));
    daftar.push(join(dir, "../../../client/src"));
  } catch {
    // Abaikan.
  }
  return daftar;
}

/** Atribut input dari satu simpul JSON Schema skalar. */
function atributSkalar(js: Record<string, unknown>, wajib: boolean): Pohon {
  const props: Pohon = {};
  if (wajib) props.required = true;
  const tipe = js.type;
  if (tipe === "string") {
    props.type = "text";
    if (typeof js.maxLength === "number") props.maxLength = js.maxLength;
  } else if (tipe === "integer") {
    props.type = "number";
    props.step = 1;
    if (typeof js.minimum === "number") props.min = js.minimum;
    if (typeof js.maximum === "number") props.max = js.maximum;
  } else if (tipe === "number") {
    props.type = "number";
    props.step = "any";
    if (typeof js.minimum === "number") props.min = js.minimum;
    if (typeof js.maximum === "number") props.max = js.maximum;
  } else if (tipe === "boolean") {
    props.type = "checkbox";
  }
  return props;
}

function bangunNode(
  js: unknown,
  wajib: boolean,
  akar: Record<string, unknown>,
  kedalaman: number,
): Pohon {
  if (kedalaman > 12 || js === null || typeof js !== "object") return {};
  const node = js as Record<string, unknown>;

  if (typeof node.$ref === "string") {
    const cocok = node.$ref.match(/^#\/\$defs\/(.+)$/);
    const defs = akar.$defs as Record<string, unknown> | undefined;
    if (cocok && defs && cocok[1] && defs[cocok[1]]) {
      return bangunNode(defs[cocok[1]], wajib, akar, kedalaman + 1);
    }
    return {};
  }
  const gabungan =
    (Array.isArray(node.anyOf) ? node.anyOf : null) ??
    (Array.isArray(node.oneOf) ? node.oneOf : null);
  if (gabungan) {
    const cabang = gabungan.find(
      (c) =>
        c !== null &&
        typeof c === "object" &&
        (c as Record<string, unknown>).type !== "null",
    );
    return bangunNode(cabang ?? gabungan[0], wajib, akar, kedalaman + 1);
  }
  if (Array.isArray(node.allOf) && node.allOf.length > 0) {
    return bangunNode(node.allOf[0], wajib, akar, kedalaman + 1);
  }
  if (node.type === "object" && node.properties) {
    const props = node.properties as Record<string, unknown>;
    const required = new Set(
      Array.isArray(node.required) ? (node.required as string[]) : [],
    );
    const hasil: Pohon = {};
    for (const [kunci, sub] of Object.entries(props)) {
      hasil[kunci] = bangunNode(sub, required.has(kunci), akar, kedalaman + 1);
    }
    return hasil;
  }
  if (node.type === "array" && node.items) {
    return bangunNode(node.items, wajib, akar, kedalaman + 1);
  }
  return atributSkalar(node, wajib);
}

function pohonDariSkema(request: unknown): Pohon {
  try {
    const js = z.toJSONSchema(request as z.ZodType) as Record<string, unknown>;
    return bangunNode(js, false, js, 0);
  } catch {
    return {};
  }
}

/** Cadangan: susun pohon kosong dari jalur FIELDS.* yang dipakai klien. */
function pohonDariPemindaianSumber(): Pohon {
  const akarPohon: Pohon = {};
  for (const dir of kandidatDirKlien()) {
    if (!existsSync(dir)) continue;
    for (const nama of readdirSync(dir)) {
      if (!/\.(tsx|ts)$/.test(nama)) continue;
      let isi = "";
      try {
        isi = readFileSync(join(dir, nama), "utf8");
      } catch {
        continue;
      }
      for (const cocok of isi.matchAll(/FIELDS\.([A-Za-z0-9_.]+)/g)) {
        const jalur = (cocok[1] ?? "").split(".").filter(Boolean);
        let node = akarPohon;
        for (const seg of jalur) {
          if (typeof node[seg] !== "object" || node[seg] === null) {
            node[seg] = {};
          }
          node = node[seg] as Pohon;
        }
      }
    }
    if (Object.keys(akarPohon).length > 0) break;
  }
  return akarPohon;
}

export async function actionFields(): Promise<Pohon> {
  for (const kandidat of kandidatPathActions()) {
    if (!existsSync(kandidat)) continue;
    try {
      const mod = (await import(kandidat)) as {
        Actions?: Record<string, { request?: unknown }>;
      };
      if (mod.Actions) {
        const hasil: Pohon = {};
        for (const [nama, aksi] of Object.entries(mod.Actions)) {
          hasil[nama] = aksi.request ? pohonDariSkema(aksi.request) : {};
        }
        if (Object.keys(hasil).length > 0) return hasil;
      }
    } catch {
      // Lanjut ke kandidat / cadangan berikutnya.
    }
  }
  return pohonDariPemindaianSumber();
}
