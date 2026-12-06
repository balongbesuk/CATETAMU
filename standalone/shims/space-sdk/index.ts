// Shim server untuk @hatch/space-sdk pada CATETAMU versi mandiri.
//
// Kode server CATETAMU (server/src/actions.ts) hanya memakai tiga hal
// dari SDK pada saat runtime: `defineAction`, `z`, dan tipe-tipe
// (Ctx, SpaceDb, ActionsModule). Di lingkungan Muse, defineAction
// mendaftarkan aksi ke worker Muse; di versi mandiri, defineAction
// cukup mengembalikan definisinya apa adanya — server HTTP mandiri
// (standalone/server.ts) yang memvalidasi request/response dengan
// skema zod di dalamnya dan memanggil handler-nya, dengan semantik
// yang sama seperti worker Muse.

import { z } from "zod";
import type { LibSQLDatabase } from "drizzle-orm/libsql";

export { z };

/** Bentuk definisi aksi yang dikembalikan defineAction. */
export interface DefinisiAksi {
  description?: string;
  request: z.ZodType;
  response: z.ZodType;
  handler: (ctx: never, args: never) => Promise<unknown>;
}

export function defineAction(spec: {
  description?: string;
  request: z.ZodType;
  response: z.ZodType;
  handler: (ctx: never, args: never) => Promise<unknown>;
}): DefinisiAksi {
  return spec;
}

/** DB drizzle yang sama seperti di Muse: libsql di atas SQLite. */
export type SpaceDb<TSchema extends Record<string, unknown> = Record<string, never>> =
  Pick<
    LibSQLDatabase<TSchema>,
    "select" | "insert" | "update" | "delete" | "run" | "all" | "get" | "batch"
  >;

/** Konteks per panggilan aksi pada versi mandiri (diisi server.ts). */
export interface Ctx {
  db: <TSchema extends Record<string, unknown> = Record<string, never>>() => SpaceDb<TSchema>;
  blobs: {
    put(
      key: string,
      data: string | ArrayBuffer | ArrayBufferView | Blob,
      options?: { contentType?: string },
    ): Promise<void>;
    getUrl(key: string): Promise<string>;
    delete(key: string): Promise<void>;
    head(key: string): Promise<{ key: string; contentType: string; size: number } | null>;
    list(prefix?: string): Promise<{ key: string; contentType: string; size: number }[]>;
  };
  inference: {
    complete(
      prompt: string,
      options: {
        schema: z.ZodType;
        images?: { dataBase64: string; mimeType: string; filename?: string }[];
        timeout_secs?: number;
        system?: string;
      },
    ): Promise<never>;
  };
  invalidateQueries(): void;
  emit(data: unknown): void;
  agent: unknown;
  tool: unknown;
  executePrivileged: unknown;
}

export type ActionsModule = Record<string, DefinisiAksi>;
