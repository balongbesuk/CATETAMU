// Migrasi database SQLite lokal untuk CATETAMU versi mandiri.
//
// Menjalankan berkas SQL di folder drizzle/ pada akar repositori
// (0001_initial sampai 0010_tamu_undangan_dari_tautan_umum) secara berurutan
// ke berkas SQLite lokal. Migrasi yang sudah diterapkan dicatat di
// tabel __catetamu_migrasi agar aman dijalankan berulang kali setiap
// server dinyalakan — data yang sudah ada tidak pernah ditimpa.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createClient, type Client } from "@libsql/client";

export async function jalankanMigrasi(
  client: Client,
  dirDrizzle: string,
): Promise<string[]> {
  if (!existsSync(dirDrizzle)) {
    throw new Error(`Folder migrasi tidak ditemukan: ${dirDrizzle}`);
  }
  await client.execute(
    "CREATE TABLE IF NOT EXISTS __catetamu_migrasi (nama TEXT PRIMARY KEY, diterapkan_pada INTEGER NOT NULL)",
  );
  const sudah = await client.execute("SELECT nama FROM __catetamu_migrasi");
  const namaSudah = new Set(sudah.rows.map((r) => String(r.nama)));
  const berkas = readdirSync(dirDrizzle)
    .filter((n) => /^\d{4}_.+\.sql$/.test(n))
    .sort();
  const diterapkan: string[] = [];
  for (const nama of berkas) {
    if (namaSudah.has(nama)) continue;
    const sql = readFileSync(join(dirDrizzle, nama), "utf8");
    const pernyataan = sql
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    await client.batch(
      [
        ...pernyataan,
        {
          sql: "INSERT INTO __catetamu_migrasi (nama, diterapkan_pada) VALUES (?, ?)",
          args: [nama, Date.now()],
        },
      ],
      "write",
    );
    diterapkan.push(nama);
  }
  return diterapkan;
}

// Mode CLI: `bun migrate.ts [lokasi-db] [folder-drizzle]`
if (process.argv[1]?.endsWith("migrate.ts")) {
  const lokasiDb = process.argv[2] ?? join(process.cwd(), "data", "catetamu.db");
  const dirDrizzle =
    process.argv[3] ?? join(process.cwd(), "..", "drizzle");
  const client = createClient({ url: `file:${lokasiDb}` });
  const hasil = await jalankanMigrasi(client, dirDrizzle);
  console.log(
    hasil.length > 0
      ? `Migrasi diterapkan: ${hasil.join(", ")}`
      : "Database sudah mutakhir, tidak ada migrasi baru.",
  );
  client.close();
}
