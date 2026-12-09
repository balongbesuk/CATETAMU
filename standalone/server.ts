// Server HTTP mandiri CATETAMU — pengganti worker Muse.
//
// Satu proses Node/Bun ini melayani semuanya:
//   POST /actions        -> seluruh aksi aplikasi (protokol yang sama
//                           seperti klien Muse: {action, args} ->
//                           {data} / {error})
//   GET  /files/<key>    -> foto scan, bukti transfer, foto sampul
//                           dari penyimpanan berkas lokal (digembangi:
//                           sampul undangan publik, sisanya butuh sesi
//                           pemilik data atau cookie pemilik)
//   POST /pemilik        -> membuka mode pemilik di peramban ini
//                           (kunci di JSON body, cookie 30 hari) —
//                           kunci TIDAK PERNAH lewat URL lagi
//   GET  /api/ringkasan-dashboard -> agregat read-only untuk dashboard
//                           yang memperbarui sendiri (kunci pemilik
//                           lewat header x-kunci-pemilik, CORS khusus
//                           path ini) — tanpa data tamu perorangan
//   GET  /healthz        -> pemeriksaan kesehatan proses
//   GET  /*              -> aplikasi web (hasil build klien di public/)
//
// Database: SQLite lokal (data/catetamu.db) lewat @libsql/client +
// drizzle, skema & logika bisnis PERSIS dari server/src — tidak ada
// logika yang ditulis ulang di sini.
//
// Keamanan mode publik (CATETAMU_KUNCI_PEMILIK terisi):
// - Aksi fasilitas pemilik (panel pemilik, pengaturan paket, API key,
//   verifikasi pembayaran, pengumuman, template undangan) hanya boleh
//   dipanggil dari peramban yang sudah membuka mode pemilik, dan tiap
//   handler-nya juga memeriksa penanda pemilik (wajibPemilik).
// - Aksi lain di luar daftar publik hanya boleh dipanggil dengan sesi
//   login yang sah atau mode pemilik — tanpa itu, mode "pemilik
//   perangkat" khas pemakaian lokal Muse TIDAK berlaku, agar data
//   keluarga bawaan tidak terbuka ke internet.
// - Aksi publik: daftar/masuk akun, halaman undangan tamu + RSVP,
//   daftar template, pengumuman, dan pengaturan umum untuk halaman
//   depan (harga paket).
// Bila CATETAMU_KUNCI_PEMILIK kosong/placeholder dan NODE_ENV=production,
// server MENOLAK start. Mode lokal (semua aksi terbuka seperti di
// perangkat sendiri) hanya bila dijalankan eksplisit dengan
// CATETAMU_MODE_LOKAL=1 di mesin sendiri — JANGAN dipakai di internet.

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createHash, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { jalankanMigrasi } from "./migrate";
import { buatCtx } from "./runtime";

// ---------- Konfigurasi ----------

const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? "127.0.0.1";
// Placeholder contoh dari repo BUKAN kunci — diperlakukan sebagai kosong.
const KUNCI_PEMILIK =
  (process.env.CATETAMU_KUNCI_PEMILIK ?? "") ===
  "GANTI-DENGAN-KUNCI-RAHASIA-PEMILIK"
    ? ""
    : (process.env.CATETAMU_KUNCI_PEMILIK ?? "");
const MODE_LOKAL = process.env.CATETAMU_MODE_LOKAL === "1";
// NODE_ENV dibaca lewat kunci dinamis: bundler Bun mengganti
// process.env.NODE_ENV dengan nilai saat build dan menghapus cabang
// yang jadi mati — guard ini akan hilang dari dist/server.mjs bila
// dibaca langsung. Dengan kunci dinamis, nilai runtime tetap dipakai.
const LINGKUNGAN = process.env[`NODE_${"ENV"}`] ?? "";
// Fail-open dilarang: di production tanpa kunci pemilik, server tidak
// boleh start dan membuka semua aksi ke internet.
if (LINGKUNGAN === "production" && !KUNCI_PEMILIK && !MODE_LOKAL) {
  console.error(
    "[catetamu] CATETAMU_KUNCI_PEMILIK kosong di production — server tidak dijalankan. Isi kunci pemilik, atau jalankan eksplisit dengan CATETAMU_MODE_LOKAL=1 di mesin sendiri.",
  );
  process.exit(1);
}
const BATAS_BODY = 30 * 1024 * 1024; // foto base64 sampai ±20 jt karakter

// ---------- Persiapan sumber, database, migrasi ----------
//
// Dari sumber (bun server.ts): salinan sumber .build-src disiapkan
// dulu oleh setup.mjs. Dari bundle (node dist/server.mjs): kode aksi
// sudah menyatu di dalam bundle, jadi yang dibutuhkan hanya lokasi
// folder standalone — dari CATETAMU_DIR, atau folder kerja proses
// (PM2/Supervisor menjalankan proses dari folder standalone).

