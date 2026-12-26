// Tes lima perbaikan keamanan 2026-12-27 (review Goldfish):
// asal reset dari konfigurasi server, kunci pemilik ditegakkan,
// kuota OCR append-only + reservasi atomik, token undangan panjang,
// sesi keluarga nonaktif dicabut. SQLite in-memory, migrasi asli.
//
// Jalankan: cd standalone && bun test keamanan.test.ts

import { describe, expect, test } from "bun:test";
import { copyFileSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { jalankanMigrasi } from "./migrate";
import * as schema from "../server/src/schema";
import {
  Actions,
  asalPublikServer,
  hashTokenUndangan,
  kunciPemilikSah,
  penggunaDariSesi,
  reservasiKuotaOcr,
  tokenUndanganTampil,
  turunkanTokenUndangan,
} from "../server/src/actions";

const DIR_DRIZZLE = join(import.meta.dir, "..", "drizzle");

async function dbBaru() {
  const client = createClient({ url: ":memory:" });
  await jalankanMigrasi(client, DIR_DRIZZLE);
  return drizzle(client, { schema });
}

describe("kunci pemilik", () => {
  test("placeholder contoh dan kunci pendek ditolak", () => {
    expect(kunciPemilikSah("")).toBe(false);
    expect(kunciPemilikSah("GANTI-DENGAN-KUNCI-RAHASIA-PEMILIK")).toBe(false);
    expect(
      kunciPemilikSah("ganti-dengan-kunci-acak-minimal-16-karakter"),
    ).toBe(false);
    expect(
      kunciPemilikSah("ganti-dengan-kunci-acak-minimal-32-karakter"),
    ).toBe(false);
    expect(kunciPemilikSah("x")).toBe(false);
    expect(kunciPemilikSah("a".repeat(31))).toBe(false);
    expect(kunciPemilikSah("a".repeat(32))).toBe(true);
  });
});

describe("asal tautan reset", () => {
  test("hanya dari CATETAMU_URL_PUBLIK, bukan kiriman klien", () => {
    const lama = process.env.CATETAMU_URL_PUBLIK;
    try {
      delete process.env.CATETAMU_URL_PUBLIK;
      expect(asalPublikServer()).toBeNull();
      process.env.CATETAMU_URL_PUBLIK = "https://catetamu.contoh.id";
      expect(asalPublikServer()).toBe("https://catetamu.contoh.id");
      process.env.CATETAMU_URL_PUBLIK = "https://catetamu.contoh.id/jalur";
      expect(asalPublikServer()).toBeNull();
      process.env.CATETAMU_URL_PUBLIK = "bukan-url";
      expect(asalPublikServer()).toBeNull();
    } finally {
      if (lama === undefined) delete process.env.CATETAMU_URL_PUBLIK;
      else process.env.CATETAMU_URL_PUBLIK = lama;
    }
  });
});

describe("token undangan digital", () => {
  test("akhiran acak baru 12 karakter, token lama tetap tampil", async () => {
    const db = await dbBaru();
    const baru = await turunkanTokenUndangan(
      db as never,
      "t",
      5,
      1,
      "KHITAN-VIRZA",
    );
    expect(baru.startsWith("KHITAN-VIRZA-")).toBe(true);
    expect(baru.split("-").at(-1)).toHaveLength(12);

    const tampilBaru = await tokenUndanganTampil(
      db as never,
      "t",
      5,
      1,
      await hashTokenUndangan(baru),
      "KHITAN-VIRZA",
    );
    expect(tampilBaru).toBe(baru);

    // Token lama beredar (akhiran 4 karakter) tidak mati.
    const lama = await turunkanTokenUndangan(
      db as never,
      "t",
      5,
      1,
      "KHITAN-VIRZA",
      4,
    );
    expect(lama.split("-").at(-1)).toHaveLength(4);
    const tampilLama = await tokenUndanganTampil(
      db as never,
      "t",
      5,
      1,
      await hashTokenUndangan(lama),
      "KHITAN-VIRZA",
    );
    expect(tampilLama).toBe(lama);
  });
});

describe("kuota OCR append-only", () => {
  test("reservasi atomik: paralel tidak sama-sama lolos batas", async () => {
    const db = await dbBaru();
    await db.insert(schema.pengaturan).values({
      kunci: "batas_scan_gratis",
      nilai: "2",
    });
    const hasil = await Promise.all(
      [1, 2, 3, 4].map(() =>
        reservasiKuotaOcr(db as never, {
          keluargaId: 1,
          acaraId: 1,
          jenis: "scan",
        }),
      ),
    );
    expect(hasil.filter((h) => h !== null)).toHaveLength(2);
    expect(hasil.filter((h) => h === null)).toHaveLength(2);
  });

  test("backfill migrasi 0012 menghitung scan lama", async () => {
    const dir = mkdtempSync(join(tmpdir(), "catetamu-migrasi-"));
    for (const nama of readdirSync(DIR_DRIZZLE)) {
      if (nama.endsWith(".sql") && !nama.startsWith("0012")) {
        copyFileSync(join(DIR_DRIZZLE, nama), join(dir, nama));
      }
    }
    const client = createClient({ url: ":memory:" });
    await jalankanMigrasi(client, dir);
    const db = drizzle(client, { schema });
    const [ac] = await db
      .insert(schema.acara)
      .values({
        keluargaId: 1,
        nama: "Acara Lama",
        jenis: "hajatan",
        tanggal: "2026-01-01",
      })
      .returning({ id: schema.acara.id });
    await db.insert(schema.hasilScan).values({
      keluargaId: 1,
      acaraId: ac!.id,
      status: "terkonfirmasi",
      jumlahBaris: 3,
    });
    copyFileSync(
      join(DIR_DRIZZLE, "0012_ledger_pemakaian_ocr.sql"),
      join(dir, "0012_ledger_pemakaian_ocr.sql"),
    );
    await jalankanMigrasi(client, dir);
    const ledger = await db.select().from(schema.pemakaianOcr);
    expect(ledger).toHaveLength(1);
    expect(ledger[0]?.status).toBe("selesai");
    expect(ledger[0]?.jenis).toBe("scan");
  });
});

describe("keluarga dinonaktifkan", () => {
  test("sesi dicabut saat itu juga dan tidak dikenali lagi", async () => {
    const db = await dbBaru();
    const [kel] = await db
      .insert(schema.keluarga)
      .values({ nama: "Keluarga Uji" })
      .returning({ id: schema.keluarga.id });
    const [pengguna] = await db
      .insert(schema.pengguna)
      .values({
        keluargaId: kel!.id,
        nama: "Penguji",
        email: "uji@contoh.id",
        kataSandiHash: "x:y",
      })
      .returning({ id: schema.pengguna.id });
    await db.insert(schema.sesiPengguna).values({
      token: "token-sesi-uji",
      penggunaId: pengguna!.id,
      berakhirPada: new Date(Date.now() + 86_400_000),
    });
    expect(await penggunaDariSesi(db as never, "token-sesi-uji")).not.toBeNull();

    const ctx = {
      db: () => db,
      blobs: {},
      invalidateQueries: () => {},
      pemilik: true,
    };
    await (
      Actions.setFamilyStatus as unknown as {
        handler: (c: unknown, a: unknown) => Promise<unknown>;
      }
    ).handler(ctx, {
      keluargaId: kel!.id,
      status: "dinonaktifkan",
      alasan: "uji",
    });

    const sesi = await db
      .select()
      .from(schema.sesiPengguna)
      .where(eq(schema.sesiPengguna.penggunaId, pengguna!.id));
    expect(sesi).toHaveLength(0);
    expect(await penggunaDariSesi(db as never, "token-sesi-uji")).toBeNull();

    // Bahkan bila baris sesi muncul lagi, status nonaktif menolaknya.
    await db.insert(schema.sesiPengguna).values({
      token: "token-sesi-uji-2",
      penggunaId: pengguna!.id,
      berakhirPada: new Date(Date.now() + 86_400_000),
    });
    expect(await penggunaDariSesi(db as never, "token-sesi-uji-2")).toBeNull();
  });
});
