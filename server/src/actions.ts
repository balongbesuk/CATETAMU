// Aksi server CATETAMU (Tahap 1 — inti buku tamu; Tahap 2 — paket
// berbayar & verifikasi pembayaran).
//
// Alur utama sesuai PRD v1.9:
// - Acara menampung Catatan Tamu; setiap catatan hanya berisi Nama, Alamat,
//   Nominal dan tertaut ke satu Orang (identitas lintas acara).
// - Scan foto: foto disimpan sebagai blob, dibaca mesin ekstraksi vision
//   lewat ctx.inference, hasilnya menjadi DRAF yang wajib diperiksa dan
//   dikonfirmasi pengguna sebelum tersimpan (PRD 5.2–5.3).
// - Pencocokan nama pintar membandingkan Nama + Alamat terhadap Orang yang
//   sudah ada di keluarga yang sama, dan tidak pernah menggabungkan data
//   secara otomatis — pengguna yang memutuskan (PRD 5.6).
// - Pengaturan paket (batas scan gratis, harga, masa berlaku, rekening
//   transfer) disimpan di tabel pengaturan dan dapat diubah pemilik tanpa
//   mengubah kode (PRD 5.15).

import {
defineAction,
z,
type ActionsModule,
type Ctx,
type SpaceDb,
} from "@hatch/space-sdk";
import { and, asc, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import nodemailer from "nodemailer";
import * as schema from "./schema";
import {
bangunPdf,
bangunXlsx,
type DataEkspor,
} from "./ekspor";

const KELUARGA = schema.KELUARGA_BAWAAN;

// ---------- Bentuk data bersama ----------

const jenisAcara = z.enum([
  "hajatan",
  "khitanan",
  "pernikahan",
  "ulang_tahun",
  "lainnya",
]);

const acaraRingkas = z.object({
  id: z.number(),
  nama: z.string(),
  jenis: jenisAcara,
  tanggal: z.string(),
  lokasi: z.string().nullable(),
  jumlahTamu: z.number(),
  totalNominal: z.number(),
});

const rincianOrang = z.object({
  catatanId: z.number(),
  acaraId: z.number(),
  acaraNama: z.string(),
  acaraJenis: jenisAcara,
  tanggal: z.string(),
  nominal: z.number(),
});

const orangRingkasan = z.object({
  orangId: z.number(),
  nama: z.string(),
  alamat: z.string(),
  totalNominal: z.number(),
  jumlahAcara: z.number(),
  rincian: z.array(rincianOrang),
});

const kandidatCocok = z.object({
  orangId: z.number(),
  nama: z.string(),
  alamat: z.string(),
  skor: z.number(),
  totalNominal: z.number(),
  jumlahAcara: z.number(),
  riwayatTerakhir: z
    .object({
      acaraNama: z.string(),
      tanggal: z.string(),
      nominal: z.number(),
    })
    .nullable(),
});

// Satu baris hasil bacaan scan (draf), lengkap dengan kandidat pencocokan.
const barisScan = z.object({
  nama: z.string(),
  alamat: z.string(),
  nominal: z.number().int().nullable(),
  yakin: z.boolean(),
  kandidat: z.array(kandidatCocok),
});

// Peringatan foto yang sama persis sudah pernah dipindai sebelumnya.
const duplikatFoto = z.object({
  acaraId: z.number(),
  acaraNama: z.string(),
  status: z.enum(["draf", "terkonfirmasi"]),
  dibuatPada: z.string(),
});

// Satu tempat data yang sama sudah tersimpan (untuk peringatan duplikat).
const tempatTersimpan = z.object({
  acaraId: z.number(),
  acaraNama: z.string(),
  tanggal: z.string(),
  acaraIni: z.boolean(),
});

// Hasil pemeriksaan duplikat untuk satu baris yang akan disimpan.
const duplikatBaris = z.object({
  indeks: z.number(),
  tersimpanDi: z.array(tempatTersimpan),
  samaDenganBaris: z.array(z.number()),
});

// Peringatan isi draf yang mirip dengan data yang sudah tersimpan —
// untuk kasus halaman yang sama difoto ulang oleh pengisi lain dari
// sudut berbeda, sehingga fotonya berbeda tetapi isinya sama.
const peringatanIsiSama = z.object({
  jumlahMirip: z.number(),
  totalBaris: z.number(),
  melebihiAmbang: z.boolean(),
  perAcara: z.array(
    z.object({
      acaraId: z.number(),
      acaraNama: z.string(),
      tanggal: z.string(),
      acaraIni: z.boolean(),
      jumlah: z.number(),
    }),
  ),
  contoh: z.array(
    z.object({
      nama: z.string(),
      alamat: z.string(),
      nominal: z.number(),
      acaraNama: z.string(),
    }),
  ),
});

// Ringkasan satu draf scan yang belum dikonfirmasi, untuk daftar draf.
const drafScanRingkas = z.object({
  scanId: z.number(),
  jumlahBaris: z.number(),
  dibuatPada: z.string(),
});

// ---------- Paket berbayar (Tahap 2) ----------

const jenisPaket = z.enum(["sekali_pakai", "bulanan", "tahunan"]);

const statusPermintaan = z.enum([
  "menunggu",
  "disetujui",
  "ditolak",
  "dibatalkan",
]);

// Satu paket yang aktif/pernah aktif untuk keluarga ini.
const langgananRingkas = z.object({
  id: z.number(),
  paketNama: z.string(),
  jenis: jenisPaket,
  acaraId: z.number().nullable(),
  acaraNama: z.string().nullable(),
  aktifDari: z.string(),
  aktifSampai: z.string(),
  masihAktif: z.boolean(),
});

// Satu permintaan pembelian paket beserta status verifikasinya.
const permintaanRingkas = z.object({
  id: z.number(),
  paketNama: z.string(),
  jenis: jenisPaket,
  harga: z.number().nullable(),
  masaHari: z.number().nullable(),
  namaPembeli: z.string(),
  acaraId: z.number().nullable(),
  acaraNama: z.string().nullable(),
  buktiUrl: z.string().nullable(),
  status: statusPermintaan,
  catatan: z.string().nullable(),
  dibuatPada: z.string(),
  diputuskanPada: z.string().nullable(),
});

// ---------- Pembantu teks & pencocokan ----------

const VARIAN_NAMA: Record<string, string> = {
  mohamad: "muhammad",
  muhamad: "muhammad",
  mochamad: "muhammad",
  moch: "muhammad",
  moh: "muhammad",
  md: "muhammad",
  m: "muhammad",
};

function normalisasi(teks: string): string {
  return teks
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => VARIAN_NAMA[token] ?? token)
    .join(" ");
}

function tokenSet(teks: string): Set<string> {
  return new Set(normalisasi(teks).split(" ").filter(Boolean));
}

/** Kemiripan dua teks: koefisien Dice atas token + bonus kandungan. */
function kemiripan(a: string, b: string): number {
  const na = normalisasi(a);
  const nb = normalisasi(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const ta = tokenSet(a);
  const tb = tokenSet(b);
  let sama = 0;
  for (const t of ta) if (tb.has(t)) sama += 1;
  const dice = (2 * sama) / (ta.size + tb.size);
  // Bonus kandungan hanya bila sisi yang lebih pendek punya lebih dari
  // satu token: "Lestari" tidak boleh dianggap sama dengan "Dewi
  // Lestari" hanya karena namanya terkandung di dalamnya.
  const kandungan =
    Math.min(ta.size, tb.size) > 1 && (na.includes(nb) || nb.includes(na))
      ? 0.85
      : 0;
  return Math.max(dice, kandungan);
}

function skorCocok(
  namaA: string,
  alamatA: string,
  namaB: string,
  alamatB: string,
): number {
  return 0.65 * kemiripan(namaA, namaB) + 0.35 * kemiripan(alamatA, alamatB);
}

// ---------- Pembantu DB ----------

type Db = SpaceDb<typeof schema>;

async function semuaOrang(db: Db, keluargaId: number = KELUARGA) {
  return db
    .select()
    .from(schema.orang)
    .where(eq(schema.orang.keluargaId, keluargaId))
    .orderBy(asc(schema.orang.id));
}

async function semuaCatatan(db: Db, keluargaId: number = KELUARGA) {
  return db
    .select()
    .from(schema.catatanTamu)
    .where(eq(schema.catatanTamu.keluargaId, keluargaId))
    .orderBy(asc(schema.catatanTamu.id));
}

async function semuaAcara(db: Db, keluargaId: number = KELUARGA) {
  return db
    .select()
    .from(schema.acara)
    .where(eq(schema.acara.keluargaId, keluargaId))
    .orderBy(desc(schema.acara.tanggal), desc(schema.acara.id));
}

async function bangunRingkasanOrang(
  db: Db,
  keluargaId: number = KELUARGA,
  acaraIds?: Set<number>,
): Promise<z.infer<typeof orangRingkasan>[]> {
  const [orangRows, catatanSemua, acaraRows] = await Promise.all([
    semuaOrang(db, keluargaId),
    semuaCatatan(db, keluargaId),
    semuaAcara(db, keluargaId),
  ]);
  // Anggota keluarga hanya melihat acara yang mengundangnya: catatan di
  // luar daftar acara yang diizinkan tidak ikut dirangkum (PRD 5.14).
  const catatanRows = acaraIds
    ? catatanSemua.filter((c) => acaraIds.has(c.acaraId))
    : catatanSemua;
  const acaraById = new Map(acaraRows.map((a) => [a.id, a]));
  const perOrang = new Map<number, z.infer<typeof orangRingkasan>>();
  for (const o of orangRows) {
    perOrang.set(o.id, {
      orangId: o.id,
      nama: o.nama,
      alamat: o.alamat,
      totalNominal: 0,
      jumlahAcara: 0,
      rincian: [],
    });
  }
  for (const c of catatanRows) {
    const ringkas = perOrang.get(c.orangId);
    const ac = acaraById.get(c.acaraId);
    if (!ringkas || !ac) continue;
    ringkas.totalNominal += c.nominal;
    ringkas.rincian.push({
      catatanId: c.id,
      acaraId: ac.id,
      acaraNama: ac.nama,
      acaraJenis: ac.jenis,
      tanggal: ac.tanggal,
      nominal: c.nominal,
    });
  }
  for (const r of perOrang.values()) {
    r.rincian.sort((a, b) => a.tanggal.localeCompare(b.tanggal));
    r.jumlahAcara = new Set(r.rincian.map((x) => x.acaraId)).size;
  }
  return [...perOrang.values()].filter((r) => r.rincian.length > 0);
}

async function cariKandidat(
  db: Db,
  nama: string,
  alamat: string,
  batas = 3,
  keluargaId: number = KELUARGA,
  acaraIds?: Set<number>,
): Promise<z.infer<typeof kandidatCocok>[]> {
  const ringkasan = await bangunRingkasanOrang(db, keluargaId, acaraIds);
  const hasil: z.infer<typeof kandidatCocok>[] = [];
  for (const r of ringkasan) {
    const skor = skorCocok(nama, alamat, r.nama, r.alamat);
    if (skor < 0.5) continue;
    const terakhir = r.rincian[r.rincian.length - 1] ?? null;
    hasil.push({
      orangId: r.orangId,
      nama: r.nama,
      alamat: r.alamat,
      skor: Math.round(skor * 100),
      totalNominal: r.totalNominal,
      jumlahAcara: r.jumlahAcara,
      riwayatTerakhir: terakhir
        ? {
            acaraNama: terakhir.acaraNama,
            tanggal: terakhir.tanggal,
            nominal: terakhir.nominal,
          }
        : null,
    });
  }
  return hasil.sort((a, b) => b.skor - a.skor).slice(0, batas);
}

// ---------- Deteksi data ganda ----------

/** Kunci pembanding satu baris: Nama + Alamat ternormalisasi + Nominal. */
function kunciBaris(nama: string, alamat: string, nominal: number): string {
  return `${normalisasi(nama)}|${normalisasi(alamat)}|${nominal}`;
}

/**
 * Satu lintasan hash cyrb53 atas teks. Dua lintasan dengan benih berbeda
 * digabungkan menjadi sidik jari ±106 bit — cukup untuk mengenali berkas
 * yang sama persis tanpa modul host.
 */
function hashTeks(teks: string, benih: number): number {
  let h1 = 0xdeadbeef ^ benih;
  let h2 = 0x41c6ce57 ^ benih;
  for (let i = 0; i < teks.length; i++) {
    const ch = teks.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/** Sidik jari isi foto dari base64-nya (mengenali foto yang sama persis). */
function hashFoto(dataBase64: string): string {
  return `${dataBase64.length}:${hashTeks(dataBase64, 0).toString(16)}:${hashTeks(dataBase64, 7).toString(16)}`;
}

/**
 * Mencari scan terdahulu dalam keluarga yang sama dengan sidik jari foto
 * yang sama persis. Scan yang sudah dikonfirmasi didahulukan.
 */
async function cariFotoSama(
  db: Db,
  fotoHash: string,
  keluargaId: number = KELUARGA,
): Promise<z.infer<typeof duplikatFoto> | null> {
  const rows = await db
    .select()
    .from(schema.hasilScan)
    .where(
      and(
        eq(schema.hasilScan.keluargaId, keluargaId),
        eq(schema.hasilScan.fotoHash, fotoHash),
      ),
    )
    .orderBy(asc(schema.hasilScan.id));
  if (rows.length === 0) return null;
  const dipilih =
    rows.find((r) => r.status === "terkonfirmasi") ?? rows[0];
  if (!dipilih) return null;
  const acaraRows = await db
    .select()
    .from(schema.acara)
    .where(eq(schema.acara.id, dipilih.acaraId));
  return {
    acaraId: dipilih.acaraId,
    acaraNama: acaraRows[0]?.nama ?? "Acara",
    status: dipilih.status,
    dibuatPada: dipilih.createdAt.toISOString(),
  };
}

/**
 * Memeriksa baris-baris yang akan disimpan terhadap data yang sudah
 * tersimpan dalam keluarga yang sama (acara ini maupun acara lain), dan
 * terhadap baris lain di dalam daftar yang sama. Hanya baris yang
 * ditemukan ganda yang dikembalikan.
 */
async function periksaDuplikatBaris(
  db: Db,
  acaraId: number,
  baris: { nama: string; alamat: string; nominal: number }[],
  keluargaId: number = KELUARGA,
): Promise<z.infer<typeof duplikatBaris>[]> {
  const [catatanRows, acaraRows] = await Promise.all([
    semuaCatatan(db, keluargaId),
    semuaAcara(db, keluargaId),
  ]);
  const acaraById = new Map(acaraRows.map((a) => [a.id, a]));
  const tersimpan = new Map<string, typeof catatanRows>();
  for (const c of catatanRows) {
    const k = kunciBaris(c.nama, c.alamat, c.nominal);
    const arr = tersimpan.get(k) ?? [];
    arr.push(c);
    tersimpan.set(k, arr);
  }
  const hasil: z.infer<typeof duplikatBaris>[] = [];
  baris.forEach((b, i) => {
    const k = kunciBaris(b.nama, b.alamat, b.nominal);
    const cocok = tersimpan.get(k) ?? [];
    const samaDenganBaris: number[] = [];
    baris.forEach((lain, j) => {
      if (j !== i && kunciBaris(lain.nama, lain.alamat, lain.nominal) === k) {
        samaDenganBaris.push(j);
      }
    });
    if (cocok.length === 0 && samaDenganBaris.length === 0) return;
    const tempat: z.infer<typeof tempatTersimpan>[] = [];
    const acaraTerlihat = new Set<number>();
    for (const c of cocok) {
      if (acaraTerlihat.has(c.acaraId)) continue;
      acaraTerlihat.add(c.acaraId);
      const ac = acaraById.get(c.acaraId);
      tempat.push({
        acaraId: c.acaraId,
        acaraNama: ac?.nama ?? "Acara",
        tanggal: ac?.tanggal ?? "",
        acaraIni: c.acaraId === acaraId,
      });
    }
    tempat.sort((a, b) => Number(b.acaraIni) - Number(a.acaraIni));
    hasil.push({ indeks: i, tersimpanDi: tempat, samaDenganBaris });
  });
  return hasil;
}

// ---------- Deteksi isi yang sama walau foto berbeda ----------

// Skor kemiripan Nama + Alamat (skala 0–1, fungsi skorCocok) agar satu
// baris draf dihitung "sama atau mirip" dengan satu catatan tersimpan.
// Nominal harus sama persis: nominal adalah angka yang terbaca jelas,
// sedangkan ejaan nama/alamat dapat berbeda antar bacaan foto.
const AMBANG_SKOR_MIRIP = 0.8;
// Peringatan hanya muncul bila jumlah baris yang mirip MELEBIHI angka
// ini — sesuai permintaan: lebih dari 10 baris yang sama atau mirip
// berarti halaman ini hampir pasti sudah pernah di-upload.
const AMBANG_JUMLAH_MIRIP = 10;

/**
 * Membandingkan isi sebuah draf terhadap seluruh catatan tamu yang sudah
 * tersimpan dalam keluarga yang sama (semua acara, lintas pengisi).
 * Setiap baris draf dicocokkan ke catatan tersimpan terbaiknya; baris
 * dihitung mirip bila nominalnya sama dan skor Nama + Alamat mencapai
 * ambang. Dipakai untuk memperingatkan bahwa halaman yang sama mungkin
 * sudah pernah di-upload dari foto yang berbeda.
 */
async function periksaIsiMirip(
  db: Db,
  acaraId: number,
  baris: { nama: string; alamat: string; nominal: number | null }[],
  keluargaId: number = KELUARGA,
): Promise<z.infer<typeof peringatanIsiSama>> {
  const [catatanRows, acaraRows] = await Promise.all([
    semuaCatatan(db, keluargaId),
    semuaAcara(db, keluargaId),
  ]);
  const acaraById = new Map(acaraRows.map((a) => [a.id, a]));
  const perAcaraMap = new Map<number, number>();
  const contoh: z.infer<typeof peringatanIsiSama>["contoh"] = [];
  let jumlahMirip = 0;
  for (const b of baris) {
    if (b.nominal === null || b.nama.trim() === "") continue;
    let terbaik: { skor: number; acaraId: number } | null = null;
    for (const c of catatanRows) {
      if (c.nominal !== b.nominal) continue;
      // Bila alamat kedua baris sama-sama kosong, alamat tidak memberi
      // informasi apa pun — nilai dari nama saja agar baris tanpa alamat
      // tidak gagal hanya karena komponen alamatnya kosong.
      const skor =
        normalisasi(b.alamat) === "" && normalisasi(c.alamat) === ""
          ? kemiripan(b.nama, c.nama)
          : skorCocok(b.nama, b.alamat, c.nama, c.alamat);
      if (
        skor >= AMBANG_SKOR_MIRIP &&
        (terbaik === null || skor > terbaik.skor)
      ) {
        terbaik = { skor, acaraId: c.acaraId };
      }
    }
    if (!terbaik) continue;
    jumlahMirip += 1;
    perAcaraMap.set(terbaik.acaraId, (perAcaraMap.get(terbaik.acaraId) ?? 0) + 1);
    if (contoh.length < 5) {
      contoh.push({
        nama: b.nama,
        alamat: b.alamat,
        nominal: b.nominal,
        acaraNama: acaraById.get(terbaik.acaraId)?.nama ?? "Acara",
      });
    }
  }
  const perAcara = [...perAcaraMap.entries()]
    .map(([id, jumlah]) => {
      const ac = acaraById.get(id);
      return {
        acaraId: id,
        acaraNama: ac?.nama ?? "Acara",
        tanggal: ac?.tanggal ?? "",
        acaraIni: id === acaraId,
        jumlah,
      };
    })
    .sort((a, b) => b.jumlah - a.jumlah);
  return {
    jumlahMirip,
    totalBaris: baris.length,
    melebihiAmbang: jumlahMirip > AMBANG_JUMLAH_MIRIP,
    perAcara,
    contoh,
  };
}

// ---------- Scan & draf ----------

interface BarisEkstrak {
  nama: string;
  alamat: string;
  nominal: number | null;
  yakin: boolean;
}

/** Membaca satu foto halaman buku tamu menjadi baris Nama/Alamat/Nominal. */
async function ekstrakBarisFoto(
  ctx: Ctx,
  dataBase64: string,
  mimeType: string,
): Promise<BarisEkstrak[]> {
  const hasil = await ctx.inference.complete(
    "Foto ini adalah satu halaman buku tamu acara (hajatan, khitanan, atau pernikahan) yang ditulis tangan dalam Bahasa Indonesia. Ekstrak setiap baris tamu yang tertulis: Nama pemberi, Alamat pemberi, dan Nominal uang yang diberikan (dalam Rupiah, sebagai angka murni tanpa titik atau koma). Baris judul kolom (misalnya 'Nama', 'Alamat', 'Nominal', 'Jumlah') bukan tamu — lewati. Jangan menebak: bila nama atau alamat tidak terbaca jelas, tuliskan bagian yang terbaca saja dan tandai yakin=false; bila nominal tidak terbaca, isi null dan yakin=false.",
    {
      schema: z.object({
        rows: z.array(
          z.object({
            nama: z.string(),
            alamat: z.string(),
            nominal: z.number().int().min(0).nullable(),
            yakin: z.boolean(),
          }),
        ),
      }),
      images: [
        {
          dataBase64,
          mimeType: mimeType as "image/jpeg" | "image/png",
          filename: "buku-tamu",
        },
      ],
      timeout_secs: 120,
    },
  );
  return hasil.rows
    .filter((r) => r.nama.trim() !== "" || r.alamat.trim() !== "")
    .map((r) => ({
      nama: r.nama.trim(),
      alamat: r.alamat.trim(),
      nominal: r.nominal,
      yakin: r.yakin,
    }));
}

/** Melengkapi baris draf dengan kandidat pencocokan nama pintar per baris. */
async function denganKandidat(
  db: Db,
  baris: BarisEkstrak[],
  keluargaId: number = KELUARGA,
  acaraIds?: Set<number>,
): Promise<z.infer<typeof barisScan>[]> {
  return Promise.all(
    baris.map(async (r) => ({
      ...r,
      kandidat:
        r.nama === ""
          ? []
          : await cariKandidat(db, r.nama, r.alamat, 3, keluargaId, acaraIds),
    })),
  );
}

/** Menyimpan (menimpa) baris-baris sebuah draf scan di server. */
async function simpanBarisDraf(
  db: Db,
  scanId: number,
  baris: BarisEkstrak[],
  keluargaId: number = KELUARGA,
) {
  await db
    .delete(schema.barisDrafScan)
    .where(eq(schema.barisDrafScan.scanId, scanId));
  for (const b of baris) {
    await db.insert(schema.barisDrafScan).values({
      keluargaId,
      scanId,
      nama: b.nama,
      alamat: b.alamat,
      nominal: b.nominal,
      yakin: b.yakin,
    });
  }
  await db
    .update(schema.hasilScan)
    .set({ jumlahBaris: baris.length })
    .where(eq(schema.hasilScan.id, scanId));
}

/** Mengambil satu draf scan; melempar galat bila tidak ada / bukan draf. */
async function ambilDrafScan(db: Db, scanId: number, keluargaId?: number) {
  const rows = await db
    .select()
    .from(schema.hasilScan)
    .where(
      keluargaId === undefined
        ? eq(schema.hasilScan.id, scanId)
        : and(
            eq(schema.hasilScan.id, scanId),
            eq(schema.hasilScan.keluargaId, keluargaId),
          ),
    );
  const scan = rows[0];
  if (!scan) throw new Error("Draf scan tidak ditemukan.");
  if (scan.status !== "draf") {
    throw new Error("Hasil scan ini sudah pernah dikonfirmasi.");
  }
  return scan;
}

/** Daftar draf scan yang belum dikonfirmasi (satu acara, atau semua acara). */
async function daftarDrafScan(
  db: Db,
  acaraId?: number,
  keluargaId: number = KELUARGA,
): Promise<
  { scanId: number; acaraId: number; jumlahBaris: number; dibuatPada: string }[]
> {
  const syarat =
    acaraId === undefined
      ? and(
          eq(schema.hasilScan.keluargaId, keluargaId),
          eq(schema.hasilScan.status, "draf"),
        )
      : and(
          eq(schema.hasilScan.keluargaId, keluargaId),
          eq(schema.hasilScan.status, "draf"),
          eq(schema.hasilScan.acaraId, acaraId),
        );
  const rows = await db
    .select()
    .from(schema.hasilScan)
    .where(syarat)
    .orderBy(desc(schema.hasilScan.createdAt), desc(schema.hasilScan.id));
  return rows.map((s) => ({
    scanId: s.id,
    acaraId: s.acaraId,
    jumlahBaris: s.jumlahBaris,
    dibuatPada: s.createdAt.toISOString(),
  }));
}

// ---------- Pengaturan ----------

const paketSchema = z.object({
  nama: z.string().min(1).max(80),
  jenis: z.enum(["sekali_pakai", "bulanan", "tahunan"]),
  harga: z.number().int().min(0).nullable(),
  masaHari: z.number().int().min(1).max(3650).nullable(),
  keterangan: z.string().max(200),
});

type Paket = z.infer<typeof paketSchema>;

const PAKET_BAWAAN: Paket[] = [
  {
    nama: "Sekali Pakai per Acara",
    jenis: "sekali_pakai",
    harga: null,
    masaHari: 30,
    keterangan: "Untuk satu acara yang hanya dipakai satu kali.",
  },
  {
    nama: "Bulanan",
    jenis: "bulanan",
    harga: null,
    masaHari: 30,
    keterangan: "Untuk musim hajatan dengan beberapa acara berdekatan.",
  },
  {
    nama: "1 Tahun",
    jenis: "tahunan",
    harga: null,
    masaHari: 365,
    keterangan:
      "Untuk keluarga yang sering mengadakan acara. Data tetap tersimpan setelah masa berlaku habis.",
  },
];

const rekeningSchema = z.object({
  bank: z.string().max(60),
  nomor: z.string().max(40),
  atasNama: z.string().max(80),
});

async function ambilPengaturan(db: Db, kunci: string): Promise<string | null> {
  const rows = await db
    .select()
    .from(schema.pengaturan)
    .where(eq(schema.pengaturan.kunci, kunci));
  return rows[0]?.nilai ?? null;
}

async function simpanPengaturan(db: Db, kunci: string, nilai: string) {
  await db
    .insert(schema.pengaturan)
    .values({ kunci, nilai })
    .onConflictDoUpdate({
      target: schema.pengaturan.kunci,
      set: { nilai },
    });
}

// Penyedia OCR yang dimatikan pemilik (disimpan sebagai JSON di
// pengaturan, kunci "penyedia_ocr_nonaktif_json"). Default: tidak ada
// yang dimatikan. Nilai rusak dibaca sebagai kosong.
async function penyediaOcrNonaktif(db: Db): Promise<Set<string>> {
  const mentah = await ambilPengaturan(db, "penyedia_ocr_nonaktif_json");
  if (!mentah) return new Set();
  try {
    const parsed: unknown = JSON.parse(mentah);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(
      parsed.filter(
        (p): p is string =>
          p === "datalab" || p === "gemini" || p === "google_vision",
      ),
    );
  } catch {
    return new Set();
  }
}

// Model Gemini pilihan pemilik (pengaturan "model_gemini"). Kosong =
// otomatis: runtime memilih dari daftar Google tiap scan. Pilihan
// hanya dicoba lebih dulu; bila sudah obsolete (404) runtime lanjut
// ke model berikutnya, jadi pilihan lama tidak mematikan OCR.
async function modelGeminiDipilih(db: Db): Promise<string | null> {
  const mentah = (await ambilPengaturan(db, "model_gemini"))?.trim();
  return mentah ? mentah : null;
}

// Peringkat untuk daftar Cek Update Model: kelas cepat terbaru dulu
// (Helium > Hydrogen > Flash > Flash-Lite), seperti OpenBUMDes.
// Nama di sini hanya mengurutkan; daftarnya selalu dari Google.
function skorModelGemini(id: string): number {
  const m = id.toLowerCase().replace(/^models\//, "");
  if (!m.startsWith("gemini")) return -1;
  if (/tts|embedding|image|audio|live|veo|lyria|decision|computer-use|robotics/.test(m))
    return -1;
  if (m.includes("preview") || m.includes("-exp")) return -1;
  const v = m.match(/gemini-(\d+)(?:\.(\d+))?/);
  const versi = v ? Number(v[1]) * 10 + Number(v[2] ?? 0) : 0;
  if (m === "gemini-helium") return 1000;
  if (m.includes("hydrogen")) return 990;
  if (m.includes("flash-lite")) return 700 + versi;
  if (m.includes("flash")) return 800 + versi;
  if (m.includes("neon")) return 600;
  if (m.includes("carbon")) return 500;
  if (m.includes("pro")) return 400 + versi;
  return versi;
}

async function batasScanGratis(db: Db): Promise<number> {
  const mentah = await ambilPengaturan(db, "batas_scan_gratis");
  const n = mentah ? Number.parseInt(mentah, 10) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : 1000;
}

async function scanTerpakai(
  db: Db,
  keluargaId: number = KELUARGA,
): Promise<number> {
  // Dari ledger pemakaian OCR (append-only), BUKAN jumlah baris
  // hasil_scan: membuang draf / menghapus acara tidak mengembalikan
  // kuota. Reservasi yang masih berjalan ikut terhitung agar scan
  // paralel tidak sama-sama lolos pemeriksaan kuota.
  const rows = await db
    .select({ id: schema.pemakaianOcr.id })
    .from(schema.pemakaianOcr)
    .where(
      and(
        eq(schema.pemakaianOcr.keluargaId, keluargaId),
        inArray(schema.pemakaianOcr.status, ["direservasi", "selesai"]),
      ),
    );
  return rows.length;
}

async function daftarPaket(db: Db): Promise<Paket[]> {
  const mentah = await ambilPengaturan(db, "paket_json");
  if (!mentah) return PAKET_BAWAAN;
  try {
    const parsed = z.array(paketSchema).safeParse(JSON.parse(mentah));
    return parsed.success ? parsed.data : PAKET_BAWAAN;
  } catch {
    return PAKET_BAWAAN;
  }
}

async function rekeningTujuan(db: Db): Promise<z.infer<typeof rekeningSchema>> {
  const mentah = await ambilPengaturan(db, "rekening_json");
  if (!mentah) return { bank: "", nomor: "", atasNama: "" };
  try {
    const parsed = rekeningSchema.safeParse(JSON.parse(mentah));
    return parsed.success ? parsed.data : { bank: "", nomor: "", atasNama: "" };
  } catch {
    return { bank: "", nomor: "", atasNama: "" };
  }
}

function samarkanKunci(kunci: string): string {
  if (kunci.length <= 4) return "••••";
  return `••••${kunci.slice(-4)}`;
}

// ---------- Paket aktif ----------

/** Seluruh paket yang pernah diaktifkan untuk keluarga ini. */
async function daftarLangganan(
  db: Db,
  keluargaId: number = KELUARGA,
): Promise<z.infer<typeof langgananRingkas>[]> {
  const [rows, acaraRows] = await Promise.all([
    db
      .select()
      .from(schema.langgananAktif)
      .where(eq(schema.langgananAktif.keluargaId, keluargaId))
      .orderBy(desc(schema.langgananAktif.aktifSampai)),
    semuaAcara(db, keluargaId),
  ]);
  const acaraById = new Map(acaraRows.map((a) => [a.id, a]));
  const sekarang = Date.now();
  return rows.map((r) => ({
    id: r.id,
    paketNama: r.paketNama,
    jenis: r.paketJenis,
    acaraId: r.acaraId,
    acaraNama:
      r.acaraId !== null ? (acaraById.get(r.acaraId)?.nama ?? null) : null,
    aktifDari: r.aktifDari.toISOString(),
    aktifSampai: r.aktifSampai.toISOString(),
    masihAktif: r.aktifSampai.getTime() > sekarang,
  }));
}

/**
 * Paket berbayar yang sedang berlaku untuk satu acara: paket global
 * (acara_id kosong) atau paket sekali pakai yang terikat pada acara ini.
 */
async function paketBerlakuUntukAcara(
  db: Db,
  acaraId: number,
  keluargaId: number = KELUARGA,
) {
  const sekarang = Date.now();
  const rows = await db
    .select()
    .from(schema.langgananAktif)
    .where(eq(schema.langgananAktif.keluargaId, keluargaId));
  return (
    rows.find(
      (r) =>
        r.aktifSampai.getTime() > sekarang &&
        (r.acaraId === null || r.acaraId === acaraId),
    ) ?? null
  );
}

/**
 * Reservasi satu slot kuota OCR secara atomik: baris ledger hanya
 * tersisip bila pemakaian terhitung masih di bawah batas gratis,
 * atau keluarga punya paket berbayar yang berlaku untuk acara ini
 * (paket tidak membatasi jumlah scan). Pemeriksaan + penyisipan satu
 * pernyataan SQL, jadi scan paralel tidak bisa sama-sama lolos.
 * Mengembalikan id ledger, atau null bila kuota habis.
 */
export async function reservasiKuotaOcr(
  db: Db,
  input: {
    keluargaId: number;
    acaraId: number;
    scanId?: number | null;
    jenis: "scan" | "baca_ulang";
  },
): Promise<number | null> {
  const batas = await batasScanGratis(db);
  const berlaku = await paketBerlakuUntukAcara(
    db,
    input.acaraId,
    input.keluargaId,
  );
  const sekarang = Date.now();
  const rows = await db.all<{ id: number }>(sql`
    INSERT INTO pemakaian_ocr
      (keluarga_id, acara_id, scan_id, jenis, status, created_at)
    SELECT ${input.keluargaId}, ${input.acaraId}, ${input.scanId ?? null},
           ${input.jenis}, 'direservasi', ${sekarang}
    WHERE ${berlaku ? 1 : 0} = 1
       OR (SELECT COUNT(*) FROM pemakaian_ocr
            WHERE keluarga_id = ${input.keluargaId}
              AND status IN ('direservasi', 'selesai')) < ${batas}
    RETURNING id
  `);
  return rows[0]?.id ?? null;
}

/** Menandai reservasi OCR selesai/gagal; baris ledger tidak dihapus. */
async function selesaikanReservasiOcr(
  db: Db,
  ledgerId: number,
  status: "selesai" | "gagal",
  scanId?: number,
): Promise<void> {
  await db
    .update(schema.pemakaianOcr)
    .set({
      status,
      selesaiPada: new Date(),
      ...(scanId !== undefined ? { scanId } : {}),
    })
    .where(eq(schema.pemakaianOcr.id, ledgerId));
}

/**
 * Mengaktifkan paket, atau memperpanjangnya bila masih ada masa aktif
 * yang berjalan pada cakupan yang sama (acara yang sama, atau sama-sama
 * global): perpanjangan menumpuk dari akhir masa aktif berjalan, bukan
 * dari hari ini, agar sisa masa berlaku tidak hangus.
 */
async function aktifkanPaket(
  db: Db,
  input: {
    paketNama: string;
    jenis: z.infer<typeof jenisPaket>;
    masaHari: number;
    acaraId: number | null;
    permintaanId: number | null;
    keluargaId?: number;
  },
): Promise<{ aktifSampai: string }> {
  const keluargaId = input.keluargaId ?? KELUARGA;
  const sekarang = new Date();
  const rows = await db
    .select()
    .from(schema.langgananAktif)
    .where(eq(schema.langgananAktif.keluargaId, keluargaId));
  const berjalan = rows
    .filter(
      (r) =>
        r.acaraId === input.acaraId &&
        r.aktifSampai.getTime() > sekarang.getTime(),
    )
    .sort((a, b) => b.aktifSampai.getTime() - a.aktifSampai.getTime())[0];
  const mulai = berjalan ? berjalan.aktifSampai : sekarang;
  const sampai = new Date(mulai.getTime() + input.masaHari * 86_400_000);
  if (berjalan) {
    await db
      .update(schema.langgananAktif)
      .set({
        aktifSampai: sampai,
        paketNama: input.paketNama,
        paketJenis: input.jenis,
        permintaanId: input.permintaanId,
      })
      .where(eq(schema.langgananAktif.id, berjalan.id));
  } else {
    await db.insert(schema.langgananAktif).values({
      keluargaId,
      paketNama: input.paketNama,
      paketJenis: input.jenis,
      acaraId: input.acaraId,
      aktifDari: sekarang,
      aktifSampai: sampai,
      permintaanId: input.permintaanId,
    });
  }
  return { aktifSampai: sampai.toISOString() };
}

const LABEL_PENYEDIA: Record<string, string> = {
  datalab: "Datalab / Chandra",
  gemini: "Gemini AI Studio",
  google_vision: "Google Cloud Vision",
};

// ---------- Versi 2.0: undangan digital (PRD 5.11) ----------

// Template undangan digital disediakan pemilik server secara global
// (sama untuk semua keluarga) dan disimpan di tabel pengaturan agar
// dapat diubah tanpa mengubah kode — pola yang sama dengan definisi
// paket berbayar. Isi undangan yang diisi pengguna tetap milik
// keluarganya masing-masing.
const gayaTemplate = z.enum([
  "klasik_hijau",
  "modern",
  "floral",
  "emas",
  "marun",
]);

const templateUndanganSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[a-z0-9-]+$/, "Id template hanya boleh huruf kecil, angka, dan tanda hubung."),
  nama: z.string().trim().min(1).max(80),
  gaya: gayaTemplate,
  tingkat: z.enum(["gratis", "premium"]),
  deskripsi: z.string().trim().max(200),
});

type TemplateUndangan = z.infer<typeof templateUndanganSchema>;

const TEMPLATE_BAWAAN: TemplateUndangan[] = [
  {
    id: "klasik-hijau",
    nama: "Klasik Hijau",
    gaya: "klasik_hijau",
    tingkat: "gratis",
    deskripsi:
      "Nuansa hijau zamrud dengan bingkai klasik — cocok untuk hajatan dan khitanan.",
  },
  {
    id: "modern-minimal",
    nama: "Modern Minimal",
    gaya: "modern",
    tingkat: "gratis",
    deskripsi: "Bersih dan sederhana; isi undangan menjadi pusat perhatian.",
  },
  {
    id: "floral-pastel",
    nama: "Floral Pastel",
    gaya: "floral",
    tingkat: "premium",
    deskripsi:
      "Warna pastel lembut dengan aksen bunga — favorit untuk pernikahan.",
  },
  {
    id: "emas-elegan",
    nama: "Emas Elegan",
    gaya: "emas",
    tingkat: "premium",
    deskripsi: "Aksen emas di atas latar gelap yang elegan dan mewah.",
  },
  {
    id: "marun-klasik",
    nama: "Marun Klasik",
    gaya: "marun",
    tingkat: "premium",
    deskripsi: "Marun hangat dengan bingkai klasik untuk acara keluarga.",
  },
];

async function daftarTemplateUndangan(db: Db): Promise<TemplateUndangan[]> {
  const mentah = await ambilPengaturan(db, "template_undangan_json");
  if (!mentah) return TEMPLATE_BAWAAN;
  try {
    const parsed = z
      .array(templateUndanganSchema)
      .safeParse(JSON.parse(mentah));
    return parsed.success && parsed.data.length > 0
      ? parsed.data
      : TEMPLATE_BAWAAN;
  } catch {
    return TEMPLATE_BAWAAN;
  }
}

/** Batas jumlah tamu undangan per acara pada opsi gratis (diatur pemilik). */
async function batasTamuUndanganGratis(db: Db): Promise<number> {
  const mentah = await ambilPengaturan(db, "batas_tamu_undangan_gratis");
  const n = mentah ? Number.parseInt(mentah, 10) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : 100;
}

// --- Token tautan undangan ---
//
// Token tautan (umum maupun personal per tamu) TIDAK disimpan polos:
// basis data hanya menyimpan hash SHA-256-nya. Token utuh diturunkan
// secara deterministik dari kunci rahasia server (tersimpan di tabel
// pengaturan) + jenis + id baris + versi token, sehingga pemilik dapat
// menyalin tautannya kapan pun, sedangkan membuat ulang tautan cukup
// menaikkan versi token — token lama langsung mati.

async function sha256Hex(teks: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(teks),
  );
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// --- Rahasia server & enkripsi nilai tersimpan ---
//
// Ancaman temuan #3: satu kali baca catetamu.db membocorkan seluruh
// sesi, token undangan, dan kunci OCR. Karena itu nilai rahasia tidak
// lagi disimpan polos:
// - Token sesi & token undangan acara: hanya hash SHA-256-nya
//   ("sha256:<heks>"); nilai polos lama tetap dikenali (tidak diawali
//   "sha256:") dan di-upgrade ke hash saat pertama dipakai.
// - Kunci OCR & kunci_undangan: AES-GCM, format
//   "enc:v1:<iv heks>.<cipher heks>"; nilai polos lama dikenali dan
//   dibaca apa adanya sampai disimpan ulang.
// Kunci enkripsi diturunkan dari rahasia server yang SUDAH ADA —
// CATETAMU_KUNCI_PEMILIK (env, dipakai VPS) bila tersedia, kalau tidak
// dari kunci_undangan di DB (mode lokal tanpa kunci pemilik; di sana
// enkripsi hanya obfuscasi, karena kuncinya satu DB dengan datanya).
// Rotasi CATETAMU_KUNCI_PEMILIK membuat nilai terenkripsi tidak bisa
// dibuka — pulihkan nilai lama sebelum rotasi, atau simpan ulang kunci
// OCR dan buat ulang tautan undangan digital.

/** Panjang minimum kunci pemilik yang diterima server. */
export const PANJANG_MIN_KUNCI_PEMILIK = 32;

/** Placeholder contoh dari repo — bukan kunci, selalu ditolak. */
const PLACEHOLDER_KUNCI_PEMILIK = new Set([
  "GANTI-DENGAN-KUNCI-RAHASIA-PEMILIK",
  "ganti-dengan-kunci-acak-minimal-16-karakter",
  "ganti-dengan-kunci-acak-minimal-32-karakter",
]);

/** Kunci pemilik sah: bukan placeholder contoh dan cukup panjang. */
export function kunciPemilikSah(nilai: string): boolean {
  return (
    nilai.length >= PANJANG_MIN_KUNCI_PEMILIK &&
    !PLACEHOLDER_KUNCI_PEMILIK.has(nilai)
  );
}

function envServer(): Record<string, string | undefined> | undefined {
  try {
    return (
      globalThis as unknown as {
        process?: { env?: Record<string, string | undefined> };
      }
    ).process?.env;
  } catch {
    return undefined;
  }
}

/** Kunci pemilik dari env (kosong bila tidak diset / tidak sah). */
function kunciPemilikEnv(): string {
  const nilai = envServer()?.CATETAMU_KUNCI_PEMILIK ?? "";
  return kunciPemilikSah(nilai) ? nilai : "";
}

async function kunciAesDariRahasia(rahasia: string): Promise<CryptoKey> {
  const bahan = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`catetamu-enkripsi-v1:${rahasia}`),
  );
  return crypto.subtle.importKey("raw", bahan, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}

