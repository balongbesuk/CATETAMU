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
import { and, asc, desc, eq, inArray, lt } from "drizzle-orm";
import * as schema from "./schema";
import {
bangunPdf,
bangunXlsx,
type DataEkspor,
} from "./ekspor";

export const KELUARGA = schema.KELUARGA_BAWAAN;

// ---------- Bentuk data bersama ----------

export const jenisAcara = z.enum([
  "hajatan",
  "khitanan",
  "pernikahan",
  "ulang_tahun",
  "lainnya",
]);

export const acaraRingkas = z.object({
  id: z.number(),
  nama: z.string(),
  jenis: jenisAcara,
  tanggal: z.string(),
  lokasi: z.string().nullable(),
  jumlahTamu: z.number(),
  totalNominal: z.number(),
});

export const rincianOrang = z.object({
  catatanId: z.number(),
  acaraId: z.number(),
  acaraNama: z.string(),
  acaraJenis: jenisAcara,
  tanggal: z.string(),
  nominal: z.number(),
});

export const orangRingkasan = z.object({
  orangId: z.number(),
  nama: z.string(),
  alamat: z.string(),
  totalNominal: z.number(),
  jumlahAcara: z.number(),
  rincian: z.array(rincianOrang),
});

export const kandidatCocok = z.object({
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
export const barisScan = z.object({
  nama: z.string(),
  alamat: z.string(),
  nominal: z.number().int().nullable(),
  yakin: z.boolean(),
  kandidat: z.array(kandidatCocok),
});

// Peringatan foto yang sama persis sudah pernah dipindai sebelumnya.
export const duplikatFoto = z.object({
  acaraId: z.number(),
  acaraNama: z.string(),
  status: z.enum(["draf", "terkonfirmasi"]),
  dibuatPada: z.string(),
});

// Satu tempat data yang sama sudah tersimpan (untuk peringatan duplikat).
export const tempatTersimpan = z.object({
  acaraId: z.number(),
  acaraNama: z.string(),
  tanggal: z.string(),
  acaraIni: z.boolean(),
});

// Hasil pemeriksaan duplikat untuk satu baris yang akan disimpan.
export const duplikatBaris = z.object({
  indeks: z.number(),
  tersimpanDi: z.array(tempatTersimpan),
  samaDenganBaris: z.array(z.number()),
});

// Peringatan isi draf yang mirip dengan data yang sudah tersimpan —
// untuk kasus halaman yang sama difoto ulang oleh pengisi lain dari
// sudut berbeda, sehingga fotonya berbeda tetapi isinya sama.
export const peringatanIsiSama = z.object({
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
export const drafScanRingkas = z.object({
  scanId: z.number(),
  jumlahBaris: z.number(),
  dibuatPada: z.string(),
});

// ---------- Paket berbayar (Tahap 2) ----------

export const jenisPaket = z.enum(["sekali_pakai", "bulanan", "tahunan"]);

export const statusPermintaan = z.enum([
  "menunggu",
  "disetujui",
  "ditolak",
  "dibatalkan",
]);

// Satu paket yang aktif/pernah aktif untuk keluarga ini.
export const langgananRingkas = z.object({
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
export const permintaanRingkas = z.object({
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

export const VARIAN_NAMA: Record<string, string> = {
  mohamad: "muhammad",
  muhamad: "muhammad",
  mochamad: "muhammad",
  moch: "muhammad",
  moh: "muhammad",
  md: "muhammad",
  m: "muhammad",
};

export function normalisasi(teks: string): string {
  return teks
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => VARIAN_NAMA[token] ?? token)
    .join(" ");
}

export function tokenSet(teks: string): Set<string> {
  return new Set(normalisasi(teks).split(" ").filter(Boolean));
}

/** Kemiripan dua teks: koefisien Dice atas token + bonus kandungan. */
export function kemiripan(a: string, b: string): number {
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

export function skorCocok(
  namaA: string,
  alamatA: string,
  namaB: string,
  alamatB: string,
): number {
  return 0.65 * kemiripan(namaA, namaB) + 0.35 * kemiripan(alamatA, alamatB);
}

// ---------- Pembantu DB ----------

export type Db = SpaceDb<typeof schema>;

export async function semuaOrang(db: Db, keluargaId: number = KELUARGA) {
  return db
    .select()
    .from(schema.orang)
    .where(eq(schema.orang.keluargaId, keluargaId))
    .orderBy(asc(schema.orang.id));
}

export async function semuaCatatan(db: Db, keluargaId: number = KELUARGA) {
  return db
    .select()
    .from(schema.catatanTamu)
    .where(eq(schema.catatanTamu.keluargaId, keluargaId))
    .orderBy(asc(schema.catatanTamu.id));
}

export async function semuaAcara(db: Db, keluargaId: number = KELUARGA) {
  return db
    .select()
    .from(schema.acara)
    .where(eq(schema.acara.keluargaId, keluargaId))
    .orderBy(desc(schema.acara.tanggal), desc(schema.acara.id));
}

export async function bangunRingkasanOrang(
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

export async function cariKandidat(
  db: Db,
  nama: string,
  alamat: string,
  batas = 3,
  keluargaId: number = KELUARGA,
  acaraIds?: Set<number>,
  ringkasanPrefetch?: z.infer<typeof orangRingkasan>[],
): Promise<z.infer<typeof kandidatCocok>[]> {
  const ringkasan =
    ringkasanPrefetch ?? (await bangunRingkasanOrang(db, keluargaId, acaraIds));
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
export function kunciBaris(nama: string, alamat: string, nominal: number): string {
  return `${normalisasi(nama)}|${normalisasi(alamat)}|${nominal}`;
}

/**
 * Satu lintasan hash cyrb53 atas teks. Dua lintasan dengan benih berbeda
 * digabungkan menjadi sidik jari ±106 bit — cukup untuk mengenali berkas
 * yang sama persis tanpa modul host.
 */
export function hashTeks(teks: string, benih: number): number {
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
export function hashFoto(dataBase64: string): string {
  return `${dataBase64.length}:${hashTeks(dataBase64, 0).toString(16)}:${hashTeks(dataBase64, 7).toString(16)}`;
}

/**
 * Mencari scan terdahulu dalam keluarga yang sama dengan sidik jari foto
 * yang sama persis. Scan yang sudah dikonfirmasi didahulukan.
 */
export async function cariFotoSama(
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
export async function periksaDuplikatBaris(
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
export const AMBANG_SKOR_MIRIP = 0.8;
// Peringatan hanya muncul bila jumlah baris yang mirip MELEBIHI angka
// ini — sesuai permintaan: lebih dari 10 baris yang sama atau mirip
// berarti halaman ini hampir pasti sudah pernah di-upload.
export const AMBANG_JUMLAH_MIRIP = 10;

/**
 * Membandingkan isi sebuah draf terhadap seluruh catatan tamu yang sudah
 * tersimpan dalam keluarga yang sama (semua acara, lintas pengisi).
 * Setiap baris draf dicocokkan ke catatan tersimpan terbaiknya; baris
 * dihitung mirip bila nominalnya sama dan skor Nama + Alamat mencapai
 * ambang. Dipakai untuk memperingatkan bahwa halaman yang sama mungkin
 * sudah pernah di-upload dari foto yang berbeda.
 */
export async function periksaIsiMirip(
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

export interface BarisEkstrak {
  nama: string;
  alamat: string;
  nominal: number | null;
  yakin: boolean;
}

/** Membaca satu foto halaman buku tamu menjadi baris Nama/Alamat/Nominal. */
export async function ekstrakBarisFoto(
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
export async function denganKandidat(
  db: Db,
  baris: BarisEkstrak[],
  keluargaId: number = KELUARGA,
  acaraIds?: Set<number>,
): Promise<z.infer<typeof barisScan>[]> {
  const butuh = baris.some((r) => r.nama !== "");
  const ringkasan = butuh
    ? await bangunRingkasanOrang(db, keluargaId, acaraIds)
    : [];
  return Promise.all(
    baris.map(async (r) => ({
      ...r,
      kandidat:
        r.nama === ""
          ? []
          : await cariKandidat(db, r.nama, r.alamat, 3, keluargaId, acaraIds, ringkasan),
    })),
  );
}

/** Menyimpan (menimpa) baris-baris sebuah draf scan di server. */
export async function simpanBarisDraf(
  db: Db,
  scanId: number,
  baris: BarisEkstrak[],
  keluargaId: number = KELUARGA,
) {
  await db
    .delete(schema.barisDrafScan)
    .where(eq(schema.barisDrafScan.scanId, scanId));
  if (baris.length > 0) {
    await db.insert(schema.barisDrafScan).values(
      baris.map((b) => ({
        keluargaId,
        scanId,
        nama: b.nama,
        alamat: b.alamat,
        nominal: b.nominal,
        yakin: b.yakin,
      })),
    );
  }
  await db
    .update(schema.hasilScan)
    .set({ jumlahBaris: baris.length })
    .where(eq(schema.hasilScan.id, scanId));
}

/** Mengambil satu draf scan; melempar galat bila tidak ada / bukan draf. */
export async function ambilDrafScan(db: Db, scanId: number, keluargaId?: number) {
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
export async function daftarDrafScan(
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

export const paketSchema = z.object({
  nama: z.string().min(1).max(80),
  jenis: z.enum(["sekali_pakai", "bulanan", "tahunan"]),
  harga: z.number().int().min(0).nullable(),
  masaHari: z.number().int().min(1).max(3650).nullable(),
  keterangan: z.string().max(200),
});

export type Paket = z.infer<typeof paketSchema>;

export const PAKET_BAWAAN: Paket[] = [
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

export const rekeningSchema = z.object({
  bank: z.string().max(60),
  nomor: z.string().max(40),
  atasNama: z.string().max(80),
});

export async function ambilPengaturan(db: Db, kunci: string): Promise<string | null> {
  const rows = await db
    .select()
    .from(schema.pengaturan)
    .where(eq(schema.pengaturan.kunci, kunci));
  return rows[0]?.nilai ?? null;
}

export async function simpanPengaturan(db: Db, kunci: string, nilai: string) {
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
export async function penyediaOcrNonaktif(db: Db): Promise<Set<string>> {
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

export async function batasScanGratis(db: Db): Promise<number> {
  const mentah = await ambilPengaturan(db, "batas_scan_gratis");
  const n = mentah ? Number.parseInt(mentah, 10) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : 1000;
}

export async function scanTerpakai(
  db: Db,
  keluargaId: number = KELUARGA,
): Promise<number> {
  const rows = await db
    .select()
    .from(schema.hasilScan)
    .where(eq(schema.hasilScan.keluargaId, keluargaId));
  return rows.length;
}

export async function daftarPaket(db: Db): Promise<Paket[]> {
  const mentah = await ambilPengaturan(db, "paket_json");
  if (!mentah) return PAKET_BAWAAN;
  try {
    const parsed = z.array(paketSchema).safeParse(JSON.parse(mentah));
    return parsed.success ? parsed.data : PAKET_BAWAAN;
  } catch {
    return PAKET_BAWAAN;
  }
}

export async function rekeningTujuan(db: Db): Promise<z.infer<typeof rekeningSchema>> {
  const mentah = await ambilPengaturan(db, "rekening_json");
  if (!mentah) return { bank: "", nomor: "", atasNama: "" };
  try {
    const parsed = rekeningSchema.safeParse(JSON.parse(mentah));
    return parsed.success ? parsed.data : { bank: "", nomor: "", atasNama: "" };
  } catch {
    return { bank: "", nomor: "", atasNama: "" };
  }
}

export function samarkanKunci(kunci: string): string {
  if (kunci.length <= 4) return "••••";
  return `••••${kunci.slice(-4)}`;
}

// ---------- Paket aktif ----------

/** Seluruh paket yang pernah diaktifkan untuk keluarga ini. */
export async function daftarLangganan(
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
export async function paketBerlakuUntukAcara(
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
 * Mengaktifkan paket, atau memperpanjangnya bila masih ada masa aktif
 * yang berjalan pada cakupan yang sama (acara yang sama, atau sama-sama
 * global): perpanjangan menumpuk dari akhir masa aktif berjalan, bukan
 * dari hari ini, agar sisa masa berlaku tidak hangus.
 */
export async function aktifkanPaket(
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

export const LABEL_PENYEDIA: Record<string, string> = {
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
export const gayaTemplate = z.enum([
  "klasik_hijau",
  "modern",
  "floral",
  "emas",
  "marun",
]);

export const templateUndanganSchema = z.object({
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

export type TemplateUndangan = z.infer<typeof templateUndanganSchema>;

export const TEMPLATE_BAWAAN: TemplateUndangan[] = [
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

export async function daftarTemplateUndangan(db: Db): Promise<TemplateUndangan[]> {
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
export async function batasTamuUndanganGratis(db: Db): Promise<number> {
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

export async function sha256Hex(teks: string): Promise<string> {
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

/** Kunci pemilik dari env (kosong bila tidak diset / placeholder). */
export function kunciPemilikEnv(): string {
  try {
    const env = (
      globalThis as unknown as {
        process?: { env?: Record<string, string | undefined> };
      }
    ).process?.env;
    const nilai = env?.CATETAMU_KUNCI_PEMILIK ?? "";
    return nilai === "GANTI-DENGAN-KUNCI-RAHASIA-PEMILIK" ? "" : nilai;
  } catch {
    return "";
  }
}

export async function kunciAesDariRahasia(rahasia: string): Promise<CryptoKey> {
  const bahan = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`catetamu-enkripsi-v1:${rahasia}`),
  );
  return crypto.subtle.importKey("raw", bahan, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}

export async function enkripsiDenganKunci(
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

export async function dekripsiDenganKunci(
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
export async function enkripsiKunciTersimpan(
  db: Db,
  teks: string,
): Promise<string> {
  const pemilik = kunciPemilikEnv();
  const kunci = pemilik
    ? await kunciAesDariRahasia(pemilik)
    : await kunciAesDariRahasia(await kunciUndangan(db));
  return enkripsiDenganKunci(kunci, teks);
}

export async function kunciUndangan(db: Db): Promise<string> {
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

export async function hashTokenUndanganAcara(token: string): Promise<string> {
  return `sha256:${await sha256Hex(`undangan-acara:${token.trim().toUpperCase()}`)}`;
}

export function adalahHashToken(nilai: string): boolean {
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

export const ABJAD_TOKEN_UNDANGAN = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** Panjang token tautan undangan yang baru: pendek dan mudah dibaca. */
export const PANJANG_TOKEN_UNDANGAN = 8;

/** Panjang akhiran acak pada token yang mengikuti judul acara. */
export const PANJANG_AKHIRAN_TOKEN_JUDUL = 4;

/**
 * Kata judul yang dilewati saat membentuk awalan token — kata umum
 * yang tidak membedakan satu acara dari acara lain.
 */
export const KATA_UMUM_JUDUL = new Set([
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
export function slugJudulAcara(judul: string): string {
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
  // Dengan awalan judul, hanya 4 karakter acak yang dipakai sebagai
  // akhiran (mis. "KHITAN-VIRZA-7X2K"); tanpa awalan, token acak utuh.
  return awalan ? `${awalan}-${token.slice(0, PANJANG_AKHIRAN_TOKEN_JUDUL)}` : token;
}

/** Hash token sebagaimana tersimpan di basis data (untuk pencarian). */
export async function hashTokenUndangan(tokenMasukan: string): Promise<string> {
  const bersih = tokenMasukan.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  return sha256Hex(`token-undangan:${bersih}`);
}

/** Panjang token undangan acara (12 karakter, abjad yang sama). */
export const PANJANG_TOKEN_UNDANGAN_ACARA = 12;

/** Masa berlaku token undangan acara baru: 30 hari. */
export const MASA_TOKEN_UNDANGAN_ACARA_MS = 30 * 86_400_000;

/**
 * Token undangan acara diturunkan deterministik dari kunci rahasia
 * server + id acara + versi (pola yang sama dengan undangan digital):
 * yang tersimpan di DB hanya hash-nya, tapi pemilik tetap bisa
 * menampilkan/menyalin token aktif kapan pun.
 */
export async function turunkanTokenUndanganAcara(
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
export async function tokenUndanganAcaraTampil(
  db: Db,
  und: { token: string; acaraId: number; versiToken: number },
): Promise<string> {
  if (!adalahHashToken(und.token)) return und.token;
  return turunkanTokenUndanganAcara(db, und.acaraId, und.versiToken);
}

/**
 * Token untuk ditampilkan/disalin pemilik: undangan baru menampilkan
 * token mengikuti judul acara (awalan yang dibekukan saat token
 * dibuat); undangan lama tanpa awalan menampilkan token 8 karakter,
 * dan yang lebih lama lagi token 24 karakter lamanya. Tanpa rantai
 * ini, token lama yang ditampilkan akan terpotong dan tautannya mati.
 */
export async function tokenUndanganTampil(
  db: Db,
  jenis: "u" | "t",
  id: number,
  versi: number,
  hashTersimpan: string,
  awalan: string | null,
): Promise<string> {
  if (awalan) {
    const berjudul = await turunkanTokenUndangan(db, jenis, id, versi, awalan);
    if ((await hashTokenUndangan(berjudul)) === hashTersimpan) {
      return berjudul;
    }
  }
  const baru = await turunkanTokenUndangan(db, jenis, id, versi);
  if ((await hashTokenUndangan(baru)) === hashTersimpan) return baru;
  return turunkanTokenUndangan(db, jenis, id, versi, null, 24);
}

/**
 * Turunkan token undangan baru yang hash-nya belum dipakai baris lain;
 * bila bentrok (sangat jarang), naikkan versi sampai unik. Dipakai
 * saat membuat undangan/tamu baru dan saat membuat ulang tautan —
 * bukan saat menampilkan. Awalan mengikuti judul acara saat ini dan
 * wajib disimpan pemanggil ke awalan_token supaya tautan tidak
 * berubah bila judul acara diubah belakangan.
 */
export async function tokenUndanganBaru(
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

export const statusRsvp = z.enum(["belum", "hadir", "tidak_hadir", "belum_pasti"]);

// Satu tamu pada daftar tamu undangan, lengkap dengan token personal,
// status RSVP, catatan tamu yang tertaut, dan saran penautan dari
// pencocokan nama pintar (acara + keluarga yang sama).
export const tamuUndanganRingkas = z.object({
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

export type UndanganRow = typeof schema.undanganDigital.$inferSelect;
export type TamuUndanganRow = typeof schema.tamuUndangan.$inferSelect;

/** Undangan digital satu acara (paling baru), atau null bila belum dibuat. */
export async function ambilUndanganAcara(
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
export async function daftarTamuUndanganLengkap(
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
export async function konteksPemilikUndangan(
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
export async function premiumUndanganAktif(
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
export async function selesaikanTokenPublik(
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
export const sesiOpsional = {
  tokenSesi: z.string().max(200).optional(),
  keluargaAktifId: z.number().int().positive().optional(),
};

export const profilAkun = z.object({
  penggunaId: z.number(),
  nama: z.string(),
  email: z.string(),
  keluargaId: z.number(),
  keluargaNama: z.string(),
});

export const keanggotaanRingkas = z.object({
  anggotaId: z.number(),
  acaraId: z.number(),
  acaraNama: z.string(),
  acaraTanggal: z.string(),
  keluargaId: z.number(),
  keluargaNama: z.string(),
  status: z.enum(["menunggu", "aktif", "ditolak", "dicabut"]),
});

export const pengumumanItem = z.object({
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

export const statusTiket = z.enum(["baru", "ditangani", "menunggu_pengguna", "selesai"]);
export const kategoriTiket = z.enum(["akun", "paket", "scan", "fitur", "lainnya"]);

export const tiketRingkas = z.object({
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

export interface PenggunaRow {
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
export function wajibPemilik(ctx: Ctx): void {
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
export interface Konteks {
  pengguna: PenggunaRow | null;
  keluargaAktifId: number;
  peran: "perangkat" | "pemilik" | "anggota";
  acaraDiizinkan: Set<number> | null;
  /** Kunci identitas untuk catatan penutup pengumuman dsb. */
  kunciPengguna: string;
}

export function heks(b: Uint8Array): string {
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export function dariHeks(s: string): Uint8Array {
  const hasil = new Uint8Array(s.length / 2);
  for (let i = 0; i < hasil.length; i++)
    hasil[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return hasil;
}

// Hash lama (SHA-256 sekali jalan, format "salt:hash") — hanya dipakai
// untuk memverifikasi akun lama sekali, lalu di-upgrade saat login.
export async function hashKataSandi(kataSandi: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${kataSandi}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return heks(new Uint8Array(digest));
}

// Hash baru: PBKDF2-SHA-256, 600.000 iterasi, salt 16 byte acak.
// Format tersimpan: "pbkdf2:<salt heks>:<hash heks>".
export const ITERASI_PBKDF2 = 600_000;

export async function hashKataSandiBaru(kataSandi: string): Promise<string> {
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

export async function verifikasiKataSandi(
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
export function tokenAcak(panjang: number): string {
  const abjad = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const acak = new Uint8Array(panjang);
  crypto.getRandomValues(acak);
  let hasil = "";
  for (let i = 0; i < panjang; i++) {
    hasil += abjad[acak[i] % abjad.length] ?? "A";
  }
  return hasil;
}

// Magic-byte gambar: string MIME dari klien tidak bisa dipercaya, jadi
// isi byte diperiksa sebelum berkas disimpan. JPEG diawali FF D8 FF,
// PNG diawali 89 50 4E 47 ("…PNG"). 4 byte pertama cukup untuk keduanya.
export function adalahGambarJpegAtauPng(bytes: Buffer, mimeType: string): boolean {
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
  return { id: p.id, nama: p.nama, email: p.email, keluargaId: p.keluargaId };
}

export async function namaKeluarga(db: Db, keluargaId: number): Promise<string> {
  const rows = await db
    .select()
    .from(schema.keluarga)
    .where(eq(schema.keluarga.id, keluargaId));
  return rows[0]?.nama ?? "Keluarga";
}

/** Peran satu aktor pada satu keluarga sasaran + daftar acara anggota. */
export async function peranPadaKeluarga(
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
export async function resolveKonteks(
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
export async function aksesAcara(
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
export async function konteksUntukAcara(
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

export async function catatLogPemilik(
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
export async function daftarKeanggotaan(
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
export async function lengkapiTiket(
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

export const LABEL_JENIS_ACARA: Record<string, string> = {
  hajatan: "Hajatan",
  khitanan: "Khitanan",
  pernikahan: "Pernikahan",
  ulang_tahun: "Ulang Tahun",
  lainnya: "Lainnya",
};

export function labelTanggal(iso: string): string {
  const [y = "", m = "", d = ""] = iso.split("-");
  const bulan = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
  ];
  const mi = Number.parseInt(m, 10);
  return `${Number.parseInt(d, 10)} ${bulan[mi - 1] ?? m} ${y}`;
}

export function slugNama(nama: string): string {
  return nama.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "acara";
}

/**
 * Mengumpulkan data ekspor (PRD 5.13) sesuai konteks akses: satu acara
 * bila acaraId diisi, atau seluruh acara keluarga aktif. Anggota hanya
 * dapat mengekspor acara yang mengundangnya dan hanya bila pemilik
 * acara mengizinkan ekspor untuk anggota.
 */
export async function kumpulkanEkspor(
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