declare const __CATETAMU_TERBUNDEL__: boolean | undefined;
const TERBUNDEL =
  typeof __CATETAMU_TERBUNDEL__ !== "undefined" && __CATETAMU_TERBUNDEL__;

let DIR_MANDIRI: string;
if (TERBUNDEL) {
  DIR_MANDIRI = process.env.CATETAMU_DIR ?? process.cwd();
} else {
  const setup = await import("./setup.mjs");
  setup.siapkanSemua();
  DIR_MANDIRI = process.env.CATETAMU_DIR ?? setup.DIR_MANDIRI;
}
const DIR_INDUK = join(DIR_MANDIRI, "..");
const DIR_DATA = process.env.CATETAMU_DATA_DIR ?? join(DIR_MANDIRI, "data");
const DIR_FILES = join(DIR_DATA, "files");
const DIR_PUBLIC =
  process.env.CATETAMU_PUBLIC_DIR ?? join(DIR_MANDIRI, "public");
mkdirSync(DIR_FILES, { recursive: true });

const { Actions, cariSesi, bukaKunciTersimpan } = (await import(
  "./.build-src/server/src/actions.ts"
)) as {
  Actions: Record<
    string,
    {
      request: z.ZodType;
      response: z.ZodType;
      handler: (ctx: never, args: never) => Promise<unknown>;
    }
  >;
  cariSesi: (
    db: never,
    token: string,
  ) => Promise<{ penggunaId: number; berakhirPada: Date } | null>;
  bukaKunciTersimpan: (db: never, nilai: string) => Promise<string | null>;
};
const schema = await import("./.build-src/server/src/schema.ts");

const clientDb = createClient({ url: `file:${join(DIR_DATA, "catetamu.db")}` });
const migrasiBaru = await jalankanMigrasi(clientDb, join(DIR_INDUK, "drizzle"));
const db = drizzle(clientDb, { schema });

async function ambilKunciOcr(): Promise<{
  kunci: Map<string, string>;
  nonaktif: Set<string>;
}> {
  const baris = await db.select().from(schema.kredensialOcr);
  const hasil = new Map<string, string>();
  for (const b of baris) {
    // Nilai lama polos dibaca apa adanya; nilai "enc:v1:..." didekripsi.
    // Yang tidak bisa dibuka dilewati (pemilik dapat menyimpan ulang).
    const jelas = await bukaKunciTersimpan(db as never, b.kunci).catch(
      () => null,
    );
    if (jelas === null) {
      console.error(
        `[catetamu] Kunci OCR ${b.penyedia} tersimpan terenkripsi tetapi tidak bisa dibuka — simpan ulang di Panel Pemilik.`,
      );
      continue;
    }
    hasil.set(b.penyedia, jelas);
  }
  // Penyedia nonaktif tetap ada di map, tapi buatInference mengabaikannya
  // (termasuk kunci dari variabel lingkungan) — lihat runtime.ts.
  const nonaktif = new Set<string>();
  const mentah = await db
    .select()
    .from(schema.pengaturan)
    .where(eq(schema.pengaturan.kunci, "penyedia_ocr_nonaktif_json"));
  try {
    const parsed: unknown = JSON.parse(mentah[0]?.nilai ?? "[]");
    if (Array.isArray(parsed)) {
      for (const p of parsed) {
        if (p === "datalab" || p === "gemini" || p === "google_vision") {
          nonaktif.add(p);
        }
      }
    }
  } catch {
    // Nilai rusak: anggap tidak ada yang nonaktif.
  }
  return { kunci: hasil, nonaktif };
}

const ctx = buatCtx({ db, dirFiles: DIR_FILES, ambilKunciOcr });

// ---------- Gerbang keamanan ----------

const AKSI_PUBLIK = new Set([
  "registerAccount",
  "loginAccount",
  "logoutAccount",
  "getMyAccount",
  "getSettings",
  "getAnnouncements",
  "listInvitationTemplates",
  "getPublicInvitation",
  "submitRsvp",
]);

const AKSI_PEMILIK = new Set([
  "updatePlanSettings",
  "saveApiKey",
  "deleteApiKey",
  "setPenyediaOcrAktif",
  "approvePurchaseRequest",
  "rejectPurchaseRequest",
  "grantPlan",
  "getOwnerDashboard",
  "listFamilies",
  "setFamilyStatus",
  "resetFamilyAccess",
  "hapusKeluarga",
  "cancelSubscription",
  "listActiveSubscriptions",
  "listFamilyEvents",
  "getOwnerReport",
  "listAllTickets",
  "setTicketStatus",
  "requestDataConsent",
  "viewTicketFamilyData",
  "listAnnouncements",
  "createAnnouncement",
  "deleteAnnouncement",
  "updateInvitationSettings",
]);

