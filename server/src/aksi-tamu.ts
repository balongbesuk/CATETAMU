import { defineAction, z, type ActionsModule } from "@hatch/space-sdk";
import { and, asc, eq, inArray } from "drizzle-orm";
import * as schema from "./schema";
import { bangunPdf, bangunXlsx } from "./ekspor";
import {
  KELUARGA,
  acaraRingkas,
  adalahGambarJpegAtauPng,
  aksesAcara,
  ambilDrafScan,
  bangunRingkasanOrang,
  barisScan,
  batasScanGratis,
  cariFotoSama,
  cariKandidat,
  daftarDrafScan,
  daftarKeanggotaan,
  daftarLangganan,
  denganKandidat,
  drafScanRingkas,
  duplikatBaris,
  duplikatFoto,
  ekstrakBarisFoto,
  hashFoto,
  jenisAcara,
  jenisPaket,
  kandidatCocok,
  keanggotaanRingkas,
  kemiripan,
  konteksUntukAcara,
  kumpulkanEkspor,
  namaKeluarga,
  orangRingkasan,
  paketBerlakuUntukAcara,
  penggunaDariSesi,
  periksaDuplikatBaris,
  periksaIsiMirip,
  peringatanIsiSama,
  resolveKonteks,
  scanTerpakai,
  semuaAcara,
  semuaCatatan,
  semuaOrang,
  sesiOpsional,
  simpanBarisDraf,
  statusRsvp,
  tokenAcak,
  type BarisEkstrak,
  type Paket,
} from "./inti";

