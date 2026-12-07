// Shim klien untuk @hatch/space-sdk/client pada CATETAMU versi mandiri.
//
// Meniru protokol kabel yang sama seperti klien SDK Muse:
//   POST /actions  {"action": "...", "args": {...}, "actionCallId": "..."}
//   berhasil -> {"data": ...}; gagal -> HTTP non-200 {"error": "..."}
// Endpoint memakai jalur absolut: jalur relatif ("./actions") akan
// salah arah bila aplikasi dibuka lewat rute dalam seperti /u/<KODE>.
// sehingga seluruh kode klien CATETAMU (client/src/*) berjalan tanpa
// diubah sama sekali di atas server mandiri.

import { MutationCache, QueryClient } from "@tanstack/react-query";

/** Galat aksi dengan pesan yang siap dibaca pengguna (sama seperti SDK). */
export class SpaceActionError extends Error {
  status: number;
  issues: { path: string[]; message: string }[];
  constructor(
    message: string,
    status: number,
    issues: { path: string[]; message: string }[] = [],
  ) {
    super(message);
    this.name = "SpaceActionError";
    this.status = status;
    this.issues = issues;
  }
}

type PemformatPesanGagal = (error: unknown, pesanBawaan: string) => string;
let pemformat: PemformatPesanGagal | null = null;

/** Dipakai aplikasi untuk menyesuaikan kata-kata pemberitahuan gagal. */
export function setFailureNoticeText(fn: PemformatPesanGagal) {
  pemformat = fn;
}

let elemenNotis: HTMLDivElement | null = null;
let timerNotis: ReturnType<typeof setTimeout> | null = null;

function tampilkanNotisGagal(error: unknown) {
  if (typeof document === "undefined") return;
  const pesanBawaan =
    error instanceof Error ? error.message : "Terjadi kesalahan. Coba lagi.";
  const pesan = pemformat ? pemformat(error, pesanBawaan) : pesanBawaan;
  if (!elemenNotis) {
    elemenNotis = document.createElement("div");
    elemenNotis.setAttribute("role", "alert");
    elemenNotis.style.cssText =
      "position:fixed;left:50%;bottom:calc(1rem + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:9999;max-width:min(92vw,34rem);background:#7f1d1d;color:#fff;padding:.75rem 1rem;border-radius:.75rem;font:500 14px/1.45 system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.35);white-space:pre-line;";
    document.body.appendChild(elemenNotis);
  }
  elemenNotis.textContent = pesan;
  elemenNotis.style.display = "block";
  if (timerNotis) clearTimeout(timerNotis);
  timerNotis = setTimeout(() => {
    if (elemenNotis) elemenNotis.style.display = "none";
  }, 7000);
}

const STATUS_PERMANEN = new Set([400, 401, 403, 404, 409, 413, 415, 422]);

/**
 * QueryClient bersama aplikasi. Sama seperti SDK Muse: mutasi yang
 * berhasil membatalkan (invalidate) seluruh query agar data di layar
 * selalu segar, dan mutasi yang gagal tanpa penangan galat sendiri
 * menampilkan pemberitahuan singkat di bawah layar.
 */