const NAMA_COOKIE_PEMILIK = "catetamu_pemilik";

function hashPemilik(nilai: string): string {
  return createHash("sha256").update(`catetamu-pemilik:${nilai}`).digest("hex");
}

function bandingAman(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

function cookieDari(req: IncomingMessage, nama: string): string | null {
  const mentah = req.headers.cookie;
  if (!mentah) return null;
  for (const pasang of mentah.split(";")) {
    const [k, ...sisa] = pasang.trim().split("=");
    if (k === nama) return decodeURIComponent(sisa.join("="));
  }
  return null;
}

function adalahPemilik(req: IncomingMessage): boolean {
  if (!KUNCI_PEMILIK) return false;
  const nilai = cookieDari(req, NAMA_COOKIE_PEMILIK);
  return nilai !== null && bandingAman(nilai, hashPemilik(KUNCI_PEMILIK));
}

async function sesiValid(token: unknown): Promise<boolean> {
  if (typeof token !== "string" || token.length === 0) return false;
  try {
    // cariSesi: cocokkan hash dulu, lalu token polos lama (sekalian
    // di-upgrade ke hash) — nilai hash dari DB tidak bisa dipakai login.
    const sesi = await cariSesi(db as never, token);
    return sesi !== null && sesi.berakhirPada.getTime() > Date.now();
  } catch {
    return false;
  }
}

// Keluarga-keluarga yang boleh diakses satu token sesi: keluarganya
// sendiri + keluarga yang mengundangnya sebagai anggota aktif.
async function keluargaDariToken(token: unknown): Promise<Set<number>> {
  const hasil = new Set<number>();
  if (typeof token !== "string" || token.length === 0) return hasil;
  try {
    const sesi = await cariSesi(db as never, token);
    if (!sesi || sesi.berakhirPada.getTime() <= Date.now()) return hasil;
    const pengguna = await db
      .select()
      .from(schema.pengguna)
      .where(eq(schema.pengguna.id, sesi.penggunaId));
    if (!pengguna[0]) return hasil;
    hasil.add(pengguna[0].keluargaId);
    const anggota = await db
      .select()
      .from(schema.anggotaAcara)
      .where(eq(schema.anggotaAcara.penggunaId, sesi.penggunaId));
    for (const a of anggota) if (a.status === "aktif") hasil.add(a.keluargaId);
  } catch {
    // Gagal baca sesi = tidak ada akses.
  }
  return hasil;
}

// ---------- Rate limit ----------

// Hitung-per-IP+aksi, in-memory. IP diambil dari header Cloudflare /
// X-Forwarded-For dulu — di balik tunnel, remoteAddress selalu localhost.
function ipDari(req: IncomingMessage): string {
  const cf = req.headers["cf-connecting-ip"];
  if (typeof cf === "string" && cf.length > 0) return cf;
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.length > 0)
    return xff.split(",")[0]?.trim() ?? "";
  return req.socket.remoteAddress ?? "tak-dikenal";
}

const BATAS_LAJU: Record<string, { maks: number; jendelaMs: number }> = {
  loginAccount: { maks: 10, jendelaMs: 5 * 60_000 },
  registerAccount: { maks: 10, jendelaMs: 60 * 60_000 },
  scanPhoto: { maks: 30, jendelaMs: 60 * 60_000 },
  reextractDraft: { maks: 30, jendelaMs: 60 * 60_000 },
  submitRsvp: { maks: 30, jendelaMs: 60 * 60_000 },
  getPublicInvitation: { maks: 60, jendelaMs: 60 * 60_000 },
  pemilik: { maks: 5, jendelaMs: 60_000 },
  "ringkasan-dashboard": { maks: 60, jendelaMs: 60 * 60_000 },
};
const hitunganLaju = new Map<string, number[]>();

function kenaBatasLaju(kunci: string, aksi: string): boolean {
  const batas = BATAS_LAJU[aksi];
  if (!batas) return false;
  const sekarang = Date.now();
  const kunciPenuh = `${kunci}:${aksi}`;
  const lama = (hitunganLaju.get(kunciPenuh) ?? []).filter(
    (t) => sekarang - t < batas.jendelaMs,
  );
  if (lama.length >= batas.maks) {
    hitunganLaju.set(kunciPenuh, lama);
    return true;
  }
  lama.push(sekarang);
  if (hitunganLaju.size > 10_000) {
    // Jangan clear() seluruh map — itu me-reset SEMUA batas laju
    // serentak tepat saat dibutuhkan. Buang hanya entri yang
    // jendelanya sudah kedaluwarsa; entri yang masih berlaku
    // dipertahankan, dan map boleh tumbuh sedikit di atas batas.
    for (const [k, v] of hitunganLaju) {
      const aksiK = k.slice(k.lastIndexOf(":") + 1);
      const batasK = BATAS_LAJU[aksiK];
      if (
        batasK &&
        v.every((t) => sekarang - t >= batasK.jendelaMs)
      ) {
        hitunganLaju.delete(k);
      }
    }
  }
  hitunganLaju.set(kunciPenuh, lama);
  return false;
}

