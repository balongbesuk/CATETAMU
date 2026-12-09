import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { jalankanMigrasi } from "./migrate";
import { Actions } from "./.build-src/server/src/actions";
import * as schema from "./.build-src/server/src/schema";

async function buatKonteksTes(pemilik = false) {
  const client = createClient({ url: ":memory:" });
  await jalankanMigrasi(client, join(import.meta.dir, "..", "drizzle"));
  const db = drizzle(client, { schema });
  const blobs = new Map<string, Uint8Array>();
  const ctx = {
    db: () => db,
    pemilik,
    blobs: {
      async put(key: string, data: Uint8Array) {
        blobs.set(key, data);
      },
      async getUrl(key: string) {
        return `/files/${key}`;
      },
      async delete(key: string) {
        blobs.delete(key);
      },
    },
    inference: {
      async complete() {
        return { rows: [] };
      },
    },
    invalidateQueries: () => {},
    emit: () => {},
  };
  return { client, db, ctx, blobs };
}

describe("CATETAMU critical paths", () => {
  test("getSettings & getAnnouncements redact family-1 data for public anonymous callers", async () => {
    const { client, db, ctx } = await buatKonteksTes(false);
    try {
      await db.insert(schema.kredensialOcr).values({
        penyedia: "datalab",
        kunci: "rahasia-datalab-123456",
      });
      await db.insert(schema.pengumuman).values([
        {
          judul: "Umum",
          isi: "Untuk semua",
          sasaran: "semua",
          mulaiPada: new Date(Date.now() - 1000),
        },
        {
          judul: "Privat",
          isi: "Khusus keluarga 1",
          sasaran: "keluarga",
          sasaranKeluargaId: 1,
          mulaiPada: new Date(Date.now() - 1000),
        },
      ]);

      const settings = await Actions.getSettings.handler(ctx as never, {});
      expect(settings.scanTerpakai).toBe(0);
      expect(settings.langganan).toEqual([]);
      expect(settings.apiKeys).toEqual([]);

      const ann = await Actions.getAnnouncements.handler(ctx as never, {});
      expect(ann.pengumuman.map((p) => p.judul)).toEqual(["Umum"]);
    } finally {
      client.close();
    }
  });

  test("setFamilyStatus dinonaktifkan revokes active sessions immediately", async () => {
    const { client, db, ctx } = await buatKonteksTes(true);
    try {
      const reg = await Actions.registerAccount.handler(ctx as never, {
        nama: "Budi",
        email: "budi@example.com",
        kataSandi: "rahasia123",
        namaKeluarga: "Keluarga Budi",
      });
      expect(reg.token).toBeTruthy();
      expect(reg.profil?.keluargaId).toBeGreaterThan(1);

      await Actions.setFamilyStatus.handler(ctx as never, {
        keluargaId: reg.profil!.keluargaId,
        status: "dinonaktifkan",
        alasan: "Uji penonaktifan",
      });

      const sesi = await db.select().from(schema.sesiPengguna);
      expect(sesi.length).toBe(0);
    } finally {
      client.close();
    }
  });

  test("confirmScan rejects duplicate confirmation without duplicating guests", async () => {
    const { client, db, ctx } = await buatKonteksTes(true);
    try {
      const ev = await Actions.createEvent.handler(ctx as never, {
        nama: "Hajatan",
        jenis: "hajatan",
        tanggal: "2026-12-10",
      });
      const [scan] = await db
        .insert(schema.hasilScan)
        .values({
          keluargaId: 1,
          acaraId: ev.id,
          status: "draf",
          jumlahBaris: 1,
        })
        .returning({ id: schema.hasilScan.id });

      const args = {
        scanId: scan!.id,
        hapusFotoSetelahSimpan: false,
        lewatiIndeks: [],
        baris: [{ nama: "Siti", alamat: "Solo", nominal: 50000, orangId: null }],
      };
      const first = await Actions.confirmScan.handler(ctx as never, args);
      expect(first.tersimpan).toBe(1);

      await expect(
        Actions.confirmScan.handler(ctx as never, args),
      ).rejects.toThrow("sudah pernah dikonfirmasi");

      const catatan = await db.select().from(schema.catatanTamu);
      expect(catatan.length).toBe(1);
    } finally {
      client.close();
    }
  });

  test("approvePurchaseRequest cannot be approved twice", async () => {
    const { client, db, ctx } = await buatKonteksTes(true);
    try {
      await Actions.updatePlanSettings.handler(ctx as never, {
        batasScanGratis: 10,
        paket: [
          {
            nama: "Bulanan",
            jenis: "bulanan",
            harga: 50000,
            masaHari: 30,
            keterangan: "Bulanan",
          },
        ],
        rekening: { bank: "BCA", nomor: "123456", atasNama: "Pemilik" },
      });
      const req = await Actions.createPurchaseRequest.handler(ctx as never, {
        paketNama: "Bulanan",
        namaPembeli: "Andi",
        acaraId: null,
        bukti: null,
      });

      await Actions.approvePurchaseRequest.handler(ctx as never, {
        id: req.id,
        masaHari: 30,
      });
      await expect(
        Actions.approvePurchaseRequest.handler(ctx as never, {
          id: req.id,
          masaHari: 30,
        }),
      ).rejects.toThrow("sudah diputuskan");

      const subs = await db.select().from(schema.langgananAktif);
      expect(subs.length).toBe(1);
    } finally {
      client.close();
    }
  });

  test("deleteEvent removes digital invitations and invited guests", async () => {
    const { client, db, ctx } = await buatKonteksTes(true);
    try {
      const ev = await Actions.createEvent.handler(ctx as never, {
        nama: "Khitanan",
        jenis: "khitanan",
        tanggal: "2026-12-15",
      });
      const [tpl] = (await Actions.listInvitationTemplates.handler(ctx as never, {}))
        .template;
      await Actions.saveDigitalInvitation.handler(ctx as never, {
        acaraId: ev.id,
        templateId: tpl!.id,
        pengundang: "Pak Slamet",
        aktif: true,
      });
      await Actions.addInvitationGuest.handler(ctx as never, {
        acaraId: ev.id,
        nama: "Tamu 1",
        alamat: "Jogja",
      });

      await Actions.deleteEvent.handler(ctx as never, { id: ev.id });

      expect((await db.select().from(schema.undanganDigital)).length).toBe(0);
      expect((await db.select().from(schema.tamuUndangan)).length).toBe(0);
      expect((await db.select().from(schema.acara).where(eq(schema.acara.id, ev.id))).length).toBe(0);
    } finally {
      client.close();
    }
  });
});
