// Typed RPC client. Types come straight from `server/src/actions.ts` — no
// codegen. `createActionClient` returns a proxy that POSTs `{action, args}`
// to `./actions` and returns the typed response.
//
// `import type { Actions }` is type-only by design: the client bundle never
// pulls in any server runtime (bun:sqlite, file APIs, etc.). With
// `verbatimModuleSyntax: true`, dropping `type` is a compile error.

import type { Actions } from "../../server/src/actions";
import { createActionClient } from "@hatch/space-sdk/client";

const base = createActionClient<typeof Actions>();

// ---------- Sesi login & keluarga aktif (Tahap 3) ----------
//
// Token sesi dan keluarga aktif yang dipilih akun disimpan di
// localStorage perangkat ini, lalu disisipkan otomatis ke setiap
// panggilan aksi sebagai `tokenSesi` / `keluargaAktifId`. Aksi yang
// tidak mendeklarasikan kedua bidang itu mengabaikannya (skema server
// membuang bidang tak dikenal), dan tanpa token server berlaku mode
// pemilik perangkat seperti Tahap 1–2.

const KUNCI_TOKEN = "catetamu_token_sesi";
const KUNCI_KELUARGA_AKTIF = "catetamu_keluarga_aktif";
const KUNCI_SUDAH_MASUK = "catetamu_sudah_masuk";

// Penanda perangkat ini sudah melewati halaman depan / halaman masuk
// (login akun atau masuk sebagai pemilik perangkat). Selama penanda
// ada, aplikasi langsung membuka dashboard seperti sebelumnya; halaman
// depan tetap dapat dibuka lagi dari menu samping / menu Akun.
export function ambilSudahMasuk(): boolean {
  try {
    return window.localStorage.getItem(KUNCI_SUDAH_MASUK) === "1";
  } catch {
    return false;
  }
}

export function simpanSudahMasuk() {
  try {
    window.localStorage.setItem(KUNCI_SUDAH_MASUK, "1");
  } catch {
    // Abaikan: halaman depan akan tampil lagi pada kunjungan berikut.
  }
}

export function ambilTokenSesi(): string | null {
  try {
    return window.localStorage.getItem(KUNCI_TOKEN);
  } catch {
    return null;
  }
}

export function simpanTokenSesi(token: string | null) {
  try {
    if (token) window.localStorage.setItem(KUNCI_TOKEN, token);
    else window.localStorage.removeItem(KUNCI_TOKEN);
  } catch {
    // Penyimpanan tidak tersedia; sesi hanya berlaku selama halaman dibuka.
  }
}

export function ambilKeluargaAktif(): number | null {
  try {
    const mentah = window.localStorage.getItem(KUNCI_KELUARGA_AKTIF);
    const n = mentah ? Number.parseInt(mentah, 10) : NaN;
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

export function simpanKeluargaAktif(keluargaId: number | null) {
  try {
    if (keluargaId) {
      window.localStorage.setItem(KUNCI_KELUARGA_AKTIF, String(keluargaId));
    } else {
      window.localStorage.removeItem(KUNCI_KELUARGA_AKTIF);
    }
  } catch {
    // Abaikan: pilihan keluarga hanya berlaku selama halaman dibuka.
  }
}

// ---------- Mode pemilik (server mandiri) ----------
//
// Cookie pemilik bersifat HttpOnly sehingga JavaScript tidak bisa
// membacanya langsung. Endpoint GET /mode-pemilik di server mandiri
// menjawab ya/tidak saja — dipakai untuk memutuskan apakah menu
// pemilik atau menu keluarga yang ditampilkan. Di luar server mandiri
// (mis. prototipe Muse) endpoint ini tidak ada dan hasilnya false,
// sehingga yang tampil menu keluarga seperti biasa.
let cacheModePemilik: boolean | null = null;

export async function cekModePemilik(): Promise<boolean> {
  if (cacheModePemilik !== null) return cacheModePemilik;
  try {
    const r = await fetch("/mode-pemilik", { credentials: "same-origin" });
    if (!r.ok) {
      cacheModePemilik = false;
      return false;
    }
    const body = (await r.json()) as { pemilik?: unknown };
    cacheModePemilik = body.pemilik === true;
    return cacheModePemilik;
  } catch {
    cacheModePemilik = false;
    return false;
  }
}

type AksiFn = (args: Record<string, unknown>) => Promise<unknown>;

export const api = new Proxy(base, {
  get(target, prop, receiver) {
    const asli = Reflect.get(target, prop, receiver) as unknown;
    if (typeof asli !== "function") return asli;
    return (args: Record<string, unknown> = {}) => {
      const token = ambilTokenSesi();
      const keluargaAktif = ambilKeluargaAktif();
      const gabung: Record<string, unknown> = { ...args };
      if (token && gabung.tokenSesi === undefined) {
        gabung.tokenSesi = token;
      }
      if (keluargaAktif && gabung.keluargaAktifId === undefined) {
        gabung.keluargaAktifId = keluargaAktif;
      }
      return (asli as AksiFn).call(target, gabung);
    };
  },
}) as typeof base;

// Re-exported for convenience so client code can do
//
//     import { api, type ApiResponse } from "./api";
//     type Article = ApiResponse<typeof api, "listArticles">["articles"][number];
//
// They are also available directly from "@hatch/space-sdk/client".
export type { ApiRequest, ApiResponse } from "@hatch/space-sdk/client";