// ---------- Utilitas HTTP ----------

// Header keamanan untuk SEMUA respons server ini. CSP-nya dibuat
// untuk SPA ini: skrip/gaya/font hanya same-origin (bundle hasil
// build), gambar boleh data:/blob: (pratinjau foto), koneksi hanya
// same-origin (/actions). style-src mengizinkan 'unsafe-inline'
// karena sebagian gaya ditulis inline oleh komponen — skrip inline
// tetap dilarang (script-src tanpa 'unsafe-inline').
const HEADER_KEAMANAN: Record<string, string> = {
  "content-security-policy":
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self'; media-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
};

function kirimJson(res: ServerResponse, status: number, isi: unknown) {
  const body = JSON.stringify(isi);
  res.writeHead(status, {
    ...HEADER_KEAMANAN,
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    // Jawaban JSON berisi status sesi/pemilik — tidak boleh di-cache
    // peramban, kalau tidak /mode-pemilik yang lama (false) dipakai
    // lagi setelah pemilik baru saja masuk.
    "cache-control": "no-store",
  });
  res.end(body);
}

async function bacaBody(req: IncomingMessage): Promise<string> {
  const potongan: Buffer[] = [];
  let total = 0;
  for await (const potong of req) {
    const buf = Buffer.isBuffer(potong) ? potong : Buffer.from(potong as Uint8Array);
    total += buf.length;
    if (total > BATAS_BODY) {
      throw new Error("Ukuran permintaan melebihi batas 30 MB.");
    }
    potongan.push(buf);
  }
  return Buffer.concat(potongan).toString("utf8");
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json",
  ".woff2": "font/woff2",
};

function layaniBerkasStatis(
  res: ServerResponse,
  jalur: string,
  contentType: string,
  cache: string,
) {
  const isi = readFileSync(jalur);
  res.writeHead(200, {
    ...HEADER_KEAMANAN,
    "content-type": contentType,
    "content-length": isi.length,
    "cache-control": cache,
  });
  res.end(isi);
}

// ---------- Penanganan aksi ----------

async function tanganiAksi(req: IncomingMessage, res: ServerResponse) {
  let body: { action?: unknown; args?: unknown };
  try {
    body = JSON.parse(await bacaBody(req)) as typeof body;
  } catch (e) {
    kirimJson(res, 400, {
      error: e instanceof Error ? e.message : "Isi permintaan bukan JSON.",
    });
    return;
  }
  const nama = typeof body.action === "string" ? body.action : "";
  const args =
    body.args !== null && typeof body.args === "object"
      ? (body.args as Record<string, unknown>)
      : {};
  const spec = Actions[nama];
  if (!spec) {
    kirimJson(res, 404, { error: `Aksi tidak dikenal: ${nama || "(kosong)"}` });
    return;
  }

  if (kenaBatasLaju(ipDari(req), nama)) {
    kirimJson(res, 429, {
      error: "Terlalu banyak percobaan. Coba lagi sebentar.",
    });
    return;
  }

  if (KUNCI_PEMILIK) {
    const pemilik = adalahPemilik(req);
    const perluPemilik =
      AKSI_PEMILIK.has(nama) ||
      (nama === "replyTicket" && args.penulis === "pemilik");
    if (perluPemilik && !pemilik) {
      kirimJson(res, 403, {
        error: "Aksi ini khusus pemilik aplikasi.",
      });
      return;
    }
    if (!perluPemilik && !AKSI_PUBLIK.has(nama) && !pemilik) {
      if (!(await sesiValid(args.tokenSesi))) {
        kirimJson(res, 401, {
          error:
            "Silakan masuk terlebih dahulu. Mode tanpa login (pemilik perangkat) tidak berlaku pada server publik.",
        });
        return;
      }
    }
  }

  const terurai = spec.request.safeParse(args);
  if (!terurai.success) {
    // Jangan bocorkan dump zod mentah ke klien: kata sandi yang terlalu
    // pendek dipetakan ke pesan yang jelas; sisanya tetap generik.
    const isuSandi = terurai.error.issues.find(
      (i) =>
        i.code === "too_small" &&
        Array.isArray(i.path) &&
        i.path[0] === "kataSandi",
    );
    kirimJson(res, 400, {
      error: isuSandi
        ? "Kata sandi minimal 6 karakter."
        : "Data yang dikirim belum benar. Periksa kembali isianmu.",
    });
    return;
  }

  // Penanda pemilik per-permintaan untuk wajibPemilik() di handler aksi
  // pemilik (pertahanan berlapis, bukan hanya gerbang di atas).
  const ctxPermintaan = { ...ctx, pemilik: KUNCI_PEMILIK ? adalahPemilik(req) : true };
  let hasil: unknown;
  try {
    hasil = await spec.handler(ctxPermintaan as never, terurai.data as never);
  } catch (e) {
    kirimJson(res, 400, {
      error: e instanceof Error ? e.message : "Aksi gagal dijalankan.",
    });
    return;
  }
  try {
    const valid = spec.response.parse(hasil);
    kirimJson(res, 200, { data: valid });
  } catch (e) {
    console.error(`[catetamu] Validasi respons aksi ${nama} gagal:`, e);
    kirimJson(res, 500, {
      error: `response validation failed: ${e instanceof Error ? e.message : String(e)}`,
    });
  }
}

