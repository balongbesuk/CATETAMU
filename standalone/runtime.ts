// Runtime mandiri CATETAMU: pengganti layanan Muse (ctx) untuk
// server versi mandiri.
//
// - blobs  -> berkas lokal di <data>/files (key yang sama seperti di
//   Muse; URL-nya menjadi /files/<key> yang dilayani server ini).
// - inference.complete -> OCR berbayar sesuai tingkatan PRD 5.8:
//   Datalab/Chandra (utama) -> Gemini AI Studio (cadangan) ->
//   Google Vision (terakhir, teks saja + uraian baris sederhana).
//   API key dibaca dari tabel kredensial_ocr — diatur pengguna dari
//   dalam aplikasi (Pengaturan -> API Key OCR), persis seperti
//   sekarang — dengan cadangan variabel lingkungan DATALAB_API_KEY /
//   GEMINI_API_KEY / GOOGLE_VISION_API_KEY untuk key milik server.
// - invalidateQueries -> tidak melakukan apa-apa: klien mandiri
//   membatalkan querynya sendiri setiap mutasi berhasil.

import {
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";

export type AmbilKunciOcr = () => Promise<Map<string, string>>;

interface BarisMentah {
  nama: string;
  alamat: string;
  nominal: number | null;
  yakin: boolean;
}

function jalurAman(dirFiles: string, key: string): string {
  const bagian = key
    .split("/")
    .filter((b) => b.length > 0 && b !== "." && b !== "..");
  if (bagian.length === 0) throw new Error("Kunci berkas tidak valid.");
  return join(dirFiles, ...bagian);
}

export function buatBlobs(dirFiles: string) {
  return {
    async put(
      key: string,
      data: string | ArrayBuffer | ArrayBufferView | Blob,
      options?: { contentType?: string },
    ): Promise<void> {
      const jalur = jalurAman(dirFiles, key);
      mkdirSync(dirname(jalur), { recursive: true });
      let bytes: Uint8Array;
      if (typeof data === "string") {
        bytes = new TextEncoder().encode(data);
      } else if (data instanceof Blob) {
        bytes = new Uint8Array(await data.arrayBuffer());
      } else if (data instanceof ArrayBuffer) {
        bytes = new Uint8Array(data);
      } else {
        bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      }
      writeFileSync(jalur, bytes);
      writeFileSync(
        `${jalur}.meta.json`,
        JSON.stringify({
          contentType: options?.contentType ?? "application/octet-stream",
          size: bytes.length,
          updatedAtMs: Date.now(),
        }),
      );
    },
    async getUrl(key: string): Promise<string> {
      const bagian = key.split("/").filter((b) => b.length > 0);
      return `/files/${bagian.map(encodeURIComponent).join("/")}`;
    },
    async delete(key: string): Promise<void> {
      const jalur = jalurAman(dirFiles, key);
      rmSync(jalur, { force: true });
      rmSync(`${jalur}.meta.json`, { force: true });
    },
    async head(key: string) {
      try {
        const jalur = jalurAman(dirFiles, key);
        const meta = JSON.parse(readFileSync(`${jalur}.meta.json`, "utf8")) as {
          contentType: string;
          size: number;
        };
        return { key, contentType: meta.contentType, size: meta.size };
      } catch {
        return null;
      }
    },
    async list(prefix = "") {
      const hasil: { key: string; contentType: string; size: number }[] = [];
      const telusur = (dir: string, awalan: string) => {
        let entri: string[] = [];
        try {
          entri = readdirSync(dir);
        } catch {
          return;
        }
        for (const nama of entri) {
          if (nama.endsWith(".meta.json")) continue;
          const penuh = join(dir, nama);
          const kunci = awalan ? `${awalan}/${nama}` : nama;
          if (statSync(penuh).isDirectory()) {
            telusur(penuh, kunci);
          } else if (!prefix || kunci.startsWith(prefix)) {
            let meta = { contentType: "application/octet-stream", size: 0 };
            try {
              meta = JSON.parse(readFileSync(`${penuh}.meta.json`, "utf8"));
            } catch {
              meta = { contentType: "application/octet-stream", size: statSync(penuh).size };
            }
            hasil.push({ key: kunci, contentType: meta.contentType, size: meta.size });
          }
        }
      };
      telusur(dirFiles, "");
      return hasil;
    },
  };
}

// ---------- OCR ----------

const SKEMA_JSON_BARIS = {
  type: "object",
  properties: {
    rows: {
      type: "array",
      items: {
        type: "object",
        properties: {
          nama: { type: "string" },
          alamat: { type: "string" },
          nominal: { type: ["integer", "null"] },
          yakin: { type: "boolean" },
        },
        required: ["nama", "alamat", "nominal", "yakin"],
      },
    },
  },
  required: ["rows"],
};

function angkaDariTeks(nilai: unknown): number | null {
  if (typeof nilai === "number" && Number.isFinite(nilai)) {
    return Math.max(0, Math.round(nilai));
  }
  if (typeof nilai === "string") {
    const digit = nilai.replace(/[^\d]/g, "");
    if (digit.length > 0) {
      const n = Number.parseInt(digit, 10);
      return Number.isFinite(n) ? n : null;
    }
  }
  return null;
}

function normalisasiBaris(mentah: unknown): BarisMentah[] {
  if (!Array.isArray(mentah)) return [];
  const hasil: BarisMentah[] = [];
  for (const b of mentah) {
    if (b === null || typeof b !== "object") continue;
    const r = b as Record<string, unknown>;
    const nama = typeof r.nama === "string" ? r.nama.trim() : "";
    const alamat = typeof r.alamat === "string" ? r.alamat.trim() : "";
    if (nama === "" && alamat === "") continue;
    hasil.push({
      nama,
      alamat,
      nominal: angkaDariTeks(r.nominal),
      yakin: typeof r.yakin === "boolean" ? r.yakin : false,
    });
  }
  return hasil;
}

/** Cari daftar baris di berbagai bentuk balasan penyedia OCR. */
function cariBaris(dalam: unknown, kedalaman = 0): BarisMentah[] | null {
  if (kedalaman > 6 || dalam === null || dalam === undefined) return null;
  if (typeof dalam === "string") {
    try {
      return cariBaris(JSON.parse(dalam), kedalaman + 1);
    } catch {
      return null;
    }
  }
  if (Array.isArray(dalam)) {
    const baris = normalisasiBaris(dalam);
    return baris.length > 0 || dalam.length === 0 ? baris : null;
  }
  if (typeof dalam === "object") {
    const obj = dalam as Record<string, unknown>;
    if (Array.isArray(obj.rows)) return normalisasiBaris(obj.rows);
    for (const kunci of ["json", "output", "result", "data", "content"]) {
      const sub = cariBaris(obj[kunci], kedalaman + 1);
      if (sub !== null) return sub;
    }
    if (Array.isArray(obj.pages)) {
      for (const hal of obj.pages) {
        const sub = cariBaris(hal, kedalaman + 1);
        if (sub !== null) return sub;
      }
    }
  }
  return null;
}

async function fetchDenganTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const kontrol = new AbortController();
  const timer = setTimeout(() => kontrol.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: kontrol.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** Jalur utama PRD: Datalab / Chandra lewat API Marker Datalab. */
async function ocrDatalab(
  kunci: string,
  gambar: { dataBase64: string; mimeType: string },
  timeoutMs: number,
): Promise<BarisMentah[]> {
  const dasar =
    process.env.DATALAB_API_URL ?? "https://www.datalab.to/api/v1/marker";
  const bytes = Buffer.from(gambar.dataBase64, "base64");
  const form = new FormData();
  form.append(
    "file",
    new Blob([bytes], { type: gambar.mimeType }),
    gambar.mimeType === "image/png" ? "buku-tamu.png" : "buku-tamu.jpg",
  );
  form.append("output_format", "json");
  form.append("page_schema", JSON.stringify(SKEMA_JSON_BARIS));
  form.append("paginate_output", "false");
  let respons = await fetchDenganTimeout(
    dasar,
    {
      method: "POST",
      headers: { "X-Api-Key": kunci },
      body: form,
    },
    timeoutMs,
  );
  let json: unknown = await respons.json().catch(() => null);
  if (!respons.ok) {
    throw new Error(
      `Datalab menolak permintaan (HTTP ${respons.status}). Periksa API key Datalab di Pengaturan.`,
    );
  }
  // Datalab dapat memproses secara asinkron: bila ada URL pemeriksaan,
  // tunggu sampai statusnya selesai.
  const batas = Date.now() + timeoutMs;
  while (
    json !== null &&
    typeof json === "object" &&
    typeof (json as Record<string, unknown>).request_check_url === "string" &&
    (json as Record<string, unknown>).status !== "complete" &&
    Date.now() < batas
  ) {
    await new Promise((r) => setTimeout(r, 2000));
    respons = await fetchDenganTimeout(
      String((json as Record<string, unknown>).request_check_url),
      { headers: { "X-Api-Key": kunci } },
      timeoutMs,
    );
    json = await respons.json().catch(() => null);
  }
  if (
    json !== null &&
    typeof json === "object" &&
    (json as Record<string, unknown>).success === false
  ) {
    throw new Error(
      "Datalab gagal membaca foto ini. Coba foto ulang dengan cahaya cukup.",
    );
  }
  const baris = cariBaris(json);
  if (baris === null) {
    throw new Error("Hasil Datalab tidak berisi baris tamu yang terbaca.");
  }
  return baris;
}

/** Cadangan PRD: Gemini AI Studio (model vision Gemini). */
async function ocrGemini(
  kunci: string,
  prompt: string,
  gambar: { dataBase64: string; mimeType: string },
  timeoutMs: number,
): Promise<BarisMentah[]> {
  const model = process.env.CATETAMU_MODEL_GEMINI ?? "gemini-2.0-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const respons = await fetchDenganTimeout(
    url,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-goog-api-key": kunci,
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text:
                  prompt +
                  '\n\nBalas HANYA dengan JSON: {"rows":[{"nama":"...","alamat":"...","nominal":100000,"yakin":true}]} — nominal angka murni atau null bila tidak terbaca.',
              },
              {
                inline_data: {
                  mime_type: gambar.mimeType,
                  data: gambar.dataBase64,
                },
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0,
        },
      }),
    },
    timeoutMs,
  );
  const json = (await respons.json().catch(() => null)) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  } | null;
  if (!respons.ok || !json) {
    throw new Error(
      `Gemini menolak permintaan (HTTP ${respons.status}). Periksa API key Gemini di Pengaturan.`,
    );
  }
  const teks = json.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? "")
    .join("");
  const baris = cariBaris(teks ?? "");
  if (baris === null) {
    throw new Error("Hasil Gemini tidak berisi baris tamu yang terbaca.");
  }
  return baris;
}