async function enkripsiDenganKunci(
  kunci: CryptoKey,
  teks: string,
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    kunci,
    new TextEncoder().encode(teks),
  );
  return `enc:v1:${heks(iv)}.${heks(new Uint8Array(data))}`;
}

async function dekripsiDenganKunci(
  kunci: CryptoKey,
  nilai: string,
): Promise<string | null> {
  const [ivHeks = "", dataHeks = ""] = nilai
    .slice("enc:v1:".length)
    .split(".");
  if (ivHeks.length !== 24 || dataHeks.length === 0) return null;
  try {
    const jelas = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: dariHeks(ivHeks) },
      kunci,
      dariHeks(dataHeks),
    );
    return new TextDecoder().decode(jelas);
  } catch {
    return null;
  }
}

/**
 * Buka nilai rahasia tersimpan: polos lama dikembalikan apa adanya,
 * "enc:v1:..." didekripsi (coba kunci pemilik dulu, lalu kunci turunan
 * kunci_undangan untuk nilai yang terenkripsi saat kunci pemilik belum
 * ada). null = terenkripsi tapi tidak bisa dibuka dengan kunci yang ada.
 */
export async function bukaKunciTersimpan(
  db: Db,
  nilai: string,
): Promise<string | null> {
  if (!nilai.startsWith("enc:v1:")) return nilai;
  const pemilik = kunciPemilikEnv();
  if (pemilik) {
    const jelas = await dekripsiDenganKunci(
      await kunciAesDariRahasia(pemilik),
      nilai,
    );
    if (jelas !== null) return jelas;
  }
  const undangan = await kunciUndangan(db).catch(() => null);
  if (!undangan) return null;
  return dekripsiDenganKunci(await kunciAesDariRahasia(undangan), nilai);
}

/** Enkripsi nilai rahasia untuk disimpan (polos lama di-upgrade di sini). */
async function enkripsiKunciTersimpan(
  db: Db,
  teks: string,
): Promise<string> {
  const pemilik = kunciPemilikEnv();
  const kunci = pemilik
    ? await kunciAesDariRahasia(pemilik)
    : await kunciAesDariRahasia(await kunciUndangan(db));
  return enkripsiDenganKunci(kunci, teks);
}

async function kunciUndangan(db: Db): Promise<string> {
  const ada = await ambilPengaturan(db, "kunci_undangan");
  if (ada) {
    if (!ada.startsWith("enc:v1:")) {
      // Nilai lama polos: enkripsi sekali bila ada kunci pemilik; tanpa
      // kunci pemilik tidak ada kunci independen untuk menguncinya.
      const pemilik = kunciPemilikEnv();
      if (pemilik) {
        await simpanPengaturan(
          db,
          "kunci_undangan",
          await enkripsiDenganKunci(
            await kunciAesDariRahasia(pemilik),
            ada,
          ),
        );
      }
      return ada;
    }
    // Terenkripsi: hanya kunci pemilik yang bisa membukanya. Jangan
    // pernah membuat kunci baru diam-diam di sini — itu mematikan semua
    // tautan undangan digital yang sudah beredar.
    const pemilik = kunciPemilikEnv();
    if (!pemilik) {
      throw new Error(
        "Kunci undangan tersimpan terenkripsi, tetapi kunci pemilik tidak tersedia. Pulihkan CATETAMU_KUNCI_PEMILIK yang sama seperti saat enkripsi.",
      );
    }
    const jelas = await dekripsiDenganKunci(
      await kunciAesDariRahasia(pemilik),
      ada,
    );
    if (jelas === null) {
      throw new Error(
        "Kunci undangan tidak bisa dibuka dengan kunci pemilik saat ini — kemungkinan kunci pemilik berubah. Pulihkan nilai CATETAMU_KUNCI_PEMILIK yang lama.",
      );
    }
    return jelas;
  }
  const baru = tokenAcak(40);
  const pemilik = kunciPemilikEnv();
  await simpanPengaturan(
    db,
    "kunci_undangan",
    pemilik
      ? await enkripsiDenganKunci(await kunciAesDariRahasia(pemilik), baru)
      : baru,
  );
  return baru;
}

// --- Hash token sesi & undangan acara ---
//
// Format tersimpan: "sha256:<heks 64>". Awalan membedakan hash dari
// token polos lama (32 / 12 karakter) tanpa menebak dari panjang.

export async function hashTokenSesi(token: string): Promise<string> {
  return `sha256:${await sha256Hex(`sesi:${token}`)}`;
}

async function hashTokenUndanganAcara(token: string): Promise<string> {
  return `sha256:${await sha256Hex(`undangan-acara:${token.trim().toUpperCase()}`)}`;
}

function adalahHashToken(nilai: string): boolean {
  return nilai.startsWith("sha256:") && nilai.length === 7 + 64;
}

/**
 * Cari sesi berdasarkan token yang dibawa klien: cocokkan hash dulu,
 * lalu token polos lama — bila ketemu polos, upgrade barisnya ke hash
 * sekali ini (pola yang sama dengan upgrade hash kata sandi lama).
 */
export async function cariSesi(db: Db, tokenMentah: string) {
  const hash = await hashTokenSesi(tokenMentah);
  let rows = await db
    .select()
    .from(schema.sesiPengguna)
    .where(eq(schema.sesiPengguna.token, hash));
  let sesi = rows[0];
  if (!sesi) {
    rows = await db
      .select()
      .from(schema.sesiPengguna)
      .where(eq(schema.sesiPengguna.token, tokenMentah));
    const lama = rows[0];
    // Hanya baris polos lama yang boleh cocok di sini: bila yang
    // tersimpan sudah berupa hash, berarti yang dibawa klien adalah
    // nilai hash curian dari DB — tolak, jangan "upgrade".
    if (lama && !adalahHashToken(lama.token)) {
      await db
        .update(schema.sesiPengguna)
        .set({ token: hash })
        .where(eq(schema.sesiPengguna.token, tokenMentah));
      sesi = { ...lama, token: hash };
    }
  }
  return sesi ?? null;
}

// ---------- Lupa kata sandi lewat email (SMTP) ----------
//
// Pengaturan SMTP diatur pemilik di Panel Pemilik dan disimpan sebagai
// JSON di tabel pengaturan (kunci "smtp_json"); kata sandi SMTP di
// dalamnya terenkripsi pola yang sama dengan kunci OCR dan tidak
// pernah dikirim balik ke klien. Tanpa SMTP terkonfigurasi, fitur
// lupa kata sandi diam saja (balasan tetap generik).

const keamananSmtp = z.enum(["starttls", "ssl", "tanpa"]);

const smtpSchema = z.object({
  host: z.string().trim().max(200),
  port: z.number().int().min(1).max(65535),
  pengguna: z.string().trim().max(200),
  pengirim: z.string().trim().max(200),
  keamanan: keamananSmtp,
});

type PengaturanSmtp = z.infer<typeof smtpSchema> & {
  kataSandiTersimpan: boolean;
};

async function ambilSmtpMentah(
  db: Db,
): Promise<(z.infer<typeof smtpSchema> & { kataSandiEnc: string }) | null> {
  const mentah = await ambilPengaturan(db, "smtp_json");
  if (!mentah) return null;
  try {
    const parsed = JSON.parse(mentah) as Record<string, unknown>;
    const dasar = smtpSchema.safeParse(parsed);
    if (!dasar.success) return null;
    return {
      ...dasar.data,
      kataSandiEnc:
        typeof parsed.kataSandiEnc === "string" ? parsed.kataSandiEnc : "",
    };
  } catch {
    return null;
  }
}

async function pengaturanSmtpUntukPemilik(
  db: Db,
): Promise<PengaturanSmtp> {
  const smtp = await ambilSmtpMentah(db);
  if (!smtp) {
    return {
      host: "",
      port: 587,
      pengguna: "",
      pengirim: "",
      keamanan: "starttls",
      kataSandiTersimpan: false,
    };
  }
  const { kataSandiEnc, ...dasar } = smtp;
  return { ...dasar, kataSandiTersimpan: kataSandiEnc.length > 0 };
}

/** SMTP siap kirim: host + pengirim terisi dan kata sandi bisa dibuka. */
async function smtpSiapKirim(db: Db) {
  const smtp = await ambilSmtpMentah(db);
  if (!smtp || !smtp.host || !smtp.pengirim) return null;
  let kataSandi = "";
  if (smtp.kataSandiEnc) {
    const jelas = await bukaKunciTersimpan(db, smtp.kataSandiEnc);
    if (jelas === null) return null;
    kataSandi = jelas;
  }
  return { ...smtp, kataSandi };
}

async function kirimEmailSmtp(
  smtp: NonNullable<Awaited<ReturnType<typeof smtpSiapKirim>>>,
  ke: string,
  subjek: string,
  teks: string,
): Promise<void> {
  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.keamanan === "ssl",
    requireTLS: smtp.keamanan === "starttls",
    ignoreTLS: smtp.keamanan === "tanpa",
    auth: smtp.pengguna
      ? { user: smtp.pengguna, pass: smtp.kataSandi }
      : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  try {
    await transporter.sendMail({
      from: smtp.pengirim,
      to: ke,
      subject: subjek,
      text: teks,
    });
  } finally {
    transporter.close();
  }
}

/** Pesan galat SMTP yang aman ditampilkan: tanpa kata sandi/kredensial. */
function pesanGalatSmtp(e: unknown): string {
  const mentah = e instanceof Error ? e.message : String(e);
  const bersih = mentah.replace(/\s+/g, " ").trim().slice(0, 200);
  return bersih
    ? `Pengiriman email gagal: ${bersih}`
    : "Pengiriman email gagal. Periksa pengaturan SMTP lalu coba lagi.";
}

async function hashTokenReset(token: string): Promise<string> {
  return `sha256:${await sha256Hex(`reset-sandi:${token}`)}`;
}

/**
 * Asal tautan reset HANYA dari konfigurasi server
 * (CATETAMU_URL_PUBLIK), tidak pernah dari klien: asal kiriman klien
 * dapat diarahkan penyerang ke domainnya sendiri sehingga email
 * resmi membawa token reset asli ke situs penyerang. Belum diatur =
 * null, dan email reset tidak dikirim (balasan tetap generik).
 * Hanya http/https polos yang diterima — tanpa kredensial, path,
 * query, atau hash.
 */
export function asalPublikServer(): string | null {
  const mentah = envServer()?.CATETAMU_URL_PUBLIK?.trim() ?? "";
  return mentah ? asalSah(mentah) : null;
}

function asalSah(asal: string): string | null {
  try {
    const url = new URL(asal.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    if (url.pathname !== "/" && url.pathname !== "") return null;
    if (url.search || url.hash) return null;
    return url.origin;
  } catch {
    return null;
  }
}

const ABJAD_TOKEN_UNDANGAN = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/**
 * Panjang bagian acak token tautan undangan yang baru (dengan maupun
 * tanpa awalan judul): 12 karakter dari abjad 31 ≈ 59 bit — tebakan
 * acak tidak lagi berpeluang mengenai salah satu token tamu.
 */
const PANJANG_TOKEN_UNDANGAN = 12;

/**
 * Kata judul yang dilewati saat membentuk awalan token — kata umum
 * yang tidak membedakan satu acara dari acara lain.
 */
const KATA_UMUM_JUDUL = new Set([
  "TASYAKURAN",
  "SYUKURAN",
  "ACARA",
  "MUHAMMAD",
  "MOHAMMAD",
]);

/**
 * Awalan token dari judul acara: hingga 2 kata bermakna pertama,
 * huruf besar, dipisah strip, maksimal 20 karakter. "Tasyakuran
 * Khitan Muhammad Virza Farzani" → "KHITAN-VIRZA". Kosong bila judul
 * tidak punya kata yang bisa dipakai — pemanggil memakai token acak.
 */
function slugJudulAcara(judul: string): string {
  const kata = judul
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .split("-")
    .filter(Boolean)
    .filter((k) => !KATA_UMUM_JUDUL.has(k))
    .slice(0, 2);
  let awalan = "";
  for (const k of kata) {
    const gabung = awalan ? `${awalan}-${k}` : k;
    if (gabung.length <= 20) {
      awalan = gabung;
      continue;
    }
    if (!awalan) awalan = k.slice(0, 20);
    break;
  }
  return awalan;
}

/** Menurunkan token utuh satu tautan undangan dari id + versinya. */
export async function turunkanTokenUndangan(
  db: Db,
  jenis: "u" | "t",
  id: number,
  versi: number,
  awalan: string | null = null,
  panjang: number = PANJANG_TOKEN_UNDANGAN,
): Promise<string> {
  const kunci = await kunciUndangan(db);
  const hex = await sha256Hex(`${kunci}|${jenis}|${id}|${versi}`);
  let token = "";
  for (let i = 0; i < panjang; i++) {
    const byte = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    token += ABJAD_TOKEN_UNDANGAN[byte % ABJAD_TOKEN_UNDANGAN.length] ?? "A";
  }
  // Dengan awalan judul, bagian acak penuh menjadi akhiran
  // (mis. "KHITAN-VIRZA-7X2K9M4P8Q3R"); tanpa awalan, token acak utuh.
  return awalan ? `${awalan}-${token}` : token;
}

/** Hash token sebagaimana tersimpan di basis data (untuk pencarian). */
export async function hashTokenUndangan(tokenMasukan: string): Promise<string> {
  const bersih = tokenMasukan.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  return sha256Hex(`token-undangan:${bersih}`);
}

/** Panjang token undangan acara (12 karakter, abjad yang sama). */
const PANJANG_TOKEN_UNDANGAN_ACARA = 12;

/** Masa berlaku token undangan acara baru: 30 hari. */
const MASA_TOKEN_UNDANGAN_ACARA_MS = 30 * 86_400_000;

/**
 * Token undangan acara diturunkan deterministik dari kunci rahasia
 * server + id acara + versi (pola yang sama dengan undangan digital):
 * yang tersimpan di DB hanya hash-nya, tapi pemilik tetap bisa
 * menampilkan/menyalin token aktif kapan pun.
 */
async function turunkanTokenUndanganAcara(
  db: Db,
  acaraId: number,
  versi: number,
): Promise<string> {
  const kunci = await kunciUndangan(db);
  const hex = await sha256Hex(`${kunci}|undangan-acara|${acaraId}|${versi}`);
  let token = "";
  for (let i = 0; i < PANJANG_TOKEN_UNDANGAN_ACARA; i++) {
    const byte = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    token += ABJAD_TOKEN_UNDANGAN[byte % ABJAD_TOKEN_UNDANGAN.length] ?? "A";
  }
  return token;
}

/** Token untuk ditampilkan ke pemilik: baris lama mengembalikan token polosnya. */
async function tokenUndanganAcaraTampil(
  db: Db,
  und: { token: string; acaraId: number; versiToken: number },
): Promise<string> {
  if (!adalahHashToken(und.token)) return und.token;
  return turunkanTokenUndanganAcara(db, und.acaraId, und.versiToken);
}

/**
 * Token untuk ditampilkan/disalin pemilik: undangan baru menampilkan
 * token mengikuti judul acara (awalan yang dibekukan saat token
 * dibuat, akhiran acak 12 karakter). Token lama yang sudah beredar
 * (akhiran 4 karakter, token polos 8 karakter, atau token 24 karakter
 * paling lama) tetap dikenali dan ditampilkan apa adanya agar
 * tautannya tidak mati; membuat ulang tautan menaikkannya ke format
 * baru. Tanpa rantai ini, token lama yang ditampilkan akan terpotong.
 */
export async function tokenUndanganTampil(
  db: Db,
  jenis: "u" | "t",
  id: number,
  versi: number,
  hashTersimpan: string,
  awalan: string | null,
): Promise<string> {
  const kandidat: Array<[string | null, number]> = awalan
    ? [
        [awalan, PANJANG_TOKEN_UNDANGAN],
        [awalan, 4], // akhiran lama sebelum diperpanjang
        [null, PANJANG_TOKEN_UNDANGAN],
        [null, 8],
        [null, 24],
      ]
    : [
        [null, PANJANG_TOKEN_UNDANGAN],
        [null, 8],
        [null, 24],
      ];
  for (const [aw, panjang] of kandidat) {
    const token = await turunkanTokenUndangan(db, jenis, id, versi, aw, panjang);
    if ((await hashTokenUndangan(token)) === hashTersimpan) return token;
  }
  return turunkanTokenUndangan(db, jenis, id, versi, awalan);
}

/**
 * Turunkan token undangan baru yang hash-nya belum dipakai baris lain;
 * bila bentrok (sangat jarang), naikkan versi sampai unik. Dipakai
 * saat membuat undangan/tamu baru dan saat membuat ulang tautan —
 * bukan saat menampilkan. Awalan mengikuti judul acara saat ini dan
 * wajib disimpan pemanggil ke awalan_token supaya tautan tidak
 * berubah bila judul acara diubah belakangan.
 */
async function tokenUndanganBaru(
  db: Db,
  jenis: "u" | "t",
  id: number,
  versiAwal: number,
  awalan: string | null = null,
): Promise<{ token: string; versi: number }> {
  let versi = versiAwal;
  for (;;) {
    const token = await turunkanTokenUndangan(db, jenis, id, versi, awalan);
    const hash = await hashTokenUndangan(token);
    const [diUndangan, diTamu] = await Promise.all([
      db
        .select({ id: schema.undanganDigital.id })
        .from(schema.undanganDigital)
        .where(eq(schema.undanganDigital.tokenHash, hash))
        .limit(1),
      db
        .select({ id: schema.tamuUndangan.id })
        .from(schema.tamuUndangan)
        .where(eq(schema.tamuUndangan.tokenHash, hash))
        .limit(1),
    ]);
    if (!diUndangan[0] && !diTamu[0]) return { token, versi };
    versi += 1;
  }
}

const statusRsvp = z.enum(["belum", "hadir", "tidak_hadir", "belum_pasti"]);

// Satu tamu pada daftar tamu undangan, lengkap dengan token personal,
// status RSVP, catatan tamu yang tertaut, dan saran penautan dari
// pencocokan nama pintar (acara + keluarga yang sama).
const tamuUndanganRingkas = z.object({
  id: z.number(),
  nama: z.string(),
  alamat: z.string(),
  orangId: z.number().nullable(),
  token: z.string(),
  rsvpStatus: statusRsvp,
  rsvpJumlah: z.number().nullable(),
  rsvpPesan: z.string().nullable(),
  rsvpPada: z.string().nullable(),
  catatan: z
    .object({ catatanId: z.number(), nominal: z.number() })
    .nullable(),
  saranCatatan: z
    .object({
      catatanId: z.number(),
      nama: z.string(),
      alamat: z.string(),
      nominal: z.number(),
      skor: z.number(),
    })
    .nullable(),
});

type UndanganRow = typeof schema.undanganDigital.$inferSelect;
type TamuUndanganRow = typeof schema.tamuUndangan.$inferSelect;

/** Undangan digital satu acara (paling baru), atau null bila belum dibuat. */
async function ambilUndanganAcara(
  db: Db,
  acaraId: number,
): Promise<UndanganRow | null> {
  const rows = await db
    .select()
    .from(schema.undanganDigital)
    .where(eq(schema.undanganDigital.acaraId, acaraId))
    .orderBy(desc(schema.undanganDigital.id));
  return rows[0] ?? null;
}

/**
 * Daftar tamu undangan lengkap untuk tampilan pemilik: token personal
 * diturunkan ulang, catatan tertaut dilengkapi nominalnya, dan tamu
 * yang belum tertaut mendapat SATU saran catatan terbaik dari
 * pencocokan nama pintar pada acara yang sama (skor ≥ 0,8). Penautan
 * saran bersifat serakah per skor tertinggi agar satu catatan tidak
 * disarankan ke dua tamu; keputusan akhir tetap di tangan pengguna.
 */
async function daftarTamuUndanganLengkap(
  db: Db,
  undangan: UndanganRow,
): Promise<z.infer<typeof tamuUndanganRingkas>[]> {
  const [tamuRows, catatanRows] = await Promise.all([
    db
      .select()
      .from(schema.tamuUndangan)
      .where(eq(schema.tamuUndangan.undanganId, undangan.id))
      .orderBy(asc(schema.tamuUndangan.id)),
    db
      .select()
      .from(schema.catatanTamu)
      .where(eq(schema.catatanTamu.acaraId, undangan.acaraId))
      .orderBy(asc(schema.catatanTamu.id)),
  ]);
  const catatanById = new Map(catatanRows.map((c) => [c.id, c]));
  const sudahTertaut = new Set(
    tamuRows
      .map((t) => t.catatanId)
      .filter((x): x is number => x !== null && catatanById.has(x)),
  );
  // Pasangan kandidat (tamu belum tertaut × catatan belum tertaut).
  const pasangan: {
    tamuId: number;
    catatanId: number;
    skor: number;
  }[] = [];
  for (const t of tamuRows) {
    if (t.catatanId !== null && catatanById.has(t.catatanId)) continue;
    for (const c of catatanRows) {
      if (sudahTertaut.has(c.id)) continue;
      const skor =
        normalisasi(t.alamat) === "" && normalisasi(c.alamat) === ""
          ? kemiripan(t.nama, c.nama)
          : skorCocok(t.nama, t.alamat, c.nama, c.alamat);
      if (skor >= AMBANG_SKOR_MIRIP) {
        pasangan.push({ tamuId: t.id, catatanId: c.id, skor });
      }
    }
  }
  pasangan.sort((a, b) => b.skor - a.skor);
  const saranPerTamu = new Map<number, (typeof pasangan)[number]>();
  const catatanTerpakai = new Set<number>();
  for (const p of pasangan) {
    if (saranPerTamu.has(p.tamuId) || catatanTerpakai.has(p.catatanId)) {
      continue;
    }
    saranPerTamu.set(p.tamuId, p);
    catatanTerpakai.add(p.catatanId);
  }
  const hasil: z.infer<typeof tamuUndanganRingkas>[] = [];
  for (const t of tamuRows) {
    const tertaut =
      t.catatanId !== null ? catatanById.get(t.catatanId) : undefined;
    const saran = saranPerTamu.get(t.id);
    const saranRow = saran ? catatanById.get(saran.catatanId) : undefined;
    hasil.push({
      id: t.id,
      nama: t.nama,
      alamat: t.alamat,
      orangId: t.orangId,
      token: await tokenUndanganTampil(
        db,
        "t",
        t.id,
        t.versiToken,
        t.tokenHash,
        t.awalanToken,
      ),
      rsvpStatus: t.rsvpStatus,
      rsvpJumlah: t.rsvpJumlah,
      rsvpPesan: t.rsvpPesan,
      rsvpPada: t.rsvpPada ? t.rsvpPada.toISOString() : null,
      catatan: tertaut
        ? { catatanId: tertaut.id, nominal: tertaut.nominal }
        : null,
      saranCatatan:
        saran && saranRow
          ? {
              catatanId: saranRow.id,
              nama: saranRow.nama,
              alamat: saranRow.alamat,
              nominal: saranRow.nominal,
              skor: Math.round(saran.skor * 100),
            }
          : null,
    });
  }
  return hasil;
}

/**
 * Konteks pemilik acara untuk mengelola undangan digital: anggota yang
 * membantu acara tidak mengelola undangan (sama seperti undangan
 * anggota pada PRD 5.14).
 */
async function konteksPemilikUndangan(
  db: Db,
  tokenSesi: string | undefined,
  keluargaAktifId: number | undefined,
  acaraId: number,
): Promise<{ ac: typeof schema.acara.$inferSelect }> {
  const konteks = await resolveKonteks(db, tokenSesi, keluargaAktifId);
  const { acara: ac, peran } = await aksesAcara(db, konteks, acaraId);
  if (peran === "anggota") {
    throw new Error(
      "Hanya pemilik acara yang dapat mengelola undangan digital acara ini.",
    );
  }
  return { ac };
}

/** Apakah keluarga pemilik acara punya paket berbayar aktif untuk acara ini. */
async function premiumUndanganAktif(
  db: Db,
  ac: typeof schema.acara.$inferSelect,
): Promise<boolean> {
  return (await paketBerlakuUntukAcara(db, ac.id, ac.keluargaId)) !== null;
}

/**
 * Menyelesaikan token publik (tautan umum undangan ATAU tautan personal
 * satu tamu) menjadi undangan + tamu terkait. Dipakai halaman undangan
 * publik yang dibuka tamu TANPA login: token itulah aksesnya, dan yang
 * dikembalikan hanya isi undangan — tidak pernah nominal, riwayat,
 * atau data keluarga lain (PRD 5.11).
 */
async function selesaikanTokenPublik(
  db: Db,
  tokenMasukan: string,
): Promise<{ undangan: UndanganRow; tamu: TamuUndanganRow | null } | null> {
  if (tokenMasukan.replace(/[^A-Za-z0-9]/g, "") === "") return null;
  const hash = await hashTokenUndangan(tokenMasukan);
  const uRows = await db
    .select()
    .from(schema.undanganDigital)
    .where(eq(schema.undanganDigital.tokenHash, hash));
  if (uRows[0]) return { undangan: uRows[0], tamu: null };
  const tRows = await db
    .select()
    .from(schema.tamuUndangan)
    .where(eq(schema.tamuUndangan.tokenHash, hash));
  const tamu = tRows[0];
  if (!tamu) return null;
  const undanganRows = await db
    .select()
    .from(schema.undanganDigital)
    .where(eq(schema.undanganDigital.id, tamu.undanganId));
  const undangan = undanganRows[0];
  if (!undangan) return null;
  return { undangan, tamu };
}

// ---------- Tahap 3: akun, sesi, dan konteks akses ----------

// Bidang sesi yang boleh dikirim klien pada aksi data: token login
// (kosong/absen = pemilik perangkat pada keluarga bawaan, perilaku
// Tahap 1–2) dan keluarga aktif yang dipilih akun yang login.
const sesiOpsional = {
  tokenSesi: z.string().max(200).optional(),
  keluargaAktifId: z.number().int().positive().optional(),
};

const profilAkun = z.object({
  penggunaId: z.number(),
  nama: z.string(),
  email: z.string(),
  keluargaId: z.number(),
  keluargaNama: z.string(),
});

const keanggotaanRingkas = z.object({
  anggotaId: z.number(),
  acaraId: z.number(),
  acaraNama: z.string(),
  acaraTanggal: z.string(),
  keluargaId: z.number(),
  keluargaNama: z.string(),
  status: z.enum(["menunggu", "aktif", "ditolak", "dicabut"]),
});

const pengumumanItem = z.object({
  id: z.number(),
  judul: z.string(),
  isi: z.string(),
  sasaran: z.enum(["semua", "paket", "keluarga"]),
  sasaranPaket: z.string().nullable(),
  sasaranKeluargaId: z.number().nullable(),
  mulaiPada: z.string(),
  berhentiPada: z.string().nullable(),
  dibuatPada: z.string(),
});

const statusTiket = z.enum(["baru", "ditangani", "menunggu_pengguna", "selesai"]);
const kategoriTiket = z.enum(["akun", "paket", "scan", "fitur", "lainnya"]);

const tiketRingkas = z.object({
  id: z.number(),
  keluargaId: z.number(),
  keluargaNama: z.string(),
  namaPengaju: z.string(),
  judul: z.string(),
  kategori: kategoriTiket,
  uraian: z.string(),
  status: statusTiket,
  persetujuan: z.enum(["belum", "diminta", "disetujui", "ditolak"]),
  durasiAksesJam: z.number().nullable(),
  aksesBerakhirPada: z.string().nullable(),
  aksesDukunganAktif: z.boolean(),
  dibuatPada: z.string(),
  diperbaruiPada: z.string(),
  balasan: z.array(
    z.object({
      id: z.number(),
      penulis: z.enum(["pengguna", "pemilik"]),
      isi: z.string(),
      dibuatPada: z.string(),
    }),
  ),
});

interface PenggunaRow {
  id: number;
  nama: string;
  email: string;
  keluargaId: number;
}

// Pertahanan berlapis untuk aksi pemilik: gerbang di standalone/server.ts
// sudah memeriksa cookie pemilik, tapi tiap handler pemilik juga
// memeriksa penanda `pemilik` yang dipasang server per-permintaan.
// Di prototipe Muse penanda itu tidak ada — gerbang ada di luar aksi —
// jadi tanpa penanda, fungsi ini tidak menolak apa pun.
function wajibPemilik(ctx: Ctx): void {
  const penanda = (ctx as unknown as { pemilik?: unknown }).pemilik;
  if (penanda === undefined) return;
  if (penanda !== true) {
    throw new Error("Aksi ini khusus pemilik aplikasi.");
  }
}

/**
 * Konteks akses satu permintaan. `perangkat` = tanpa login: pemilik
 * perangkat atas keluarga bawaan (perilaku Tahap 1–2, akses penuh ke
 * keluarga bawaan saja). `pemilik` = akun login atas keluarganya
 * sendiri. `anggota` = akun login yang sedang membuka keluarga lain
 * yang mengundangnya; acaraDiizinkan membatasi ke acara yang
 * mengundangnya saja (null = tanpa batas di dalam keluarga aktif).
 */
interface Konteks {
  pengguna: PenggunaRow | null;
  keluargaAktifId: number;
  peran: "perangkat" | "pemilik" | "anggota";
  acaraDiizinkan: Set<number> | null;
  /** Kunci identitas untuk catatan penutup pengumuman dsb. */
  kunciPengguna: string;
}

function heks(b: Uint8Array): string {
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

function dariHeks(s: string): Uint8Array {
  const hasil = new Uint8Array(s.length / 2);
  for (let i = 0; i < hasil.length; i++)
    hasil[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return hasil;
}

// Hash lama (SHA-256 sekali jalan, format "salt:hash") — hanya dipakai
// untuk memverifikasi akun lama sekali, lalu di-upgrade saat login.
async function hashKataSandi(kataSandi: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${kataSandi}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return heks(new Uint8Array(digest));
}

// Hash baru: PBKDF2-SHA-256, 600.000 iterasi, salt 16 byte acak.
// Format tersimpan: "pbkdf2:<salt heks>:<hash heks>".
const ITERASI_PBKDF2 = 600_000;

async function hashKataSandiBaru(kataSandi: string): Promise<string> {
  const garam = new Uint8Array(16);
  crypto.getRandomValues(garam);
  const kunci = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(kataSandi),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const turunan = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: garam.buffer as ArrayBuffer, iterations: ITERASI_PBKDF2, hash: "SHA-256" },
    kunci,
    256,
  );
  return `pbkdf2:${heks(garam)}:${heks(new Uint8Array(turunan))}`;
}

async function verifikasiKataSandi(
  kataSandi: string,
  tersimpan: string,
): Promise<boolean> {
  if (tersimpan.startsWith("pbkdf2:")) {
    const [, garamHeks = "", hashTersimpan = ""] = tersimpan.split(":");
    const garam = dariHeks(garamHeks);
    const kunci = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(kataSandi),
      "PBKDF2",
      false,
      ["deriveBits"],
    );
    const turunan = await crypto.subtle.deriveBits(
      { name: "PBKDF2", salt: garam.buffer as ArrayBuffer, iterations: ITERASI_PBKDF2, hash: "SHA-256" },
      kunci,
      256,
    );
    const a = heks(new Uint8Array(turunan));
    if (a.length !== hashTersimpan.length) return false;
    let beda = 0;
    for (let i = 0; i < a.length; i++) beda |= a.charCodeAt(i) ^ hashTersimpan.charCodeAt(i);
    return beda === 0;
  }
  const [salt = "", hashTersimpan = ""] = tersimpan.split(":");
  return (await hashKataSandi(kataSandi, salt)) === hashTersimpan;
}

