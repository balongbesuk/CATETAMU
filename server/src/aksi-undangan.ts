import { defineAction, z, type ActionsModule } from "@hatch/space-sdk";
import { and, asc, eq } from "drizzle-orm";
import * as schema from "./schema";
import {
  AMBANG_SKOR_MIRIP,
  adalahGambarJpegAtauPng,
  ambilUndanganAcara,
  bangunRingkasanOrang,
  batasTamuUndanganGratis,
  daftarTamuUndanganLengkap,
  daftarTemplateUndangan,
  gayaTemplate,
  hashTokenUndangan,
  jenisAcara,
  kemiripan,
  konteksPemilikUndangan,
  normalisasi,
  premiumUndanganAktif,
  selesaikanTokenPublik,
  semuaOrang,
  sesiOpsional,
  simpanPengaturan,
  skorCocok,
  slugJudulAcara,
  statusRsvp,
  tamuUndanganRingkas,
  templateUndanganSchema,
  tokenAcak,
  tokenUndanganBaru,
  tokenUndanganTampil,
  wajibPemilik,
  type Paket,
  type TamuUndanganRow,
} from "./inti";

export const aksiUndangan = {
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
      const calon: { keluargaId: number; acaraId: number; undanganId: number; nama: string; alamat: string; orangId: number }[] = [];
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
        calon.push({
          keluargaId: ac.keluargaId,
          acaraId: ac.id,
          undanganId: undangan.id,
          nama: o.nama,
          alamat: o.alamat,
          orangId: o.id,
        });
        sudah.add(orangId);
        jumlah += 1;
      }
      if (calon.length > 0) {
        const baru = await db
          .insert(schema.tamuUndangan)
          .values(calon)
          .returning({ id: schema.tamuUndangan.id });
        await Promise.all(
          baru.map(async (row) => {
            const dibuat = await tokenUndanganBaru(db, "t", row.id, 1, awalan);
            await db
              .update(schema.tamuUndangan)
              .set({
                tokenHash: await hashTokenUndangan(dibuat.token),
                versiToken: dibuat.versi,
                awalanToken: awalan || null,
              })
              .where(eq(schema.tamuUndangan.id, row.id));
          }),
        );
        ditambahkan = baru.length;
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