/**
 * Jalur terakhir PRD: Google Vision membaca teks, lalu baris diuraikan
 * sederhana (baris teks yang diakhiri nominal). Semua baris ditandai
 * yakin=false agar wajib diperiksa pengguna di layar pratinjau.
 */
async function ocrGoogleVision(
  kunci: string,
  gambar: { dataBase64: string; mimeType: string },
  timeoutMs: number,
): Promise<BarisMentah[]> {
  const respons = await fetchDenganTimeout(
    "https://vision.googleapis.com/v1/images:annotate",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-goog-api-key": kunci,
      },
      body: JSON.stringify({
        requests: [
          {
            image: { content: gambar.dataBase64 },
            features: [{ type: "DOCUMENT_TEXT_DETECTION" }],
          },
        ],
      }),
    },
    timeoutMs,
  );
  const json = (await respons.json().catch(() => null)) as {
    responses?: { fullTextAnnotation?: { text?: string } }[];
  } | null;
  if (!respons.ok || !json) {
    throw new Error(
      `Google Vision menolak permintaan (HTTP ${respons.status}). Periksa API key Google Vision di Pengaturan.`,
    );
  }
  const teks = json.responses?.[0]?.fullTextAnnotation?.text ?? "";
  const lewati = /^(no\.?|nama|alamat|nominal|jumlah|tanda tangan)$/i;
  const baris: BarisMentah[] = [];
  for (const mentah of teks.split(/\r?\n/)) {
    const barisTeks = mentah.trim();
    if (barisTeks.length < 3 || lewati.test(barisTeks)) continue;
    const cocok = barisTeks.match(
      /^(.*?)\s+(?:rp\.?\s*)?(\d{1,3}(?:[.\s]\d{3})+|\d{4,})(?:\s*,-)?$/,
    );
    if (!cocok) continue;
    const nama = (cocok[1] ?? "").replace(/[|•·]+$/g, "").trim();
    if (nama.length < 2) continue;
    baris.push({
      nama,
      alamat: "",
      nominal: angkaDariTeks(cocok[2]),
      yakin: false,
    });
  }
  return baris;
}