// Token acak memakai CSPRNG (crypto.getRandomValues), bukan
// Math.random() — token sesi, salt, dan token undangan tidak boleh
// bisa diprediksi dari output yang teramati.
function tokenAcak(panjang: number): string {
  const abjad = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const acak = new Uint8Array(panjang);
  crypto.getRandomValues(acak);
  let hasil = "";
  for (let i = 0; i < panjang; i++) {
    hasil += abjad[(acak[i] ?? 0) % abjad.length] ?? "A";
  }
  return hasil;
}

// Magic-byte gambar: string MIME dari klien tidak bisa dipercaya, jadi
// isi byte diperiksa sebelum berkas disimpan. JPEG diawali FF D8 FF,
// PNG diawali 89 50 4E 47 ("…PNG"). 4 byte pertama cukup untuk keduanya.
function adalahGambarJpegAtauPng(bytes: Buffer, mimeType: string): boolean {
  if (bytes.length < 4) return false;
  if (mimeType === "image/jpeg") {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47
    );
  }
  return false;
}

export async function penggunaDariSesi(
  db: Db,
  tokenSesi?: string,
): Promise<PenggunaRow | null> {
  if (!tokenSesi) return null;
  const sesi = await cariSesi(db, tokenSesi);
  if (!sesi || sesi.berakhirPada.getTime() <= Date.now()) return null;
  const rows = await db
    .select()
    .from(schema.pengguna)
    .where(eq(schema.pengguna.id, sesi.penggunaId));
  const p = rows[0];
  if (!p) return null;
  // Keluarga yang dinonaktifkan: sesi lama tidak lagi berkuasa,
  // bukan hanya login baru yang ditolak. (setFamilyStatus juga
  // mencabut baris sesinya; pemeriksaan ini pertahanan berlapis.)
  const kel = await db
    .select({ status: schema.keluarga.status })
    .from(schema.keluarga)
    .where(eq(schema.keluarga.id, p.keluargaId));
  if (kel[0]?.status === "dinonaktifkan") return null;
  return { id: p.id, nama: p.nama, email: p.email, keluargaId: p.keluargaId };
}

async function namaKeluarga(db: Db, keluargaId: number): Promise<string> {
  const rows = await db
    .select()
    .from(schema.keluarga)
    .where(eq(schema.keluarga.id, keluargaId));
  return rows[0]?.nama ?? "Keluarga";
}

/** Peran satu aktor pada satu keluarga sasaran + daftar acara anggota. */
async function peranPadaKeluarga(
  db: Db,
  pengguna: PenggunaRow | null,
  keluargaId: number,
): Promise<{
  peran: "perangkat" | "pemilik" | "anggota" | null;
  acaraDiizinkan: Set<number> | null;
}> {
  if (!pengguna) {
    return keluargaId === KELUARGA
      ? { peran: "perangkat", acaraDiizinkan: null }
      : { peran: null, acaraDiizinkan: null };
  }
  if (pengguna.keluargaId === keluargaId) {
    return { peran: "pemilik", acaraDiizinkan: null };
  }
  const anggota = await db
    .select()
    .from(schema.anggotaAcara)
    .where(
      and(
        eq(schema.anggotaAcara.penggunaId, pengguna.id),
        eq(schema.anggotaAcara.keluargaId, keluargaId),
        eq(schema.anggotaAcara.status, "aktif"),
      ),
    );
  if (anggota.length === 0) return { peran: null, acaraDiizinkan: null };
  return {
    peran: "anggota",
    acaraDiizinkan: new Set(anggota.map((a) => a.acaraId)),
  };
}

/** Menyelesaikan konteks akses dari token sesi + pilihan keluarga aktif. */
async function resolveKonteks(
  db: Db,
  tokenSesi?: string,
  keluargaAktifId?: number,
): Promise<Konteks> {
  const pengguna = await penggunaDariSesi(db, tokenSesi);
  if (!pengguna) {
    return {
      pengguna: null,
      keluargaAktifId: KELUARGA,
      peran: "perangkat",
      acaraDiizinkan: null,
      kunciPengguna: "perangkat",
    };
  }
  const aktif = keluargaAktifId ?? pengguna.keluargaId;
  const { peran, acaraDiizinkan } = await peranPadaKeluarga(db, pengguna, aktif);
  if (!peran || peran === "perangkat") {
    throw new Error(
      "Kamu tidak memiliki akses ke keluarga tersebut. Beralihlah ke keluargamu sendiri atau keluarga yang mengundangmu.",
    );
  }
  return {
    pengguna,
    keluargaAktifId: aktif,
    peran,
    acaraDiizinkan,
    kunciPengguna: String(pengguna.id),
  };
}

/**
 * Memeriksa akses aktor ke satu acara. Galatnya selalu "tidak
 * ditemukan" agar keberadaan data keluarga lain tidak bocor (FR-34).
 */
async function aksesAcara(
  db: Db,
  konteks: Konteks,
  acaraId: number,
): Promise<{
  acara: typeof schema.acara.$inferSelect;
  peran: "perangkat" | "pemilik" | "anggota";
}> {
  const rows = await db
    .select()
    .from(schema.acara)
    .where(eq(schema.acara.id, acaraId));
  const ac = rows[0];
  if (!ac) throw new Error("Acara tidak ditemukan.");
  if (konteks.keluargaAktifId === ac.keluargaId) {
    if (
      konteks.peran === "anggota" &&
      konteks.acaraDiizinkan &&
      !konteks.acaraDiizinkan.has(ac.id)
    ) {
      throw new Error("Acara tidak ditemukan.");
    }
    return { acara: ac, peran: konteks.peran };
  }
  // Keluarga aktif berbeda (mis. membuka acara dari daftar "acara yang
  // dibantu"): nilai peran terhadap keluarga pemilik acara itu.
  const { peran, acaraDiizinkan } = await peranPadaKeluarga(
    db,
    konteks.pengguna,
    ac.keluargaId,
  );
  if (!peran || peran === "perangkat") {
    throw new Error("Acara tidak ditemukan.");
  }
  if (peran === "anggota" && acaraDiizinkan && !acaraDiizinkan.has(ac.id)) {
    throw new Error("Acara tidak ditemukan.");
  }
  return { acara: ac, peran };
}

/** Konteks untuk keluarga pemilik satu acara (dipakai aksi per acara). */
async function konteksUntukAcara(
  db: Db,
  tokenSesi: string | undefined,
  acaraRow: typeof schema.acara.$inferSelect,
): Promise<Konteks> {
  const pengguna = await penggunaDariSesi(db, tokenSesi);
  const { peran, acaraDiizinkan } = await peranPadaKeluarga(
    db,
    pengguna,
    acaraRow.keluargaId,
  );
  if (!peran) throw new Error("Acara tidak ditemukan.");
  if (
    peran === "anggota" &&
    acaraDiizinkan &&
    !acaraDiizinkan.has(acaraRow.id)
  ) {
    throw new Error("Acara tidak ditemukan.");
  }
  return {
    pengguna,
    keluargaAktifId: acaraRow.keluargaId,
    peran,
    acaraDiizinkan,
    kunciPengguna: pengguna ? String(pengguna.id) : "perangkat",
  };
}

async function catatLogPemilik(
  db: Db,
  tindakan: string,
  keluargaId: number | null,
  rincian: string,
) {
  await db.insert(schema.logTindakanPemilik).values({
    tindakan,
    keluargaId,
    rincian,
  });
}

/** Daftar keanggotaan satu akun (semua status), lengkap dengan nama acara/keluarga. */
async function daftarKeanggotaan(
  db: Db,
  penggunaId: number,
): Promise<z.infer<typeof keanggotaanRingkas>[]> {
  const rows = await db
    .select()
    .from(schema.anggotaAcara)
    .where(eq(schema.anggotaAcara.penggunaId, penggunaId))
    .orderBy(desc(schema.anggotaAcara.createdAt), desc(schema.anggotaAcara.id));
  const hasil: z.infer<typeof keanggotaanRingkas>[] = [];
  for (const r of rows) {
    const acaraRows = await db
      .select()
      .from(schema.acara)
      .where(eq(schema.acara.id, r.acaraId));
    const ac = acaraRows[0];
    if (!ac) continue;
    hasil.push({
      anggotaId: r.id,
      acaraId: r.acaraId,
      acaraNama: ac.nama,
      acaraTanggal: ac.tanggal,
      keluargaId: r.keluargaId,
      keluargaNama: await namaKeluarga(db, r.keluargaId),
      status: r.status,
    });
  }
  return hasil;
}

/** Melengkapi baris tiket bantuan dengan nama keluarga dan seluruh balasannya. */
async function lengkapiTiket(
  db: Db,
  rows: (typeof schema.tiketBantuan.$inferSelect)[],
): Promise<z.infer<typeof tiketRingkas>[]> {
  const hasil: z.infer<typeof tiketRingkas>[] = [];
  for (const t of rows) {
    const balasan = await db
      .select()
      .from(schema.balasanTiket)
      .where(eq(schema.balasanTiket.tiketId, t.id))
      .orderBy(asc(schema.balasanTiket.id));
    hasil.push({
      id: t.id,
      keluargaId: t.keluargaId,
      keluargaNama: await namaKeluarga(db, t.keluargaId),
      namaPengaju: t.namaPengaju,
      judul: t.judul,
      kategori: t.kategori,
      uraian: t.uraian,
      status: t.status,
      persetujuan: t.persetujuan,
      durasiAksesJam: t.durasiAksesJam,
      aksesBerakhirPada: t.aksesBerakhirPada
        ? t.aksesBerakhirPada.toISOString()
        : null,
      aksesDukunganAktif:
        t.persetujuan === "disetujui" &&
        t.aksesBerakhirPada !== null &&
        t.aksesBerakhirPada.getTime() > Date.now(),
      dibuatPada: t.createdAt.toISOString(),
      diperbaruiPada: t.updatedAt.toISOString(),
      balasan: balasan.map((b) => ({
        id: b.id,
        penulis: b.penulis,
        isi: b.isi,
        dibuatPada: b.createdAt.toISOString(),
      })),
    });
  }
  return hasil;
}

const LABEL_JENIS_ACARA: Record<string, string> = {
  hajatan: "Hajatan",
  khitanan: "Khitanan",
  pernikahan: "Pernikahan",
  ulang_tahun: "Ulang Tahun",
  lainnya: "Lainnya",
};

function labelTanggal(iso: string): string {
  const [y = "", m = "", d = ""] = iso.split("-");
  const bulan = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
  ];
  const mi = Number.parseInt(m, 10);
  return `${Number.parseInt(d, 10)} ${bulan[mi - 1] ?? m} ${y}`;
}

function slugNama(nama: string): string {
  return nama.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "acara";
}

/**
 * Mengumpulkan data ekspor (PRD 5.13) sesuai konteks akses: satu acara
 * bila acaraId diisi, atau seluruh acara keluarga aktif. Anggota hanya
 * dapat mengekspor acara yang mengundangnya dan hanya bila pemilik
 * acara mengizinkan ekspor untuk anggota.
 */
async function kumpulkanEkspor(
  db: Db,
  konteks: Konteks,
  acaraId: number | null,
): Promise<{ data: DataEkspor; slug: string }> {
  const dibuat = new Date();
  // "Diekspor: ..." memakai zona Asia/Jakarta, bukan zona server (UTC)
  // — kalau tidak, ekspor yang diunduh pukul 01:xx WIB tertulis tanggal
  // kemarin.
  const dibuatPadaLabel = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(dibuat);
  if (acaraId !== null) {
    const { acara: ac, peran } = await aksesAcara(db, konteks, acaraId);
    if (peran === "anggota" && !ac.anggotaBolehEkspor) {
      throw new Error(
        "Pemilik acara belum mengizinkan anggota mengekspor data acara ini. Minta pemilik acara untuk mengekspornya.",
      );
    }
    const catatan = await db
      .select()
      .from(schema.catatanTamu)
      .where(eq(schema.catatanTamu.acaraId, ac.id))
      .orderBy(asc(schema.catatanTamu.id));
    return {
      slug: slugNama(ac.nama),
      data: {
        keluargaNama: await namaKeluarga(db, ac.keluargaId),
        dibuatPadaLabel,
        acara: [
          {
            nama: ac.nama,
            jenisLabel: LABEL_JENIS_ACARA[ac.jenis] ?? ac.jenis,
            tanggalLabel: labelTanggal(ac.tanggal),
            lokasi: ac.lokasi,
            catatan: catatan.map((c) => ({
              nama: c.nama,
              alamat: c.alamat,
              nominal: c.nominal,
            })),
            total: catatan.reduce((a, c) => a + c.nominal, 0),
          },
        ],
        rangkumanOrang: null,
      },
    };
  }
  const kid = konteks.keluargaAktifId;
  let acaraRows = await semuaAcara(db, kid);
  if (konteks.acaraDiizinkan) {
    acaraRows = acaraRows.filter((a) => konteks.acaraDiizinkan?.has(a.id));
  }
  if (konteks.peran === "anggota") {
    acaraRows = acaraRows.filter((a) => a.anggotaBolehEkspor);
    if (acaraRows.length === 0) {
      throw new Error(
        "Belum ada acara yang mengizinkan ekspor untuk anggota. Minta pemilik acara untuk mengizinkannya dari halaman acara.",
      );
    }
  }
  const idSet = new Set(acaraRows.map((a) => a.id));
  const catatanRows = (await semuaCatatan(db, kid)).filter((c) =>
    idSet.has(c.acaraId),
  );
  const perAcara = new Map<number, typeof catatanRows>();
  for (const c of catatanRows) {
    const arr = perAcara.get(c.acaraId) ?? [];
    arr.push(c);
    perAcara.set(c.acaraId, arr);
  }
  const ringkasan = await bangunRingkasanOrang(
    db,
    kid,
    konteks.peran === "anggota" ? idSet : (konteks.acaraDiizinkan ?? undefined),
  );
  return {
    slug: "semua-data",
    data: {
      keluargaNama: await namaKeluarga(db, kid),
      dibuatPadaLabel,
      acara: acaraRows.map((a) => {
        const baris = perAcara.get(a.id) ?? [];
        return {
          nama: a.nama,
          jenisLabel: LABEL_JENIS_ACARA[a.jenis] ?? a.jenis,
          tanggalLabel: labelTanggal(a.tanggal),
          lokasi: a.lokasi,
          catatan: baris.map((c) => ({
            nama: c.nama,
            alamat: c.alamat,
            nominal: c.nominal,
          })),
          total: baris.reduce((x, c) => x + c.nominal, 0),
        };
      }),
      rangkumanOrang: [...ringkasan]
        .sort((a, b) => b.totalNominal - a.totalNominal)
        .map((r) => ({
          nama: r.nama,
          alamat: r.alamat,
          jumlahAcara: r.jumlahAcara,
          totalNominal: r.totalNominal,
        })),
    },
  };
}

// ---------- Aksi ----------