// ---------- Ringkasan dashboard ----------

// GET /api/ringkasan-dashboard -> agregat read-only untuk dashboard
// yang memperbarui sendiri (Space dashboard-catetamu). Hanya angka
// agregat dan daftar acara ringkas — tanpa nama/alamat/nominal tamu
// perorangan, tanpa email/HP, tanpa kunci. Kunci pemilik lewat header
// x-kunci-pemilik (bukan URL), dibandingkan timing-safe seperti
// /pemilik. Hanya path ini yang mengizinkan CORS lintas origin.
const CORS_RINGKASAN = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "x-kunci-pemilik, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

function kunciPemilikHeaderBenar(req: IncomingMessage): boolean {
  if (!KUNCI_PEMILIK) return true; // Mode lokal: semua terbuka.
  const kunci = req.headers["x-kunci-pemilik"];
  if (typeof kunci !== "string" || kunci.length === 0) return false;
  return bandingAman(hashPemilik(kunci), hashPemilik(KUNCI_PEMILIK));
}

async function tanganiRingkasanDashboard(
  req: IncomingMessage,
  res: ServerResponse,
) {
  if (req.method === "OPTIONS") {
    res.writeHead(204, CORS_RINGKASAN);
    res.end();
    return;
  }
  if (req.method !== "GET") {
    kirimJson(res, 405, { error: "Metode tidak didukung." });
    return;
  }
  for (const [k, v] of Object.entries(CORS_RINGKASAN)) res.setHeader(k, v);
  if (kenaBatasLaju(ipDari(req), "ringkasan-dashboard")) {
    kirimJson(res, 429, {
      error: "Terlalu banyak percobaan. Coba lagi sebentar.",
    });
    return;
  }
  if (!kunciPemilikHeaderBenar(req)) {
    kirimJson(res, 403, { error: "Ringkasan dashboard khusus pemilik aplikasi." });
    return;
  }
  const [
    semuaKeluarga,
    semuaAcara,
    semuaCatatan,
    semuaScan,
    semuaBarisDraf,
    semuaUndangan,
    semuaTamuUndangan,
    semuaLangganan,
    semuaPermintaan,
  ] = await Promise.all([
    db.select().from(schema.keluarga),
    db.select().from(schema.acara),
    db.select().from(schema.catatanTamu),
    db.select().from(schema.hasilScan),
    db.select().from(schema.barisDrafScan),
    db.select().from(schema.undanganDigital),
    db.select().from(schema.tamuUndangan),
    db.select().from(schema.langgananAktif),
    db.select().from(schema.permintaanPembelian),
  ]);

  // Draf: scan dengan fotoHash sama = halaman yang sama diunggah ulang;
  // nilai draf unik dihitung sekali per sidik jari. Scan lama tanpa
  // fotoHash tidak bisa dibuktikan duplikatnya, jadi dihitung sendiri.
  const perwakilanDraf = new Map<string, number>();
  let adaDuplikatDraf = false;
  for (const s of semuaScan) {
    if (s.status !== "draf") continue;
    const kunci =
      s.fotoHash && s.fotoHash.length > 0 ? `hash:${s.fotoHash}` : `scan:${s.id}`;
    if (perwakilanDraf.has(kunci)) adaDuplikatDraf = true;
    else perwakilanDraf.set(kunci, s.id);
  }
  const idDrafUnik = new Set(perwakilanDraf.values());
  const nilaiDrafUnik = semuaBarisDraf
    .filter((b) => idDrafUnik.has(b.scanId))
    .reduce((a, b) => a + (b.nominal ?? 0), 0);

  const namaKeluarga = new Map(semuaKeluarga.map((k) => [k.id, k.nama]));
  const catatanPerAcara = new Map<number, { jumlah: number; total: number }>();
  for (const c of semuaCatatan) {
    const cur = catatanPerAcara.get(c.acaraId) ?? { jumlah: 0, total: 0 };
    cur.jumlah += 1;
    cur.total += c.nominal;
    catatanPerAcara.set(c.acaraId, cur);
  }
  const tamuPerAcara = new Map<number, { total: number; hadir: number; belum: number }>();
  for (const t of semuaTamuUndangan) {
    const cur = tamuPerAcara.get(t.acaraId) ?? { total: 0, hadir: 0, belum: 0 };
    cur.total += 1;
    if (t.rsvpStatus === "hadir") cur.hadir += 1;
    else if (t.rsvpStatus === "belum") cur.belum += 1;
    tamuPerAcara.set(t.acaraId, cur);
  }
  const undanganAktifSet = new Set(
    semuaUndangan.filter((u) => u.aktif).map((u) => u.acaraId),
  );
  const daftarAcara = [...semuaAcara]
    .sort((a, b) =>
      a.tanggal === b.tanggal ? b.id - a.id : a.tanggal < b.tanggal ? 1 : -1,
    )
    .map((a) => {
      const cat = catatanPerAcara.get(a.id);
      const tamu = tamuPerAcara.get(a.id);
      return {
        nama: a.nama,
        tanggal: a.tanggal,
        jenis: a.jenis,
        keluarga: namaKeluarga.get(a.keluargaId) ?? "",
        jumlahTamu: cat?.jumlah ?? 0,
        totalNominal: cat?.total ?? 0,
        undanganAktif: undanganAktifSet.has(a.id),
        tamuUndangan: tamu?.total ?? 0,
        rsvpHadir: tamu?.hadir ?? 0,
        rsvpBelum: tamu?.belum ?? 0,
      };
    });

  const rsvpHadir = semuaTamuUndangan.filter((t) => t.rsvpStatus === "hadir");
  kirimJson(res, 200, {
    diperbaruiPada: new Date().toISOString(),
    keluarga: semuaKeluarga.length,
    acara: semuaAcara.length,
    tamuTerkonfirmasi: semuaCatatan.length,
    totalNominalTerkonfirmasi: semuaCatatan.reduce((a, c) => a + c.nominal, 0),
    scan: {
      total: semuaScan.length,
      draf: semuaScan.filter((s) => s.status === "draf").length,
      barisDraf: semuaBarisDraf.length,
      nilaiDrafUnik,
      adaDuplikat: adaDuplikatDraf,
    },
    undanganDigitalAktif: semuaUndangan.filter((u) => u.aktif).length,
    tamuUndangan: semuaTamuUndangan.length,
    rsvp: {
      hadir: rsvpHadir.length,
      orangHadir: rsvpHadir.reduce((a, t) => a + (t.rsvpJumlah ?? 1), 0),
      belum: semuaTamuUndangan.filter((t) => t.rsvpStatus === "belum").length,
      tidakHadir: semuaTamuUndangan.filter((t) => t.rsvpStatus === "tidak_hadir")
        .length,
      belumPasti: semuaTamuUndangan.filter((t) => t.rsvpStatus === "belum_pasti")
        .length,
    },
    paketAktif: semuaLangganan.filter(
      (l) => l.aktifSampai.getTime() > Date.now(),
    ).length,
    permohonanMenunggu: semuaPermintaan.filter((p) => p.status === "menunggu")
      .length,
    // Sama seperti getOwnerReport: harga permintaan yang disetujui.
    pemasukan: semuaPermintaan
      .filter((p) => p.status === "disetujui")
      .reduce((a, p) => a + (p.harga ?? 0), 0),
    daftarAcara,
  });
}