export function buatInference(ambilKunciOcr: AmbilKunciOcr) {
  return {
    async complete(
      prompt: string,
      options: {
        schema: { parse: (nilai: unknown) => unknown };
        images?: { dataBase64: string; mimeType: string }[];
        timeout_secs?: number;
      },
    ): Promise<unknown> {
      const gambar = options.images?.[0];
      if (!gambar) {
        throw new Error("Permintaan baca foto tidak membawa gambar.");
      }
      const timeoutMs = (options.timeout_secs ?? 120) * 1000;
      const kunciDb = await ambilKunciOcr().catch(() => new Map<string, string>());
      const kunciDari = (penyedia: string, env: string | undefined) =>
        kunciDb.get(penyedia) ?? (env && env.trim() ? env.trim() : undefined);
      const datalab = kunciDari("datalab", process.env.DATALAB_API_KEY);
      const gemini = kunciDari("gemini", process.env.GEMINI_API_KEY);
      const vision = kunciDari("google_vision", process.env.GOOGLE_VISION_API_KEY);
      if (!datalab && !gemini && !vision) {
        console.error(
          "[catetamu] OCR tidak dapat berjalan: belum ada API key OCR (Datalab/Gemini/Google Vision) di database maupun variabel lingkungan.",
        );
        throw new Error(
          "Belum ada API key OCR yang diatur. Buka Pengaturan → API Key OCR dan simpan key Datalab/Chandra (utama) atau Gemini (cadangan) — pada paket gratis key diatur sendiri oleh pengguna, pada paket berbayar diaturkan pemilik server (PRD 5.8).",
        );
      }
      const galat: string[] = [];
      if (datalab) {
        try {
          const baris = await ocrDatalab(datalab, gambar, timeoutMs);
          return options.schema.parse({ rows: baris });
        } catch (e) {
          galat.push(e instanceof Error ? e.message : String(e));
          console.error("[catetamu] OCR Datalab gagal:", galat[galat.length - 1]);
        }
      }
      if (gemini) {
        try {
          const baris = await ocrGemini(gemini, prompt, gambar, timeoutMs);
          return options.schema.parse({ rows: baris });
        } catch (e) {
          galat.push(e instanceof Error ? e.message : String(e));
          console.error("[catetamu] OCR Gemini gagal:", galat[galat.length - 1]);
        }
      }
      if (vision) {
        try {
          const baris = await ocrGoogleVision(vision, gambar, timeoutMs);
          return options.schema.parse({ rows: baris });
        } catch (e) {
          galat.push(e instanceof Error ? e.message : String(e));
          console.error("[catetamu] OCR Google Vision gagal:", galat[galat.length - 1]);
        }
      }
      throw new Error(
        `Semua jalur OCR gagal: ${galat.join(" | ") || "tidak ada jalur yang tersedia."}`,
      );
    },
  };
}

/** Bangun objek ctx lengkap untuk satu panggilan aksi. */
export function buatCtx(deps: {
  db: unknown;
  dirFiles: string;
  ambilKunciOcr: AmbilKunciOcr;
}) {
  const tidakTersedia = (nama: string) => () => {
    throw new Error(
      `Fasilitas ${nama} tidak tersedia pada CATETAMU versi mandiri dan tidak dipakai fitur CATETAMU.`,
    );
  };
  return {
    db: () => deps.db,
    blobs: buatBlobs(deps.dirFiles),
    inference: buatInference(deps.ambilKunciOcr),
    invalidateQueries: () => {},
    emit: () => {},
    agent: { spawnTask: tidakTersedia("agen latar") },
    tool: {},
    executePrivileged: tidakTersedia("fungsi istimewa"),
  };
}
