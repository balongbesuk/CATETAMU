import { defineAction, z, type ActionsModule } from "@hatch/space-sdk";
import { asc, desc, eq, inArray } from "drizzle-orm";
import * as schema from "./schema";
import {
  KELUARGA,
  LABEL_PENYEDIA,
  batasScanGratis,
  bukaKunciTersimpan,
  catatLogPemilik,
  daftarPaket,
  kategoriTiket,
  langgananRingkas,
  lengkapiTiket,
  namaKeluarga,
  resolveKonteks,
  samarkanKunci,
  scanTerpakai,
  semuaAcara,
  semuaCatatan,
  sesiOpsional,
  statusTiket,
  tiketRingkas,
  wajibPemilik,
  type Paket,
} from "./inti";

export const aksiPemilik = {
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
      "Pemilik aplikasi menonaktifkan sementara atau mengaktifkan kembali akun satu keluarga (PRD 5.16.2). Penonaktifan wajib beralasan, tercatat, dan tidak menghapus data keluarga tersebut; akun yang dinonaktifkan tidak dapat masuk selama penonaktifan.",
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
        const akun = await db
          .select({ id: schema.pengguna.id })
          .from(schema.pengguna)
          .where(eq(schema.pengguna.keluargaId, kel.id));
        await db
          .delete(schema.sesiPengguna)
          .where(inArray(schema.sesiPengguna.penggunaId, akun.map((p) => p.id)));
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
} satisfies ActionsModule;