// ---------- Server ----------

function dekodePath(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    const path = url.pathname;

    if (req.method === "POST" && path === "/actions") {
      await tanganiAksi(req, res);
      return;
    }

    if (req.method === "GET" && path === "/healthz") {
      kirimJson(res, 200, { ok: true, layanan: "catetamu-mandiri" });
      return;
    }

    // Kunci pemilik HANYA lewat JSON body — tidak pernah lewat URL lagi,
    // agar tidak tercatat di riwayat browser, access log, atau log tunnel.
    if (req.method === "POST" && path === "/pemilik") {
      if (kenaBatasLaju(ipDari(req), "pemilik")) {
        kirimJson(res, 429, {
          error: "Terlalu banyak percobaan. Coba lagi sebentar.",
        });
        return;
      }
      let kunci = "";
      try {
        const isi = JSON.parse(await bacaBody(req)) as { kunci?: unknown };
        if (typeof isi.kunci === "string") kunci = isi.kunci;
      } catch {
        kunci = "";
      }
      if (KUNCI_PEMILIK && bandingAman(hashPemilik(kunci), hashPemilik(KUNCI_PEMILIK))) {
        const aman =
          req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
        res.writeHead(302, {
          ...HEADER_KEAMANAN,
          "set-cookie": `${NAMA_COOKIE_PEMILIK}=${hashPemilik(KUNCI_PEMILIK)}; Path=/; Max-Age=${30 * 24 * 3600}; HttpOnly; SameSite=Lax${aman}`,
          location: "/",
        });
        res.end();
      } else {
        res.writeHead(403, { ...HEADER_KEAMANAN, "content-type": "text/plain; charset=utf-8" });
        res.end("Kunci pemilik tidak cocok.");
      }
      return;
    }

    if (req.method === "GET" && path === "/pemilik") {
      res.writeHead(403, { ...HEADER_KEAMANAN, "content-type": "text/plain; charset=utf-8" });
      res.end(
        "Buka Panel Pemilik lewat formulir kunci pemilik di halaman Masuk.",
      );
      return;
    }

    if (req.method === "GET" && path === "/pemilik/keluar") {
      res.writeHead(302, {
        ...HEADER_KEAMANAN,
        "set-cookie": `${NAMA_COOKIE_PEMILIK}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`,
        location: "/",
      });
      res.end();
      return;
    }

    // GET /mode-pemilik -> { pemilik: true/false }: dipakai klien untuk
    // tahu apakah peramban ini sudah membuka mode pemilik (cookie
    // pemilik). Cookie-nya HttpOnly sehingga tidak bisa dibaca langsung
    // oleh JavaScript; endpoint ini hanya menjawab ya/tidak, tanpa
    // membocorkan kunci apa pun. Bila kunci pemilik tidak dipasang
    // (mode lokal), selalu false.
    if (req.method === "GET" && path === "/mode-pemilik") {
      kirimJson(res, 200, { pemilik: adalahPemilik(req) });
      return;
    }

    // GET /mode-server -> { publik: true/false }: dipakai gerbang login
    // tunggal klien untuk tahu apakah server berjalan dalam mode publik
    // (kunci pemilik terpasang, data hanya boleh dibuka dengan sesi
    // login atau cookie pemilik) atau mode lokal (pemakaian di perangkat
    // sendiri, data keluarga bawaan tetap dapat dibuka tanpa akun).
    if (req.method === "GET" && path === "/mode-server") {
      kirimJson(res, 200, { publik: KUNCI_PEMILIK.length > 0 });
      return;
    }

    // GET /api/ringkasan-dashboard -> agregat dashboard read-only
    // (lihat tanganiRingkasanDashboard): kunci pemilik lewat header,
    // CORS lintas origin hanya untuk path ini.
    if (
      (req.method === "GET" || req.method === "OPTIONS") &&
      path === "/api/ringkasan-dashboard"
    ) {
      await tanganiRingkasanDashboard(req, res);
      return;
    }

    if ((req.method === "GET" || req.method === "HEAD") && path.startsWith("/files/")) {
      const kunciBerkas = dekodePath(path.slice("/files/".length));
      if (kunciBerkas === null) {
        kirimJson(res, 400, { error: "URL tidak valid." });
        return;
      }
      const bagian = kunciBerkas
        .split("/")
        .filter((b) => b.length > 0 && b !== "." && b !== "..");
      const jalur = join(DIR_FILES, ...bagian);
      // Foto sampul undangan digital memang harus publik (tamu tanpa
      // login). Foto buku tamu (scan/) dan bukti transfer (bukti/)
      // hanya boleh dibuka pemilik aplikasi atau keluarga pemilik berkas.
      // Otorisasi diperiksa SEBELUM keberadaan berkas, dan keduanya
      // mengembalikan 404 yang sama — supaya dari luar tidak bisa
      // dibedakan "berkas tidak ada" dari "berkas ada tapi ditolak".
      if (!kunciBerkas.startsWith("undangan-digital/")) {
        const pemilik = KUNCI_PEMILIK ? adalahPemilik(req) : true;
        let boleh = pemilik;
        if (!boleh) {
          try {
            // Token sesi keluarga disimpan di localStorage klien, jadi
            // klien menyertakannya sebagai ?token= saat memuat gambar
            // miliknya sendiri; tanpa token yang sah, berkas ditolak.
            const tokenSesi = url.searchParams.get("token") ?? undefined;
            const keluarga = await keluargaDariToken(tokenSesi);
            let keluargaPemilik: number | null = null;
            if (kunciBerkas.startsWith("scan/")) {
              const baris = await db
                .select()
                .from(schema.hasilScan)
                .where(eq(schema.hasilScan.fotoBlobKey, kunciBerkas));
              keluargaPemilik = baris[0]?.keluargaId ?? null;
            } else if (kunciBerkas.startsWith("bukti/")) {
              const baris = await db
                .select()
                .from(schema.permintaanPembelian)
                .where(eq(schema.permintaanPembelian.buktiBlobKey, kunciBerkas));
              keluargaPemilik = baris[0]?.keluargaId ?? null;
            }
            boleh =
              keluargaPemilik !== null && keluarga.has(keluargaPemilik);
          } catch {
            boleh = false;
          }
        }
        if (!boleh) {
          kirimJson(res, 404, { error: "Berkas tidak ditemukan." });
          return;
        }
      }
      if (bagian.length === 0 || !existsSync(jalur) || !statSync(jalur).isFile()) {
        kirimJson(res, 404, { error: "Berkas tidak ditemukan." });
        return;
      }
      let tipe = "application/octet-stream";
      try {
        const meta = JSON.parse(readFileSync(`${jalur}.meta.json`, "utf8")) as {
          contentType?: string;
        };
        if (meta.contentType) tipe = meta.contentType;
      } catch {
        tipe = MIME[extname(jalur).toLowerCase()] ?? tipe;
      }
      const isi = readFileSync(jalur);
      res.writeHead(200, {
        ...HEADER_KEAMANAN,
        "content-type": tipe,
        "content-length": isi.length,
        "cache-control": "private, max-age=86400",
      });
      res.end(req.method === "HEAD" ? undefined : isi);
      return;
    }

    if (req.method === "GET" || req.method === "HEAD") {
      const mentah = dekodePath(path);
      if (mentah === null) {
        kirimJson(res, 400, { error: "URL tidak valid." });
        return;
      }
      const relatif = normalize(mentah).replace(/^[/\\]+/, "");
      const jalur = join(DIR_PUBLIC, relatif);
      if (
        relatif &&
        !relatif.startsWith("..") &&
        existsSync(jalur) &&
        statSync(jalur).isFile()
      ) {
        // Berkas hasil build berversi (main-<hash>.js/.css) tidak
        // pernah berubah isinya — boleh di-cache selamanya. index.html
        // sendiri selalu no-cache, jadi deploy baru selalu menunjuk ke
        // nama berkas baru dan peramban tidak pernah memakai bundle
        // lama (cache-busting lewat nama berkas, bukan tambalan manual).
        const berversi = /^main-[0-9a-z]+\.(?:js|css)$/.test(relatif);
        layaniBerkasStatis(
          res,
          jalur,
          MIME[extname(jalur).toLowerCase()] ?? "application/octet-stream",
          path.startsWith("/assets/") || berversi
            ? "public, max-age=31536000, immutable"
            : "no-cache",
        );
        return;
      }
      const indexHtml = join(DIR_PUBLIC, "index.html");
      if (existsSync(indexHtml)) {
        layaniBerkasStatis(res, indexHtml, "text/html; charset=utf-8", "no-cache");
        return;
      }
      res.writeHead(503, { ...HEADER_KEAMANAN, "content-type": "text/plain; charset=utf-8" });
      res.end(
        "Aplikasi web belum dibangun. Jalankan `bun run build` di folder standalone/ terlebih dahulu.",
      );
      return;
    }

    kirimJson(res, 405, { error: "Metode tidak didukung." });
  } catch (e) {
    console.error("[catetamu] Galat server:", e);
    if (!res.headersSent) {
      kirimJson(res, 500, { error: "Terjadi kesalahan pada server." });
    } else {
      res.end();
    }
  }
});

