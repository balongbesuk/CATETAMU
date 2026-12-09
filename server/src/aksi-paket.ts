import { defineAction, z, type ActionsModule } from "@hatch/space-sdk";
import { and, desc, eq } from "drizzle-orm";
import * as schema from "./schema";
import {
  KELUARGA,
  LABEL_PENYEDIA,
  adalahGambarJpegAtauPng,
  aktifkanPaket,
  batasScanGratis,
  bukaKunciTersimpan,
  catatLogPemilik,
  daftarLangganan,
  daftarPaket,
  enkripsiKunciTersimpan,
  langgananRingkas,
  paketSchema,
  penggunaDariSesi,
  penyediaOcrNonaktif,
  permintaanRingkas,
  rekeningSchema,
  rekeningTujuan,
  samarkanKunci,
  scanTerpakai,
  sesiOpsional,
  simpanPengaturan,
  tokenAcak,
  wajibPemilik,
  type Paket,
} from "./inti";

export const aksiPaket = {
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
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const pengguna = await penggunaDariSesi(db, args.tokenSesi);
      const publikTanpaLogin =
        !pengguna && (ctx as unknown as { pemilik?: unknown }).pemilik === false;
      if (publikTanpaLogin) {
        const [batas, paket] = await Promise.all([
          batasScanGratis(db),
          daftarPaket(db),
        ]);
        return {
          batasScanGratis: batas,
          scanTerpakai: 0,
          paket,
          langganan: [],
          apiKeys: [],
        };
      }
      const rumah = pengguna ? pengguna.keluargaId : KELUARGA;
      const [batas, terpakai, paket, kredRows, langganan, nonaktif] =
        await Promise.all([
          batasScanGratis(db),
          scanTerpakai(db, rumah),
          daftarPaket(db),
          db.select().from(schema.kredensialOcr),
          daftarLangganan(db, rumah),
          penyediaOcrNonaktif(db),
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
      const diklaim = await db
        .update(schema.permintaanPembelian)
        .set({ status: "disetujui", diputuskanPada: new Date(), masaHari })
        .where(
          and(
            eq(schema.permintaanPembelian.id, req.id),
            eq(schema.permintaanPembelian.status, "menunggu"),
          ),
        )
        .returning({ id: schema.permintaanPembelian.id });
      if (diklaim.length === 0) {
        throw new Error("Permintaan ini sudah diputuskan sebelumnya.");
      }
      let hasil: { aktifSampai: string };
      try {
        hasil = await aktifkanPaket(db, {
          paketNama: req.paketNama,
          jenis: req.paketJenis,
          masaHari,
          acaraId: req.acaraId,
          permintaanId: req.id,
          keluargaId: req.keluargaId,
        });
      } catch (e) {
        await db
          .update(schema.permintaanPembelian)
          .set({ status: "menunggu", diputuskanPada: null, masaHari: req.masaHari })
          .where(eq(schema.permintaanPembelian.id, req.id));
        throw e;
      }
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
} satisfies ActionsModule;
