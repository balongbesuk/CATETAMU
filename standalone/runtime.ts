// Runtime mandiri CATETAMU: pengganti layanan Muse (ctx) untuk
// server versi mandiri.
//
// - blobs  -> berkas lokal di <data>/files (key yang sama seperti di
//   Muse; URL-nya menjadi /files/<key> yang dilayani server ini).
// - inference.complete -> OCR berbayar sesuai tingkatan PRD 5.8:
//   Datalab/Chandra (utama) -> Gemini AI Studio (cadangan) ->
//   Google Vision (terakhir, teks saja + uraian baris sederhana).
//   API key dibaca dari tabel kredensial_ocr — diatur oleh pemilik
//   aplikasi (panel pemilik), dengan cadangan variabel lingkungan
//   DATALAB_API_KEY / GEMINI_API_KEY / GOOGLE_VISION_API_KEY untuk
//   key milik server. Keluarga tidak lagi mengatur key sendiri dari
//   Pengaturan (form kunci OCR keluarga dihapus).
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

export type AmbilKunciOcr = () => Promise<{
  kunci: Map<string, string>;
  nonaktif: Set<string>;
  // Model Gemini pilihan pemilik; null/absen = otomatis.
  modelGemini?: string | null;
}>;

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
    // Membaca kembali berkas tersimpan (dipakai baca ulang draf scan:
    // server membaca foto miliknya sendiri, bukan kiriman klien).
    async get(
      key: string,
    ): Promise<{ bytes: Uint8Array; contentType: string } | null> {
      try {
        const jalur = jalurAman(dirFiles, key);
        const bytes = readFileSync(jalur);
        let contentType = "application/octet-stream";
        try {
          const meta = JSON.parse(
            readFileSync(`${jalur}.meta.json`, "utf8"),
          ) as { contentType?: string };
          if (meta.contentType) contentType = meta.contentType;
        } catch {
          // Tanpa meta, pemanggil memeriksa magic-byte isinya.
        }
        return { bytes: new Uint8Array(bytes), contentType };
      } catch {
        return null;
      }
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
    // Hasil ekstraksi Datalab ada di `extraction_schema_json` sebagai
    // string JSON — kunci ini WAJIB dicari pertama, karena `json`
    // hanya berisi pohon blok Marker (tanpa `rows`).
    for (const kunci of [
      "extraction_schema_json",
      "json",
      "output",
      "result",
      "data",
      "content",
    ]) {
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

/** Kumpulkan semua teks dari pohon blok Marker (`json.children`). */
function teksDariJson(dalam: unknown, kedalaman = 0): string {
  if (kedalaman > 8 || dalam === null || dalam === undefined) return "";
  if (typeof dalam === "string") return dalam;
  if (Array.isArray(dalam)) {
    return dalam.map((b) => teksDariJson(b, kedalaman + 1)).join("\n");
  }
  if (typeof dalam === "object") {
    const obj = dalam as Record<string, unknown>;
    const bagian: string[] = [];
    if (typeof obj.text === "string") bagian.push(obj.text);
    if (typeof obj.markdown === "string") bagian.push(obj.markdown);
    if (Array.isArray(obj.children)) {
      bagian.push(teksDariJson(obj.children, kedalaman + 1));
    }
    return bagian.join("\n");
  }
  return "";
}

/**
 * Pengaman bila `extraction_schema_json` absen: uraikan teks OCR
 * (markdown / pohon blok) menjadi baris Nama/Alamat/Nominal.
 * Mendukung baris tabel Markdown (`| No | Nama | Alamat | Nominal |`)
 * dan baris teks yang diakhiri nominal. Semua baris yakin=false agar
 * wajib diperiksa pengguna di layar pratinjau.
 */
function uraikanBarisDariTeks(teks: string): BarisMentah[] {
  const lewati = /^(no\.?|nama|alamat|nominal|jumlah|tanda tangan)$/i;
  const baris: BarisMentah[] = [];
  for (const mentah of teks.split(/\r?\n/)) {
    let barisTeks = mentah.trim();
    if (barisTeks.length < 3) continue;
    // Baris tabel Markdown: | 495 | Nama | Alamat | 50.000 |
    if (barisTeks.includes("|")) {
      const sel = barisTeks
        .split("|")
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      if (sel.length >= 3) {
        const nominal = angkaDariTeks(sel[sel.length - 1]);
        if (nominal === null) continue;
        // Sel pertama biasanya nomor urut; sel terakhir nominal.
        const isi = sel.slice(0, sel.length - 1);
        const tanpaNo = /^\d+$/.test(isi[0] ?? "") ? isi.slice(1) : isi;
        if (tanpaNo.length === 0) continue;
        const nama = (tanpaNo[0] ?? "").replace(/^[*-]\s*/, "").trim();
        const alamat = tanpaNo.slice(1).join(" ").trim();
        if (nama.length < 2 || lewati.test(nama)) continue;
        baris.push({ nama, alamat, nominal, yakin: false });
        continue;
      }
    }
    if (lewati.test(barisTeks)) continue;
    const cocok = barisTeks.match(
      /^(.*?)\s+(?:rp\.?\s*)?(\d{1,3}(?:[.\s]\d{3})+|\d{4,})(?:\s*,-)?$/,
    );
    if (!cocok) continue;
    const nama = (cocok[1] ?? "").replace(/[|•·]+$/g, "").trim();
    if (nama.length < 2) continue;
    baris.push({ nama, alamat: "", nominal: angkaDariTeks(cocok[2]), yakin: false });
  }
  return baris;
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

/**
 * Jalur utama PRD: Datalab / Chandra lewat endpoint Extract Datalab
 * (POST /api/v1/extract — endpoint Marker /api/v1/marker sudah
 * DEPRECATED dan `page_schema` di sana bisa diabaikan server).
 * Hasil ekstraksi ada di `extraction_schema_json` (string JSON).
 *
 * Polling: respons awal POST tidak membawa `status` sama sekali —
 * hanya `request_id` + `request_check_url` — dan respons polling
 * (GET request_check_url) hanya membawa `status`, TANPA mengulang
 * `request_check_url`. Karena itu URL pemeriksaan disimpan di variabel
 * dan polling berlanjut selama status bukan "complete"/"failed",
 * sampai batas waktu. Respons "processing" TIDAK PERNAH dianggap
 * hasil final (bug 2026-12-06: loop lama berhenti setelah satu
 * polling karena `request_check_url` tidak ada lagi di respons
 * polling, lalu 0 baris dianggap hasil akhir).
 */
async function ocrDatalab(
  kunci: string,
  gambar: { dataBase64: string; mimeType: string },
  timeoutMs: number,
): Promise<BarisMentah[]> {
  const dasar =
    process.env.DATALAB_API_URL ?? "https://www.datalab.to/api/v1/extract";
  const bytes = Buffer.from(gambar.dataBase64, "base64");
  const form = new FormData();
  form.append(
    "file",
    new Blob([bytes], { type: gambar.mimeType }),
    gambar.mimeType === "image/png" ? "buku-tamu.png" : "buku-tamu.jpg",
  );
  form.append("page_schema", JSON.stringify(SKEMA_JSON_BARIS));
  form.append("extraction_mode", "balanced");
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
      `Datalab menolak permintaan (HTTP ${respons.status}). Hubungi pemilik aplikasi agar kunci OCR diperiksa.`,
    );
  }
  /** Ambil URL pemeriksaan dari sebuah respons Datalab. */
  const urlPemeriksaan = (dalam: unknown): string | null => {
    if (dalam === null || typeof dalam !== "object") return null;
    const obj = dalam as Record<string, unknown>;
    if (
      typeof obj.request_check_url === "string" &&
      obj.request_check_url.length > 0
    ) {
      return obj.request_check_url;
    }
    // Cadangan: susun dari request_id bila URL tidak disertakan.
    if (typeof obj.request_id === "string" && obj.request_id.length > 0) {
      return `${dasar.replace(/\/$/, "")}/${obj.request_id}`;
    }
    return null;
  };
  /** Status Datalab: "processing" | "complete" | "failed" | null (belum ada). */
  const statusDatalab = (dalam: unknown): string | null => {
    if (dalam === null || typeof dalam !== "object") return null;
    const s = (dalam as Record<string, unknown>).status;
    return typeof s === "string" ? s : null;
  };
  /** Apakah respons sudah membawa hasil (terstruktur / markdown / json)? */
  const adaHasil = (dalam: unknown): boolean => {
    if (dalam === null || typeof dalam !== "object") return false;
    const obj = dalam as Record<string, unknown>;
    return (
      (obj.extraction_schema_json !== undefined &&
        obj.extraction_schema_json !== null) ||
      (typeof obj.markdown === "string" && obj.markdown.length > 0) ||
      obj.json !== undefined
    );
  };

  // Datalab memproses secara asinkron: poll request_check_url sampai
  // status "complete" atau "failed", maksimal timeoutMs sejak awal
  // (default 120 detik), jeda 2 detik. URL pemeriksaan disimpan di
  // variabel karena respons polling tidak mengulanginya.
  const batas = Date.now() + timeoutMs;
  let urlCek = urlPemeriksaan(json);
  let status = statusDatalab(json);
  let jumlahPoll = 0;
  while (
    urlCek !== null &&
    status !== "complete" &&
    status !== "failed" &&
    Date.now() < batas
  ) {
    const sisaMs = batas - Date.now();
    if (sisaMs <= 0) break;
    await new Promise((r) => setTimeout(r, Math.min(2000, sisaMs)));
    if (Date.now() >= batas) break;
    // Satu polling boleh gagal (gangguan jaringan / HTTP error /
    // respons bukan JSON): itu bukan hasil final, coba lagi sampai
    // batas waktu habis. Timeout tiap polling dibatasi agar tidak
    // memakan seluruh anggaran waktu.
    try {
      const cek = await fetchDenganTimeout(
        urlCek,
        { headers: { "X-Api-Key": kunci } },
        Math.min(30000, Math.max(5000, batas - Date.now())),
      );
      if (!cek.ok) continue;
      const isi = await cek.json().catch(() => null);
      if (isi === null || typeof isi !== "object") continue;
      json = isi;
      jumlahPoll += 1;
      const urlBaru = urlPemeriksaan(isi);
      if (urlBaru !== null) urlCek = urlBaru;
      status = statusDatalab(isi);
    } catch {
      // Gangguan saat polling — bukan hasil final, coba lagi.
      continue;
    }
  }
  // Pesan error dibedakan: failed vs timeout vs ekstraksi kosong.
  const sukses = (
    json !== null &&
    typeof json === "object" &&
    (json as Record<string, unknown>).success === false
  )
    ? false
    : true;
  const pesanGagal =
    json !== null &&
    typeof json === "object" &&
    typeof (json as Record<string, unknown>).error === "string"
      ? String((json as Record<string, unknown>).error)
      : "";
  if (!sukses || status === "failed") {
    throw new Error(
      `Datalab gagal memproses foto ini (status: failed${pesanGagal ? ` — ${pesanGagal.slice(0, 200)}` : ""}). Coba foto ulang dengan cahaya cukup.`,
    );
  }
  if (status === "processing" || (status !== "complete" && !adaHasil(json) && urlCek !== null)) {
    throw new Error(
      `Datalab belum selesai membaca foto ini dalam ${Math.round(timeoutMs / 1000)} detik (timeout saat menunggu hasil scan). Coba scan lagi — foto yang sama biasanya langsung selesai karena Datalab memakai ulang hasil sebelumnya.`,
    );
  }
  // Sebagian respons Datalab (mis. wilayah EU) hanya memberi
  // `result_url` bertanda tangan — unduh isinya dari sana, tapi
  // hanya bila status sudah "complete" dan unduhan membawa hasil.
  if (
    status === "complete" &&
    json !== null &&
    typeof json === "object" &&
    typeof (json as Record<string, unknown>).result_url === "string"
  ) {
    const hasil = await fetchDenganTimeout(
      String((json as Record<string, unknown>).result_url),
      {},
      Math.min(30000, timeoutMs),
    ).catch(() => null);
    const unduhan = await hasil?.json().catch(() => null);
    if (
      unduhan !== null &&
      typeof unduhan === "object" &&
      adaHasil(unduhan)
    ) {
      json = unduhan;
    }
  }
  // Log debug sementara: hanya bentuk respons, BUKAN isinya —
  // tidak pernah me-log kunci atau data tamu. Dipakai untuk membedakan
  // "field ekstraksi tidak ada" vs "ekstraksi kosong (0 baris)".
  if (json !== null && typeof json === "object") {
    const obj = json as Record<string, unknown>;
    const ekstraksi = obj.extraction_schema_json;
    console.log(
      "[catetamu] OCR Datalab debug:",
      JSON.stringify({
        status: typeof obj.status === "string" ? obj.status : null,
        kunciRespons: Object.keys(obj),
        adaExtractionSchemaJson: ekstraksi !== undefined && ekstraksi !== null,
        panjangExtractionSchemaJson:
          typeof ekstraksi === "string" ? ekstraksi.length : null,
        adaMarkdown: typeof obj.markdown === "string",
        jumlahPoll,
      }),
    );
  }
  const baris = cariBaris(json);
  if (baris !== null && baris.length > 0) return baris;
  // Pengaman: bila field ekstraksi absen, uraikan teks OCR-nya.
  const teks =
    json !== null && typeof json === "object"
      ? (typeof (json as Record<string, unknown>).markdown === "string"
          ? String((json as Record<string, unknown>).markdown)
          : "") ||
        teksDariJson((json as Record<string, unknown>).json)
      : "";
  const dariTeks = teks ? uraikanBarisDariTeks(teks) : [];
  if (dariTeks.length > 0) {
    console.log(
      "[catetamu] OCR Datalab: ekstraksi terstruktur kosong/absen, dipakai uraian teks:",
      dariTeks.length,
      "baris",
    );
    return dariTeks;
  }
  if (baris !== null) {
    throw new Error(
      "Hasil Datalab tidak berisi baris tamu yang terbaca (ekstraksi kosong, 0 baris).",
    );
  }
  throw new Error(
    "Hasil Datalab tidak berisi baris tamu yang terbaca (field ekstraksi tidak ditemukan di respons).",
  );
}

/** Cadangan PRD: Gemini AI Studio (model vision Gemini).
 *
 * Nama model Gemini terus diganti Google (mis. gemini-2.0-flash
 * dimatikan 2026-06-01 -> HTTP 404), jadi model TIDAK di-hardcode:
 * tiap scan minta daftar model dari ListModels, pilih yang mendukung
 * generateContent (utamakan flash ringan + terbaru), dan bila satu
 * nama 404 coba nama berikutnya; bila ListModels gagal, pakai daftar
 * cadangan pendek yang masih berlaku (diperiksa 2026-12-09). */
const MODEL_GEMINI_CADANGAN = [
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash-lite",
  "gemini-helium",
  "gemini-4-hydrogen",
];

function skorModelGemini(id: string): number {
  const kecil = id.toLowerCase();
  if (/tts|embedding|image|audio|live|computer-use|veo|lyria|robotics/.test(kecil))
    return -1;
  if (kecil.includes("preview") || kecil.includes("-exp")) return -1;
  const cocok = kecil.match(/gemini-(\d+)(?:\.(\d+))?/);
  const versi = cocok ? Number(cocok[1]) * 10 + Number(cocok[2] ?? 0) : 0;
  if (kecil.includes("flash-lite")) return 30 + versi;
  if (kecil.includes("flash")) return 20 + versi;
  // Model bernama baru dikenali sebagai kandidat, tapi tidak jadi
  // pilihan otomatis utama — pemilik yang menentukan lewat tombol
  // Cek Update Model di Panel Pemilik.
  if (kecil === "gemini-helium") return 18;
  if (kecil.includes("hydrogen")) return 17;
  if (kecil.includes("neon")) return 16;
  if (kecil.includes("carbon")) return 15;
  if (kecil.includes("pro")) return 10 + versi;
  return versi;
}

/** Daftar model Gemini yang mendukung generateContent, terurut
 * (flash ringan + terbaru dulu). Gagal/kosong -> null; pemanggil
 * memakai daftar cadangan statis. */
async function daftarModelGemini(
  kunci: string,
  dasar: string,
  timeoutMs: number,
): Promise<string[] | null> {
  try {
    const respons = await fetchDenganTimeout(
      `${dasar}/v1beta/models?pageSize=100`,
      { headers: { "x-goog-api-key": kunci } },
      Math.min(timeoutMs, 15_000),
    );
    if (!respons.ok) return null;
    const json = (await respons.json().catch(() => null)) as {
      models?: { name?: string; supportedGenerationMethods?: string[] }[];
    } | null;
    const daftar = (json?.models ?? [])
      .filter(
        (m) =>
          typeof m.name === "string" &&
          (m.supportedGenerationMethods ?? []).includes("generateContent"),
      )
      .map((m) => String(m.name).replace(/^models\//, ""))
      .filter((id, i, semua) => id.length > 0 && semua.indexOf(id) === i)
      .sort((a, b) => skorModelGemini(b) - skorModelGemini(a))
      .filter((id) => skorModelGemini(id) >= 0);
    return daftar.length > 0 ? daftar : null;
  } catch {
    return null;
  }
}

/** Satu percobaan generateContent Gemini dengan satu nama model. */
async function panggilGemini(
  model: string,
  kunci: string,
  dasar: string,
  prompt: string,
  gambar: { dataBase64: string; mimeType: string },
  timeoutMs: number,
): Promise<BarisMentah[]> {
  const url = `${dasar}/v1beta/models/${model}:generateContent`;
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
      `Gemini menolak permintaan (HTTP ${respons.status}). Hubungi pemilik aplikasi agar kunci OCR diperiksa.`,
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

async function ocrGemini(
  kunci: string,
  prompt: string,
  gambar: { dataBase64: string; mimeType: string },
  timeoutMs: number,
  modelPilihan?: string | null,
): Promise<BarisMentah[]> {
  // Pola yang sama seperti Datalab (DATALAB_API_URL): base URL bisa
  // ditimpa env, berguna untuk tes lokal lewat mock maupun bila
  // Google memindah endpoint.
  const dasar =
    process.env.GEMINI_API_URL ?? "https://generativelanguage.googleapis.com";
  // Model pilihan pemilik (tombol Cek Update Model) dicoba dulu,
  // lalu env, hasil ListModels, dan daftar cadangan — semua yang
  // 404 (obsolete) dilewati ke kandidat berikutnya.
  const dariPilihan = (modelPilihan ?? "").trim();
  const dariEnv = (process.env.CATETAMU_MODEL_GEMINI ?? "").trim();
  const dariDaftar = (await daftarModelGemini(kunci, dasar, timeoutMs)) ?? [];
  if (dariDaftar.length === 0) {
    console.error(
      "[catetamu] OCR Gemini: daftar model tidak dapat dimuat, pakai daftar cadangan.",
    );
  }
  const kandidat = [
    ...(dariPilihan ? [dariPilihan] : []),
    ...(dariEnv ? [dariEnv] : []),
    ...dariDaftar,
    ...MODEL_GEMINI_CADANGAN,
  ].filter((m, i, semua) => semua.indexOf(m) === i);
  let galat404: Error | null = null;
  for (const model of kandidat) {
    // Dicatat untuk tiap percobaan (termasuk kandidat pertama) supaya
    // nama model yang benar-benar dipakai selalu bisa dicek dari log.
    console.log(`[catetamu] OCR Gemini: memakai model ${model}.`);
    try {
      const baris = await panggilGemini(
        model,
        kunci,
        dasar,
        prompt,
        gambar,
        timeoutMs,
      );
      if (model !== kandidat[0]) {
        console.log(`[catetamu] OCR Gemini: model ${model} dipakai.`);
      }
      return baris;
    } catch (e) {
      const pesan = e instanceof Error ? e.message : String(e);
      if (/HTTP 404/.test(pesan)) {
        galat404 = e instanceof Error ? e : new Error(pesan);
        console.error(
          `[catetamu] OCR Gemini: model ${model} tidak ditemukan (404), coba model berikutnya.`,
        );
        continue;
      }
      throw e;
    }
  }
  throw (
    galat404 ?? new Error("Hasil Gemini tidak berisi baris tamu yang terbaca.")
  );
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
      `Google Vision menolak permintaan (HTTP ${respons.status}). Hubungi pemilik aplikasi agar kunci OCR diperiksa.`,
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
      const {
        kunci: kunciDb,
        nonaktif,
        modelGemini,
      } = await ambilKunciOcr().catch(() => ({
        kunci: new Map<string, string>(),
        nonaktif: new Set<string>(),
        modelGemini: null,
      }));
      // Penyedia nonaktif dilewati seolah kuncinya tidak ada — berlaku
      // juga untuk kunci dari variabel lingkungan, bukan hanya dari DB.
      const kunciDari = (penyedia: string, env: string | undefined) =>
        nonaktif.has(penyedia)
          ? undefined
          : (kunciDb.get(penyedia) ?? (env && env.trim() ? env.trim() : undefined));
      const datalab = kunciDari("datalab", process.env.DATALAB_API_KEY);
      const gemini = kunciDari("gemini", process.env.GEMINI_API_KEY);
      const vision = kunciDari("google_vision", process.env.GOOGLE_VISION_API_KEY);
      if (!datalab && !gemini && !vision) {
        console.error(
          "[catetamu] OCR tidak dapat berjalan: belum ada API key OCR (Datalab/Gemini/Google Vision) di database maupun variabel lingkungan.",
        );
        throw new Error(
          "Belum ada API key OCR yang diatur oleh pemilik aplikasi. Hubungi pemilik aplikasi agar kunci OCR diatur, atau gunakan Tambah Manual.",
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
          const baris = await ocrGemini(
            gemini,
            prompt,
            gambar,
            timeoutMs,
            modelGemini,
          );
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