export const Actions = {
  getDashboard: defineAction({
    description:
      "Ringkasan dashboard CATETAMU: total acara, total catatan tamu, total nominal, pemakaian scan, dan daftar acara beserta jumlah tamu dan total nominalnya. Bila pengirim login sebagai anggota keluarga lain, angka dan daftar dibatasi pada acara yang mengundangnya; acara pada keluarga lain yang ia bantu aktif ditampilkan terpisah pada acaraDibantu.",
    request: z.object({ ...sesiOpsional }),
    response: z.object({
      peran: z.enum(["perangkat", "pemilik", "anggota"]),
      keluargaAktifId: z.number(),
      keluargaAktifNama: z.string(),
      totalAcara: z.number(),
      totalCatatan: z.number(),
      totalNominal: z.number(),
      totalOrang: z.number(),
      scanTerpakai: z.number(),
      batasScanGratis: z.number(),
      paketAktif: z
        .object({
          paketNama: z.string(),
          jenis: jenisPaket,
          acaraNama: z.string().nullable(),
          aktifSampai: z.string(),
        })
        .nullable(),
      acara: z.array(acaraRingkas),
      acaraTerdekat: acaraRingkas.nullable(),
      tamuTerbaru: z.array(
        z.object({
          catatanId: z.number(),
          nama: z.string(),
          alamat: z.string(),
          nominal: z.number(),
          acaraId: z.number(),
          acaraNama: z.string(),
        }),
      ),
      acaraDibantu: z.array(keanggotaanRingkas),
      drafScan: z.array(
        drafScanRingkas.extend({
          acaraId: z.number(),
          acaraNama: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const konteks = await resolveKonteks(
        db,
        args.tokenSesi,
        args.keluargaAktifId,
      );
      const kid = konteks.keluargaAktifId;
      const [acaraSemua, catatanSemua, terpakai, batas, drafRows, langganan] =
        await Promise.all([
          semuaAcara(db, kid),
          semuaCatatan(db, kid),
          scanTerpakai(db, kid),
          batasScanGratis(db),
          daftarDrafScan(db, undefined, kid),
          daftarLangganan(db, kid),
        ]);
      const acaraRows = konteks.acaraDiizinkan
        ? acaraSemua.filter((a) => konteks.acaraDiizinkan?.has(a.id))
        : acaraSemua;
      const catatanRows = konteks.acaraDiizinkan
        ? catatanSemua.filter((c) => konteks.acaraDiizinkan?.has(c.acaraId))
        : catatanSemua;
      const acaraDibantu = konteks.pengguna
        ? (await daftarKeanggotaan(db, konteks.pengguna.id)).filter(
            (k) => k.status === "aktif" && k.keluargaId !== kid,
          )
        : [];
      const aktifPertama = langganan.find((l) => l.masihAktif) ?? null;
      const perAcara = new Map<number, { jumlah: number; total: number }>();
      let totalNominal = 0;
      const orangUnik = new Set<number>();
      for (const c of catatanRows) {
        totalNominal += c.nominal;
        orangUnik.add(c.orangId);
        const p = perAcara.get(c.acaraId) ?? { jumlah: 0, total: 0 };
        p.jumlah += 1;
        p.total += c.nominal;
        perAcara.set(c.acaraId, p);
      }
      const daftar = acaraRows.map((a) => ({
        id: a.id,
        nama: a.nama,
        jenis: a.jenis,
        tanggal: a.tanggal,
        lokasi: a.lokasi,
        jumlahTamu: perAcara.get(a.id)?.jumlah ?? 0,
        totalNominal: perAcara.get(a.id)?.total ?? 0,
      }));
      const hariIni = new Date().toISOString().slice(0, 10);
      const mendatang = daftar
        .filter((a) => a.tanggal >= hariIni)
        .sort((a, b) => a.tanggal.localeCompare(b.tanggal));
      const acaraById = new Map(acaraSemua.map((a) => [a.id, a]));
      const drafTampil = konteks.acaraDiizinkan
        ? drafRows.filter((d) => konteks.acaraDiizinkan?.has(d.acaraId))
        : drafRows;
      return {
        peran: konteks.peran,
        keluargaAktifId: kid,
        keluargaAktifNama: await namaKeluarga(db, kid),
        totalAcara: acaraRows.length,
        totalCatatan: catatanRows.length,
        totalNominal,
        totalOrang: orangUnik.size,
        scanTerpakai: terpakai,
        batasScanGratis: batas,
        paketAktif: aktifPertama
          ? {
              paketNama: aktifPertama.paketNama,
              jenis: aktifPertama.jenis,
              acaraNama: aktifPertama.acaraNama,
              aktifSampai: aktifPertama.aktifSampai,
            }
          : null,
        acara: daftar,
        acaraTerdekat: mendatang[0] ?? null,
        tamuTerbaru: [...catatanRows]
          .sort((a, b) => b.id - a.id)
          .slice(0, 8)
          .map((c) => ({
            catatanId: c.id,
            nama: c.nama,
            alamat: c.alamat,
            nominal: c.nominal,
            acaraId: c.acaraId,
            acaraNama: acaraById.get(c.acaraId)?.nama ?? "Acara",
          })),
        acaraDibantu,
        drafScan: drafTampil.map((d) => ({
          scanId: d.scanId,
          jumlahBaris: d.jumlahBaris,
          dibuatPada: d.dibuatPada,
          acaraId: d.acaraId,
          acaraNama: acaraById.get(d.acaraId)?.nama ?? "Acara",
        })),
      };
    },
  }),

  createEvent: defineAction({
    description:
      "Membuat acara baru (nama, jenis, tanggal, lokasi, catatan). Acara selalu dibuat pada keluarga milik akun yang login sendiri — tidak pernah pada keluarga yang ia bantu sebagai anggota — agar kedua ruang data tetap terpisah (PRD 5.14).",
    request: z.object({
      nama: z.string().trim().min(1).max(120),
      jenis: jenisAcara,
      tanggal: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal harus format YYYY-MM-DD"),
      lokasi: z.string().trim().max(160).optional(),
      catatan: z.string().trim().max(400).optional(),
      ...sesiOpsional,
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const pengguna = await penggunaDariSesi(db, args.tokenSesi);
      const keluargaId = pengguna ? pengguna.keluargaId : KELUARGA;
      const hasil = await db
        .insert(schema.acara)
        .values({
          keluargaId,
          nama: args.nama,
          jenis: args.jenis,
          tanggal: args.tanggal,
          lokasi: args.lokasi ? args.lokasi : null,
          catatan: args.catatan ? args.catatan : null,
        })
        .returning({ id: schema.acara.id });
      const row = hasil[0];
      if (!row) throw new Error("Acara gagal dibuat.");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  updateEvent: defineAction({
    description:
      "Mengubah data acara yang sudah ada. Hanya pemilik acara (atau pemilik perangkat untuk keluarga bawaan) yang dapat mengubahnya; anggota keluarga tidak dapat mengubah acara yang ia bantu.",
    request: z.object({
      id: z.number().int().positive(),
      nama: z.string().trim().min(1).max(120),
      jenis: jenisAcara,
      tanggal: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal harus format YYYY-MM-DD"),
      lokasi: z.string().trim().max(160).optional(),
      catatan: z.string().trim().max(400).optional(),
      ...sesiOpsional,
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const konteks = await resolveKonteks(db, args.tokenSesi, args.keluargaAktifId);
      const { peran } = await aksesAcara(db, konteks, args.id);
      if (peran === "anggota") {
        throw new Error(
          "Sebagai anggota, kamu tidak dapat mengubah acara ini. Minta pemilik acara yang mengubahnya.",
        );
      }
      await db
        .update(schema.acara)
        .set({
          nama: args.nama,
          jenis: args.jenis,
          tanggal: args.tanggal,
          lokasi: args.lokasi ? args.lokasi : null,
          catatan: args.catatan ? args.catatan : null,
        })
        .where(eq(schema.acara.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteEvent: defineAction({
    description:
      "Menghapus acara beserta seluruh catatan tamu dan draf scan di dalamnya. Hanya pemilik acara yang dapat menghapus; anggota keluarga tidak dapat.",
    request: z.object({
      id: z.number().int().positive(),
      ...sesiOpsional,
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const konteks = await resolveKonteks(db, args.tokenSesi, args.keluargaAktifId);
      const { acara: acTarget, peran } = await aksesAcara(db, konteks, args.id);
      if (peran === "anggota") {
        throw new Error(
          "Sebagai anggota, kamu tidak dapat menghapus acara ini. Minta pemilik acara yang menghapusnya.",
        );
      }
      const scans = await db
        .select()
        .from(schema.hasilScan)
        .where(eq(schema.hasilScan.acaraId, args.id));
      for (const s of scans) {
        if (s.fotoBlobKey) await ctx.blobs.delete(s.fotoBlobKey);
        await db
          .delete(schema.barisDrafScan)
          .where(eq(schema.barisDrafScan.scanId, s.id));
      }
      await db
        .delete(schema.hasilScan)
        .where(eq(schema.hasilScan.acaraId, args.id));
      await db
        .delete(schema.catatanTamu)
        .where(eq(schema.catatanTamu.acaraId, args.id));
      // Paket sekali pakai yang terikat pada acara ini ikut terhapus;
      // riwayat permintaan pembelian dipertahankan, tautan acaranya
      // dilepas agar tidak menggantung.
      await db
        .delete(schema.langgananAktif)
        .where(eq(schema.langgananAktif.acaraId, args.id));
      await db
        .update(schema.permintaanPembelian)
        .set({ acaraId: null })
        .where(eq(schema.permintaanPembelian.acaraId, args.id));
      // Keanggotaan dan tautan undangan acara ini ikut dibersihkan.
      await db
        .delete(schema.anggotaAcara)
        .where(eq(schema.anggotaAcara.acaraId, args.id));
      await db
        .delete(schema.undanganAcara)
        .where(eq(schema.undanganAcara.acaraId, args.id));
      await db.delete(schema.acara).where(eq(schema.acara.id, args.id));
      // Bersihkan orang yang tidak lagi punya catatan apa pun.
      const sisa = await semuaCatatan(db, acTarget.keluargaId);
      const terpakai = new Set(sisa.map((c) => c.orangId));
      const orangRows = await semuaOrang(db, acTarget.keluargaId);
      for (const o of orangRows) {
        if (!terpakai.has(o.id)) {
          await db.delete(schema.orang).where(eq(schema.orang.id, o.id));
        }
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  getEventDetail: defineAction({
    description:
      "Detail satu acara: data acara, daftar catatan tamu (Nama, Alamat, Nominal), dan ringkasan acara. Setiap catatan membawa siapa penginputnya dan apakah pengirim boleh mengubahnya — anggota keluarga hanya boleh mengubah data yang dia input sendiri (PRD 5.14).",
    request: z.object({
      id: z.number().int().positive(),
      ...sesiOpsional,
    }),
    response: z.object({
      peran: z.enum(["perangkat", "pemilik", "anggota"]),
      keluargaNama: z.string(),
      anggotaBolehEkspor: z.boolean(),
      acara: z.object({
        id: z.number(),
        nama: z.string(),
        jenis: jenisAcara,
        tanggal: z.string(),
        lokasi: z.string().nullable(),
        catatan: z.string().nullable(),
      }),
      catatan: z.array(
        z.object({
          id: z.number(),
          orangId: z.number(),
          nama: z.string(),
          alamat: z.string(),
          nominal: z.number(),
          penginputId: z.number().nullable(),
          penginputNama: z.string().nullable(),
          bolehUbah: z.boolean(),
          // Tautan ke tamu undangan digital (PRD 5.11): bila catatan ini
          // sudah ditautkan ke tamu undangan acara ini, status RSVP-nya
          // tampil di samping catatan.
          tamuUndanganId: z.number().nullable(),
          rsvpStatus: statusRsvp.nullable(),
        }),
      ),
      ringkasan: z.object({
        jumlahTamu: z.number(),
        totalNominal: z.number(),
        rataRata: z.number(),
        tertinggi: z.number(),
        terendah: z.number(),
      }),
      drafScan: z.array(drafScanRingkas),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.acara)
        .where(eq(schema.acara.id, args.id));
      const ac = rows[0];
      if (!ac) throw new Error("Acara tidak ditemukan.");
      const konteks = await resolveKonteks(db, args.tokenSesi, args.keluargaAktifId);
      const { peran } = await aksesAcara(db, konteks, ac.id);
      const catatan = await db
        .select()
        .from(schema.catatanTamu)
        .where(eq(schema.catatanTamu.acaraId, args.id))
        .orderBy(asc(schema.catatanTamu.id));
      const tamuUndanganRows = await db
        .select()
        .from(schema.tamuUndangan)
        .where(eq(schema.tamuUndangan.acaraId, args.id));
      const rsvpPerCatatan = new Map(
        tamuUndanganRows
          .filter((t) => t.catatanId !== null)
          .map((t) => [t.catatanId as number, t]),
      );
      const draf = await daftarDrafScan(db, args.id, ac.keluargaId);
      const nominals = catatan.map((c) => c.nominal);
      const total = nominals.reduce((a, b) => a + b, 0);
      const penginputRows = await db.select().from(schema.pengguna);
      const namaPenginput = new Map(penginputRows.map((p) => [p.id, p.nama]));
      const sayaId = konteks.pengguna?.id ?? null;
      return {
        peran,
        keluargaNama: await namaKeluarga(db, ac.keluargaId),
        anggotaBolehEkspor: ac.anggotaBolehEkspor,
        acara: {
          id: ac.id,
          nama: ac.nama,
          jenis: ac.jenis,
          tanggal: ac.tanggal,
          lokasi: ac.lokasi,
          catatan: ac.catatan,
        },
        catatan: catatan.map((c) => ({
          id: c.id,
          orangId: c.orangId,
          nama: c.nama,
          alamat: c.alamat,
          nominal: c.nominal,
          penginputId: c.penginputPenggunaId,
          penginputNama:
            c.penginputPenggunaId !== null
              ? (namaPenginput.get(c.penginputPenggunaId) ?? null)
              : null,
          // Pemilik acara / pemilik perangkat boleh mengubah semua;
          // anggota hanya data yang dia input sendiri (PRD 5.14).
          bolehUbah:
            peran !== "anggota" ||
            (sayaId !== null && c.penginputPenggunaId === sayaId),
          tamuUndanganId: rsvpPerCatatan.get(c.id)?.id ?? null,
          rsvpStatus: rsvpPerCatatan.get(c.id)?.rsvpStatus ?? null,
        })),
        ringkasan: {
          jumlahTamu: catatan.length,
          totalNominal: total,
          rataRata:
            catatan.length > 0 ? Math.round(total / catatan.length) : 0,
          tertinggi: nominals.length > 0 ? Math.max(...nominals) : 0,
          terendah: nominals.length > 0 ? Math.min(...nominals) : 0,
        },
        drafScan: draf.map((d) => ({
          scanId: d.scanId,
          jumlahBaris: d.jumlahBaris,
          dibuatPada: d.dibuatPada,
        })),
      };
    },
  }),

  findMatches: defineAction({
    description:
      "Pencocokan nama pintar: mencari orang yang sudah tercatat dengan nama dan alamat mirip, lengkap dengan riwayat pemberiannya, agar pengguna dapat menautkan data baru ke orang yang sama. Untuk anggota keluarga, kandidat dibatasi pada acara yang mengundangnya.",
    request: z.object({
      nama: z.string().trim().min(1).max(120),
      alamat: z.string().trim().max(200),
      ...sesiOpsional,
    }),
    response: z.object({ kandidat: z.array(kandidatCocok) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const konteks = await resolveKonteks(db, args.tokenSesi, args.keluargaAktifId);
      const kandidat = await cariKandidat(
        db,
        args.nama,
        args.alamat,
        5,
        konteks.keluargaAktifId,
        konteks.acaraDiizinkan ?? undefined,
      );
      return { kandidat };
    },
  }),

  createEntry: defineAction({
    description:
      "Menambah satu catatan tamu secara manual (Nama, Alamat, Nominal) ke sebuah acara; dapat ditautkan ke orang yang sudah ada lewat orangId. Penginput dicatat dari sesi login agar aturan ubah/hapus data sendiri dapat ditegakkan (PRD 5.14).",
    request: z.object({
      acaraId: z.number().int().positive(),
      nama: z.string().trim().min(1).max(120),
      alamat: z.string().trim().min(1).max(200),
      nominal: z.number().int().min(0).max(2_000_000_000),
      orangId: z.number().int().positive().nullable().optional(),
      ...sesiOpsional,
    }),
    response: z.object({ id: z.number(), orangId: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const konteks = await resolveKonteks(db, args.tokenSesi, args.keluargaAktifId);
      const { acara: ac } = await aksesAcara(db, konteks, args.acaraId);
      const kid = ac.keluargaId;
      let orangId = args.orangId ?? null;
      if (orangId !== null) {
        const ada = await db
          .select()
          .from(schema.orang)
          .where(
            and(
              eq(schema.orang.id, orangId),
              eq(schema.orang.keluargaId, kid),
            ),
          );
        if (!ada[0]) throw new Error("Orang yang ditautkan tidak ditemukan.");
      } else {
        const baru = await db
          .insert(schema.orang)
          .values({
            keluargaId: kid,
            nama: args.nama,
            alamat: args.alamat,
          })
          .returning({ id: schema.orang.id });
        const row = baru[0];
        if (!row) throw new Error("Data gagal disimpan.");
        orangId = row.id;
      }
      const hasil = await db
        .insert(schema.catatanTamu)
        .values({
          keluargaId: kid,
          acaraId: args.acaraId,
          orangId,
          nama: args.nama,
          alamat: args.alamat,
          nominal: args.nominal,
          penginputPenggunaId: konteks.pengguna?.id ?? null,
        })
        .returning({ id: schema.catatanTamu.id });
      const row = hasil[0];
      if (!row) throw new Error("Data gagal disimpan.");
      ctx.invalidateQueries();
      return { id: row.id, orangId };
    },
  }),

  updateEntry: defineAction({
    description:
      "Mengubah catatan tamu yang sudah tersimpan (Nama, Alamat, terutama Nominal). Anggota keluarga hanya dapat mengubah data yang dia input sendiri; pemilik acara dapat mengubah semua (PRD 5.14).",
    request: z.object({
      id: z.number().int().positive(),
      nama: z.string().trim().min(1).max(120),
      alamat: z.string().trim().min(1).max(200),
      nominal: z.number().int().min(0).max(2_000_000_000),
      ...sesiOpsional,
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.catatanTamu)
        .where(eq(schema.catatanTamu.id, args.id));
      const target = rows[0];
      if (!target) throw new Error("Catatan tidak ditemukan.");
      const acaraRows = await db
        .select()
        .from(schema.acara)
        .where(eq(schema.acara.id, target.acaraId));
      const ac = acaraRows[0];
      if (!ac) throw new Error("Catatan tidak ditemukan.");
      const konteks = await konteksUntukAcara(db, args.tokenSesi, ac);
      if (
        konteks.peran === "anggota" &&
        target.penginputPenggunaId !== konteks.pengguna?.id
      ) {
        throw new Error(
          "Sebagai anggota, kamu hanya dapat mengubah data yang kamu input sendiri. Minta pemilik acara atau penginput data ini untuk mengubahnya.",
        );
      }
      await db
        .update(schema.catatanTamu)
        .set({ nama: args.nama, alamat: args.alamat, nominal: args.nominal })
        .where(eq(schema.catatanTamu.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteEntry: defineAction({
    description:
      "Menghapus satu catatan tamu dari sebuah acara. Anggota keluarga hanya dapat menghapus data yang dia input sendiri; pemilik acara dapat menghapus semua (PRD 5.14).",
    request: z.object({
      id: z.number().int().positive(),
      ...sesiOpsional,
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.catatanTamu)
        .where(eq(schema.catatanTamu.id, args.id));
      const target = rows[0];
      if (!target) throw new Error("Catatan tidak ditemukan.");
      const acaraRows = await db
        .select()
        .from(schema.acara)
        .where(eq(schema.acara.id, target.acaraId));
      const ac = acaraRows[0];
      if (!ac) throw new Error("Catatan tidak ditemukan.");
      const konteks = await konteksUntukAcara(db, args.tokenSesi, ac);
      if (
        konteks.peran === "anggota" &&
        target.penginputPenggunaId !== konteks.pengguna?.id
      ) {
        throw new Error(
          "Sebagai anggota, kamu hanya dapat menghapus data yang kamu input sendiri. Minta pemilik acara atau penginput data ini untuk menghapusnya.",
        );
      }
      await db
        .delete(schema.catatanTamu)
        .where(eq(schema.catatanTamu.id, args.id));
      const sisa = await db
        .select()
        .from(schema.catatanTamu)
        .where(eq(schema.catatanTamu.orangId, target.orangId));
      if (sisa.length === 0) {
        await db
          .delete(schema.orang)
          .where(eq(schema.orang.id, target.orangId));
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  searchGuests: defineAction({
    description:
      "Mencari tamu berdasarkan nama dan/atau alamat di seluruh acara keluarga aktif; hasil dikelompokkan per orang dengan rincian nominal per acara dan totalnya. Untuk anggota keluarga, pencarian dibatasi pada acara yang mengundangnya.",
    request: z.object({
      query: z.string().trim().max(120),
      ...sesiOpsional,
    }),
    response: z.object({ hasil: z.array(orangRingkasan) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      if (!args.query) return { hasil: [] };
      const konteks = await resolveKonteks(db, args.tokenSesi, args.keluargaAktifId);
      const kid = konteks.keluargaAktifId;
      let semua = await bangunRingkasanOrang(
        db,
        kid,
        konteks.acaraDiizinkan ?? undefined,
      );
      let catatanSemua = await semuaCatatan(db, kid);
      if (konteks.acaraDiizinkan) {
        // Anggota: data yang dicari ada di keluarga pemilik acara yang
        // dibantunya, bukan di keluarganya sendiri — bangun ringkasan
        // tambahan dari keluarga pemilik tiap acara yang diizinkan.
        const acaraRows = await db
          .select()
          .from(schema.acara)
          .where(inArray(schema.acara.id, [...konteks.acaraDiizinkan]));
        const pemilikIds = [
          ...new Set(acaraRows.map((a) => a.keluargaId)),
        ].filter((id) => id !== kid);
        for (const pid of pemilikIds) {
          semua = [
            ...semua,
            ...(await bangunRingkasanOrang(
              db,
              pid,
              konteks.acaraDiizinkan,
            )),
          ];
          catatanSemua = [...catatanSemua, ...(await semuaCatatan(db, pid))];
        }
      }
      const catatanRows = konteks.acaraDiizinkan
        ? catatanSemua.filter((c) => konteks.acaraDiizinkan?.has(c.acaraId))
        : catatanSemua;
      const snapshotPerOrang = new Map<number, { nama: string; alamat: string }[]>();
      for (const c of catatanRows) {
        const arr = snapshotPerOrang.get(c.orangId) ?? [];
        arr.push({ nama: c.nama, alamat: c.alamat });
        snapshotPerOrang.set(c.orangId, arr);
      }
      const dinilai = semua
        .map((r) => {
          let skor = Math.max(
            kemiripan(args.query, r.nama),
            kemiripan(args.query, r.alamat),
            kemiripan(args.query, `${r.nama} ${r.alamat}`),
          );
          // Query seluruhnya angka berarti mencari nominal: cocokkan
          // persis dengan nominal salah satu catatannya.
          if (/^\d+$/.test(args.query.trim())) {
            const angka = Number.parseInt(args.query.trim(), 10);
            if (r.rincian.some((x) => x.nominal === angka)) skor = 1;
          }
          for (const s of snapshotPerOrang.get(r.orangId) ?? []) {
            skor = Math.max(
              skor,
              kemiripan(args.query, s.nama),
              kemiripan(args.query, s.alamat),
              kemiripan(args.query, `${s.nama} ${s.alamat}`),
            );
          }
          return { r, skor };
        })
        .filter((x) => x.skor >= 0.3)
        .sort((a, b) => b.skor - a.skor || b.r.totalNominal - a.r.totalNominal);
      return { hasil: dinilai.map((x) => x.r) };
    },
  }),

  getPersonDetail: defineAction({
    description:
      "Detail satu orang: seluruh riwayat pemberiannya di semua acara beserta totalnya. Untuk anggota keluarga, riwayat dibatasi pada acara yang mengundangnya.",
    request: z.object({
      orangId: z.number().int().positive(),
      ...sesiOpsional,
    }),
    response: z.object({ orang: orangRingkasan }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const konteks = await resolveKonteks(db, args.tokenSesi, args.keluargaAktifId);
      const semua = await bangunRingkasanOrang(
        db,
        konteks.keluargaAktifId,
        konteks.acaraDiizinkan ?? undefined,
      );
      const orang = semua.find((r) => r.orangId === args.orangId);
      if (!orang) throw new Error("Orang tidak ditemukan.");
      return { orang };
    },
  }),

  getSummary: defineAction({
    description:
      "Menu Rangkuman: total nominal per orang dari seluruh acara keluarga aktif (dapat diurutkan) dan ringkasan per acara (jumlah tamu, total, rata-rata, tertinggi, terendah). Untuk anggota keluarga, rangkuman dibatasi pada acara yang mengundangnya.",
    request: z.object({
      urut: z.enum(["total", "nama", "kehadiran"]).default("total"),
      ...sesiOpsional,
    }),
    response: z.object({
      perOrang: z.array(orangRingkasan),
      perAcara: z.array(
        acaraRingkas.extend({
          rataRata: z.number(),
          tertinggi: z.number(),
          terendah: z.number(),
        }),
      ),
      grandTotal: z.number(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const konteks = await resolveKonteks(db, args.tokenSesi, args.keluargaAktifId);
      const kid = konteks.keluargaAktifId;
      const [perOrang, acaraSemua, catatanSemua] = await Promise.all([
        bangunRingkasanOrang(db, kid, konteks.acaraDiizinkan ?? undefined),
        semuaAcara(db, kid),
        semuaCatatan(db, kid),
      ]);
      const acaraRows = konteks.acaraDiizinkan
        ? acaraSemua.filter((a) => konteks.acaraDiizinkan?.has(a.id))
        : acaraSemua;
      const catatanRows = konteks.acaraDiizinkan
        ? catatanSemua.filter((c) => konteks.acaraDiizinkan?.has(c.acaraId))
        : catatanSemua;
      const terurut = [...perOrang].sort((a, b) => {
        if (args.urut === "nama") return a.nama.localeCompare(b.nama);
        if (args.urut === "kehadiran") return b.jumlahAcara - a.jumlahAcara;
        return b.totalNominal - a.totalNominal;
      });
      const perAcaraMap = new Map<number, number[]>();
      for (const c of catatanRows) {
        const arr = perAcaraMap.get(c.acaraId) ?? [];
        arr.push(c.nominal);
        perAcaraMap.set(c.acaraId, arr);
      }
      const perAcara = acaraRows.map((a) => {
        const noms = perAcaraMap.get(a.id) ?? [];
        const total = noms.reduce((x, y) => x + y, 0);
        return {
          id: a.id,
          nama: a.nama,
          jenis: a.jenis,
          tanggal: a.tanggal,
          lokasi: a.lokasi,
          jumlahTamu: noms.length,
          totalNominal: total,
          rataRata: noms.length > 0 ? Math.round(total / noms.length) : 0,
          tertinggi: noms.length > 0 ? Math.max(...noms) : 0,
          terendah: noms.length > 0 ? Math.min(...noms) : 0,
        };
      });
      return {
        perOrang: terurut,
        perAcara,
        grandTotal: catatanRows.reduce((a, c) => a + c.nominal, 0),
      };
    },
  }),

  scanPhoto: defineAction({
    description:
      "Memindai satu foto halaman buku tamu: foto disimpan, dibaca mesin ekstraksi tulisan, dan hasilnya dikembalikan sebagai draf baris Nama/Alamat/Nominal beserta kandidat pencocokan nama pintar per baris. Belum tersimpan sebagai data final. Bila foto yang sama persis sudah pernah dipindai, foto tidak dibaca ulang dan tidak memakai kuota: hasil berisi peringatan duplikatFoto, kecuali pengguna memilih tetap melanjutkan (abaikanFotoSama).",
    request: z.object({
      acaraId: z.number().int().positive(),
      dataBase64: z.string().min(1).max(20_000_000),
      mimeType: z.string().max(40),
      abaikanFotoSama: z.boolean().default(false),
      ...sesiOpsional,
    }),
    response: z.object({
      scanId: z.number().nullable(),
      fotoUrl: z.string().nullable(),
      scanTerpakai: z.number(),
      batasScanGratis: z.number(),
      baris: z.array(barisScan),
      duplikatFoto: duplikatFoto.nullable(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      if (args.mimeType !== "image/jpeg" && args.mimeType !== "image/png") {
        throw new Error("Format foto harus JPG atau PNG.");
      }
      const acaraRows = await db
        .select()
        .from(schema.acara)
        .where(eq(schema.acara.id, args.acaraId));
      const acScan = acaraRows[0];
      if (!acScan) throw new Error("Acara tidak ditemukan.");
      // Akses: pemilik acara, pemilik perangkat, atau anggota aktif
      // acara ini. Kuota scan dihitung dari keluarga pemilik acara.
      const konteks = await konteksUntukAcara(db, args.tokenSesi, acScan);
      const kid = acScan.keluargaId;

      const sidikJari = hashFoto(args.dataBase64);
      const fotoSama = await cariFotoSama(db, sidikJari, kid);
      const batas = await batasScanGratis(db);
      if (fotoSama && !args.abaikanFotoSama) {
        // Foto yang sama persis sudah pernah dipindai: jangan baca ulang
        // dan jangan pakai kuota halaman scan.
        return {
          scanId: null,
          fotoUrl: null,
          scanTerpakai: await scanTerpakai(db, kid),
          batasScanGratis: batas,
          baris: [],
          duplikatFoto: fotoSama,
        };
      }
      const blobKey = `scan/${Date.now()}-${tokenAcak(8)}`;
      const bytes = Buffer.from(args.dataBase64, "base64");
      if (!adalahGambarJpegAtauPng(bytes, args.mimeType)) {
        throw new Error("Format foto harus JPG atau PNG.");
      }
      // Reservasi kuota atomik di ledger SEBELUM OCR berbayar dipanggil:
      // scan paralel tidak sama-sama lolos, dan baris ledger tidak
      // hilang saat draf/acara dihapus. Kuota gratis habis: scan tetap
      // boleh bila ada paket berbayar yang berlaku untuk acara ini.
      const ledgerId = await reservasiKuotaOcr(db, {
        keluargaId: kid,
        acaraId: args.acaraId,
        jenis: "scan",
      });
      if (ledgerId === null) {
        throw new Error(
          `Batas halaman scan gratis (${batas} halaman) sudah tercapai dan belum ada paket berbayar yang aktif untuk acara ini. Beli paket di menu Pengaturan → Paket Berbayar — bayar via transfer bank, lalu paket diaktifkan setelah pemilik aplikasi memverifikasi — atau lanjutkan dengan Tambah Manual.`,
        );
      }
      await ctx.blobs.put(blobKey, bytes, { contentType: args.mimeType });

      let barisBersih: BarisEkstrak[];
      try {
        barisBersih = await ekstrakBarisFoto(ctx, args.dataBase64, args.mimeType);
      } catch (e) {
        // OCR gagal total: reservasi ditandai gagal dan tidak
        // terhitung kuota (baris ledger tetap ada sebagai catatan).
        await selesaikanReservasiOcr(db, ledgerId, "gagal");
        await ctx.blobs.delete(blobKey);
        // Sebab asli (mis. key OCR belum diatur / semua jalur OCR gagal)
        // diteruskan apa adanya supaya pengguna tahu kenapa, bukan pesan
        // generik yang sama untuk semua kegagalan.
        const sebab = e instanceof Error ? e.message : "";
        throw new Error(
          `Foto belum berhasil dibaca.${sebab ? ` Penyebab: ${sebab.slice(0, 600)}` : ""} Coba foto ulang dengan cahaya cukup dan posisi tegak lurus, atau gunakan Tambah Manual.`,
        );
      }

      const scanRows = await db
        .insert(schema.hasilScan)
        .values({
          keluargaId: kid,
          acaraId: args.acaraId,
          fotoBlobKey: blobKey,
          fotoHash: sidikJari,
          status: "draf",
          jumlahBaris: barisBersih.length,
        })
        .returning({ id: schema.hasilScan.id });
      const scan = scanRows[0];
      if (!scan) {
        await selesaikanReservasiOcr(db, ledgerId, "gagal");
        await ctx.blobs.delete(blobKey);
        throw new Error("Hasil scan gagal disimpan sebagai draf.");
      }
      await selesaikanReservasiOcr(db, ledgerId, "selesai", scan.id);
      // Baris draf disimpan di server sejak sekarang, agar draf dapat
      // ditutup dan dibuka lagi kapan pun sebelum dikonfirmasi.
      await simpanBarisDraf(db, scan.id, barisBersih, kid);
      const baris = await denganKandidat(
        db,
        barisBersih,
        kid,
        konteks.peran === "anggota"
          ? new Set([args.acaraId])
          : undefined,
      );
      const fotoUrl = await ctx.blobs.getUrl(blobKey);
      ctx.invalidateQueries();
      return {
        scanId: scan.id,
        fotoUrl,
        scanTerpakai: await scanTerpakai(db, kid),
        batasScanGratis: batas,
        baris,
        duplikatFoto: fotoSama,
      };
    },
  }),

  getScanDraft: defineAction({
    description:
      "Membuka kembali satu draf scan yang belum dikonfirmasi: baris-baris Nama/Alamat/Nominal yang tersimpan di server beserta foto aslinya dan kandidat pencocokan nama pintar per baris.",
    request: z.object({
      scanId: z.number().int().positive(),
      ...sesiOpsional,
    }),
    response: z.object({
      scanId: z.number(),
      acaraId: z.number(),
      fotoUrl: z.string().nullable(),
      jumlahBaris: z.number(),
      baris: z.array(barisScan),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const scan = await ambilDrafScan(db, args.scanId);
      const acaraRows = await db
        .select()
        .from(schema.acara)
        .where(eq(schema.acara.id, scan.acaraId));
      const ac = acaraRows[0];
      if (!ac) throw new Error("Draf scan tidak ditemukan.");
      const konteks = await konteksUntukAcara(db, args.tokenSesi, ac);
      const rows = await db
        .select()
        .from(schema.barisDrafScan)
        .where(eq(schema.barisDrafScan.scanId, scan.id))
        .orderBy(asc(schema.barisDrafScan.id));
      const baris = await denganKandidat(
        db,
        rows.map((r) => ({
          nama: r.nama,
          alamat: r.alamat,
          nominal: r.nominal,
          yakin: r.yakin,
        })),
        scan.keluargaId,
        konteks.peran === "anggota" ? new Set([scan.acaraId]) : undefined,
      );
      return {
        scanId: scan.id,
        acaraId: scan.acaraId,
        fotoUrl: scan.fotoBlobKey
          ? await ctx.blobs.getUrl(scan.fotoBlobKey)
          : null,
        jumlahBaris: scan.jumlahBaris,
        baris,
      };
    },
  }),

  updateScanDraft: defineAction({
    description:
      "Menyimpan perubahan baris-baris sebuah draf scan (hasil periksa/koreksi pengguna) ke server tanpa mengonfirmasinya, agar draf tetap dapat dibuka lagi nanti.",
    request: z.object({
      scanId: z.number().int().positive(),
      ...sesiOpsional,
      baris: z
        .array(
          z.object({
            nama: z.string().trim().max(120),
            alamat: z.string().trim().max(200),
            nominal: z.number().int().min(0).max(2_000_000_000).nullable(),
            yakin: z.boolean(),
          }),
        )
        .max(200),
    }),
    response: z.object({ ok: z.boolean(), jumlahBaris: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const scan = await ambilDrafScan(db, args.scanId);
      const acaraRows = await db
        .select()
        .from(schema.acara)
        .where(eq(schema.acara.id, scan.acaraId));
      const ac = acaraRows[0];
      if (!ac) throw new Error("Draf scan tidak ditemukan.");
      await konteksUntukAcara(db, args.tokenSesi, ac);
      const bersih = args.baris.filter(
        (b) => b.nama !== "" || b.alamat !== "" || b.nominal !== null,
      );
      await simpanBarisDraf(db, scan.id, bersih, scan.keluargaId);
      ctx.invalidateQueries();
      return { ok: true, jumlahBaris: bersih.length };
    },
  }),

  reextractDraft: defineAction({
    description:
      "Membaca ulang foto TERSIMPAN dari sebuah draf scan (foto dibaca server dari penyimpanan berkasnya sendiri, bukan kiriman klien), lalu menyimpan hasilnya sebagai baris draf. Baca ulang memakai OCR berbayar dan terhitung kuota yang sama seperti scan baru.",
    request: z.object({
      scanId: z.number().int().positive(),
      // Kolom lama dari klien lama (dataBase64/mimeType) diabaikan:
      // foto yang dibaca selalu foto tersimpan milik draf ini.
      ...sesiOpsional,
    }),
    response: z.object({ baris: z.array(barisScan) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const scan = await ambilDrafScan(db, args.scanId);
      const acaraRows = await db
        .select()
        .from(schema.acara)
        .where(eq(schema.acara.id, scan.acaraId));
      const ac = acaraRows[0];
      if (!ac) throw new Error("Draf scan tidak ditemukan.");
      const konteks = await konteksUntukAcara(db, args.tokenSesi, ac);
      if (!scan.fotoBlobKey) {
        throw new Error(
          "Foto tersimpan draf ini tidak ada lagi. Buang draf ini dan pindai ulang fotonya.",
        );
      }
      // Foto dibaca dari penyimpanan server berdasarkan kunci blob
      // draf ini — klien tidak bisa menyodorkan foto lain untuk
      // dibaca gratis lewat jalur baca ulang.
      const ambil = (
        ctx.blobs as unknown as {
          get?: (
            key: string,
          ) => Promise<{ bytes: Uint8Array; contentType: string } | null>;
        }
      ).get;
      const berkas = ambil ? await ambil(scan.fotoBlobKey) : null;
      if (!berkas) {
        throw new Error(
          "Foto tersimpan draf ini tidak dapat dibaca server. Buang draf ini dan pindai ulang fotonya.",
        );
      }
      const mimeType =
        berkas.contentType === "image/png" ? "image/png" : "image/jpeg";
      const dataBase64 = Buffer.from(berkas.bytes).toString("base64");
      if (!adalahGambarJpegAtauPng(Buffer.from(berkas.bytes), mimeType)) {
        throw new Error("Foto tersimpan draf ini bukan JPG atau PNG.");
      }
      // Baca ulang terhitung kuota: reservasi atomik yang sama
      // seperti scan baru, sebelum OCR berbayar dipanggil.
      const batas = await batasScanGratis(db);
      const ledgerId = await reservasiKuotaOcr(db, {
        keluargaId: scan.keluargaId,
        acaraId: scan.acaraId,
        scanId: scan.id,
        jenis: "baca_ulang",
      });
      if (ledgerId === null) {
        throw new Error(
          `Batas halaman scan gratis (${batas} halaman) sudah tercapai dan belum ada paket berbayar yang aktif untuk acara ini. Beli paket di menu Pengaturan → Paket Berbayar — bayar via transfer bank, lalu paket diaktifkan setelah pemilik aplikasi memverifikasi — atau lanjutkan dengan Tambah Manual.`,
        );
      }
      let barisBersih: BarisEkstrak[];
      try {
        barisBersih = await ekstrakBarisFoto(ctx, dataBase64, mimeType);
      } catch (e) {
        await selesaikanReservasiOcr(db, ledgerId, "gagal");
        // Sebab asli diteruskan apa adanya (sama seperti scan baru).
        const sebab = e instanceof Error ? e.message : "";
        throw new Error(
          `Foto tersimpan belum berhasil dibaca ulang.${sebab ? ` Penyebab: ${sebab.slice(0, 600)}` : ""} Coba lagi sebentar, atau buang draf ini dan pindai ulang fotonya.`,
        );
      }
      await selesaikanReservasiOcr(db, ledgerId, "selesai", scan.id);
      // Draf lama belum punya sidik jari foto; lengkapi sekarang agar foto
      // yang sama dapat dikenali bila diunggah lagi nanti.
      if (!scan.fotoHash) {
        await db
          .update(schema.hasilScan)
          .set({ fotoHash: hashFoto(dataBase64) })
          .where(eq(schema.hasilScan.id, scan.id));
      }
      await simpanBarisDraf(db, scan.id, barisBersih, scan.keluargaId);
      const baris = await denganKandidat(
        db,
        barisBersih,
        scan.keluargaId,
        konteks.peran === "anggota" ? new Set([scan.acaraId]) : undefined,
      );
      ctx.invalidateQueries();
      return { baris };
    },
  }),

  checkScanDuplicates: defineAction({
    description:
      "Memeriksa baris-baris hasil scan yang akan disimpan terhadap data yang sudah tersimpan dalam keluarga yang sama — di acara yang sama maupun acara lain — dan terhadap baris lain di dalam daftar yang sama, agar pengguna diperingatkan sebelum menyimpan data ganda.",
    request: z.object({
      scanId: z.number().int().positive(),
      ...sesiOpsional,
      baris: z
        .array(
          z.object({
            nama: z.string().trim().min(1).max(120),
            alamat: z.string().trim().max(200),
            nominal: z.number().int().min(0).max(2_000_000_000),
          }),
        )
        .min(1)
        .max(200),
    }),
    response: z.object({ duplikat: z.array(duplikatBaris) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const scan = await ambilDrafScan(db, args.scanId);
      const acaraRows = await db
        .select()
        .from(schema.acara)
        .where(eq(schema.acara.id, scan.acaraId));
      const ac = acaraRows[0];
      if (!ac) throw new Error("Draf scan tidak ditemukan.");
      await konteksUntukAcara(db, args.tokenSesi, ac);
      const duplikat = await periksaDuplikatBaris(
        db,
        scan.acaraId,
        args.baris,
        scan.keluargaId,
      );
      return { duplikat };
    },
  }),

  checkDraftContentSimilarity: defineAction({
    description:
      "Memeriksa apakah isi sebuah draf scan mirip dengan data yang sudah tersimpan dalam keluarga yang sama — untuk kasus halaman yang sama difoto ulang oleh pengisi lain dari foto yang berbeda. Menghitung baris draf yang sama atau mirip (Nama, Alamat, Nominal) dengan catatan tersimpan di semua acara; peringatan dianggap perlu bila jumlahnya lebih dari 10 baris.",
    request: z.object({
      scanId: z.number().int().positive(),
      ...sesiOpsional,
      baris: z
        .array(
          z.object({
            nama: z.string().trim().max(120),
            alamat: z.string().trim().max(200),
            nominal: z.number().int().min(0).max(2_000_000_000).nullable(),
          }),
        )
        .max(200),
    }),
    response: peringatanIsiSama,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const scan = await ambilDrafScan(db, args.scanId);
      const acaraRows = await db
        .select()
        .from(schema.acara)
        .where(eq(schema.acara.id, scan.acaraId));
      const ac = acaraRows[0];
      if (!ac) throw new Error("Draf scan tidak ditemukan.");
      await konteksUntukAcara(db, args.tokenSesi, ac);
      return periksaIsiMirip(db, scan.acaraId, args.baris, scan.keluargaId);
    },
  }),

  confirmScan: defineAction({
    description:
      "Mengonfirmasi hasil scan: baris yang sudah diperiksa pengguna disimpan sebagai catatan tamu pada acara terkait, masing-masing ditautkan ke orang yang dipilih pengguna atau dibuat sebagai orang baru. Baris yang indeksnya tercantum pada lewatiIndeks tidak disimpan (dipakai untuk melewati baris yang terdeteksi sudah tersimpan).",
    request: z.object({
      scanId: z.number().int().positive(),
      hapusFotoSetelahSimpan: z.boolean().default(false),
      lewatiIndeks: z.array(z.number().int().min(0)).max(200).default([]),
      ...sesiOpsional,
      baris: z
        .array(
          z.object({
            nama: z.string().trim().min(1).max(120),
            alamat: z.string().trim().max(200),
            nominal: z.number().int().min(0).max(2_000_000_000),
            orangId: z.number().int().positive().nullable(),
          }),
        )
        .min(1)
        .max(200),
    }),
    response: z.object({ tersimpan: z.number(), dilewati: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const scanRows = await db
        .select()
        .from(schema.hasilScan)
        .where(eq(schema.hasilScan.id, args.scanId));
      const scan = scanRows[0];
      if (!scan) throw new Error("Draf scan tidak ditemukan.");
      if (scan.status !== "draf") {
        throw new Error("Hasil scan ini sudah pernah dikonfirmasi.");
      }
      const acaraRows = await db
        .select()
        .from(schema.acara)
        .where(eq(schema.acara.id, scan.acaraId));
      const ac = acaraRows[0];
      if (!ac) throw new Error("Draf scan tidak ditemukan.");
      const konteks = await konteksUntukAcara(db, args.tokenSesi, ac);
      const kid = scan.keluargaId;
      const lewati = new Set(args.lewatiIndeks);
      let tersimpan = 0;
      let dilewati = 0;
      for (let i = 0; i < args.baris.length; i++) {
        const b = args.baris[i];
        if (!b) continue;
        if (lewati.has(i)) {
          dilewati += 1;
          continue;
        }
        let orangId = b.orangId;
        if (orangId !== null) {
          const ada = await db
            .select()
            .from(schema.orang)
            .where(
              and(
                eq(schema.orang.id, orangId),
                eq(schema.orang.keluargaId, kid),
              ),
            );
          if (!ada[0]) orangId = null;
        }
        if (orangId === null) {
          const baru = await db
            .insert(schema.orang)
            .values({ keluargaId: kid, nama: b.nama, alamat: b.alamat })
            .returning({ id: schema.orang.id });
          const row = baru[0];
          if (!row) continue;
          orangId = row.id;
        }
        await db.insert(schema.catatanTamu).values({
          keluargaId: kid,
          acaraId: scan.acaraId,
          orangId,
          nama: b.nama,
          alamat: b.alamat,
          nominal: b.nominal,
          penginputPenggunaId: konteks.pengguna?.id ?? null,
        });
        tersimpan += 1;
      }
      let fotoKey = scan.fotoBlobKey;
      if (args.hapusFotoSetelahSimpan && fotoKey) {
        await ctx.blobs.delete(fotoKey);
        fotoKey = null;
      }
      await db
        .update(schema.hasilScan)
        .set({ status: "terkonfirmasi", fotoBlobKey: fotoKey })
        .where(eq(schema.hasilScan.id, scan.id));
      await db
        .delete(schema.barisDrafScan)
        .where(eq(schema.barisDrafScan.scanId, scan.id));
      ctx.invalidateQueries();
      return { tersimpan, dilewati };
    },
  }),

  discardScan: defineAction({
    description: "Membuang draf hasil scan beserta foto aslinya.",
    request: z.object({
      scanId: z.number().int().positive(),
      ...sesiOpsional,
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.hasilScan)
        .where(eq(schema.hasilScan.id, args.scanId));
      const scan = rows[0];
      if (scan) {
        const acaraRows = await db
          .select()
          .from(schema.acara)
          .where(eq(schema.acara.id, scan.acaraId));
        const ac = acaraRows[0];
        if (!ac) throw new Error("Draf scan tidak ditemukan.");
        await konteksUntukAcara(db, args.tokenSesi, ac);
      }
      if (scan?.fotoBlobKey) await ctx.blobs.delete(scan.fotoBlobKey);
      await db
        .delete(schema.barisDrafScan)
        .where(eq(schema.barisDrafScan.scanId, args.scanId));
      await db
        .delete(schema.hasilScan)
        .where(eq(schema.hasilScan.id, args.scanId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  exportCsv: defineAction({
    description:
      "Mengekspor data ke CSV (dapat dibuka di Excel): isi satu acara bila acaraId diisi, atau seluruh acara beserta rangkuman per orang bila kosong. Mengikuti isolasi keluarga aktif; anggota hanya dapat mengekspor acara yang mengundangnya bila pemilik mengizinkan (PRD 5.13).",
    request: z.object({
      acaraId: z.number().int().positive().nullable(),
      ...sesiOpsional,
    }),
    response: z.object({ namaFile: z.string(), isiCsv: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const konteks = await resolveKonteks(db, args.tokenSesi, args.keluargaAktifId);
      let acaraRows: Awaited<ReturnType<typeof semuaAcara>>;
      let catatanRows: Awaited<ReturnType<typeof semuaCatatan>>;
      if (args.acaraId !== null) {
        const { acara: ac, peran } = await aksesAcara(db, konteks, args.acaraId);
        if (peran === "anggota" && !ac.anggotaBolehEkspor) {
          throw new Error(
            "Pemilik acara belum mengizinkan anggota mengekspor data acara ini. Minta pemilik acara untuk mengekspornya.",
          );
        }
        acaraRows = [ac];
        catatanRows = await db
          .select()
          .from(schema.catatanTamu)
          .where(eq(schema.catatanTamu.acaraId, ac.id))
          .orderBy(asc(schema.catatanTamu.id));
      } else {
        const kid = konteks.keluargaAktifId;
        acaraRows = await semuaAcara(db, kid);
        if (konteks.acaraDiizinkan) {
          acaraRows = acaraRows.filter((a) => konteks.acaraDiizinkan?.has(a.id));
        }
        if (konteks.peran === "anggota") {
          acaraRows = acaraRows.filter((a) => a.anggotaBolehEkspor);
          if (acaraRows.length === 0) {
            throw new Error(
              "Belum ada acara yang mengizinkan ekspor untuk anggota. Minta pemilik acara untuk mengizinkannya dari halaman acara.",
            );
          }
        }
        const idSet = new Set(acaraRows.map((a) => a.id));
        catatanRows = (await semuaCatatan(db, kid)).filter((c) =>
          idSet.has(c.acaraId),
        );
      }
      const acaraById = new Map(acaraRows.map((a) => [a.id, a]));
      const sel = (v: string | number) => {
        const s = String(v);
        // Netralkan formula spreadsheet: nilai yang diawali = + - @
        // atau tab akan dieksekusi sebagai formula bila CSV dibuka
        // di spreadsheet — awali dengan ' supaya diperlakukan teks.
        const aman =
          /^[=+\-@\t]/.test(s) ? `'${s}` : s;
        return /[",\n]/.test(aman) ? `"${aman.replace(/"/g, '""')}"` : aman;
      };
      const barisCsv: string[] = [];
      if (args.acaraId !== null) {
        const ac = acaraById.get(args.acaraId);
        if (!ac) throw new Error("Acara tidak ditemukan.");
        barisCsv.push(`Acara,${sel(ac.nama)}`);
        barisCsv.push(`Tanggal,${sel(ac.tanggal)}`);
        barisCsv.push("");
        barisCsv.push("No,Nama,Alamat,Nominal");
        catatanRows
          .filter((c) => c.acaraId === ac.id)
          .forEach((c, i) => {
            barisCsv.push(
              [i + 1, sel(c.nama), sel(c.alamat), c.nominal].join(","),
            );
          });
        const total = catatanRows
          .filter((c) => c.acaraId === ac.id)
          .reduce((a, c) => a + c.nominal, 0);
        barisCsv.push(`,,Total,${total}`);
        return {
          namaFile: `catetamu-${ac.nama.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`,
          isiCsv: "﻿" + barisCsv.join("\n"),
        };
      }
      barisCsv.push("CATETAMU — Seluruh Catatan Tamu");
      barisCsv.push("");
      barisCsv.push("Acara,Tanggal,Nama,Alamat,Nominal");
      for (const c of catatanRows) {
        const ac = acaraById.get(c.acaraId);
        if (!ac) continue;
        barisCsv.push(
          [sel(ac.nama), ac.tanggal, sel(c.nama), sel(c.alamat), c.nominal].join(
            ",",
          ),
        );
      }
      barisCsv.push("");
      barisCsv.push("Rangkuman per Orang");
      barisCsv.push("Nama,Alamat,Jumlah Acara,Total Nominal");
      const ringkasan = await bangunRingkasanOrang(
        db,
        konteks.keluargaAktifId,
        konteks.peran === "anggota"
          ? new Set(acaraRows.map((a) => a.id))
          : (konteks.acaraDiizinkan ?? undefined),
      );
      for (const r of [...ringkasan].sort(
        (a, b) => b.totalNominal - a.totalNominal,
      )) {
        barisCsv.push(
          [sel(r.nama), sel(r.alamat), r.jumlahAcara, r.totalNominal].join(","),
        );
      }
      return { namaFile: "catetamu-semua-data.csv", isiCsv: "﻿" + barisCsv.join("\n") };
    },
  }),

  exportXlsx: defineAction({
    description:
      "Mengekspor data keluarga ke berkas Excel (.xlsx): satu sheet per acara berisi daftar Catatan Tamu (Nama, Alamat, Nominal) beserta totalnya, ditambah sheet Rangkuman per Orang pada ekspor seluruh data. Isi satu acara bila acaraId diisi. Mengikuti isolasi keluarga aktif dan izin ekspor anggota (PRD 5.13). Berkas dikembalikan sebagai base64.",
    request: z.object({
      acaraId: z.number().int().positive().nullable(),
      ...sesiOpsional,
    }),
    response: z.object({
      namaFile: z.string(),
      base64: z.string(),
      mimeType: z.string(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const konteks = await resolveKonteks(db, args.tokenSesi, args.keluargaAktifId);
      const { data, slug } = await kumpulkanEkspor(db, konteks, args.acaraId);
      const berkas = await bangunXlsx(data);
      return {
        namaFile: `catetamu-${slug}.xlsx`,
        base64: berkas.toString("base64"),
        mimeType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      };
    },
  }),

  exportPdf: defineAction({
    description:
      "Mengekspor data keluarga ke berkas PDF siap dibagikan/dicetak: per acara berisi tabel Catatan Tamu (Nama, Alamat, Nominal) beserta totalnya, ditambah Rangkuman per Orang pada ekspor seluruh data. Isi satu acara bila acaraId diisi. Mengikuti isolasi keluarga aktif dan izin ekspor anggota (PRD 5.13). Berkas dikembalikan sebagai base64.",
    request: z.object({
      acaraId: z.number().int().positive().nullable(),
      ...sesiOpsional,
    }),
    response: z.object({
      namaFile: z.string(),
      base64: z.string(),
      mimeType: z.string(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const konteks = await resolveKonteks(db, args.tokenSesi, args.keluargaAktifId);
      const { data, slug } = await kumpulkanEkspor(db, konteks, args.acaraId);
      const berkas = await bangunPdf(data);
      return {
        namaFile: `catetamu-${slug}.pdf`,
        base64: berkas.toString("base64"),
        mimeType: "application/pdf",
      };
    },
  }),

  getSettings: defineAction({
    description:
      "Pengaturan CATETAMU: batas scan gratis dan pemakaiannya, definisi paket berbayar, dan status API key OCR per penyedia (tersamarkan). Rekening tujuan transfer sengaja tidak ada di sini — aksi publik ini bisa dibaca siapa saja; rekening hanya lewat getRekeningTujuan yang butuh login. Pemakaian scan dan langganan mengikuti keluarga milik akun yang login (atau keluarga bawaan tanpa login).",
    request: z.object({ ...sesiOpsional }),
    response: z.object({
      batasScanGratis: z.number(),
      scanTerpakai: z.number(),
      paket: z.array(paketSchema),
      langganan: z.array(langgananRingkas),
      apiKeys: z.array(
        z.object({
          penyedia: z.enum(["datalab", "gemini", "google_vision"]),
          label: z.string(),
          tersimpan: z.boolean(),
          samaran: z.string().nullable(),
          aktif: z.boolean(),
        }),
      ),
      // Model Gemini pilihan pemilik; null = otomatis.
      modelGemini: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const pengguna = await penggunaDariSesi(db, args.tokenSesi);
      const rumah = pengguna ? pengguna.keluargaId : KELUARGA;
      const [batas, terpakai, paket, kredRows, langganan, nonaktif, modelGemini] =
        await Promise.all([
          batasScanGratis(db),
          scanTerpakai(db, rumah),
          daftarPaket(db),
          db.select().from(schema.kredensialOcr),
          daftarLangganan(db, rumah),
          penyediaOcrNonaktif(db),
          modelGeminiDipilih(db),
        ]);
      const perPenyedia = new Map(
        await Promise.all(
          kredRows.map(async (k) => {
            const jelas = await bukaKunciTersimpan(db, k.kunci);
            return [k.penyedia, jelas] as const;
          }),
        ),
      );
      const penyediaList = ["datalab", "gemini", "google_vision"] as const;
      return {
        batasScanGratis: batas,
        scanTerpakai: terpakai,
        paket,
        langganan,
        apiKeys: penyediaList.map((p) => {
          const kunci = perPenyedia.get(p);
          return {
            penyedia: p,
            label: LABEL_PENYEDIA[p] ?? p,
            tersimpan: kunci !== undefined,
            samaran:
              kunci !== undefined && kunci !== null
                ? samarkanKunci(kunci)
                : null,
            aktif: !nonaktif.has(p),
          };
        }),
        modelGemini,
      };
    },
  }),

  // Rekening tujuan transfer untuk pengajuan pembelian paket. Sengaja
  // aksi terpisah dari getSettings: gerbang di standalone/server.ts
  // menolak aksi ini tanpa sesi login yang sah (atau cookie pemilik),
  // dan handler di bawah memeriksa sekali lagi.
  getRekeningTujuan: defineAction({
    description:
      "Rekening tujuan transfer untuk pengajuan pembelian paket. Hanya untuk akun yang sudah masuk atau pemilik aplikasi.",
    request: z.object({ ...sesiOpsional }),
    response: rekeningSchema,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const pengguna = await penggunaDariSesi(db, args.tokenSesi);
      const pemilik =
        (ctx as unknown as { pemilik?: unknown }).pemilik === true;
      if (!pengguna && !pemilik) {
        throw new Error("Silakan masuk terlebih dahulu.");
      }
      return rekeningTujuan(db);
    },
  }),

  updatePlanSettings: defineAction({
    description:
      "Pemilik aplikasi mengubah pengaturan paket secara dinamis: batas halaman scan gratis, definisi paket berbayar (nama, harga, masa berlaku), dan rekening tujuan transfer.",
    request: z.object({
      batasScanGratis: z.number().int().min(0).max(1_000_000),
      paket: z.array(paketSchema).max(10),
      rekening: rekeningSchema,
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      await simpanPengaturan(
        db,
        "batas_scan_gratis",
        String(args.batasScanGratis),
      );
      await simpanPengaturan(db, "paket_json", JSON.stringify(args.paket));
      await simpanPengaturan(db, "rekening_json", JSON.stringify(args.rekening));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  saveApiKey: defineAction({
    description:
      "Menyimpan API key OCR milik pengguna untuk satu penyedia (dipakai pada paket gratis sesuai PRD 5.8); key tersimpan tersamarkan dan tidak pernah ditampilkan utuh kembali.",
    request: z.object({
      penyedia: z.enum(["datalab", "gemini", "google_vision"]),
      kunci: z.string().trim().min(8).max(300),
    }),
    response: z.object({ samaran: z.string() }),
    async handler(ctx, args) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      const tersimpan = await enkripsiKunciTersimpan(db, args.kunci);
      await db
        .insert(schema.kredensialOcr)
        .values({ penyedia: args.penyedia, kunci: tersimpan })
        .onConflictDoUpdate({
          target: schema.kredensialOcr.penyedia,
          set: { kunci: tersimpan, updatedAt: new Date() },
        });
      ctx.invalidateQueries();
      return { samaran: samarkanKunci(args.kunci) };
    },
  }),

  deleteApiKey: defineAction({
    description: "Menghapus API key OCR tersimpan untuk satu penyedia.",
    request: z.object({
      penyedia: z.enum(["datalab", "gemini", "google_vision"]),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.kredensialOcr)
        .where(eq(schema.kredensialOcr.penyedia, args.penyedia));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  setPenyediaOcrAktif: defineAction({
    description:
      "Pemilik mengaktifkan/menonaktifkan satu penyedia OCR. Penyedia yang nonaktif dilewati rantai OCR (seolah kuncinya tidak ada); menonaktifkan Datalab membuat Gemini menjadi yang pertama dipakai. Default semua aktif.",
    request: z.object({
      penyedia: z.enum(["datalab", "gemini", "google_vision"]),
      aktif: z.boolean(),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      const nonaktif = await penyediaOcrNonaktif(db);
      if (args.aktif) nonaktif.delete(args.penyedia);
      else nonaktif.add(args.penyedia);
      await simpanPengaturan(
        db,
        "penyedia_ocr_nonaktif_json",
        JSON.stringify([...nonaktif]),
      );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  checkGeminiModels: defineAction({
    description:
      "Pemilik mengecek update model Gemini: membaca daftar model resmi Google (ListModels) dengan kunci Gemini tersimpan, lalu mengembalikan model pilihan saat ini, model kelas cepat terbaru, daftar model yang tersedia, dan apakah model pilihan sudah obsolete (tidak ada lagi di daftar Google). Tidak mengganti model apa pun — pemilik yang menentukan lewat setModelGemini.",
    request: z.object({}),
    response: z.object({
      modelDipakai: z.string().nullable(),
      modelTerbaru: z.string().nullable(),
      daftar: z.array(z.string()),
      usang: z.boolean(),
    }),
    async handler(ctx) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      const kredRows = await db.select().from(schema.kredensialOcr);
      const barisGemini = kredRows.find((k) => k.penyedia === "gemini");
      const kunciDb = barisGemini
        ? await bukaKunciTersimpan(db, barisGemini.kunci)
        : null;
      const kunci =
        kunciDb ??
        (typeof process !== "undefined"
          ? process.env.GEMINI_API_KEY?.trim()
          : undefined);
      if (!kunci) {
        throw new Error(
          "Kunci Gemini belum diisi. Simpan kunci Gemini dulu, lalu cek update model.",
        );
      }
      const dasar =
        (typeof process !== "undefined"
          ? process.env.GEMINI_API_URL
          : undefined) ?? "https://generativelanguage.googleapis.com";
      let respons: Response;
      try {
        respons = await fetch(`${dasar}/v1beta/models?pageSize=100`, {
          headers: { "x-goog-api-key": kunci },
          signal: AbortSignal.timeout(15_000),
        });
      } catch {
        throw new Error(
          "Daftar model Google tidak dapat dimuat. Periksa koneksi server lalu coba lagi.",
        );
      }
      if (!respons.ok) {
        throw new Error(
          `Google menolak cek model (HTTP ${respons.status}). Periksa kunci Gemini lalu coba lagi.`,
        );
      }
      const json = (await respons.json().catch(() => null)) as {
        models?: { name?: string; supportedGenerationMethods?: string[] }[];
      } | null;
      const semua = [
        ...new Set(
          (json?.models ?? [])
            .filter(
              (m) =>
                typeof m.name === "string" &&
                (m.supportedGenerationMethods ?? []).includes(
                  "generateContent",
                ),
            )
            .map((m) => String(m.name).replace(/^models\//, ""))
            .filter((id) => skorModelGemini(id) >= 0),
        ),
      ].sort(
        (a, b) => skorModelGemini(b) - skorModelGemini(a) || a.localeCompare(b),
      );
      const modelDipakai = await modelGeminiDipilih(db);
      return {
        modelDipakai,
        modelTerbaru: semua[0] ?? null,
        daftar: semua.slice(0, 12),
        usang: modelDipakai !== null && !semua.includes(modelDipakai),
      };
    },
  }),

  setModelGemini: defineAction({
    description:
      "Pemilik menentukan model Gemini yang dicoba lebih dulu saat scan. Isi null untuk kembali otomatis (runtime memilih dari daftar Google). Model pilihan yang sudah obsolete dilewati runtime, tidak mematikan OCR.",
    request: z.object({
      model: z
        .string()
        .trim()
        .regex(/^[a-z0-9][a-z0-9.\-]{2,80}$/)
        .nullable(),
    }),
    response: z.object({ ok: z.boolean(), modelGemini: z.string().nullable() }),
    async handler(ctx, args) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      await simpanPengaturan(db, "model_gemini", args.model ?? "");
      ctx.invalidateQueries();
      return { ok: true, modelGemini: args.model };
    },
  }),

  createPurchaseRequest: defineAction({
    description:
      "Mengajukan pembelian paket berbayar setelah transfer bank: nama, jenis, harga, dan masa berlaku paket disalin dari definisi paket saat pengajuan, bukti transfer (foto) boleh dilampirkan, dan status awalnya menunggu verifikasi pemilik aplikasi.",
    request: z.object({
      paketNama: z.string().trim().min(1).max(80),
      namaPembeli: z.string().trim().min(1).max(120),
      acaraId: z.number().int().positive().nullable().default(null),
      bukti: z
        .object({
          dataBase64: z.string().min(1).max(20_000_000),
          mimeType: z.string().max(40),
        })
        .nullable()
        .default(null),
      ...sesiOpsional,
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const penggunaReq = await penggunaDariSesi(db, args.tokenSesi);
      const rumah = penggunaReq ? penggunaReq.keluargaId : KELUARGA;
      const paket = (await daftarPaket(db)).find(
        (p) => p.nama === args.paketNama,
      );
      if (!paket) {
        throw new Error(
          "Paket tidak ditemukan. Muat ulang halaman Pengaturan lalu coba lagi.",
        );
      }
      // Paket sekali pakai wajib terikat pada satu acara; paket lain
      // selalu berlaku global untuk seluruh acara keluarga ini.
      let acaraId = args.acaraId;
      if (paket.jenis === "sekali_pakai") {
        if (acaraId === null) {
          throw new Error(
            "Paket sekali pakai harus dipilih untuk acara mana paket ini dipakai.",
          );
        }
      } else {
        acaraId = null;
      }
      if (acaraId !== null) {
        const ada = await db
          .select()
          .from(schema.acara)
          .where(
            and(
              eq(schema.acara.id, acaraId),
              eq(schema.acara.keluargaId, rumah),
            ),
          );
        if (!ada[0]) throw new Error("Acara tidak ditemukan.");
      }
      let buktiKey: string | null = null;
      if (args.bukti) {
        if (
          args.bukti.mimeType !== "image/jpeg" &&
          args.bukti.mimeType !== "image/png"
        ) {
          throw new Error("Bukti transfer harus berupa foto JPG atau PNG.");
        }
        buktiKey = `bukti/${Date.now()}-${tokenAcak(8)}`;
        const buktiBytes = Buffer.from(args.bukti.dataBase64, "base64");
        if (!adalahGambarJpegAtauPng(buktiBytes, args.bukti.mimeType)) {
          throw new Error("Bukti transfer harus berupa foto JPG atau PNG.");
        }
        await ctx.blobs.put(buktiKey, buktiBytes, {
          contentType: args.bukti.mimeType,
        });
      }
      const rows = await db
        .insert(schema.permintaanPembelian)
        .values({
          keluargaId: rumah,
          paketNama: paket.nama,
          paketJenis: paket.jenis,
          harga: paket.harga,
          masaHari: paket.masaHari,
          namaPembeli: args.namaPembeli,
          acaraId,
          buktiBlobKey: buktiKey,
          status: "menunggu",
        })
        .returning({ id: schema.permintaanPembelian.id });
      const row = rows[0];
      if (!row) throw new Error("Permintaan pembelian gagal disimpan.");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  listPurchaseRequests: defineAction({
    description:
      "Daftar permintaan pembelian paket beserta status verifikasinya — dipakai untuk daftar permintaan pengaju dan antrean verifikasi pemilik aplikasi. Akun yang login hanya melihat permintaan keluarganya sendiri; tanpa login (pemilik perangkat yang juga pemilik aplikasi) menampilkan semua keluarga.",
    request: z.object({ ...sesiOpsional }),
    response: z.object({ permintaan: z.array(permintaanRingkas) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const pengguna = await penggunaDariSesi(db, args.tokenSesi);
      const rows = pengguna
        ? await db
            .select()
            .from(schema.permintaanPembelian)
            .where(
              eq(schema.permintaanPembelian.keluargaId, pengguna.keluargaId),
            )
            .orderBy(
              desc(schema.permintaanPembelian.createdAt),
              desc(schema.permintaanPembelian.id),
            )
        : await db
            .select()
            .from(schema.permintaanPembelian)
            .orderBy(
              desc(schema.permintaanPembelian.createdAt),
              desc(schema.permintaanPembelian.id),
            );
      const acaraRows = await db.select().from(schema.acara);
      const acaraById = new Map(acaraRows.map((a) => [a.id, a]));
      const permintaan: z.infer<typeof permintaanRingkas>[] = [];
      for (const r of rows) {
        permintaan.push({
          id: r.id,
          paketNama: r.paketNama,
          jenis: r.paketJenis,
          harga: r.harga,
          masaHari: r.masaHari,
          namaPembeli: r.namaPembeli,
          acaraId: r.acaraId,
          acaraNama:
            r.acaraId !== null
              ? (acaraById.get(r.acaraId)?.nama ?? null)
              : null,
          buktiUrl: r.buktiBlobKey
            ? await ctx.blobs.getUrl(r.buktiBlobKey)
            : null,
          status: r.status,
          catatan: r.catatan,
          dibuatPada: r.createdAt.toISOString(),
          diputuskanPada: r.diputuskanPada
            ? r.diputuskanPada.toISOString()
            : null,
        });
      }
      return { permintaan };
    },
  }),

  approvePurchaseRequest: defineAction({
    description:
      "Pemilik aplikasi menyetujui permintaan pembelian yang transfernya sudah terverifikasi: permintaan ditandai disetujui dan paket diaktifkan — atau diperpanjang dari akhir masa aktif yang masih berjalan pada cakupan yang sama. Masa berlaku dapat disesuaikan pemilik saat menyetujui.",
    request: z.object({
      id: z.number().int().positive(),
      masaHari: z.number().int().min(1).max(3650).nullable().default(null),
    }),
    response: z.object({ ok: z.boolean(), aktifSampai: z.string() }),
    async handler(ctx, args) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.permintaanPembelian)
        .where(
          eq(schema.permintaanPembelian.id, args.id),
        );
      const req = rows[0];
      if (!req) throw new Error("Permintaan pembelian tidak ditemukan.");
      if (req.status !== "menunggu") {
        throw new Error("Permintaan ini sudah diputuskan sebelumnya.");
      }
      if (req.harga === null) {
        throw new Error(
          "Harga paket ini belum diatur. Atur harga paket di Paket & Harga terlebih dahulu sebelum menyetujui permintaan ini.",
        );
      }
      const masaHari = args.masaHari ?? req.masaHari;
      if (masaHari === null) {
        throw new Error(
          "Masa berlaku paket ini belum diatur. Isi jumlah hari masa berlaku saat menyetujui agar paket dapat diaktifkan.",
        );
      }
      const hasil = await aktifkanPaket(db, {
        paketNama: req.paketNama,
        jenis: req.paketJenis,
        masaHari,
        acaraId: req.acaraId,
        permintaanId: req.id,
        keluargaId: req.keluargaId,
      });
      await db
        .update(schema.permintaanPembelian)
        .set({ status: "disetujui", diputuskanPada: new Date(), masaHari })
        .where(eq(schema.permintaanPembelian.id, req.id));
      ctx.invalidateQueries();
      return { ok: true, aktifSampai: hasil.aktifSampai };
    },
  }),

  rejectPurchaseRequest: defineAction({
    description:
      "Pemilik aplikasi menolak permintaan pembelian (misalnya transfer tidak ditemukan), dengan catatan alasan yang ditampilkan kembali ke pengaju.",
    request: z.object({
      id: z.number().int().positive(),
      catatan: z.string().trim().max(300).default(""),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.permintaanPembelian)
        .where(
          eq(schema.permintaanPembelian.id, args.id),
        );
      const req = rows[0];
      if (!req) throw new Error("Permintaan pembelian tidak ditemukan.");
      if (req.status !== "menunggu") {
        throw new Error("Permintaan ini sudah diputuskan sebelumnya.");
      }
      await db
        .update(schema.permintaanPembelian)
        .set({
          status: "ditolak",
          catatan: args.catatan ? args.catatan : null,
          diputuskanPada: new Date(),
        })
        .where(eq(schema.permintaanPembelian.id, req.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  cancelPurchaseRequest: defineAction({
    description:
      "Pengaju membatalkan permintaan pembelian miliknya yang masih menunggu verifikasi.",
    request: z.object({
      id: z.number().int().positive(),
      ...sesiOpsional,
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.permintaanPembelian)
        .where(
          eq(schema.permintaanPembelian.id, args.id),
        );
      const req = rows[0];
      if (!req) throw new Error("Permintaan pembelian tidak ditemukan.");
      const pengguna = await penggunaDariSesi(db, args.tokenSesi);
      if (pengguna && req.keluargaId !== pengguna.keluargaId) {
        throw new Error("Permintaan pembelian tidak ditemukan.");
      }
      if (req.status !== "menunggu") {
        throw new Error(
          "Hanya permintaan yang masih menunggu verifikasi yang dapat dibatalkan.",
        );
      }
      await db
        .update(schema.permintaanPembelian)
        .set({ status: "dibatalkan", diputuskanPada: new Date() })
        .where(eq(schema.permintaanPembelian.id, req.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  grantPlan: defineAction({
    description:
      "Pemilik aplikasi memberikan atau memperpanjang paket berbayar secara manual tanpa permintaan pembelian untuk satu keluarga sasaran — misalnya paket gratis percobaan, pembayaran di luar aplikasi, atau perpanjangan khusus (PRD 5.16.4). Alasan wajib dicatat dan tindakan ini masuk catatan tindakan pemilik. Perpanjangan menumpuk dari akhir masa aktif yang masih berjalan pada cakupan yang sama.",
    request: z.object({
      paketNama: z.string().trim().min(1).max(80),
      masaHari: z.number().int().min(1).max(3650).nullable().default(null),
      acaraId: z.number().int().positive().nullable().default(null),
      keluargaId: z.number().int().positive().default(KELUARGA),
      alasan: z.string().trim().max(300).default(""),
    }),
    response: z.object({ ok: z.boolean(), aktifSampai: z.string() }),
    async handler(ctx, args) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      const paket = (await daftarPaket(db)).find(
        (p) => p.nama === args.paketNama,
      );
      if (!paket) {
        throw new Error(
          "Paket tidak ditemukan. Muat ulang halaman Pengaturan lalu coba lagi.",
        );
      }
      const masaHari = args.masaHari ?? paket.masaHari;
      if (masaHari === null) {
        throw new Error(
          "Masa berlaku paket ini belum diatur. Isi jumlah hari masa berlaku untuk memberikannya.",
        );
      }
      let acaraId = args.acaraId;
      if (paket.jenis === "sekali_pakai") {
        if (acaraId === null) {
          throw new Error(
            "Paket sekali pakai harus dipilih untuk acara mana paket ini dipakai.",
          );
        }
      } else {
        acaraId = null;
      }
      if (acaraId !== null) {
        const ada = await db
          .select()
          .from(schema.acara)
          .where(
            and(
              eq(schema.acara.id, acaraId),
              eq(schema.acara.keluargaId, args.keluargaId),
            ),
          );
        if (!ada[0]) throw new Error("Acara tidak ditemukan.");
      }
      const hasil = await aktifkanPaket(db, {
        paketNama: paket.nama,
        jenis: paket.jenis,
        masaHari,
        acaraId,
        permintaanId: null,
        keluargaId: args.keluargaId,
      });
      await catatLogPemilik(
        db,
        "beri_paket_manual",
        args.keluargaId,
        `Paket "${paket.nama}" diberikan/diperpanjang ${masaHari} hari${acaraId !== null ? ` untuk acara id ${acaraId}` : " (semua acara)"}, aktif s.d. ${hasil.aktifSampai}. Alasan: ${args.alasan || "-"}`,
      );
      ctx.invalidateQueries();
      return { ok: true, aktifSampai: hasil.aktifSampai };
    },
  }),

  // ---------- Tahap 3: akun & sesi ----------

  registerAccount: defineAction({
    description:
      "Mendaftarkan akun pengguna baru: membuat keluarga milik akun itu sendiri (ruang data terpisah), menyimpan kata sandi ter-hash, dan langsung masuk (mengembalikan token sesi). Email harus unik; keluarga akun yang dinonaktifkan tidak dapat didaftarkan ulang dengan email yang sama.",
    request: z.object({
      nama: z.string().trim().min(1).max(120),
      email: z.string().trim().email().max(160),
      kataSandi: z.string().min(6).max(120),
      namaKeluarga: z.string().trim().min(1).max(120),
    }),
    response: z.object({
      token: z.string().nullable(),
      profil: profilAkun.nullable(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const email = args.email.toLowerCase();
      const ada = await db
        .select()
        .from(schema.pengguna)
        .where(eq(schema.pengguna.email, email));
      if (ada[0]) {
        // Status sengaja SAMA dengan pendaftaran berhasil (200, tanpa
        // token): tidak membedakan "email sudah terdaftar" dari
        // "pendaftaran berhasil", agar keberadaan email tidak bisa
        // dienumerasi lewat status HTTP. Klien menampilkan pesan
        // generik yang sama bila token null (lihat PESAN_DAFTAR_GENERIK).
        return { token: null, profil: null };
      }
      const kelRows = await db
        .insert(schema.keluarga)
        .values({ nama: args.namaKeluarga })
        .returning({ id: schema.keluarga.id });
      const kel = kelRows[0];
      if (!kel) throw new Error("Pendaftaran gagal. Coba lagi.");
      const userRows = await db
        .insert(schema.pengguna)
        .values({
          keluargaId: kel.id,
          nama: args.nama,
          email,
          kataSandiHash: await hashKataSandiBaru(args.kataSandi),
        })
        .returning({ id: schema.pengguna.id });
      const user = userRows[0];
      if (!user) throw new Error("Pendaftaran gagal. Coba lagi.");
      await db
        .update(schema.keluarga)
        .set({ pemilikPenggunaId: user.id })
        .where(eq(schema.keluarga.id, kel.id));
      const token = `${tokenAcak(16)}${tokenAcak(16)}`;
      await db.insert(schema.sesiPengguna).values({
        token: await hashTokenSesi(token),
        penggunaId: user.id,
        berakhirPada: new Date(Date.now() + 30 * 86_400_000),
      });
      ctx.invalidateQueries();
      return {
        token,
        profil: {
          penggunaId: user.id,
          nama: args.nama,
          email,
          keluargaId: kel.id,
          keluargaNama: args.namaKeluarga,
        },
      };
    },
  }),

  loginAccount: defineAction({
    description:
      "Masuk dengan email dan kata sandi terdaftar; mengembalikan token sesi beserta profil akun. Akun yang keluarganya dinonaktifkan sementara oleh pemilik aplikasi tidak dapat masuk dan menerima alasan penonaktifan (PRD 5.16.2).",
    request: z.object({
      email: z.string().trim().email().max(160),
      kataSandi: z.string().min(1).max(120),
    }),
    response: z.object({
      token: z.string(),
      profil: profilAkun,
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const email = args.email.toLowerCase();
      const rows = await db
        .select()
        .from(schema.pengguna)
        .where(eq(schema.pengguna.email, email));
      const user = rows[0];
      if (!user) {
        throw new Error("Email atau kata sandi tidak cocok.");
      }
      if (!(await verifikasiKataSandi(args.kataSandi, user.kataSandiHash))) {
        throw new Error("Email atau kata sandi tidak cocok.");
      }
      // Hash lama (SHA-256) yang masih lolos verifikasi di-upgrade ke
      // PBKDF2 sekali ini, agar akun lama tidak terkunci.
      if (!user.kataSandiHash.startsWith("pbkdf2:")) {
        await db
          .update(schema.pengguna)
          .set({ kataSandiHash: await hashKataSandiBaru(args.kataSandi) })
          .where(eq(schema.pengguna.id, user.id));
      }
      const kelRows = await db
        .select()
        .from(schema.keluarga)
        .where(eq(schema.keluarga.id, user.keluargaId));
      const kel = kelRows[0];
      if (kel?.status === "dinonaktifkan") {
        throw new Error(
          `Akun keluarga ini sedang dinonaktifkan sementara oleh pemilik aplikasi${kel.alasanNonaktif ? `: ${kel.alasanNonaktif}` : ""}. Data tetap tersimpan dan dapat diakses lagi setelah diaktifkan kembali.`,
        );
      }
      const token = `${tokenAcak(16)}${tokenAcak(16)}`;
      // Bersihkan sesi kedaluwarsa pengguna ini saat login (satu
      // delete). Tidak menyentuh sesi aktif dan tidak menyentuh
      // logika upgrade hash sesi di cariSesi sama sekali.
      await db
        .delete(schema.sesiPengguna)
        .where(
          and(
            eq(schema.sesiPengguna.penggunaId, user.id),
            lt(schema.sesiPengguna.berakhirPada, new Date()),
          ),
        );
      await db.insert(schema.sesiPengguna).values({
        token: await hashTokenSesi(token),
        penggunaId: user.id,
        berakhirPada: new Date(Date.now() + 30 * 86_400_000),
      });
      ctx.invalidateQueries();
      return {
        token,
        profil: {
          penggunaId: user.id,
          nama: user.nama,
          email: user.email,
          keluargaId: user.keluargaId,
          keluargaNama: kel?.nama ?? "Keluarga",
        },
      };
    },
  }),

  mintaResetSandi: defineAction({
    description:
      "Meminta tautan reset kata sandi lewat email. Balasan selalu generik {ok:true} — sama untuk email terdaftar, tidak terdaftar, keluarga dinonaktifkan, maupun SMTP belum diatur — agar keberadaan email tidak bisa dienumerasi. Bila akun ada dan SMTP terkonfigurasi pemilik, email berisi tautan sekali pakai berlaku 60 menit dikirim ke email tersebut (maksimal 3 permintaan per akun per jam).",
    request: z.object({
      email: z.string().trim().email().max(160),
      // Asal tautan reset TIDAK diterima dari klien (lihat
      // asalPublikServer); kolom lama dari klien lama diabaikan.
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      try {
        const asal = asalPublikServer();
        if (!asal) return { ok: true };
        const email = args.email.toLowerCase();
        const rows = await db
          .select()
          .from(schema.pengguna)
          .where(eq(schema.pengguna.email, email));
        const user = rows[0];
        if (!user) return { ok: true };
        const kelRows = await db
          .select()
          .from(schema.keluarga)
          .where(eq(schema.keluarga.id, user.keluargaId));
        if (kelRows[0]?.status === "dinonaktifkan") return { ok: true };
        const smtp = await smtpSiapKirim(db);
        if (!smtp) return { ok: true };
        const sekarang = Date.now();
        // Batas 3 token per jam: token lama tidak dihapus, hanya
        // dimatikan (berakhir_pada = sekarang), sehingga barisnya
        // tetap terhitung dari created_at selama sejam. Baris yang
        // dibuat >24 jam lalu dibersihkan sekalian.
        const sejamLalu = new Date(sekarang - 3_600_000);
        const terakhir = await db
          .select()
          .from(schema.tokenResetSandi)
          .where(
            and(
              eq(schema.tokenResetSandi.penggunaId, user.id),
              gte(schema.tokenResetSandi.createdAt, sejamLalu),
            ),
          );
        if (terakhir.length >= 3) return { ok: true };
        await db
          .delete(schema.tokenResetSandi)
          .where(
            and(
              eq(schema.tokenResetSandi.penggunaId, user.id),
              lt(
                schema.tokenResetSandi.createdAt,
                new Date(sekarang - 86_400_000),
              ),
            ),
          );
        await db
          .update(schema.tokenResetSandi)
          .set({ berakhirPada: new Date(sekarang) })
          .where(eq(schema.tokenResetSandi.penggunaId, user.id));
        const token = `${tokenAcak(24)}${tokenAcak(24)}`;
        await db.insert(schema.tokenResetSandi).values({
          tokenHash: await hashTokenReset(token),
          penggunaId: user.id,
          berakhirPada: new Date(sekarang + 3_600_000),
          createdAt: new Date(sekarang),
        });
        await kirimEmailSmtp(
          smtp,
          user.email,
          "Reset kata sandi CATETAMU",
          [
            `Halo ${user.nama},`,
            "",
            "Kami menerima permintaan reset kata sandi untuk akun CATETAMU dengan email ini.",
            "Buka tautan berikut untuk membuat kata sandi baru (berlaku 60 menit, sekali pakai):",
            "",
            `${asal}/#reset-sandi=${token}`,
            "",
            "Bila kamu tidak meminta reset kata sandi, abaikan email ini — kata sandimu tidak berubah.",
          ].join("\n"),
        );
      } catch {
        // Kegagalan apa pun (SMTP mati, dsb.) tidak dibedakan dari
        // keberhasilan di balasan — anti-enumerasi.
      }
      return { ok: true };
    },
  }),

  resetSandi: defineAction({
    description:
      "Mengatur kata sandi baru memakai token dari tautan reset email. Token sekali pakai dan berlaku 60 menit; setelah berhasil, semua token reset dan semua sesi login akun dicabut sehingga pengguna harus masuk lagi dengan kata sandi baru.",
    request: z.object({
      token: z.string().trim().min(10).max(200),
      kataSandiBaru: z.string().min(6).max(120),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.tokenResetSandi)
        .where(
          eq(schema.tokenResetSandi.tokenHash, await hashTokenReset(args.token)),
        );
      const baris = rows[0];
      if (!baris || baris.berakhirPada.getTime() <= Date.now()) {
        throw new Error(
          "Tautan reset tidak berlaku atau sudah kedaluwarsa. Minta tautan baru.",
        );
      }
      await db
        .update(schema.pengguna)
        .set({ kataSandiHash: await hashKataSandiBaru(args.kataSandiBaru) })
        .where(eq(schema.pengguna.id, baris.penggunaId));
      await db
        .delete(schema.tokenResetSandi)
        .where(eq(schema.tokenResetSandi.penggunaId, baris.penggunaId));
      await db
        .delete(schema.sesiPengguna)
        .where(eq(schema.sesiPengguna.penggunaId, baris.penggunaId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  ambilPengaturanSmtp: defineAction({
    description:
      "Pemilik membaca pengaturan SMTP untuk email reset kata sandi. Kata sandi SMTP tidak pernah dikembalikan — hanya status tersimpan atau belum.",
    request: z.object({}),
    response: smtpSchema.extend({ kataSandiTersimpan: z.boolean() }),
    async handler(ctx) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      return pengaturanSmtpUntukPemilik(db);
    },
  }),

  simpanPengaturanSmtp: defineAction({
    description:
      "Pemilik menyimpan pengaturan SMTP (host, port, pengguna, pengirim, keamanan STARTTLS/SSL/tanpa) untuk email reset kata sandi. Kata sandi SMTP tersimpan terenkripsi; kolom kata sandi kosong berarti mempertahankan yang lama.",
    request: smtpSchema.extend({
      kataSandi: z.string().max(300).default(""),
    }),
    response: smtpSchema.extend({ kataSandiTersimpan: z.boolean() }),
    async handler(ctx, args) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      const lama = await ambilSmtpMentah(db);
      const kataSandiEnc = args.kataSandi
        ? await enkripsiKunciTersimpan(db, args.kataSandi)
        : (lama?.kataSandiEnc ?? "");
      const { kataSandi: _abaikan, ...dasar } = args;
      await simpanPengaturan(
        db,
        "smtp_json",
        JSON.stringify({ ...dasar, kataSandiEnc }),
      );
      ctx.invalidateQueries();
      return pengaturanSmtpUntukPemilik(db);
    },
  }),

  tesKirimEmail: defineAction({
    description:
      "Pemilik mengirim email tes memakai pengaturan SMTP tersimpan, untuk memastikan reset kata sandi lewat email benar-benar terkirim. Galat dilaporkan tanpa menampilkan kata sandi SMTP.",
    request: z.object({ ke: z.string().trim().email().max(160) }),
    response: z.object({ ok: z.boolean(), pesan: z.string() }),
    async handler(ctx, args) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      const smtp = await smtpSiapKirim(db);
      if (!smtp) {
        return {
          ok: false,
          pesan:
            "Pengaturan SMTP belum lengkap. Isi host dan pengirim, simpan, lalu coba lagi.",
        };
      }
      try {
        await kirimEmailSmtp(
          smtp,
          args.ke,
          "Email tes CATETAMU",
          "Ini email tes dari CATETAMU. Pengaturan SMTP untuk reset kata sandi sudah bekerja.",
        );
        return { ok: true, pesan: `Email tes terkirim ke ${args.ke}.` };
      } catch (e) {
        return { ok: false, pesan: pesanGalatSmtp(e) };
      }
    },
  }),

  logoutAccount: defineAction({
    description: "Keluar: menghapus sesi login yang sedang aktif.",
    request: z.object({ tokenSesi: z.string().max(200) }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.sesiPengguna)
        .where(
          inArray(schema.sesiPengguna.token, [
            await hashTokenSesi(args.tokenSesi),
            args.tokenSesi,
          ]),
        );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  logoutAllDevices: defineAction({
    description:
      "Keluar dari semua perangkat: menghapus semua sesi login akun ini KECUALI sesi yang sedang dipakai untuk memanggil aksi ini, jadi perangkat ini tetap masuk sementara perangkat lain langsung kehilangan akses.",
    request: z.object({ tokenSesi: z.string().max(200) }),
    response: z.object({ ok: z.boolean(), dicabut: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const pengguna = await penggunaDariSesi(db, args.tokenSesi);
      if (!pengguna) {
        throw new Error("Silakan masuk terlebih dahulu.");
      }
      const sesiIni = await cariSesi(db, args.tokenSesi);
      const semua = await db
        .select()
        .from(schema.sesiPengguna)
        .where(eq(schema.sesiPengguna.penggunaId, pengguna.id));
      // Hapus semua sesi lain; sesi pemanggil dipertahankan supaya
      // perangkat ini tetap masuk. Bandingkan dengan hash (format
      // tersimpan) dan token polos lama — pola yang sama dengan
      // logoutAccount.
      const simpan = new Set<string>();
      if (sesiIni) simpan.add(sesiIni.token);
      simpan.add(await hashTokenSesi(args.tokenSesi));
      simpan.add(args.tokenSesi);
      let dicabut = 0;
      for (const s of semua) {
        if (simpan.has(s.token)) continue;
        await db
          .delete(schema.sesiPengguna)
          .where(eq(schema.sesiPengguna.token, s.token));
        dicabut += 1;
      }
      ctx.invalidateQueries();
      return { ok: true, dicabut };
    },
  }),

  getMyAccount: defineAction({
    description:
      "Profil akun yang sedang login beserta keluarganya sendiri, daftar keluarga yang dapat dipilih sebagai keluarga aktif, keanggotaan acaranya (termasuk undangan yang masih menunggu keputusan Gabung/Tolak), dan — tanpa login — status mode pemilik perangkat.",
    request: z.object({ ...sesiOpsional }),
    response: z.object({
      masuk: z.boolean(),
      profil: profilAkun.nullable(),
      keluargaPilihan: z.array(
        z.object({
          keluargaId: z.number(),
          keluargaNama: z.string(),
          peran: z.enum(["pemilik", "anggota"]),
        }),
      ),
      keanggotaan: z.array(keanggotaanRingkas),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const pengguna = await penggunaDariSesi(db, args.tokenSesi);
      if (!pengguna) {
        return {
          masuk: false,
          profil: null,
          keluargaPilihan: [],
          keanggotaan: [],
        };
      }
      const keanggotaan = await daftarKeanggotaan(db, pengguna.id);
      const pilihanMap = new Map<
        number,
        { keluargaId: number; keluargaNama: string; peran: "pemilik" | "anggota" }
      >();
      pilihanMap.set(pengguna.keluargaId, {
        keluargaId: pengguna.keluargaId,
        keluargaNama: await namaKeluarga(db, pengguna.keluargaId),
        peran: "pemilik",
      });
      for (const k of keanggotaan) {
        if (k.status === "aktif" && !pilihanMap.has(k.keluargaId)) {
          pilihanMap.set(k.keluargaId, {
            keluargaId: k.keluargaId,
            keluargaNama: k.keluargaNama,
            peran: "anggota",
          });
        }
      }
      return {
        masuk: true,
        profil: {
          penggunaId: pengguna.id,
          nama: pengguna.nama,
          email: pengguna.email,
          keluargaId: pengguna.keluargaId,
          keluargaNama: await namaKeluarga(db, pengguna.keluargaId),
        },
        keluargaPilihan: [...pilihanMap.values()],
        keanggotaan,
      };
    },
  }),

  // ---------- Tahap 3: undangan & anggota acara ----------

  getEventInvitation: defineAction({
    description:
      "Untuk pemilik acara: tautan undangan aktif acara ini (atau kosong), daftar anggota beserta statusnya, dan izin ekspor untuk anggota. Hanya metadata keanggotaan acara tersebut.",
    request: z.object({
      acaraId: z.number().int().positive(),
      ...sesiOpsional,
    }),
    response: z.object({
      token: z.string().nullable(),
      dibuatPada: z.string().nullable(),
      anggotaBolehEkspor: z.boolean(),
      anggota: z.array(
        z.object({
          anggotaId: z.number(),
          penggunaId: z.number(),
          nama: z.string(),
          email: z.string(),
          status: z.enum(["menunggu", "aktif", "ditolak", "dicabut"]),
          sejak: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const konteks = await resolveKonteks(db, args.tokenSesi, args.keluargaAktifId);
      const { acara: ac, peran } = await aksesAcara(db, konteks, args.acaraId);
      if (peran === "anggota") {
        throw new Error(
          "Hanya pemilik acara yang dapat mengelola undangan dan anggota acara ini.",
        );
      }
      const undangan = await db
        .select()
        .from(schema.undanganAcara)
        .where(
          and(
            eq(schema.undanganAcara.acaraId, ac.id),
            eq(schema.undanganAcara.aktif, true),
          ),
        )
        .orderBy(desc(schema.undanganAcara.id));
      const aktif = undangan[0] ?? null;
      const anggotaRows = await db
        .select()
        .from(schema.anggotaAcara)
        .where(eq(schema.anggotaAcara.acaraId, ac.id))
        .orderBy(desc(schema.anggotaAcara.createdAt));
      const penggunaRows = await db.select().from(schema.pengguna);
      const peta = new Map(penggunaRows.map((p) => [p.id, p]));
      return {
        token: aktif ? await tokenUndanganAcaraTampil(db, aktif) : null,
        dibuatPada: aktif ? aktif.createdAt.toISOString() : null,
        anggotaBolehEkspor: ac.anggotaBolehEkspor,
        anggota: anggotaRows.map((a) => ({
          anggotaId: a.id,
          penggunaId: a.penggunaId,
          nama: peta.get(a.penggunaId)?.nama ?? "Pengguna",
          email: peta.get(a.penggunaId)?.email ?? "",
          status: a.status,
          sejak: a.createdAt.toISOString(),
        })),
      };
    },
  }),

  createInvitationLink: defineAction({
    description:
      "Pemilik acara membuat tautan undangan baru khusus untuk satu acara (PRD 5.14): token lama acara ini otomatis dinonaktifkan. Tautan dibagikan pemilik lewat WhatsApp atau cara lain; membuka tautan tidak membuka data apa pun sebelum calon anggota login dan menekan Gabung.",
    request: z.object({
      acaraId: z.number().int().positive(),
      ...sesiOpsional,
    }),
    response: z.object({ token: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const konteks = await resolveKonteks(db, args.tokenSesi, args.keluargaAktifId);
      const { acara: ac, peran } = await aksesAcara(db, konteks, args.acaraId);
      if (peran === "anggota") {
        throw new Error(
          "Hanya pemilik acara yang dapat membuat tautan undangan.",
        );
      }
      await db
        .update(schema.undanganAcara)
        .set({ aktif: false, dinonaktifkanPada: new Date() })
        .where(
          and(
            eq(schema.undanganAcara.acaraId, ac.id),
            eq(schema.undanganAcara.aktif, true),
          ),
        );
      const versiSebelumnya = await db
        .select({ versi: schema.undanganAcara.versiToken })
        .from(schema.undanganAcara)
        .where(eq(schema.undanganAcara.acaraId, ac.id))
        .orderBy(desc(schema.undanganAcara.versiToken))
        .limit(1);
      const versi = (versiSebelumnya[0]?.versi ?? 0) + 1;
      const token = await turunkanTokenUndanganAcara(db, ac.id, versi);
      await db.insert(schema.undanganAcara).values({
        keluargaId: ac.keluargaId,
        acaraId: ac.id,
        token: await hashTokenUndanganAcara(token),
        aktif: true,
        berakhirPada: new Date(Date.now() + MASA_TOKEN_UNDANGAN_ACARA_MS),
        versiToken: versi,
      });
      ctx.invalidateQueries();
      return { token };
    },
  }),

  disableInvitationLink: defineAction({
    description:
      "Pemilik acara menonaktifkan tautan undangan aktif acara ini; tautan yang sudah dibagikan tidak lagi dapat dipakai membuka undangan baru. Keanggotaan yang sudah aktif tidak terpengaruh.",
    request: z.object({
      acaraId: z.number().int().positive(),
      ...sesiOpsional,
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const konteks = await resolveKonteks(db, args.tokenSesi, args.keluargaAktifId);
      const { acara: ac, peran } = await aksesAcara(db, konteks, args.acaraId);
      if (peran === "anggota") {
        throw new Error(
          "Hanya pemilik acara yang dapat menonaktifkan tautan undangan.",
        );
      }
      await db
        .update(schema.undanganAcara)
        .set({ aktif: false, dinonaktifkanPada: new Date() })
        .where(
          and(
            eq(schema.undanganAcara.acaraId, ac.id),
            eq(schema.undanganAcara.aktif, true),
          ),
        );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  setMemberExportAllowed: defineAction({
    description:
      "Pemilik acara mengatur apakah anggota keluarga yang membantu acara ini boleh mengekspor data acara ini (PRD 5.13). Bawaan: tidak boleh.",
    request: z.object({
      acaraId: z.number().int().positive(),
      boleh: z.boolean(),
      ...sesiOpsional,
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const konteks = await resolveKonteks(db, args.tokenSesi, args.keluargaAktifId);
      const { acara: ac, peran } = await aksesAcara(db, konteks, args.acaraId);
      if (peran === "anggota") {
        throw new Error(
          "Hanya pemilik acara yang dapat mengatur izin ekspor anggota.",
        );
      }
      await db
        .update(schema.acara)
        .set({ anggotaBolehEkspor: args.boleh })
        .where(eq(schema.acara.id, ac.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  openInvitation: defineAction({
    description:
      "Calon anggota membuka tautan/kode undangan acara sambil login (PRD 5.14): membuat notifikasi undangan berstatus menunggu untuk akunnya dan mengembalikan bunyi notifikasinya. Membuka undangan belum membuka data acara apa pun; data baru tampil setelah calon anggota menekan Gabung.",
    request: z.object({
      tokenUndangan: z.string().trim().min(4).max(60),
      ...sesiOpsional,
    }),
    response: z.object({
      anggotaId: z.number(),
      keluargaNama: z.string(),
      acaraNama: z.string(),
      acaraTanggal: z.string(),
      status: z.enum(["menunggu", "aktif", "ditolak", "dicabut"]),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const pengguna = await penggunaDariSesi(db, args.tokenSesi);
      if (!pengguna) {
        throw new Error(
          "Kamu harus masuk dulu (atau mendaftar) sebelum membuka undangan ini. Buka menu Akun, masuk, lalu buka kembali tautan undangannya.",
        );
      }
      const kode = args.tokenUndangan.trim().toUpperCase();
      const hash = await hashTokenUndanganAcara(kode);
      let undRows = await db
        .select()
        .from(schema.undanganAcara)
        .where(eq(schema.undanganAcara.token, hash));
      let und = undRows[0];
      if (!und) {
        // Baris lama polos: verifikasi sekali lalu upgrade ke hash.
        // Baris yang tersimpan sudah berupa hash tidak boleh cocok di
        // sini — yang dibawa adalah nilai hash curian dari DB.
        undRows = await db
          .select()
          .from(schema.undanganAcara)
          .where(eq(schema.undanganAcara.token, kode));
        const lama = undRows[0];
        if (lama && !adalahHashToken(lama.token)) {
          await db
            .update(schema.undanganAcara)
            .set({ token: hash })
            .where(eq(schema.undanganAcara.id, lama.id));
          und = { ...lama, token: hash };
        }
      }
      if (!und || !und.aktif) {
        throw new Error(
          "Tautan undangan tidak ditemukan atau sudah dinonaktifkan pemilik acara. Minta tautan terbaru kepada pemilik acara.",
        );
      }
      if (und.berakhirPada && und.berakhirPada.getTime() <= Date.now()) {
        throw new Error(
          "Tautan undangan ini sudah kedaluwarsa (berlaku 30 hari). Minta tautan terbaru kepada pemilik acara.",
        );
      }
      if (und.keluargaId === pengguna.keluargaId) {
        throw new Error(
          "Undangan ini untuk acara keluargamu sendiri — kamu sudah menjadi pemiliknya dan tidak perlu bergabung sebagai anggota.",
        );
      }
      const acaraRows = await db
        .select()
        .from(schema.acara)
        .where(eq(schema.acara.id, und.acaraId));
      const ac = acaraRows[0];
      if (!ac) throw new Error("Acara pada undangan ini tidak ditemukan.");
      const sudah = await db
        .select()
        .from(schema.anggotaAcara)
        .where(
          and(
            eq(schema.anggotaAcara.acaraId, ac.id),
            eq(schema.anggotaAcara.penggunaId, pengguna.id),
          ),
        )
        .orderBy(desc(schema.anggotaAcara.id));
      let anggota = sudah[0] ?? null;
      if (!anggota || anggota.status === "ditolak" || anggota.status === "dicabut") {
        const baru = await db
          .insert(schema.anggotaAcara)
          .values({
            keluargaId: und.keluargaId,
            acaraId: ac.id,
            penggunaId: pengguna.id,
            undanganId: und.id,
            status: "menunggu",
          })
          .returning({ id: schema.anggotaAcara.id });
        const row = baru[0];
        if (!row) throw new Error("Undangan gagal dibuka. Coba lagi.");
        anggota = {
          id: row.id,
          keluargaId: und.keluargaId,
          acaraId: ac.id,
          penggunaId: pengguna.id,
          undanganId: und.id,
          status: "menunggu" as const,
          createdAt: new Date(),
          diputuskanPada: null,
        };
      }
      ctx.invalidateQueries();
      return {
        anggotaId: anggota.id,
        keluargaNama: await namaKeluarga(db, und.keluargaId),
        acaraNama: ac.nama,
        acaraTanggal: ac.tanggal,
        status: anggota.status,
      };
    },
  }),

  respondInvitation: defineAction({
    description:
      "Calon anggota memutuskan undangan yang menunggunya: Gabung mengaktifkan keanggotaan pada acara tersebut (data acara tampil untuknya dengan peran anggota), Tolak menolak undangan (PRD 5.14).",
    request: z.object({
      anggotaId: z.number().int().positive(),
      keputusan: z.enum(["gabung", "tolak"]),
      ...sesiOpsional,
    }),
    response: z.object({
      ok: z.boolean(),
      status: z.enum(["menunggu", "aktif", "ditolak", "dicabut"]),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const pengguna = await penggunaDariSesi(db, args.tokenSesi);
      if (!pengguna) {
        throw new Error("Kamu harus masuk dulu untuk memutuskan undangan.");
      }
      const rows = await db
        .select()
        .from(schema.anggotaAcara)
        .where(eq(schema.anggotaAcara.id, args.anggotaId));
      const anggota = rows[0];
      if (!anggota || anggota.penggunaId !== pengguna.id) {
        throw new Error("Undangan tidak ditemukan.");
      }
      if (anggota.status !== "menunggu") {
        throw new Error("Undangan ini sudah diputuskan sebelumnya.");
      }
      const statusBaru = args.keputusan === "gabung" ? "aktif" : "ditolak";
      await db
        .update(schema.anggotaAcara)
        .set({ status: statusBaru, diputuskanPada: new Date() })
        .where(eq(schema.anggotaAcara.id, anggota.id));
      ctx.invalidateQueries();
      return { ok: true, status: statusBaru as "aktif" | "ditolak" };
    },
  }),

  revokeMember: defineAction({
    description:
      "Pemilik acara mencabut akses satu anggota pada acaranya (PRD 5.14 butir 7): acara tidak lagi tampil untuk anggota tersebut, sedangkan data yang sudah dia input tetap tersimpan pada acara pemiliknya.",
    request: z.object({
      anggotaId: z.number().int().positive(),
      ...sesiOpsional,
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.anggotaAcara)
        .where(eq(schema.anggotaAcara.id, args.anggotaId));
      const anggota = rows[0];
      if (!anggota) throw new Error("Anggota tidak ditemukan.");
      const konteks = await resolveKonteks(db, args.tokenSesi, args.keluargaAktifId);
      const { peran } = await aksesAcara(db, konteks, anggota.acaraId);
      if (peran === "anggota") {
        throw new Error(
          "Hanya pemilik acara yang dapat mencabut akses anggota.",
        );
      }
      await db
        .update(schema.anggotaAcara)
        .set({ status: "dicabut", diputuskanPada: new Date() })
        .where(eq(schema.anggotaAcara.id, anggota.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // ---------- Tahap 3: pengumuman (PRD 5.16.5) ----------

  getAnnouncements: defineAction({
    description:
      "Pengumuman aktif untuk pengirim saat ini: yang sedang dalam jendela tampil, sesuai sasarannya (semua keluarga, keluarga pada paket tertentu, atau keluarga ini), dan belum ditutup oleh pengirim.",
    request: z.object({ ...sesiOpsional }),
    response: z.object({ pengumuman: z.array(pengumumanItem) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const konteks = await resolveKonteks(db, args.tokenSesi, args.keluargaAktifId);
      const kid = konteks.keluargaAktifId;
      const sekarang = new Date();
      const rows = await db
        .select()
        .from(schema.pengumuman)
        .orderBy(desc(schema.pengumuman.createdAt), desc(schema.pengumuman.id));
      const langganan = await daftarLangganan(db, kid);
      const paketAktif = new Set(
        langganan.filter((l) => l.masihAktif).map((l) => l.paketNama),
      );
      const ditutup = await db
        .select()
        .from(schema.pengumumanDitutup)
        .where(eq(schema.pengumumanDitutup.penggunaKunci, konteks.kunciPengguna));
      const ditutupSet = new Set(ditutup.map((d) => d.pengumumanId));
      const tampil = rows.filter((p) => {
        if (p.mulaiPada.getTime() > sekarang.getTime()) return false;
        if (p.berhentiPada && p.berhentiPada.getTime() <= sekarang.getTime()) {
          return false;
        }
        if (ditutupSet.has(p.id)) return false;
        if (p.sasaran === "semua") return true;
        if (p.sasaran === "keluarga") return p.sasaranKeluargaId === kid;
        return p.sasaranPaket !== null && paketAktif.has(p.sasaranPaket);
      });
      return {
        pengumuman: tampil.map((p) => ({
          id: p.id,
          judul: p.judul,
          isi: p.isi,
          sasaran: p.sasaran,
          sasaranPaket: p.sasaranPaket,
          sasaranKeluargaId: p.sasaranKeluargaId,
          mulaiPada: p.mulaiPada.toISOString(),
          berhentiPada: p.berhentiPada ? p.berhentiPada.toISOString() : null,
          dibuatPada: p.createdAt.toISOString(),
        })),
      };
    },
  }),

  dismissAnnouncement: defineAction({
    description:
      "Menutup satu pengumuman untuk pengirim saat ini; sistem mencatatnya agar banner tidak tampil lagi untuk akun tersebut (PRD 5.16.5).",
    request: z.object({
      pengumumanId: z.number().int().positive(),
      ...sesiOpsional,
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const konteks = await resolveKonteks(db, args.tokenSesi, args.keluargaAktifId);
      const sudah = await db
        .select()
        .from(schema.pengumumanDitutup)
        .where(
          and(
            eq(schema.pengumumanDitutup.pengumumanId, args.pengumumanId),
            eq(schema.pengumumanDitutup.penggunaKunci, konteks.kunciPengguna),
          ),
        );
      if (!sudah[0]) {
        await db.insert(schema.pengumumanDitutup).values({
          pengumumanId: args.pengumumanId,
          penggunaKunci: konteks.kunciPengguna,
        });
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  listAnnouncements: defineAction({
    description:
      "Panel pemilik: seluruh pengumuman yang pernah dibuat beserta sasaran dan jendela tampilnya.",
    request: z.object({}),
    response: z.object({ pengumuman: z.array(pengumumanItem) }),
    async handler(ctx) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.pengumuman)
        .orderBy(desc(schema.pengumuman.createdAt), desc(schema.pengumuman.id));
      return {
        pengumuman: rows.map((p) => ({
          id: p.id,
          judul: p.judul,
          isi: p.isi,
          sasaran: p.sasaran,
          sasaranPaket: p.sasaranPaket,
          sasaranKeluargaId: p.sasaranKeluargaId,
          mulaiPada: p.mulaiPada.toISOString(),
          berhentiPada: p.berhentiPada ? p.berhentiPada.toISOString() : null,
          dibuatPada: p.createdAt.toISOString(),
        })),
      };
    },
  }),

  createAnnouncement: defineAction({
    description:
      "Pemilik aplikasi membuat pengumuman di dalam aplikasi (PRD 5.16.5): judul, isi, tanggal mulai tampil, tanggal berhenti tampil (opsional), dan sasaran — semua keluarga, keluarga pada paket tertentu, atau satu keluarga tertentu.",
    request: z.object({
      judul: z.string().trim().min(1).max(120),
      isi: z.string().trim().min(1).max(1000),
      sasaran: z.enum(["semua", "paket", "keluarga"]),
      sasaranPaket: z.string().trim().max(80).nullable().default(null),
      sasaranKeluargaId: z.number().int().positive().nullable().default(null),
      mulaiPada: z.string().max(30).default(""),
      berhentiPada: z.string().max(30).default(""),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      if (args.sasaran === "paket" && !args.sasaranPaket) {
        throw new Error("Pilih paket sasaran untuk pengumuman ini.");
      }
      if (args.sasaran === "keluarga" && !args.sasaranKeluargaId) {
        throw new Error("Pilih keluarga sasaran untuk pengumuman ini.");
      }
      const mulai = args.mulaiPada ? new Date(args.mulaiPada) : new Date();
      if (Number.isNaN(mulai.getTime())) {
        throw new Error("Tanggal mulai tampil tidak valid.");
      }
      const berhenti = args.berhentiPada ? new Date(args.berhentiPada) : null;
      if (berhenti && Number.isNaN(berhenti.getTime())) {
        throw new Error("Tanggal berhenti tampil tidak valid.");
      }
      const rows = await db
        .insert(schema.pengumuman)
        .values({
          judul: args.judul,
          isi: args.isi,
          sasaran: args.sasaran,
          sasaranPaket: args.sasaran === "paket" ? args.sasaranPaket : null,
          sasaranKeluargaId:
            args.sasaran === "keluarga" ? args.sasaranKeluargaId : null,
          mulaiPada: mulai,
          berhentiPada: berhenti,
        })
        .returning({ id: schema.pengumuman.id });
      const row = rows[0];
      if (!row) throw new Error("Pengumuman gagal dibuat.");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  deleteAnnouncement: defineAction({
    description: "Pemilik aplikasi menghapus satu pengumuman beserta catatan penutupnya.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.pengumumanDitutup)
        .where(eq(schema.pengumumanDitutup.pengumumanId, args.id));
      await db
        .delete(schema.pengumuman)
        .where(eq(schema.pengumuman.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // ---------- Tahap 3: fasilitas pemilik (PRD 5.16) ----------

  getOwnerDashboard: defineAction({
    description:
      "Dashboard pemilik aplikasi (PRD 5.16.1): agregat metadata layanan saja — keluarga terdaftar/baru/aktif, paket aktif/hampir habis/berakhir, pembayaran menunggu verifikasi, scan bulan ini per jalur paket, dan status key OCR server. Tidak memuat isi data keluarga mana pun.",
    request: z.object({}),
    response: z.object({
      totalKeluarga: z.number(),
      keluargaBaruBulanIni: z.number(),
      keluargaAktif: z.number(),
      keluargaDinonaktifkan: z.number(),
      paketAktif: z.number(),
      paketHampirHabis: z.number(),
      paketBerakhir: z.number(),
      pembayaranMenunggu: z.number(),
      scanBulanIni: z.number(),
      scanBulanIniBerbayar: z.number(),
      scanBulanIniGratis: z.number(),
      keyServer: z.array(
        z.object({
          penyedia: z.enum(["datalab", "gemini", "google_vision"]),
          label: z.string(),
          tersimpan: z.boolean(),
          samaran: z.string().nullable(),
        }),
      ),
    }),
    async handler(ctx) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      const sekarang = new Date();
      const awalBulan = new Date(sekarang.getFullYear(), sekarang.getMonth(), 1);
      const keluargaRows = await db.select().from(schema.keluarga);
      const langgananRows = await db.select().from(schema.langgananAktif);
      const permintaanRows = await db.select().from(schema.permintaanPembelian);
      const scanRows = await db.select().from(schema.hasilScan);
      const kredRows = await db.select().from(schema.kredensialOcr);
      const keluargaBerbayar = new Set(
        langgananRows
          .filter((l) => l.aktifSampai.getTime() > sekarang.getTime())
          .map((l) => l.keluargaId),
      );
      const scanBulan = scanRows.filter(
        (s) => s.createdAt.getTime() >= awalBulan.getTime(),
      );
      const perPenyedia = new Map(
        await Promise.all(
          kredRows.map(async (k) => {
            const jelas = await bukaKunciTersimpan(db, k.kunci);
            return [k.penyedia, jelas] as const;
          }),
        ),
      );
      const penyediaList = ["datalab", "gemini", "google_vision"] as const;
      return {
        totalKeluarga: keluargaRows.length,
        keluargaBaruBulanIni: keluargaRows.filter(
          (k) => k.createdAt.getTime() >= awalBulan.getTime(),
        ).length,
        keluargaAktif: keluargaRows.filter((k) => k.status === "aktif").length,
        keluargaDinonaktifkan: keluargaRows.filter(
          (k) => k.status === "dinonaktifkan",
        ).length,
        paketAktif: langgananRows.filter(
          (l) => l.aktifSampai.getTime() > sekarang.getTime(),
        ).length,
        paketHampirHabis: langgananRows.filter(
          (l) =>
            l.aktifSampai.getTime() > sekarang.getTime() &&
            l.aktifSampai.getTime() - sekarang.getTime() <= 7 * 86_400_000,
        ).length,
        paketBerakhir: langgananRows.filter(
          (l) => l.aktifSampai.getTime() <= sekarang.getTime(),
        ).length,
        pembayaranMenunggu: permintaanRows.filter(
          (p) => p.status === "menunggu",
        ).length,
        scanBulanIni: scanBulan.length,
        scanBulanIniBerbayar: scanBulan.filter((s) =>
          keluargaBerbayar.has(s.keluargaId),
        ).length,
        scanBulanIniGratis: scanBulan.filter(
          (s) => !keluargaBerbayar.has(s.keluargaId),
        ).length,
        keyServer: penyediaList.map((p) => {
          const kunci = perPenyedia.get(p);
          return {
            penyedia: p,
            label: LABEL_PENYEDIA[p] ?? p,
            tersimpan: kunci !== undefined,
            samaran:
              kunci !== undefined && kunci !== null
                ? samarkanKunci(kunci)
                : null,
          };
        }),
      };
    },
  }),

  listFamilies: defineAction({
    description:
      "Kelola pengguna/keluarga (PRD 5.16.2): daftar keluarga beserta pemilik akun, tanggal daftar, status akun, status paket, sisa halaman scan gratis, dan pemakaian key server per keluarga dalam angka — tanpa isi data keluarga mana pun. Dilengkapi catatan tindakan pemilik terakhir.",
    request: z.object({}),
    response: z.object({
      keluarga: z.array(
        z.object({
          id: z.number(),
          nama: z.string(),
          pemilikNama: z.string().nullable(),
          pemilikEmail: z.string().nullable(),
          terdaftarPada: z.string(),
          status: z.enum(["aktif", "dinonaktifkan"]),
          alasanNonaktif: z.string().nullable(),
          paketNama: z.string().nullable(),
          paketBerakhirPada: z.string().nullable(),
          paketMasihAktif: z.boolean(),
          scanTerpakai: z.number(),
          sisaScanGratis: z.number(),
          jumlahAcara: z.number(),
          jumlahTamu: z.number(),
          jumlahScan: z.number(),
        }),
      ),
      log: z.array(
        z.object({
          id: z.number(),
          tindakan: z.string(),
          keluargaId: z.number().nullable(),
          rincian: z.string(),
          dibuatPada: z.string(),
        }),
      ),
    }),
    async handler(ctx) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      const [keluargaRows, penggunaRows, langgananRows, scanRows, acaraRows, catatanRows, batas, logRows] =
        await Promise.all([
          db.select().from(schema.keluarga).orderBy(asc(schema.keluarga.id)),
          db.select().from(schema.pengguna),
          db.select().from(schema.langgananAktif),
          db.select().from(schema.hasilScan),
          db.select().from(schema.acara),
          db.select().from(schema.catatanTamu),
          batasScanGratis(db),
          db
            .select()
            .from(schema.logTindakanPemilik)
            .orderBy(
              desc(schema.logTindakanPemilik.createdAt),
              desc(schema.logTindakanPemilik.id),
            ),
        ]);
      const sekarang = Date.now();
      const petaPengguna = new Map(penggunaRows.map((p) => [p.id, p]));
      return {
        keluarga: keluargaRows.map((k) => {
          const pemilik = k.pemilikPenggunaId
            ? petaPengguna.get(k.pemilikPenggunaId)
            : penggunaRows.find((p) => p.keluargaId === k.id);
          const langgananKeluarga = langgananRows
            .filter((l) => l.keluargaId === k.id)
            .sort((a, b) => b.aktifSampai.getTime() - a.aktifSampai.getTime());
          const terbaru = langgananKeluarga[0] ?? null;
          const terpakai = scanRows.filter((s) => s.keluargaId === k.id).length;
          return {
            id: k.id,
            nama: k.nama,
            pemilikNama: pemilik?.nama ?? (k.id === KELUARGA ? "Pemilik perangkat" : null),
            pemilikEmail: pemilik?.email ?? null,
            terdaftarPada: k.createdAt.toISOString(),
            status: k.status,
            alasanNonaktif: k.alasanNonaktif,
            paketNama: terbaru?.paketNama ?? null,
            paketBerakhirPada: terbaru
              ? terbaru.aktifSampai.toISOString()
              : null,
            paketMasihAktif: terbaru
              ? terbaru.aktifSampai.getTime() > sekarang
              : false,
            scanTerpakai: terpakai,
            sisaScanGratis: Math.max(0, batas - terpakai),
            jumlahAcara: acaraRows.filter((a) => a.keluargaId === k.id).length,
            jumlahTamu: catatanRows.filter((c) => c.keluargaId === k.id).length,
            jumlahScan: terpakai,
          };
        }),
        log: logRows.slice(0, 30).map((l) => ({
          id: l.id,
          tindakan: l.tindakan,
          keluargaId: l.keluargaId,
          rincian: l.rincian,
          dibuatPada: l.createdAt.toISOString(),
        })),
      };
    },
  }),

  setFamilyStatus: defineAction({
    description:
      "Pemilik aplikasi menonaktifkan sementara atau mengaktifkan kembali akun satu keluarga (PRD 5.16.2). Penonaktifan wajib beralasan, tercatat, mencabut seluruh sesi login keluarga tersebut saat itu juga, dan tidak menghapus datanya; akun yang dinonaktifkan tidak dapat masuk selama penonaktifan.",
    request: z.object({
      keluargaId: z.number().int().positive(),
      status: z.enum(["aktif", "dinonaktifkan"]),
      alasan: z.string().trim().max(300).default(""),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      if (args.status === "dinonaktifkan" && !args.alasan) {
        throw new Error("Alasan penonaktifan wajib dicatat.");
      }
      const rows = await db
        .select()
        .from(schema.keluarga)
        .where(eq(schema.keluarga.id, args.keluargaId));
      const kel = rows[0];
      if (!kel) throw new Error("Keluarga tidak ditemukan.");
      await db
        .update(schema.keluarga)
        .set({
          status: args.status,
          alasanNonaktif:
            args.status === "dinonaktifkan" ? args.alasan : null,
        })
        .where(eq(schema.keluarga.id, kel.id));
      if (args.status === "dinonaktifkan") {
        // Cabut seluruh sesi login akun keluarga ini sekarang juga —
        // penonaktifan tidak boleh hanya menolak login berikutnya
        // sementara sesi lama tetap berkuasa sampai 30 hari.
        const akun = await db
          .select({ id: schema.pengguna.id })
          .from(schema.pengguna)
          .where(eq(schema.pengguna.keluargaId, kel.id));
        if (akun.length > 0) {
          await db
            .delete(schema.sesiPengguna)
            .where(
              inArray(
                schema.sesiPengguna.penggunaId,
                akun.map((p) => p.id),
              ),
            );
        }
      }
      await catatLogPemilik(
        db,
        args.status === "dinonaktifkan"
          ? "nonaktifkan_keluarga"
          : "aktifkan_keluarga",
        kel.id,
        `Keluarga "${kel.nama}" ${args.status === "dinonaktifkan" ? "dinonaktifkan sementara" : "diaktifkan kembali"}. Alasan: ${args.alasan || "-"}`,
      );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  resetFamilyAccess: defineAction({
    description:
      "Pemilik aplikasi memicu pengaturan ulang akses satu keluarga (PRD 5.16.2): seluruh sesi login akun-akun keluarga tersebut dicabut sehingga mereka harus masuk kembali. Tindakan tercatat.",
    request: z.object({
      keluargaId: z.number().int().positive(),
      alasan: z.string().trim().max(300).default(""),
    }),
    response: z.object({ ok: z.boolean(), sesiDicabut: z.number() }),
    async handler(ctx, args) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.keluarga)
        .where(eq(schema.keluarga.id, args.keluargaId));
      const kel = rows[0];
      if (!kel) throw new Error("Keluarga tidak ditemukan.");
      const akun = await db
        .select()
        .from(schema.pengguna)
        .where(eq(schema.pengguna.keluargaId, kel.id));
      let dicabut = 0;
      for (const p of akun) {
        const sesi = await db
          .select()
          .from(schema.sesiPengguna)
          .where(eq(schema.sesiPengguna.penggunaId, p.id));
        dicabut += sesi.length;
        await db
          .delete(schema.sesiPengguna)
          .where(eq(schema.sesiPengguna.penggunaId, p.id));
      }
      await catatLogPemilik(
        db,
        "atur_ulang_akses",
        kel.id,
        `${dicabut} sesi login keluarga "${kel.nama}" dicabut (atur ulang akses). Alasan: ${args.alasan || "-"}`,
      );
      ctx.invalidateQueries();
      return { ok: true, sesiDicabut: dicabut };
    },
  }),

  hapusKeluarga: defineAction({
    description:
      "Pemilik aplikasi menghapus satu keluarga beserta seluruh datanya secara permanen (PRD 5.16.2): acara, tamu, scan/draf, undangan digital + RSVP, undangan anggota, langganan/permintaan, tiket bantuan, dan berkasnya; sesi login keluarga dicabut. Keluarga bawaan (id 1) tidak dapat dihapus dan keluarga berpaket aktif harus dibatalkan dulu.",
    request: z.object({
      keluargaId: z.number().int().positive(),
      alasan: z.string().trim().min(1).max(300),
    }),
    response: z.object({
      ok: z.boolean(),
      acaraDihapus: z.number(),
      tamuDihapus: z.number(),
      scanDihapus: z.number(),
    }),
    async handler(ctx, args) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.keluarga)
        .where(eq(schema.keluarga.id, args.keluargaId));
      const kel = rows[0];
      if (!kel) throw new Error("Keluarga tidak ditemukan.");
      if (kel.id === KELUARGA) {
        throw new Error("Keluarga bawaan (Keluarga Utama) tidak dapat dihapus.");
      }
      const paketAktif = await db
        .select()
        .from(schema.langgananAktif)
        .where(eq(schema.langgananAktif.keluargaId, kel.id));
      if (paketAktif.some((l) => l.aktifSampai.getTime() > Date.now())) {
        throw new Error(
          "Keluarga ini masih punya paket aktif. Batalkan paketnya dulu sebelum menghapus keluarga.",
        );
      }
      // Kumpulkan dulu yang perlu dihitung / dihapus berkasnya.
      const [
        akun,
        acaraKeluarga,
        catatanKeluarga,
        scanKeluarga,
        tiketKeluarga,
        permintaanKeluarga,
        undanganKeluarga,
        pengumumanKeluarga,
      ] = await Promise.all([
        db.select().from(schema.pengguna).where(eq(schema.pengguna.keluargaId, kel.id)),
        db.select().from(schema.acara).where(eq(schema.acara.keluargaId, kel.id)),
        db.select().from(schema.catatanTamu).where(eq(schema.catatanTamu.keluargaId, kel.id)),
        db.select().from(schema.hasilScan).where(eq(schema.hasilScan.keluargaId, kel.id)),
        db.select().from(schema.tiketBantuan).where(eq(schema.tiketBantuan.keluargaId, kel.id)),
        db.select().from(schema.permintaanPembelian).where(eq(schema.permintaanPembelian.keluargaId, kel.id)),
        db.select().from(schema.undanganDigital).where(eq(schema.undanganDigital.keluargaId, kel.id)),
        db.select().from(schema.pengumuman).where(eq(schema.pengumuman.sasaranKeluargaId, kel.id)),
      ]);
      const kunciBerkas = [
        ...scanKeluarga.map((s) => s.fotoBlobKey),
        ...permintaanKeluarga.map((p) => p.buktiBlobKey),
        ...undanganKeluarga.map((u) => u.fotoBlobKey),
      ].filter((k): k is string => !!k);
      // Seluruh penghapusan DB berjalan dalam SATU batch atomik (libsql
      // lokal mengeksekusi batch dalam satu transaksi): bila satu
      // pernyataan gagal, tidak ada baris yang terhapus — keluarga tidak
      // pernah tertinggal setengah terhapus. `db.transaction` sengaja
      // tidak dipakai: tipe SpaceDb (SDK Muse maupun shim mandiri)
      // tidak mengeksposnya, jadi pemakaian itu merusak typecheck;
      // batch sudah ada di Pick dan cukup di sini.
      // Baris yatim ikut dihapus: undangan/anggota acara keluarga LAIN
      // untuk acara keluarga ini (acaraId), dan penanda pengumuman
      // ditutup milik pengguna keluarga lain (pengumumanId) — keduanya
      // lolos dari penghapusan lama yang hanya memakai keluargaId.
      // inArray dengan larik kosong aman (drizzle: `false`, tak ada
      // baris terhapus), jadi batch ini satu literal tanpa spread —
      // generik db.batch (drizzle-orm 0.45) menuntut tupel, dan spread
      // larik dinamis merusak inferensi tupel itu.
      const idAkun = akun.map((p) => p.id);
      const idTiket = tiketKeluarga.map((t) => t.id);
      const idAcara = acaraKeluarga.map((a) => a.id);
      const idPengumuman = pengumumanKeluarga.map((p) => p.id);
      await db.batch([
        // Cabut sesi login keluarga supaya akunnya tidak bisa masuk lagi.
        db.delete(schema.sesiPengguna).where(inArray(schema.sesiPengguna.penggunaId, idAkun)),
        db
          .delete(schema.pengumumanDitutup)
          .where(inArray(schema.pengumumanDitutup.penggunaKunci, idAkun.map(String))),
        db.delete(schema.balasanTiket).where(inArray(schema.balasanTiket.tiketId, idTiket)),
        // Anak dari acara keluarga ini dulu, termasuk milik keluarga
        // lain — baru induknya (urutan aman terhadap referensi).
        db.delete(schema.anggotaAcara).where(inArray(schema.anggotaAcara.acaraId, idAcara)),
        db.delete(schema.undanganAcara).where(inArray(schema.undanganAcara.acaraId, idAcara)),
        db
          .delete(schema.pengumumanDitutup)
          .where(inArray(schema.pengumumanDitutup.pengumumanId, idPengumuman)),
        db.delete(schema.tiketBantuan).where(eq(schema.tiketBantuan.keluargaId, kel.id)),
        db.delete(schema.pengembalianDana).where(eq(schema.pengembalianDana.keluargaId, kel.id)),
        db.delete(schema.langgananAktif).where(eq(schema.langgananAktif.keluargaId, kel.id)),
        db.delete(schema.permintaanPembelian).where(eq(schema.permintaanPembelian.keluargaId, kel.id)),
        db.delete(schema.tamuUndangan).where(eq(schema.tamuUndangan.keluargaId, kel.id)),
        db.delete(schema.undanganDigital).where(eq(schema.undanganDigital.keluargaId, kel.id)),
        db.delete(schema.anggotaAcara).where(eq(schema.anggotaAcara.keluargaId, kel.id)),
        db.delete(schema.undanganAcara).where(eq(schema.undanganAcara.keluargaId, kel.id)),
        db.delete(schema.barisDrafScan).where(eq(schema.barisDrafScan.keluargaId, kel.id)),
        db.delete(schema.pemakaianOcr).where(eq(schema.pemakaianOcr.keluargaId, kel.id)),
        db.delete(schema.hasilScan).where(eq(schema.hasilScan.keluargaId, kel.id)),
        db.delete(schema.catatanTamu).where(eq(schema.catatanTamu.keluargaId, kel.id)),
        db.delete(schema.orang).where(eq(schema.orang.keluargaId, kel.id)),
        db.delete(schema.acara).where(eq(schema.acara.keluargaId, kel.id)),
        db.delete(schema.pengumuman).where(eq(schema.pengumuman.sasaranKeluargaId, kel.id)),
        db.delete(schema.pengguna).where(eq(schema.pengguna.keluargaId, kel.id)),
        db.delete(schema.keluarga).where(eq(schema.keluarga.id, kel.id)),
        // Log penghapusan disimpan sebagai jejak audit pemilik; ikut
        // dalam batch yang sama supaya gagalnya penghapusan tidak
        // meninggalkan log atas keluarga yang masih ada.
        db.insert(schema.logTindakanPemilik).values({
          tindakan: "hapus_keluarga",
          keluargaId: kel.id,
          rincian: `Keluarga "${kel.nama}" dihapus permanen beserta ${acaraKeluarga.length} acara, ${catatanKeluarga.length} tamu, ${scanKeluarga.length} scan. Alasan: ${args.alasan}`,
        }),
      ]);
      // Berkas dihapus belakangan (rmSync force: berkas yang sudah tidak
      // ada tidak menggagalkan penghapusan).
      for (const kunci of kunciBerkas) await ctx.blobs.delete(kunci);
      ctx.invalidateQueries();
      return {
        ok: true,
        acaraDihapus: acaraKeluarga.length,
        tamuDihapus: catatanKeluarga.length,
        scanDihapus: scanKeluarga.length,
      };
    },
  }),

  cancelSubscription: defineAction({
    description:
      "Pemilik aplikasi membatalkan paket yang sedang aktif dan mencatat pengembalian dana (PRD 5.16.4): masa aktif diakhiri sekarang, dana dicatat sebagai dikembalikan di luar aplikasi lewat transfer balik beserta jumlah dan alasannya. Data keluarga tetap tersimpan (PRD 5.15.3).",
    request: z.object({
      langgananId: z.number().int().positive(),
      jumlahRefund: z.number().int().min(0).max(2_000_000_000).nullable().default(null),
      alasan: z.string().trim().min(1).max(300),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.langgananAktif)
        .where(eq(schema.langgananAktif.id, args.langgananId));
      const lang = rows[0];
      if (!lang) throw new Error("Paket aktif tidak ditemukan.");
      if (lang.aktifSampai.getTime() <= Date.now()) {
        throw new Error("Paket ini sudah berakhir dan tidak perlu dibatalkan.");
      }
      await db
        .update(schema.langgananAktif)
        .set({ aktifSampai: new Date() })
        .where(eq(schema.langgananAktif.id, lang.id));
      await db.insert(schema.pengembalianDana).values({
        keluargaId: lang.keluargaId,
        langgananId: lang.id,
        paketNama: lang.paketNama,
        jumlah: args.jumlahRefund,
        alasan: args.alasan,
      });
      await catatLogPemilik(
        db,
        "batalkan_paket_refund",
        lang.keluargaId,
        `Paket "${lang.paketNama}" dibatalkan; pengembalian dana ${args.jumlahRefund === null ? "(jumlah tidak dicatat)" : `Rp ${args.jumlahRefund.toLocaleString("id-ID")}`} lewat transfer balik. Alasan: ${args.alasan}`,
      );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  listActiveSubscriptions: defineAction({
    description:
      "Panel pemilik: seluruh langganan yang sedang aktif dari semua keluarga, untuk tindakan pembatalan paket & pengembalian dana (PRD 5.16.4). Hanya metadata langganan.",
    request: z.object({}),
    response: z.object({
      langganan: z.array(
        langgananRingkas.extend({
          langgananKeluargaId: z.number(),
          keluargaNama: z.string(),
        }),
      ),
    }),
    async handler(ctx) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.langgananAktif)
        .orderBy(desc(schema.langgananAktif.aktifSampai));
      const acaraRows = await db.select().from(schema.acara);
      const acaraById = new Map(acaraRows.map((a) => [a.id, a]));
      const sekarang = Date.now();
      const aktif = rows.filter((r) => r.aktifSampai.getTime() > sekarang);
      return {
        langganan: await Promise.all(
          aktif.map(async (r) => ({
            id: r.id,
            paketNama: r.paketNama,
            jenis: r.paketJenis,
            acaraId: r.acaraId,
            acaraNama:
              r.acaraId !== null
                ? (acaraById.get(r.acaraId)?.nama ?? null)
                : null,
            aktifDari: r.aktifDari.toISOString(),
            aktifSampai: r.aktifSampai.toISOString(),
            masihAktif: true,
            langgananKeluargaId: r.keluargaId,
            keluargaNama: await namaKeluarga(db, r.keluargaId),
          })),
        ),
      };
    },
  }),

  listFamilyEvents: defineAction({
    description:
      "Panel pemilik: daftar nama acara satu keluarga (metadata operasional) untuk memilih acara sasaran paket sekali pakai pada pemberian paket manual. Tidak memuat data tamu keluarga tersebut.",
    request: z.object({ keluargaId: z.number().int().positive() }),
    response: z.object({
      acara: z.array(z.object({ id: z.number(), nama: z.string() })),
    }),
    async handler(ctx, args) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await semuaAcara(db, args.keluargaId);
      return { acara: rows.map((a) => ({ id: a.id, nama: a.nama })) };
    },
  }),

  getOwnerReport: defineAction({
    description:
      "Laporan pemilik (PRD 5.16.6): rekap pemasukan dari pembayaran terverifikasi dirinci per paket dan per bulan, pembayaran ditolak dan pengembalian dana ditampilkan terpisah, paket paling laku (termasuk pemberian manual), serta keluarga aktif dan keluarga baru per bulan. Hanya angka layanan — nominal di sini adalah harga paket, bukan nominal pemberian tamu.",
    request: z.object({}),
    response: z.object({
      totalPemasukan: z.number(),
      jumlahTerverifikasi: z.number(),
      totalDitolak: z.number(),
      jumlahDitolak: z.number(),
      totalRefund: z.number(),
      pemasukanBersih: z.number(),
      totalKeluarga: z.number(),
      paketAktif: z.number(),
      permohonanMenunggu: z.number(),
      /** Benar bila setidaknya satu paket saat ini punya harga terisi. */
      adaHargaPaket: z.boolean(),
      perPaket: z.array(
        z.object({
          paketNama: z.string(),
          jumlah: z.number(),
          total: z.number(),
        }),
      ),
      perBulan: z.array(
        z.object({
          bulan: z.string(),
          label: z.string(),
          pemasukan: z.number(),
          keluargaAktif: z.number(),
          keluargaBaru: z.number(),
        }),
      ),
      paketTerlaris: z.array(
        z.object({ paketNama: z.string(), jumlahAktivasi: z.number() }),
      ),
    }),
    async handler(ctx) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      const [permintaanRows, refundRows, langgananRows, keluargaRows, acaraRows, catatanRows, scanRows] =
        await Promise.all([
          db.select().from(schema.permintaanPembelian),
          db.select().from(schema.pengembalianDana),
          db.select().from(schema.langgananAktif),
          db.select().from(schema.keluarga),
          db.select().from(schema.acara),
          db.select().from(schema.catatanTamu),
          db.select().from(schema.hasilScan),
        ]);
      const disetujui = permintaanRows.filter((p) => p.status === "disetujui");
      const ditolak = permintaanRows.filter((p) => p.status === "ditolak");
      const totalPemasukan = disetujui.reduce((a, p) => a + (p.harga ?? 0), 0);
      const totalRefund = refundRows.reduce((a, r) => a + (r.jumlah ?? 0), 0);
      const perPaketMap = new Map<string, { jumlah: number; total: number }>();
      for (const p of disetujui) {
        const e = perPaketMap.get(p.paketNama) ?? { jumlah: 0, total: 0 };
        e.jumlah += 1;
        e.total += p.harga ?? 0;
        perPaketMap.set(p.paketNama, e);
      }
      const aktivasiMap = new Map<string, number>();
      for (const l of langgananRows) {
        aktivasiMap.set(l.paketNama, (aktivasiMap.get(l.paketNama) ?? 0) + 1);
      }
      const namaBulan = [
        "Januari", "Februari", "Maret", "April", "Mei", "Juni",
        "Juli", "Agustus", "September", "Oktober", "November", "Desember",
      ];
      const kunciBulan = (d: Date) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const bulanSet = new Set<string>();
      const sekarang = new Date();
      for (let i = 5; i >= 0; i--) {
        const d = new Date(sekarang.getFullYear(), sekarang.getMonth() - i, 1);
        bulanSet.add(kunciBulan(d));
      }
      for (const p of disetujui) {
        if (p.diputuskanPada) bulanSet.add(kunciBulan(p.diputuskanPada));
      }
      const aktifPerBulan = new Map<string, Set<number>>();
      const tandaiAktif = (keluargaId: number, pada: Date) => {
        const k = kunciBulan(pada);
        const set = aktifPerBulan.get(k) ?? new Set<number>();
        set.add(keluargaId);
        aktifPerBulan.set(k, set);
      };
      for (const a of acaraRows) tandaiAktif(a.keluargaId, a.createdAt);
      for (const c of catatanRows) tandaiAktif(c.keluargaId, c.createdAt);
      for (const s of scanRows) tandaiAktif(s.keluargaId, s.createdAt);
      const perBulan = [...bulanSet].sort().map((k) => {
        const [y = "0", m = "1"] = k.split("-");
        return {
          bulan: k,
          label: `${namaBulan[Number.parseInt(m, 10) - 1] ?? m} ${y}`,
          pemasukan: disetujui
            .filter(
              (p) => p.diputuskanPada && kunciBulan(p.diputuskanPada) === k,
            )
            .reduce((a, p) => a + (p.harga ?? 0), 0),
          keluargaAktif: aktifPerBulan.get(k)?.size ?? 0,
          keluargaBaru: keluargaRows.filter(
            (kel) => kunciBulan(kel.createdAt) === k,
          ).length,
        };
      });
      return {
        totalPemasukan,
        jumlahTerverifikasi: disetujui.length,
        totalDitolak: ditolak.reduce((a, p) => a + (p.harga ?? 0), 0),
        jumlahDitolak: ditolak.length,
        totalRefund,
        pemasukanBersih: totalPemasukan - totalRefund,
        totalKeluarga: keluargaRows.length,
        paketAktif: langgananRows.filter(
          (l) => l.aktifSampai.getTime() > sekarang.getTime(),
        ).length,
        permohonanMenunggu: permintaanRows.filter(
          (p) => p.status === "menunggu",
        ).length,
        adaHargaPaket: (await daftarPaket(db)).some(
          (p) => p.harga !== null,
        ),
        perPaket: [...perPaketMap.entries()]
          .map(([paketNama, v]) => ({ paketNama, ...v }))
          .sort((a, b) => b.total - a.total),
        perBulan,
        paketTerlaris: [...aktivasiMap.entries()]
          .map(([paketNama, jumlahAktivasi]) => ({ paketNama, jumlahAktivasi }))
          .sort((a, b) => b.jumlahAktivasi - a.jumlahAktivasi),
      };
    },
  }),

  // ---------- Tahap 3: bantuan / dukungan (PRD 5.16.7) ----------

  createTicket: defineAction({
    description:
      "Pengguna membuat tiket bantuan dari dalam aplikasi: judul, kategori (akun/akses, paket/pembayaran, scan/OCR, penggunaan fitur, lainnya), dan uraian masalah. Tiket masuk ke antrean bantuan pemilik aplikasi.",
    request: z.object({
      judul: z.string().trim().min(1).max(120),
      kategori: kategoriTiket,
      uraian: z.string().trim().min(1).max(2000),
      namaPengaju: z.string().trim().max(120).optional(),
      ...sesiOpsional,
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const konteks = await resolveKonteks(db, args.tokenSesi, args.keluargaAktifId);
      const rows = await db
        .insert(schema.tiketBantuan)
        .values({
          keluargaId: konteks.keluargaAktifId,
          penggunaId: konteks.pengguna?.id ?? null,
          namaPengaju:
            konteks.pengguna?.nama ||
            args.namaPengaju ||
            "Pemilik perangkat",
          judul: args.judul,
          kategori: args.kategori,
          uraian: args.uraian,
        })
        .returning({ id: schema.tiketBantuan.id });
      const row = rows[0];
      if (!row) throw new Error("Tiket gagal dibuat. Coba lagi.");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  listMyTickets: defineAction({
    description:
      "Daftar tiket bantuan milik keluarga aktif pengirim beserta seluruh balasannya. Tiket keluarga lain tidak pernah tampil (isolasi PRD 5.9).",
    request: z.object({ ...sesiOpsional }),
    response: z.object({ tiket: z.array(tiketRingkas) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const konteks = await resolveKonteks(db, args.tokenSesi, args.keluargaAktifId);
      const rows = await db
        .select()
        .from(schema.tiketBantuan)
        .where(eq(schema.tiketBantuan.keluargaId, konteks.keluargaAktifId))
        .orderBy(
          desc(schema.tiketBantuan.updatedAt),
          desc(schema.tiketBantuan.id),
        );
      return { tiket: await lengkapiTiket(db, rows) };
    },
  }),

  listAllTickets: defineAction({
    description:
      "Panel pemilik: antrean seluruh tiket bantuan dari semua keluarga beserta balasannya dan status persetujuan melihat datanya (PRD 5.16.7). Isi tiket adalah teks yang ditulis pengguna sendiri untuk pemilik.",
    request: z.object({}),
    response: z.object({ tiket: z.array(tiketRingkas) }),
    async handler(ctx) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.tiketBantuan)
        .orderBy(
          desc(schema.tiketBantuan.updatedAt),
          desc(schema.tiketBantuan.id),
        );
      return { tiket: await lengkapiTiket(db, rows) };
    },
  }),

  replyTicket: defineAction({
    description:
      "Menambah balasan pada satu tiket bantuan. Penulis 'pemilik' dipakai panel pemilik (status tiket menjadi menunggu balasan pengguna), penulis 'pengguna' dipakai pelapor dari keluarganya sendiri (status menjadi sedang ditangani bila sebelumnya menunggu pengguna).",
    request: z.object({
      tiketId: z.number().int().positive(),
      isi: z.string().trim().min(1).max(2000),
      penulis: z.enum(["pengguna", "pemilik"]),
      ...sesiOpsional,
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      if (args.penulis === "pemilik") wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.tiketBantuan)
        .where(eq(schema.tiketBantuan.id, args.tiketId));
      const tiket = rows[0];
      if (!tiket) throw new Error("Tiket tidak ditemukan.");
      if (args.penulis === "pengguna") {
        const konteks = await resolveKonteks(db, args.tokenSesi, args.keluargaAktifId);
        if (konteks.keluargaAktifId !== tiket.keluargaId) {
          throw new Error("Tiket tidak ditemukan.");
        }
      }
      await db.insert(schema.balasanTiket).values({
        tiketId: tiket.id,
        penulis: args.penulis,
        isi: args.isi,
      });
      const statusBaru =
        args.penulis === "pemilik"
          ? "menunggu_pengguna"
          : tiket.status === "menunggu_pengguna" || tiket.status === "baru"
            ? "ditangani"
            : tiket.status;
      await db
        .update(schema.tiketBantuan)
        .set({ status: statusBaru, updatedAt: new Date() })
        .where(eq(schema.tiketBantuan.id, tiket.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  setTicketStatus: defineAction({
    description:
      "Pemilik aplikasi mengubah status satu tiket bantuan: baru, sedang ditangani, menunggu balasan pengguna, atau selesai (PRD 5.16.7).",
    request: z.object({
      tiketId: z.number().int().positive(),
      status: statusTiket,
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.tiketBantuan)
        .where(eq(schema.tiketBantuan.id, args.tiketId));
      if (!rows[0]) throw new Error("Tiket tidak ditemukan.");
      await db
        .update(schema.tiketBantuan)
        .set({ status: args.status, updatedAt: new Date() })
        .where(eq(schema.tiketBantuan.id, args.tiketId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  requestDataConsent: defineAction({
    description:
      "Pemilik aplikasi meminta persetujuan pemilik akun keluarga di dalam tiket untuk melihat isi data keluarga tersebut (PRD 5.16.7 — syarat keras): permintaan menyatakan jangka waktu akses dalam jam; tanpa persetujuan, pemilik tidak melihat isi data apa pun.",
    request: z.object({
      tiketId: z.number().int().positive(),
      durasiJam: z.number().int().min(1).max(168),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.tiketBantuan)
        .where(eq(schema.tiketBantuan.id, args.tiketId));
      const tiket = rows[0];
      if (!tiket) throw new Error("Tiket tidak ditemukan.");
      await db
        .update(schema.tiketBantuan)
        .set({
          persetujuan: "diminta",
          durasiAksesJam: args.durasiJam,
          persetujuanDimintaPada: new Date(),
          persetujuanDiputuskanPada: null,
          aksesBerakhirPada: null,
          updatedAt: new Date(),
        })
        .where(eq(schema.tiketBantuan.id, tiket.id));
      await db.insert(schema.balasanTiket).values({
        tiketId: tiket.id,
        penulis: "pemilik",
        isi: `Untuk membantu menyelesaikan tiket ini, pemilik aplikasi meminta persetujuanmu untuk melihat isi data keluargamu selama ${args.durasiJam} jam sejak disetujui. Kamu dapat menyetujui atau menolak pada tiket ini; penolakan tidak mengurangi bantuan sebatas keterangan dan metadata.`,
      });
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  respondDataConsent: defineAction({
    description:
      "Pemilik akun keluarga menyetujui atau menolak permintaan pemilik aplikasi untuk melihat isi data keluarganya pada satu tiket (PRD 5.16.7). Bila disetujui, jendela akses berjalan sejak saat ini selama durasi yang diminta dan keputusan ini dicatat.",
    request: z.object({
      tiketId: z.number().int().positive(),
      setuju: z.boolean(),
      ...sesiOpsional,
    }),
    response: z.object({ ok: z.boolean(), aksesBerakhirPada: z.string().nullable() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const konteks = await resolveKonteks(db, args.tokenSesi, args.keluargaAktifId);
      const rows = await db
        .select()
        .from(schema.tiketBantuan)
        .where(eq(schema.tiketBantuan.id, args.tiketId));
      const tiket = rows[0];
      if (!tiket || tiket.keluargaId !== konteks.keluargaAktifId) {
        throw new Error("Tiket tidak ditemukan.");
      }
      if (konteks.peran === "anggota") {
        throw new Error(
          "Hanya pemilik akun keluarga yang dapat menyetujui atau menolak permintaan melihat data.",
        );
      }
      if (tiket.persetujuan !== "diminta") {
        throw new Error("Tidak ada permintaan persetujuan yang menunggu pada tiket ini.");
      }
      const sekarang = new Date();
      const berakhir = args.setuju
        ? new Date(sekarang.getTime() + (tiket.durasiAksesJam ?? 24) * 3_600_000)
        : null;
      await db
        .update(schema.tiketBantuan)
        .set({
          persetujuan: args.setuju ? "disetujui" : "ditolak",
          persetujuanDiputuskanPada: sekarang,
          aksesBerakhirPada: berakhir,
          updatedAt: sekarang,
        })
        .where(eq(schema.tiketBantuan.id, tiket.id));
      await catatLogPemilik(
        db,
        args.setuju ? "persetujuan_dukungan_disetujui" : "persetujuan_dukungan_ditolak",
        tiket.keluargaId,
        `Tiket #${tiket.id} ("${tiket.judul}"): pemilik akun ${args.setuju ? `menyetujui akses dukungan s.d. ${berakhir?.toISOString()}` : "menolak akses dukungan"}.`,
      );
      ctx.invalidateQueries();
      return {
        ok: true,
        aksesBerakhirPada: berakhir ? berakhir.toISOString() : null,
      };
    },
  }),

  viewTicketFamilyData: defineAction({
    description:
      "Pemilik aplikasi melihat isi data keluarga pelapor untuk keperluan satu tiket (PRD 5.16.7): hanya berjalan bila persetujuan berstatus disetujui dan jendela aksesnya belum berakhir; setiap akses dicatat. Mengembalikan daftar acara keluarga tersebut beserta catatan tamu terbarunya.",
    request: z.object({ tiketId: z.number().int().positive() }),
    response: z.object({
      keluargaNama: z.string(),
      aksesBerakhirPada: z.string(),
      acara: z.array(
        z.object({
          id: z.number(),
          nama: z.string(),
          tanggal: z.string(),
          jumlahTamu: z.number(),
          totalNominal: z.number(),
          catatanTerbaru: z.array(
            z.object({
              nama: z.string(),
              alamat: z.string(),
              nominal: z.number(),
            }),
          ),
        }),
      ),
    }),
    async handler(ctx, args) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.tiketBantuan)
        .where(eq(schema.tiketBantuan.id, args.tiketId));
      const tiket = rows[0];
      if (!tiket) throw new Error("Tiket tidak ditemukan.");
      if (
        tiket.persetujuan !== "disetujui" ||
        !tiket.aksesBerakhirPada ||
        tiket.aksesBerakhirPada.getTime() <= Date.now()
      ) {
        throw new Error(
          "Akses dukungan untuk tiket ini tidak aktif: persetujuan belum diberikan atau jendela aksesnya sudah berakhir. Minta persetujuan baru di dalam tiket bila masih diperlukan.",
        );
      }
      const acaraRows = await semuaAcara(db, tiket.keluargaId);
      const catatanRows = await semuaCatatan(db, tiket.keluargaId);
      await catatLogPemilik(
        db,
        "akses_dukungan_dilihat",
        tiket.keluargaId,
        `Pemilik aplikasi melihat data keluarga untuk tiket #${tiket.id} ("${tiket.judul}") dalam jendela persetujuan s.d. ${tiket.aksesBerakhirPada.toISOString()}.`,
      );
      return {
        keluargaNama: await namaKeluarga(db, tiket.keluargaId),
        aksesBerakhirPada: tiket.aksesBerakhirPada.toISOString(),
        acara: acaraRows.map((a) => {
          const baris = catatanRows.filter((c) => c.acaraId === a.id);
          return {
            id: a.id,
            nama: a.nama,
            tanggal: a.tanggal,
            jumlahTamu: baris.length,
            totalNominal: baris.reduce((x, c) => x + c.nominal, 0),
            catatanTerbaru: baris.slice(-10).map((c) => ({
              nama: c.nama,
              alamat: c.alamat,
              nominal: c.nominal,
            })),
          };
        }),
      };
    },
  }),

  // ---------- Versi 2.0: undangan digital (PRD 5.11) ----------

  listInvitationTemplates: defineAction({
    description:
      "Daftar template undangan digital yang disediakan pemilik server (global untuk semua keluarga) beserta batas jumlah tamu undangan per acara pada opsi gratis. Template bertingkat premium hanya dapat dipakai keluarga dengan paket berbayar aktif.",
    request: z.object({ ...sesiOpsional }),
    response: z.object({
      template: z.array(templateUndanganSchema),
      batasTamuGratis: z.number(),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const [template, batasTamuGratis] = await Promise.all([
        daftarTemplateUndangan(db),
        batasTamuUndanganGratis(db),
      ]);
      return { template, batasTamuGratis };
    },
  }),

  updateInvitationSettings: defineAction({
    description:
      "Pemilik aplikasi mengubah kumpulan template undangan digital global (nama, gaya tampilan, tingkat gratis/premium, deskripsi) dan batas jumlah tamu undangan per acara pada opsi gratis, secara dinamis tanpa mengubah kode (PRD 5.11 & 5.15).",
    request: z.object({
      template: z.array(templateUndanganSchema).min(1).max(20),
      batasTamuGratis: z.number().int().min(0).max(100_000),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      wajibPemilik(ctx);
      const db = ctx.db<typeof schema>();
      const ids = new Set(args.template.map((t) => t.id));
      if (ids.size !== args.template.length) {
        throw new Error("Id template tidak boleh ganda.");
      }
      await simpanPengaturan(
        db,
        "template_undangan_json",
        JSON.stringify(args.template),
      );
      await simpanPengaturan(
        db,
        "batas_tamu_undangan_gratis",
        String(args.batasTamuGratis),
      );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  getDigitalInvitation: defineAction({
    description:
      "Untuk pemilik acara: undangan digital acara ini (isi, template, tautan umum, status aktif), ringkasan RSVP, dan daftar tamu undangan lengkap dengan tautan personal, status RSVP, catatan tamu yang tertaut, serta saran penautan dari pencocokan nama pintar pada acara dan keluarga yang sama (PRD 5.11).",
    request: z.object({
      acaraId: z.number().int().positive(),
      ...sesiOpsional,
    }),
    response: z.object({
      premiumAktif: z.boolean(),
      batasTamuGratis: z.number(),
      undangan: z
        .object({
          id: z.number(),
          templateId: z.string(),
          aktif: z.boolean(),
          pengundang: z.string(),
          waktu: z.string().nullable(),
          tautanPeta: z.string().nullable(),
          pesan: z.string().nullable(),
          fotoUrl: z.string().nullable(),
          token: z.string(),
          dibuatPada: z.string(),
        })
        .nullable(),
      ringkasanRsvp: z.object({
        total: z.number(),
        belum: z.number(),
        hadir: z.number(),
        tidakHadir: z.number(),
        belumPasti: z.number(),
        totalOrang: z.number(),
      }),
      tamu: z.array(tamuUndanganRingkas),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const { ac } = await konteksPemilikUndangan(
        db,
        args.tokenSesi,
        args.keluargaAktifId,
        args.acaraId,
      );
      const [premiumAktif, batasTamuGratis, undangan] = await Promise.all([
        premiumUndanganAktif(db, ac),
        batasTamuUndanganGratis(db),
        ambilUndanganAcara(db, ac.id),
      ]);
      if (!undangan) {
        return {
          premiumAktif,
          batasTamuGratis,
          undangan: null,
          ringkasanRsvp: {
            total: 0,
            belum: 0,
            hadir: 0,
            tidakHadir: 0,
            belumPasti: 0,
            totalOrang: 0,
          },
          tamu: [],
        };
      }
      const tamu = await daftarTamuUndanganLengkap(db, undangan);
      const ringkasanRsvp = {
        total: tamu.length,
        belum: tamu.filter((t) => t.rsvpStatus === "belum").length,
        hadir: tamu.filter((t) => t.rsvpStatus === "hadir").length,
        tidakHadir: tamu.filter((t) => t.rsvpStatus === "tidak_hadir").length,
        belumPasti: tamu.filter((t) => t.rsvpStatus === "belum_pasti").length,
        totalOrang: tamu
          .filter((t) => t.rsvpStatus === "hadir")
          .reduce((a, t) => a + (t.rsvpJumlah ?? 1), 0),
      };
      return {
        premiumAktif,
        batasTamuGratis,
        undangan: {
          id: undangan.id,
          templateId: undangan.templateId,
          aktif: undangan.aktif,
          pengundang: undangan.pengundang,
          waktu: undangan.waktu,
          tautanPeta: undangan.tautanPeta,
          pesan: undangan.pesan,
          fotoUrl: undangan.fotoBlobKey
            ? await ctx.blobs.getUrl(undangan.fotoBlobKey)
            : null,
          token: await tokenUndanganTampil(
            db,
            "u",
            undangan.id,
            undangan.versiToken,
            undangan.tokenHash,
            undangan.awalanToken,
          ),
          dibuatPada: undangan.createdAt.toISOString(),
        },
        ringkasanRsvp,
        tamu,
      };
    },
  }),

  saveDigitalInvitation: defineAction({
    description:
      "Pemilik acara membuat atau mengubah undangan digital acaranya: memilih template dari pemilik server, lalu mengisi nama pengundang, waktu, tautan peta, dan pesan. Template premium dan foto sampul hanya dapat dipakai bila ada paket berbayar aktif untuk acara ini; tautan undangan dibuat saat undangan pertama kali disimpan.",
    request: z.object({
      acaraId: z.number().int().positive(),
      templateId: z.string().trim().min(1).max(40),
      pengundang: z.string().trim().min(1).max(120),
      waktu: z.string().trim().max(80).nullable().optional(),
      tautanPeta: z.string().trim().max(500).nullable().optional(),
      pesan: z.string().trim().max(1000).nullable().optional(),
      foto: z
        .object({
          dataBase64: z.string().min(1).max(20_000_000),
          mimeType: z.string().max(40),
        })
        .nullable()
        .optional(),
      hapusFoto: z.boolean().optional(),
      ...sesiOpsional,
    }),
    response: z.object({ id: z.number(), token: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const { ac } = await konteksPemilikUndangan(
        db,
        args.tokenSesi,
        args.keluargaAktifId,
        args.acaraId,
      );
      const templates = await daftarTemplateUndangan(db);
      const tpl = templates.find((t) => t.id === args.templateId);
      if (!tpl) {
        throw new Error(
          "Template tidak ditemukan. Pilih template yang tersedia dari daftar template pemilik server.",
        );
      }
      // Tautan peta dirender sebagai <a href> di halaman undangan
      // publik — hanya skema http(s) yang diizinkan, supaya skema
      // seperti javascript: tidak pernah tersimpan.
      const tautanPeta = args.tautanPeta?.trim() ? args.tautanPeta.trim() : null;
      if (tautanPeta && !/^https?:\/\//i.test(tautanPeta)) {
        throw new Error(
          "Tautan peta harus diawali http:// atau https://.",
        );
      }
      const premium = await premiumUndanganAktif(db, ac);
      const existing = await ambilUndanganAcara(db, ac.id);
      if (
        tpl.tingkat === "premium" &&
        !premium &&
        (!existing || existing.templateId !== args.templateId)
      ) {
        throw new Error(
          "Template ini adalah template premium. Aktifkan paket berbayar untuk acara ini terlebih dahulu (menu Pengaturan → Paket Berbayar), atau pilih template gratis.",
        );
      }
      let fotoBlobKey: string | null = existing?.fotoBlobKey ?? null;
      if (args.hapusFoto) fotoBlobKey = null;
      if (args.foto) {
        if (!premium) {
          throw new Error(
            "Foto sampul undangan adalah fitur premium. Aktifkan paket berbayar untuk acara ini terlebih dahulu, atau simpan undangan tanpa foto.",
          );
        }
        if (
          args.foto.mimeType !== "image/jpeg" &&
          args.foto.mimeType !== "image/png"
        ) {
          throw new Error("Format foto sampul harus JPG atau PNG.");
        }
        const key = `undangan-digital/${ac.id}-${tokenAcak(10)}`;
        const fotoBytes = Buffer.from(args.foto.dataBase64, "base64");
        if (!adalahGambarJpegAtauPng(fotoBytes, args.foto.mimeType)) {
          throw new Error("Format foto sampul harus JPG atau PNG.");
        }
        await ctx.blobs.put(key, fotoBytes, {
          contentType: args.foto.mimeType,
        });
        fotoBlobKey = key;
      }
      const isi = {
        templateId: args.templateId,
        pengundang: args.pengundang,
        waktu: args.waktu?.trim() ? args.waktu.trim() : null,
        tautanPeta,
        pesan: args.pesan?.trim() ? args.pesan.trim() : null,
        fotoBlobKey,
        updatedAt: new Date(),
      };
      let id: number;
      let versi: number;
      let tokenHasil: string;
      if (existing) {
        await db
          .update(schema.undanganDigital)
          .set(isi)
          .where(eq(schema.undanganDigital.id, existing.id));
        id = existing.id;
        versi = existing.versiToken;
        tokenHasil = await tokenUndanganTampil(
          db,
          "u",
          id,
          versi,
          existing.tokenHash,
          existing.awalanToken,
        );
      } else {
        const baru = await db
          .insert(schema.undanganDigital)
          .values({
            keluargaId: ac.keluargaId,
            acaraId: ac.id,
            aktif: true,
            ...isi,
          })
          .returning({ id: schema.undanganDigital.id });
        const row = baru[0];
        if (!row) throw new Error("Undangan gagal disimpan.");
        id = row.id;
        versi = 1;
        const awalan = slugJudulAcara(ac.nama);
        const dibuat = await tokenUndanganBaru(db, "u", id, versi, awalan);
        versi = dibuat.versi;
        await db
          .update(schema.undanganDigital)
          .set({
            tokenHash: await hashTokenUndangan(dibuat.token),
            versiToken: versi,
            awalanToken: awalan || null,
          })
          .where(eq(schema.undanganDigital.id, id));
        tokenHasil = dibuat.token;
      }
      ctx.invalidateQueries();
      return {
        id,
        token: tokenHasil,
      };
    },
  }),

  setDigitalInvitationActive: defineAction({
    description:
      "Pemilik acara mengaktifkan atau menonaktifkan tautan undangan digital acaranya. Saat nonaktif, tautan umum maupun tautan personal semua tamu tidak lagi membuka undangan dan tidak menerima RSVP.",
    request: z.object({
      acaraId: z.number().int().positive(),
      aktif: z.boolean(),
      ...sesiOpsional,
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const { ac } = await konteksPemilikUndangan(
        db,
        args.tokenSesi,
        args.keluargaAktifId,
        args.acaraId,
      );
      const undangan = await ambilUndanganAcara(db, ac.id);
      if (!undangan) throw new Error("Undangan digital belum dibuat.");
      await db
        .update(schema.undanganDigital)
        .set({ aktif: args.aktif, updatedAt: new Date() })
        .where(eq(schema.undanganDigital.id, undangan.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  regenerateDigitalInvitationLink: defineAction({
    description:
      "Pemilik acara membuat ulang tautan umum undangan digital: token lama langsung mati dan token baru dikembalikan. Tautan personal per tamu tidak terpengaruh.",
    request: z.object({
      acaraId: z.number().int().positive(),
      ...sesiOpsional,
    }),
    response: z.object({ token: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const { ac } = await konteksPemilikUndangan(
        db,
        args.tokenSesi,
        args.keluargaAktifId,
        args.acaraId,
      );
      const undangan = await ambilUndanganAcara(db, ac.id);
      if (!undangan) throw new Error("Undangan digital belum dibuat.");
      const awalan = slugJudulAcara(ac.nama);
      const dibuat = await tokenUndanganBaru(
        db,
        "u",
        undangan.id,
        undangan.versiToken + 1,
        awalan,
      );
      const versiBaru = dibuat.versi;
      const token = dibuat.token;
      await db
        .update(schema.undanganDigital)
        .set({
          versiToken: versiBaru,
          tokenHash: await hashTokenUndangan(token),
          awalanToken: awalan || null,
          updatedAt: new Date(),
        })
        .where(eq(schema.undanganDigital.id, undangan.id));
      ctx.invalidateQueries();
      return { token };
    },
  }),

  listPeopleForInvitation: defineAction({
    description:
      "Untuk pemilik acara: seluruh data Orang pada keluarga acara ini beserta riwayat pemberiannya (total nominal dan jumlah acara) dan tanda apakah orang tersebut sudah masuk daftar tamu undangan acara ini — bahan menyusun daftar tamu undangan dari tamu lama (PRD 5.11).",
    request: z.object({
      acaraId: z.number().int().positive(),
      ...sesiOpsional,
    }),
    response: z.object({
      orang: z.array(
        z.object({
          orangId: z.number(),
          nama: z.string(),
          alamat: z.string(),
          totalNominal: z.number(),
          jumlahAcara: z.number(),
          sudahDiundang: z.boolean(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const { ac } = await konteksPemilikUndangan(
        db,
        args.tokenSesi,
        args.keluargaAktifId,
        args.acaraId,
      );
      const [orangRows, ringkasan, tamuRows] = await Promise.all([
        semuaOrang(db, ac.keluargaId),
        bangunRingkasanOrang(db, ac.keluargaId),
        db
          .select()
          .from(schema.tamuUndangan)
          .where(eq(schema.tamuUndangan.acaraId, ac.id)),
      ]);
      const perOrang = new Map(ringkasan.map((r) => [r.orangId, r]));
      const sudah = new Set(
        tamuRows
          .map((t) => t.orangId)
          .filter((x): x is number => x !== null),
      );
      return {
        orang: orangRows.map((o) => ({
          orangId: o.id,
          nama: o.nama,
          alamat: o.alamat,
          totalNominal: perOrang.get(o.id)?.totalNominal ?? 0,
          jumlahAcara: perOrang.get(o.id)?.jumlahAcara ?? 0,
          sudahDiundang: sudah.has(o.id),
        })),
      };
    },
  }),

  addInvitationGuest: defineAction({
    description:
      "Pemilik acara menambahkan satu tamu ke daftar tamu undangan (mengetik nama dan alamat, atau menautkan data Orang yang sudah ada). Tamu mendapat tautan personal untuk membuka undangan dan memberi RSVP tanpa login. Pada opsi gratis jumlah tamu per acara dibatasi pengaturan pemilik; paket berbayar aktif menghapus batas itu.",
    request: z.object({
      acaraId: z.number().int().positive(),
      nama: z.string().trim().min(1).max(120),
      alamat: z.string().trim().max(200),
      orangId: z.number().int().positive().nullable().optional(),
      ...sesiOpsional,
    }),
    response: z.object({ tamuId: z.number(), token: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const { ac } = await konteksPemilikUndangan(
        db,
        args.tokenSesi,
        args.keluargaAktifId,
        args.acaraId,
      );
      const undangan = await ambilUndanganAcara(db, ac.id);
      if (!undangan) {
        throw new Error(
          "Buat undangan digital acara ini terlebih dahulu, lalu tambahkan tamunya.",
        );
      }
      const premium = await premiumUndanganAktif(db, ac);
      if (!premium) {
        const batas = await batasTamuUndanganGratis(db);
        const jumlah = await db
          .select()
          .from(schema.tamuUndangan)
          .where(eq(schema.tamuUndangan.acaraId, ac.id));
        if (jumlah.length >= batas) {
          throw new Error(
            `Daftar tamu undangan pada opsi gratis dibatasi ${batas.toLocaleString("id-ID")} tamu per acara dan batas itu sudah tercapai. Aktifkan paket berbayar untuk menambah tamu tanpa batas (menu Pengaturan → Paket Berbayar).`,
          );
        }
      }
      let orangId = args.orangId ?? null;
      if (orangId !== null) {
        const ada = await db
          .select()
          .from(schema.orang)
          .where(
            and(
              eq(schema.orang.id, orangId),
              eq(schema.orang.keluargaId, ac.keluargaId),
            ),
          );
        if (!ada[0]) throw new Error("Data orang yang ditautkan tidak ditemukan.");
        const sudahAda = await db
          .select()
          .from(schema.tamuUndangan)
          .where(
            and(
              eq(schema.tamuUndangan.acaraId, ac.id),
              eq(schema.tamuUndangan.orangId, orangId),
            ),
          );
        if (sudahAda[0]) {
          throw new Error("Orang ini sudah ada di daftar tamu undangan acara ini.");
        }
      }
      const baru = await db
        .insert(schema.tamuUndangan)
        .values({
          keluargaId: ac.keluargaId,
          acaraId: ac.id,
          undanganId: undangan.id,
          nama: args.nama,
          alamat: args.alamat,
          orangId,
        })
        .returning({ id: schema.tamuUndangan.id });
      const row = baru[0];
      if (!row) throw new Error("Tamu gagal ditambahkan.");
      const awalan = slugJudulAcara(ac.nama);
      const dibuat = await tokenUndanganBaru(db, "t", row.id, 1, awalan);
      const token = dibuat.token;
      await db
        .update(schema.tamuUndangan)
        .set({
          tokenHash: await hashTokenUndangan(token),
          versiToken: dibuat.versi,
          awalanToken: awalan || null,
        })
        .where(eq(schema.tamuUndangan.id, row.id));
      ctx.invalidateQueries();
      return { tamuId: row.id, token };
    },
  }),

  addInvitationGuestsBulk: defineAction({
    description:
      "Pemilik acara menambahkan banyak tamu sekaligus ke daftar tamu undangan dari data Orang yang sudah ada di keluarganya. Orang yang sudah diundang dilewati; pada opsi gratis, penambahan berhenti pada batas tamu yang diatur pemilik dan sisanya dilaporkan sebagai dilewatiKuota.",
    request: z.object({
      acaraId: z.number().int().positive(),
      orangIds: z.array(z.number().int().positive()).min(1).max(500),
      ...sesiOpsional,
    }),
    response: z.object({
      ditambahkan: z.number(),
      dilewatiSudahAda: z.number(),
      dilewatiKuota: z.number(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const { ac } = await konteksPemilikUndangan(
        db,
        args.tokenSesi,
        args.keluargaAktifId,
        args.acaraId,
      );
      const undangan = await ambilUndanganAcara(db, ac.id);
      if (!undangan) {
        throw new Error(
          "Buat undangan digital acara ini terlebih dahulu, lalu tambahkan tamunya.",
        );
      }
      const premium = await premiumUndanganAktif(db, ac);
      const batas = premium
        ? Number.POSITIVE_INFINITY
        : await batasTamuUndanganGratis(db);
      const [orangRows, tamuRows] = await Promise.all([
        semuaOrang(db, ac.keluargaId),
        db
          .select()
          .from(schema.tamuUndangan)
          .where(eq(schema.tamuUndangan.acaraId, ac.id)),
      ]);
      const orangById = new Map(orangRows.map((o) => [o.id, o]));
      const sudah = new Set(
        tamuRows
          .map((t) => t.orangId)
          .filter((x): x is number => x !== null),
      );
      let jumlah = tamuRows.length;
      let ditambahkan = 0;
      let dilewatiSudahAda = 0;
      let dilewatiKuota = 0;
      const awalan = slugJudulAcara(ac.nama);
      for (const orangId of [...new Set(args.orangIds)]) {
        const o = orangById.get(orangId);
        if (!o || sudah.has(orangId)) {
          dilewatiSudahAda += 1;
          continue;
        }
        if (jumlah >= batas) {
          dilewatiKuota += 1;
          continue;
        }
        const baru = await db
          .insert(schema.tamuUndangan)
          .values({
            keluargaId: ac.keluargaId,
            acaraId: ac.id,
            undanganId: undangan.id,
            nama: o.nama,
            alamat: o.alamat,
            orangId: o.id,
          })
          .returning({ id: schema.tamuUndangan.id });
        const row = baru[0];
        if (!row) continue;
        const dibuat = await tokenUndanganBaru(db, "t", row.id, 1, awalan);
        const token = dibuat.token;
        await db
          .update(schema.tamuUndangan)
          .set({
            tokenHash: await hashTokenUndangan(token),
            versiToken: dibuat.versi,
            awalanToken: awalan || null,
          })
          .where(eq(schema.tamuUndangan.id, row.id));
        sudah.add(orangId);
        jumlah += 1;
        ditambahkan += 1;
      }
      ctx.invalidateQueries();
      return { ditambahkan, dilewatiSudahAda, dilewatiKuota };
    },
  }),

  updateInvitationGuest: defineAction({
    description:
      "Pemilik acara mengubah satu tamu undangan: nama, alamat, dan — bila perlu — jawaban RSVP-nya (jawaban RSVP memang dapat diubah oleh pengguna, PRD 5.11).",
    request: z.object({
      tamuId: z.number().int().positive(),
      nama: z.string().trim().min(1).max(120),
      alamat: z.string().trim().max(200),
      rsvpStatus: statusRsvp.optional(),
      rsvpJumlah: z.number().int().min(1).max(50).nullable().optional(),
      rsvpPesan: z.string().trim().max(500).nullable().optional(),
      ...sesiOpsional,
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.tamuUndangan)
        .where(eq(schema.tamuUndangan.id, args.tamuId));
      const tamu = rows[0];
      if (!tamu) throw new Error("Tamu undangan tidak ditemukan.");
      await konteksPemilikUndangan(
        db,
        args.tokenSesi,
        args.keluargaAktifId,
        tamu.acaraId,
      );
      const set: Partial<typeof schema.tamuUndangan.$inferInsert> = {
        nama: args.nama,
        alamat: args.alamat,
      };
      if (args.rsvpStatus !== undefined) {
        set.rsvpStatus = args.rsvpStatus;
        set.rsvpPada =
          args.rsvpStatus === "belum" ? null : (tamu.rsvpPada ?? new Date());
      }
      if (args.rsvpJumlah !== undefined) set.rsvpJumlah = args.rsvpJumlah;
      if (args.rsvpPesan !== undefined) {
        set.rsvpPesan = args.rsvpPesan?.trim() ? args.rsvpPesan.trim() : null;
      }
      await db
        .update(schema.tamuUndangan)
        .set(set)
        .where(eq(schema.tamuUndangan.id, tamu.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteInvitationGuest: defineAction({
    description:
      "Pemilik acara menghapus satu tamu dari daftar tamu undangan. Catatan Tamu yang pernah tertaut tidak ikut terhapus — hanya tautannya yang hilang bersama baris tamu ini.",
    request: z.object({
      tamuId: z.number().int().positive(),
      ...sesiOpsional,
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.tamuUndangan)
        .where(eq(schema.tamuUndangan.id, args.tamuId));
      const tamu = rows[0];
      if (!tamu) throw new Error("Tamu undangan tidak ditemukan.");
      await konteksPemilikUndangan(
        db,
        args.tokenSesi,
        args.keluargaAktifId,
        tamu.acaraId,
      );
      await db
        .delete(schema.tamuUndangan)
        .where(eq(schema.tamuUndangan.id, tamu.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  regenerateGuestLink: defineAction({
    description:
      "Pemilik acara membuat ulang tautan personal satu tamu undangan: token lama tamu itu langsung mati dan token baru dikembalikan.",
    request: z.object({
      tamuId: z.number().int().positive(),
      ...sesiOpsional,
    }),
    response: z.object({ token: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.tamuUndangan)
        .where(eq(schema.tamuUndangan.id, args.tamuId));
      const tamu = rows[0];
      if (!tamu) throw new Error("Tamu undangan tidak ditemukan.");
      const { ac } = await konteksPemilikUndangan(
        db,
        args.tokenSesi,
        args.keluargaAktifId,
        tamu.acaraId,
      );
      const awalan = slugJudulAcara(ac.nama);
      const dibuat = await tokenUndanganBaru(
        db,
        "t",
        tamu.id,
        tamu.versiToken + 1,
        awalan,
      );
      const versiBaru = dibuat.versi;
      const token = dibuat.token;
      await db
        .update(schema.tamuUndangan)
        .set({
          versiToken: versiBaru,
          tokenHash: await hashTokenUndangan(token),
          awalanToken: awalan || null,
        })
        .where(eq(schema.tamuUndangan.id, tamu.id));
      ctx.invalidateQueries();
      return { token };
    },
  }),

  linkInvitationGuest: defineAction({
    description:
      "Pemilik acara menautkan (atau melepas tautan) satu tamu undangan ke satu Catatan Tamu pada acara dan keluarga yang sama, sehingga pemberian tamu itu terlihat di samping status RSVP-nya setelah acara (PRD 5.11). Satu catatan hanya dapat tertaut ke satu tamu undangan.",
    request: z.object({
      tamuId: z.number().int().positive(),
      catatanId: z.number().int().positive().nullable(),
      ...sesiOpsional,
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.tamuUndangan)
        .where(eq(schema.tamuUndangan.id, args.tamuId));
      const tamu = rows[0];
      if (!tamu) throw new Error("Tamu undangan tidak ditemukan.");
      const { ac } = await konteksPemilikUndangan(
        db,
        args.tokenSesi,
        args.keluargaAktifId,
        tamu.acaraId,
      );
      if (args.catatanId !== null) {
        const cRows = await db
          .select()
          .from(schema.catatanTamu)
          .where(eq(schema.catatanTamu.id, args.catatanId));
        const c = cRows[0];
        if (!c || c.acaraId !== ac.id || c.keluargaId !== ac.keluargaId) {
          throw new Error(
            "Catatan tamu tidak ditemukan pada acara ini.",
          );
        }
        const lain = await db
          .select()
          .from(schema.tamuUndangan)
          .where(eq(schema.tamuUndangan.catatanId, args.catatanId));
        if (lain[0] && lain[0].id !== tamu.id) {
          throw new Error(
            "Catatan ini sudah tertaut ke tamu undangan lain. Lepas tautan itu dulu bila ingin memindahkannya.",
          );
        }
      }
      await db
        .update(schema.tamuUndangan)
        .set({ catatanId: args.catatanId })
        .where(eq(schema.tamuUndangan.id, tamu.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  getPublicInvitation: defineAction({
    description:
      "Halaman undangan publik untuk tamu TANPA login dan tanpa akun CATETAMU (PRD 5.11): token tautan (umum atau personal) adalah satu-satunya akses. Mengembalikan hanya isi undangan yang memang dibagikan — nama acara, waktu, lokasi, pesan, template, dan (untuk tautan personal) nama serta jawaban RSVP tamu itu sendiri. Tidak pernah memuat nominal, riwayat, daftar tamu lain, atau data keluarga mana pun.",
    request: z.object({
      token: z.string().trim().min(1).max(80),
    }),
    response: z.object({
      status: z.enum(["ok", "tidak_ditemukan", "nonaktif"]),
      undangan: z
        .object({
          acaraNama: z.string(),
          acaraJenis: jenisAcara,
          tanggal: z.string(),
          waktu: z.string().nullable(),
          lokasi: z.string().nullable(),
          tautanPeta: z.string().nullable(),
          pengundang: z.string(),
          pesan: z.string().nullable(),
          fotoUrl: z.string().nullable(),
          templateNama: z.string(),
          gaya: gayaTemplate,
          tamu: z
            .object({
              nama: z.string(),
              alamat: z.string(),
              rsvpStatus: statusRsvp,
              rsvpJumlah: z.number().nullable(),
              rsvpPesan: z.string().nullable(),
            })
            .nullable(),
        })
        .nullable(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const hasil = await selesaikanTokenPublik(db, args.token);
      if (!hasil) return { status: "tidak_ditemukan" as const, undangan: null };
      const { undangan, tamu } = hasil;
      if (!undangan.aktif) return { status: "nonaktif" as const, undangan: null };
      const acaraRows = await db
        .select()
        .from(schema.acara)
        .where(eq(schema.acara.id, undangan.acaraId));
      const ac = acaraRows[0];
      if (!ac) return { status: "tidak_ditemukan" as const, undangan: null };
      const templates = await daftarTemplateUndangan(db);
      const tpl = templates.find((t) => t.id === undangan.templateId);
      return {
        status: "ok" as const,
        undangan: {
          acaraNama: ac.nama,
          acaraJenis: ac.jenis,
          tanggal: ac.tanggal,
          waktu: undangan.waktu,
          lokasi: ac.lokasi,
          tautanPeta: undangan.tautanPeta,
          pengundang: undangan.pengundang,
          pesan: undangan.pesan,
          fotoUrl: undangan.fotoBlobKey
            ? await ctx.blobs.getUrl(undangan.fotoBlobKey)
            : null,
          templateNama: tpl?.nama ?? "Undangan",
          gaya: tpl?.gaya ?? ("klasik_hijau" as const),
          tamu: tamu
            ? {
                nama: tamu.nama,
                alamat: tamu.alamat,
                rsvpStatus: tamu.rsvpStatus,
                rsvpJumlah: tamu.rsvpJumlah,
                rsvpPesan: tamu.rsvpPesan,
              }
            : null,
        },
      };
    },
  }),

  submitRsvp: defineAction({
    description:
      "Tamu memberi atau memperbarui RSVP / konfirmasi kehadiran TANPA login, lewat token tautan undangan (PRD 5.11). Tautan personal langsung mencatat jawaban pada tamu tersebut; tautan umum meminta nama tamu, lalu mencocokkannya ke daftar tamu undangan acara itu dengan pencocokan nama pintar — bila tidak ada yang cocok, tamu ditambahkan sebagai pendaftar baru dari tautan umum. RSVP tidak menciptakan nominal dan tidak mengubah rangkuman.",
    request: z.object({
      token: z.string().trim().min(1).max(80),
      status: z.enum(["hadir", "tidak_hadir", "belum_pasti"]),
      jumlahOrang: z.number().int().min(1).max(50).nullable().optional(),
      pesan: z.string().trim().max(500).nullable().optional(),
      nama: z.string().trim().max(120).optional(),
      alamat: z.string().trim().max(200).optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      tamuNama: z.string(),
      status: z.enum(["hadir", "tidak_hadir", "belum_pasti"]),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const hasil = await selesaikanTokenPublik(db, args.token);
      if (!hasil) {
        throw new Error(
          "Kode undangan tidak ditemukan. Periksa kembali kode yang kamu masukkan.",
        );
      }
      const { undangan } = hasil;
      if (!undangan.aktif) {
        throw new Error(
          "Undangan ini sudah dinonaktifkan oleh pengundang, sehingga RSVP tidak lagi diterima.",
        );
      }
      const isiRsvp = {
        rsvpStatus: args.status,
        rsvpJumlah:
          args.status === "hadir" ? (args.jumlahOrang ?? null) : null,
        rsvpPesan: args.pesan?.trim() ? args.pesan.trim() : null,
        rsvpPada: new Date(),
      };
      if (hasil.tamu) {
        await db
          .update(schema.tamuUndangan)
          .set(isiRsvp)
          .where(eq(schema.tamuUndangan.id, hasil.tamu.id));
        ctx.invalidateQueries();
        return { ok: true, tamuNama: hasil.tamu.nama, status: args.status };
      }
      // Tautan umum: cocokkan nama ke daftar tamu undangan acara ini.
      const nama = args.nama?.trim() ?? "";
      if (!nama) {
        throw new Error(
          "Isi namamu terlebih dahulu agar pengundang dapat mencatat konfirmasi kehadiranmu.",
        );
      }
      const alamat = args.alamat?.trim() ?? "";
      const tamuRows = await db
        .select()
        .from(schema.tamuUndangan)
        .where(eq(schema.tamuUndangan.undanganId, undangan.id))
        .orderBy(asc(schema.tamuUndangan.id));
      // Guard nama-eksak SEBELUM loop fuzzy: bila nama (dinormalisasi)
      // sama persis dengan baris yang SUDAH menjawab, itu jawaban yang
      // sama — bukan tamu baru. Alamat yang sama persis berarti "Ubah
      // jawaban"; alamat berbeda berarti orang lain menebak nama, tolak.
      // Tanpa guard ini, nama sama + alamat sangat berbeda lolos loop
      // fuzzy (skor < 0,8) lalu tercatat sebagai baris baru duplikat.
      const sudahMenjawab = tamuRows.find(
        (t) =>
          normalisasi(t.nama) === normalisasi(nama) &&
          t.rsvpStatus !== "belum",
      );
      if (sudahMenjawab) {
        if (normalisasi(alamat) === normalisasi(sudahMenjawab.alamat)) {
          await db
            .update(schema.tamuUndangan)
            .set(isiRsvp)
            .where(eq(schema.tamuUndangan.id, sudahMenjawab.id));
          ctx.invalidateQueries();
          return {
            ok: true,
            tamuNama: sudahMenjawab.nama,
            status: args.status,
          };
        }
        throw new Error(
          "Nama ini sudah menjawab undangan ini. Bila ini jawabanmu dan kamu ingin mengubahnya, kirim ulang dengan nama dan alamat yang sama persis seperti saat pertama menjawab.",
        );
      }
      let terbaik: { row: TamuUndanganRow; skor: number } | null = null;
      for (const t of tamuRows) {
        const skor =
          normalisasi(alamat) === "" && normalisasi(t.alamat) === ""
            ? kemiripan(nama, t.nama)
            : skorCocok(nama, alamat, t.nama, t.alamat);
        if (
          skor >= AMBANG_SKOR_MIRIP &&
          (terbaik === null || skor > terbaik.skor)
        ) {
          terbaik = { row: t, skor };
        }
      }
      if (terbaik) {
        // "Ubah jawaban" (fix #3) harus tetap jalan: tamu yang sama
        // mengirim ulang dengan nama+alamat yang SAMA PERSIS dengan
        // barisnya boleh mengubah jawabannya. Tapi kecocokan yang
        // hanya fuzzy ("Budi" vs "Budi Santoso") pada baris yang
        // SUDAH menjawab ditolak — itu bisa jadi orang lain yang
        // menebak nama dari daftar undangan.
        const cocokEksak =
          normalisasi(nama) === normalisasi(terbaik.row.nama) &&
          normalisasi(alamat) === normalisasi(terbaik.row.alamat);
        if (terbaik.row.rsvpStatus !== "belum" && !cocokEksak) {
          throw new Error(
            "Nama ini sudah menjawab undangan ini. Bila ini jawabanmu dan kamu ingin mengubahnya, kirim ulang dengan nama dan alamat yang sama persis seperti saat pertama menjawab.",
          );
        }
        await db
          .update(schema.tamuUndangan)
          .set(isiRsvp)
          .where(eq(schema.tamuUndangan.id, terbaik.row.id));
        ctx.invalidateQueries();
        return { ok: true, tamuNama: terbaik.row.nama, status: args.status };
      }
      // Batas tamu BARU dari tautan umum: 20 per undangan. Dihitung
      // dari penanda dariTautanUmum (kolom baru, migrasi 0010) —
      // tamu undangan biasa tidak ikut terhitung walau menjawab
      // cepat setelah ditambahkan pengundang.
      const baruDariUmum = tamuRows.filter(
        (t) => t.dariTautanUmum === 1,
      ).length;
      if (baruDariUmum >= 20) {
        throw new Error(
          "Pendaftaran tamu baru lewat tautan umum untuk undangan ini sudah mencapai batas (20 tamu). Minta pengundang menambahkan namamu ke daftar tamu.",
        );
      }
      const baru = await db
        .insert(schema.tamuUndangan)
        .values({
          keluargaId: undangan.keluargaId,
          acaraId: undangan.acaraId,
          undanganId: undangan.id,
          nama,
          alamat,
          orangId: null,
          dariTautanUmum: 1,
          ...isiRsvp,
        })
        .returning({ id: schema.tamuUndangan.id });
      const row = baru[0];
      if (!row) throw new Error("RSVP gagal disimpan. Coba lagi.");
      const acaraRows = await db
        .select()
        .from(schema.acara)
        .where(eq(schema.acara.id, undangan.acaraId));
      const awalan = slugJudulAcara(acaraRows[0]?.nama ?? "");
      const dibuat = await tokenUndanganBaru(db, "t", row.id, 1, awalan);
      const token = dibuat.token;
      await db
        .update(schema.tamuUndangan)
        .set({
          tokenHash: await hashTokenUndangan(token),
          versiToken: dibuat.versi,
          awalanToken: awalan || null,
        })
        .where(eq(schema.tamuUndangan.id, row.id));
      ctx.invalidateQueries();
      return { ok: true, tamuNama: nama, status: args.status };
    },
  }),
} satisfies ActionsModule;