server.listen(PORT, HOST, async () => {
  const { kunci: kunciDb, nonaktif } = await ambilKunciOcr().catch(() => ({
    kunci: new Map<string, string>(),
    nonaktif: new Set<string>(),
  }));
  const statusOcr = (p: string, env: string | undefined) =>
    nonaktif.has(p)
      ? "nonaktif"
      : kunciDb.has(p) || (env !== undefined && env.trim().length > 0)
        ? "siap"
        : "belum ada key";
  console.log("CATETAMU versi mandiri berjalan.");
  console.log(`  Alamat      : http://${HOST}:${PORT}`);
  console.log(`  Database    : ${join(DIR_DATA, "catetamu.db")}`);
  console.log(`  Berkas foto : ${DIR_FILES}`);
  if (migrasiBaru.length > 0) {
    console.log(`  Migrasi baru: ${migrasiBaru.join(", ")}`);
  }
  console.log(
    `  OCR         : Datalab ${statusOcr("datalab", process.env.DATALAB_API_KEY)} · Gemini ${statusOcr("gemini", process.env.GEMINI_API_KEY)} · Google Vision ${statusOcr("google_vision", process.env.GOOGLE_VISION_API_KEY)}`,
  );
  if (KUNCI_PEMILIK) {
    console.log(
      "  Mode        : PUBLIK — aksi pemilik & data keluarga digerbangi kunci pemilik + login.",
    );
    console.log(
      "  Pemilik     : isi kunci pemilik di formulir halaman Masuk (dikirim lewat POST body, bukan URL).",
    );
  } else {
    console.log(
      "  Mode        : LOKAL — CATETAMU_KUNCI_PEMILIK kosong, semua aksi terbuka. JANGAN paparkan ke internet.",
    );
  }
});