export const aksiTamu = {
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
      // Undangan digital, daftar tamu undangan, keanggotaan, dan tautan acara ikut dibersihkan.
      const undanganDig = await db
        .select()
        .from(schema.undanganDigital)
        .where(eq(schema.undanganDigital.acaraId, args.id));
      for (const u of undanganDig) {
        if (u.fotoBlobKey) await ctx.blobs.delete(u.fotoBlobKey);
      }
      await db
        .delete(schema.tamuUndangan)
        .where(eq(schema.tamuUndangan.acaraId, args.id));
      await db
        .delete(schema.undanganDigital)
        .where(eq(schema.undanganDigital.acaraId, args.id));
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
        .update(schema.tamuUndangan)
        .set({ catatanId: null })
        .where(eq(schema.tamuUndangan.catatanId, args.id));
      await db
        .delete(schema.catatanTamu)
        .where(eq(schema.catatanTamu.id, args.id));
      const sisa = await db
        .select()
        .from(schema.catatanTamu)
        .where(eq(schema.catatanTamu.orangId, target.orangId));
      if (sisa.length === 0) {
        await db
          .update(schema.tamuUndangan)
          .set({ orangId: null })
          .where(eq(schema.tamuUndangan.orangId, target.orangId));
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
      const [terpakai, batas] = await Promise.all([
        scanTerpakai(db, kid),
        batasScanGratis(db),
      ]);
      if (fotoSama && !args.abaikanFotoSama) {
        // Foto yang sama persis sudah pernah dipindai: jangan baca ulang
        // dan jangan pakai kuota halaman scan.
        return {
          scanId: null,
          fotoUrl: null,
          scanTerpakai: terpakai,
          batasScanGratis: batas,
          baris: [],
          duplikatFoto: fotoSama,
        };
      }
      if (terpakai >= batas) {
        // Kuota gratis habis: scan tetap boleh bila ada paket berbayar
        // yang sedang berlaku untuk acara ini (paket global, atau paket
        // sekali pakai yang terikat pada acara ini). Data lama tidak
        // pernah terpengaruh — yang berhenti hanya scan baru.
        const berlaku = await paketBerlakuUntukAcara(db, args.acaraId, kid);
        if (!berlaku) {
          throw new Error(
            `Batas halaman scan gratis (${batas} halaman) sudah tercapai dan belum ada paket berbayar yang aktif untuk acara ini. Beli paket di menu Pengaturan → Paket Berbayar — bayar via transfer bank, lalu paket diaktifkan setelah pemilik aplikasi memverifikasi — atau lanjutkan dengan Tambah Manual.`,
          );
        }
      }

      const blobKey = `scan/${Date.now()}-${tokenAcak(8)}`;
      const bytes = Buffer.from(args.dataBase64, "base64");
      if (!adalahGambarJpegAtauPng(bytes, args.mimeType)) {
        throw new Error("Format foto harus JPG atau PNG.");
      }
      await ctx.blobs.put(blobKey, bytes, { contentType: args.mimeType });
      // Catat baris scan sebelum memanggil OCR agar permintaan bersamaan
      // langsung melihat kuota terpakai (dihapus lagi bila OCR gagal).
      const scanRows = await db
        .insert(schema.hasilScan)
        .values({
          keluargaId: kid,
          acaraId: args.acaraId,
          fotoBlobKey: blobKey,
          fotoHash: sidikJari,
          status: "draf",
          jumlahBaris: 0,
        })
        .returning({ id: schema.hasilScan.id });
      const scan = scanRows[0];
      if (!scan) {
        await ctx.blobs.delete(blobKey);
        throw new Error("Hasil scan gagal disimpan sebagai draf.");
      }

      let barisBersih: BarisEkstrak[];
      try {
        barisBersih = await ekstrakBarisFoto(ctx, args.dataBase64, args.mimeType);
      } catch (e) {
        await db.delete(schema.hasilScan).where(eq(schema.hasilScan.id, scan.id));
        await ctx.blobs.delete(blobKey);
        // Sebab asli (mis. key OCR belum diatur / semua jalur OCR gagal)
        // diteruskan apa adanya supaya pengguna tahu kenapa, bukan pesan
        // generik yang sama untuk semua kegagalan.
        const sebab = e instanceof Error ? e.message : "";
        throw new Error(
          `Foto belum berhasil dibaca.${sebab ? ` Penyebab: ${sebab.slice(0, 600)}` : ""} Coba foto ulang dengan cahaya cukup dan posisi tegak lurus, atau gunakan Tambah Manual.`,
        );
      }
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
        scanTerpakai: terpakai + 1,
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
      "Membaca ulang foto tersimpan dari sebuah draf scan lama yang baris-barisnya belum sempat tersimpan di server, lalu menyimpan hasilnya sebagai baris draf. Baca ulang tidak menambah hitungan kuota, tapi tetap memakai layanan OCR.",
    request: z.object({
      scanId: z.number().int().positive(),
      dataBase64: z.string().min(1).max(20_000_000),
      mimeType: z.string().max(40),
      ...sesiOpsional,
    }),
    response: z.object({ baris: z.array(barisScan) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      if (args.mimeType !== "image/jpeg" && args.mimeType !== "image/png") {
        throw new Error("Format foto harus JPG atau PNG.");
      }
      const scan = await ambilDrafScan(db, args.scanId);
      const acaraRows = await db
        .select()
        .from(schema.acara)
        .where(eq(schema.acara.id, scan.acaraId));
      const ac = acaraRows[0];
      if (!ac) throw new Error("Draf scan tidak ditemukan.");
      const konteks = await konteksUntukAcara(db, args.tokenSesi, ac);
      // Baca ulang memakai OCR berbayar seperti scan baru — kuota yang
      // sama berlaku (sebelumnya tidak diperiksa sama sekali).
      const [terpakaiUlang, batasUlang] = await Promise.all([
        scanTerpakai(db, scan.keluargaId),
        batasScanGratis(db),
      ]);
      if (terpakaiUlang >= batasUlang) {
        const berlakuUlang = await paketBerlakuUntukAcara(
          db,
          scan.acaraId,
          scan.keluargaId,
        );
        if (!berlakuUlang) {
          throw new Error(
            `Batas halaman scan gratis (${batasUlang} halaman) sudah tercapai dan belum ada paket berbayar yang aktif untuk acara ini. Beli paket di menu Pengaturan → Paket Berbayar — bayar via transfer bank, lalu paket diaktifkan setelah pemilik aplikasi memverifikasi — atau lanjutkan dengan Tambah Manual.`,
          );
        }
      }
      let barisBersih: BarisEkstrak[];
      try {
        barisBersih = await ekstrakBarisFoto(
          ctx,
          args.dataBase64,
          args.mimeType,
        );
      } catch (e) {
        // Sebab asli diteruskan apa adanya (sama seperti scan baru).
        const sebab = e instanceof Error ? e.message : "";
        throw new Error(
          `Foto tersimpan belum berhasil dibaca ulang.${sebab ? ` Penyebab: ${sebab.slice(0, 600)}` : ""} Coba lagi sebentar, atau buang draf ini dan pindai ulang fotonya.`,
        );
      }
      // Draf lama belum punya sidik jari foto; lengkapi sekarang agar foto
      // yang sama dapat dikenali bila diunggah lagi nanti.
      if (!scan.fotoHash) {
        await db
          .update(schema.hasilScan)
          .set({ fotoHash: hashFoto(args.dataBase64) })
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
      // Klaim draf secara atomik agar ketukan ganda tidak menggandakan tamu.
      const diklaim = await db
        .update(schema.hasilScan)
        .set({ status: "terkonfirmasi" })
        .where(
          and(
            eq(schema.hasilScan.id, scan.id),
            eq(schema.hasilScan.status, "draf"),
          ),
        )
        .returning({ id: schema.hasilScan.id });
      if (diklaim.length === 0) {
        throw new Error("Hasil scan ini sudah pernah dikonfirmasi.");
      }
      const lewati = new Set(args.lewatiIndeks);
      const orangAda = new Set((await semuaOrang(db, kid)).map((o) => o.id));
      const barisAktif: {
        nama: string;
        alamat: string;
        nominal: number;
        orangId: number | null;
      }[] = [];
      let dilewati = 0;
      for (let i = 0; i < args.baris.length; i++) {
        const b = args.baris[i];
        if (!b) continue;
        if (lewati.has(i)) {
          dilewati += 1;
          continue;
        }
        const orangId =
          b.orangId !== null && orangAda.has(b.orangId) ? b.orangId : null;
        barisAktif.push({ ...b, orangId });
      }
      try {
        const butuhBaru = barisAktif.filter((b) => b.orangId === null);
        const orangBaruIds =
          butuhBaru.length > 0
            ? (
                await db
                  .insert(schema.orang)
                  .values(
                    butuhBaru.map((b) => ({
                      keluargaId: kid,
                      nama: b.nama,
                      alamat: b.alamat,
                    })),
                  )
                  .returning({ id: schema.orang.id })
              ).map((r) => r.id)
            : [];
        let idxBaru = 0;
        const catatanValues = barisAktif
          .map((b) => {
            const orangId =
              b.orangId !== null ? b.orangId : (orangBaruIds[idxBaru++] ?? null);
            if (orangId === null) return null;
            return {
              keluargaId: kid,
              acaraId: scan.acaraId,
              orangId,
              nama: b.nama,
              alamat: b.alamat,
              nominal: b.nominal,
              penginputPenggunaId: konteks.pengguna?.id ?? null,
            };
          })
          .filter((v): v is NonNullable<typeof v> => v !== null);
        if (catatanValues.length > 0) {
          await db.batch([
            db.insert(schema.catatanTamu).values(catatanValues),
            db
              .delete(schema.barisDrafScan)
              .where(eq(schema.barisDrafScan.scanId, scan.id)),
          ]);
        } else {
          await db
            .delete(schema.barisDrafScan)
            .where(eq(schema.barisDrafScan.scanId, scan.id));
        }
        if (args.hapusFotoSetelahSimpan && scan.fotoBlobKey) {
          await ctx.blobs.delete(scan.fotoBlobKey);
          await db
            .update(schema.hasilScan)
            .set({ fotoBlobKey: null })
            .where(eq(schema.hasilScan.id, scan.id));
        }
        ctx.invalidateQueries();
        return { tersimpan: catatanValues.length, dilewati };
      } catch (e) {
        await db
          .update(schema.hasilScan)
          .set({ status: "draf" })
          .where(eq(schema.hasilScan.id, scan.id));
        throw e;
      }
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
} satisfies ActionsModule;
