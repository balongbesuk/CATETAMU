import { defineAction, z, type ActionsModule } from "@hatch/space-sdk";
import { and, desc, eq, inArray, lt } from "drizzle-orm";
import * as schema from "./schema";
import {
  MASA_TOKEN_UNDANGAN_ACARA_MS,
  adalahHashToken,
  aksesAcara,
  cariSesi,
  daftarKeanggotaan,
  daftarLangganan,
  hashKataSandiBaru,
  hashTokenSesi,
  hashTokenUndanganAcara,
  keanggotaanRingkas,
  namaKeluarga,
  penggunaDariSesi,
  pengumumanItem,
  profilAkun,
  resolveKonteks,
  sesiOpsional,
  tokenAcak,
  tokenUndanganAcaraTampil,
  turunkanTokenUndanganAcara,
  verifikasiKataSandi,
  wajibPemilik,
} from "./inti";

export const aksiAkun = {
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
      const publikTanpaLogin =
        !konteks.pengguna &&
        (ctx as unknown as { pemilik?: unknown }).pemilik === false;
      const kid = konteks.keluargaAktifId;
      const sekarang = new Date();
      const rows = await db
        .select()
        .from(schema.pengumuman)
        .orderBy(desc(schema.pengumuman.createdAt), desc(schema.pengumuman.id));
      const [langganan, ditutup] = await Promise.all([
        publikTanpaLogin ? Promise.resolve([]) : daftarLangganan(db, kid),
        publikTanpaLogin
          ? Promise.resolve([])
          : db
              .select()
              .from(schema.pengumumanDitutup)
              .where(
                eq(schema.pengumumanDitutup.penggunaKunci, konteks.kunciPengguna),
              ),
      ]);
      const paketAktif = new Set(
        langganan.filter((l) => l.masihAktif).map((l) => l.paketNama),
      );
      const ditutupSet = new Set(ditutup.map((d) => d.pengumumanId));
      const tampil = rows.filter((p) => {
        if (p.mulaiPada.getTime() > sekarang.getTime()) return false;
        if (p.berhentiPada && p.berhentiPada.getTime() <= sekarang.getTime()) {
          return false;
        }
        if (ditutupSet.has(p.id)) return false;
        if (p.sasaran === "semua") return true;
        if (publikTanpaLogin) return false;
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
} satisfies ActionsModule;