export const spaceQueryClient = new QueryClient({
  mutationCache: new MutationCache({
    onSuccess: () => {
      void spaceQueryClient.invalidateQueries();
    },
    onError: (error, _vars, _ctx, mutation) => {
      if (
        mutation.options.onError === undefined &&
        mutation.options.onSettled === undefined
      ) {
        tampilkanNotisGagal(error);
      }
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: (failureCount, error) => {
        if (error instanceof SpaceActionError) {
          if (STATUS_PERMANEN.has(error.status)) return false;
          return failureCount < 3;
        }
        return failureCount < 3;
      },
      retryDelay: (attempt) => Math.min(30_000, 1_000 * 2 ** attempt),
    },
  },
});

interface BentukAksiKlien {
  request: unknown;
  response: unknown;
}

type InferSkema<S> = S extends { _output: infer O } ? O : never;
export type ApiRequest<
  A extends Record<string, BentukAksiKlien>,
  K extends keyof A,
> = InferSkema<A[K]["request"]>;
export type ApiResponse<
  A extends Record<string, BentukAksiKlien>,
  K extends keyof A,
> = InferSkema<A[K]["response"]>;

function isuDariBody(body: unknown): { path: string[]; message: string }[] {
  if (body === null || typeof body !== "object") return [];
  let mentah: unknown;
  if ("issues" in body) mentah = (body as { issues: unknown }).issues;
  const galat = "error" in body ? (body as { error: unknown }).error : undefined;
  if (
    mentah === undefined &&
    typeof galat === "string" &&
    galat.startsWith("invalid args: ")
  ) {
    try {
      mentah = JSON.parse(galat.slice("invalid args: ".length));
    } catch {
      return [];
    }
  }
  if (!Array.isArray(mentah)) return [];
  return mentah
    .filter((i) => i !== null && typeof i === "object")
    .map((i) => {
      const isu = i as { path?: unknown; message?: unknown };
      return {
        path: Array.isArray(isu.path) ? isu.path.map(String) : [],
        message:
          typeof isu.message === "string" && isu.message.trim()
            ? isu.message
            : "Nilai ini tidak valid.",
      };
    });
}

function pesanDariBody(body: unknown, status: number): string {
  const isu = isuDariBody(body);
  if (isu.length > 0) {
    return [...new Set(isu.map((i) => i.message))].join("\n");
  }
  if (body !== null && typeof body === "object" && "error" in body) {
    const galat = (body as { error: unknown }).error;
    if (typeof galat === "string" && galat.length > 0) return galat;
  }
  return status >= 500
    ? "Server sedang sibuk. Coba lagi sebentar lagi."
    : "Permintaan belum berhasil. Coba lagi.";
}

/** Membuat klien RPC bertipe dari definisi Actions server. */
export function createActionClient<A extends Record<string, BentukAksiKlien>>(
  options: { endpoint?: string; fetch?: typeof fetch } = {},
) {
  const endpoint = options.endpoint ?? "/actions";
  const fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
  type Klien = {
    [K in keyof A]: (args: ApiRequest<A, K>) => Promise<ApiResponse<A, K>>;
  };
  return new Proxy(
    {},
    {
      get(_target, nama) {
        if (typeof nama !== "string") return undefined;
        if (nama === "then" || nama === "catch" || nama === "finally") {
          return undefined;
        }
        return async (args: Record<string, unknown> = {}) => {
          let respons: Response;
          try {
            respons = await fetchImpl(endpoint, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                action: nama,
                args: args ?? {},
                actionCallId: `mandiri-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
              }),
            });
          } catch {
            throw new SpaceActionError(
              "Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.",
              0,
            );
          }
          const body: unknown = await respons.json().catch(() => null);
          if (!respons.ok) {
            throw new SpaceActionError(
              pesanDariBody(body, respons.status),
              respons.status,
              isuDariBody(body),
            );
          }
          if (
            body !== null &&
            typeof body === "object" &&
            "error" in body &&
            (body as { error: unknown }).error
          ) {
            throw new SpaceActionError(
              String((body as { error: unknown }).error),
              respons.status,
            );
          }
          return (body as { data: unknown }).data;
        };
      },
    },
  ) as Klien;
}

/** Mengubah berkas pilihan pengguna menjadi base64 + mime (untuk scan). */
export async function fileToBase64(
  file: File,
): Promise<{ dataBase64: string; mimeType: string }> {
  const buf = new Uint8Array(await file.arrayBuffer());
  return { dataBase64: bytesToBase64(buf), mimeType: file.type };
}

export function bytesToBase64(bytes: Uint8Array): string {
  let biner = "";
  const perBlok = 0x8000;
  for (let i = 0; i < bytes.length; i += perBlok) {
    biner += String.fromCharCode(...bytes.subarray(i, i + perBlok));
  }
  return btoa(biner);
}
