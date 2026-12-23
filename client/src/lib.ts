// Pembantu tampilan bersama CATETAMU.

export const LABEL_JENIS: Record<string, string> = {
  hajatan: "Hajatan",
  khitanan: "Khitanan",
  pernikahan: "Pernikahan",
  ulang_tahun: "Ulang Tahun",
  lainnya: "Lainnya",
};

export function formatRupiah(n: number): string {
  return `Rp ${n.toLocaleString("id-ID")}`;
}

const NAMA_BULAN = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

/** "2026-09-20" -> "20 September 2026" (tanggal kalender, tanpa zona waktu). */
export function formatTanggal(iso: string): string {
  const [yStr, mStr, dStr] = iso.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!y || !m || !d || m < 1 || m > 12) return iso;
  return `${d} ${NAMA_BULAN[m - 1]} ${y}`;
}

export function tahunDari(iso: string): string {
  return iso.slice(0, 4);
}

/** Instan ISO -> "6 Desember 2026 pukul 11.30" (waktu setempat penampil). */
export function formatTanggalWaktu(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const tanggal = `${d.getDate()} ${NAMA_BULAN[d.getMonth()] ?? ""} ${d.getFullYear()}`;
  const jam = d.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${tanggal} pukul ${jam}`;
}

/** Parse input nominal: menerima "100000", "100.000", "Rp 100.000". */
export function parseNominal(teks: string): number | null {
  const bersih = teks.replace(/[^0-9]/g, "");
  if (!bersih) return null;
  const n = Number.parseInt(bersih, 10);
  return Number.isFinite(n) ? n : null;
}

/** Nominal bawaan bila pengguna mengosongkan kolom nominal di Tambah
 * Manual (keputusan pemilik 2026-12-09). */
export const NOMINAL_BAWAAN = 50000;

/** Pesan generik pendaftaran: sama untuk email baru maupun email yang
 * sudah terdaftar, agar keberadaan email tidak bisa dienumerasi. */
export const PESAN_DAFTAR_GENERIK =
  "Jika email belum terdaftar, akunmu sudah dibuat dan kamu bisa masuk. Jika sudah terdaftar, masuk dengan akun tersebut.";

/** Format angka saat mengetik nominal: 100000 -> "100.000". */
export function formatKetikNominal(teks: string): string {
  const n = parseNominal(teks);
  if (n === null) return "";
  return n.toLocaleString("id-ID");
}

/**
 * Kecilkan foto dari kamera/galeri menjadi JPEG maksimal 1800px pada sisi
 * terpanjang, lalu kembalikan base64-nya. Foto asli ponsel bisa belasan MB;
 * perkecilan ini membuat unggahan dan pembacaan scan jauh lebih ringan.
 */
export async function fileKeJpegBase64(
  file: File,
): Promise<{ dataBase64: string; mimeType: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Gambar tidak dapat dibuka."));
      el.src = url;
    });
    const maks = 1800;
    const skala = Math.min(
      1,
      maks / Math.max(img.naturalWidth, img.naturalHeight),
    );
    const w = Math.max(1, Math.round(img.naturalWidth * skala));
    const h = Math.max(1, Math.round(img.naturalHeight * skala));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx2d = canvas.getContext("2d");
    if (!ctx2d) throw new Error("Peramban tidak mendukung pemrosesan gambar.");
    ctx2d.fillStyle = "#ffffff";
    ctx2d.fillRect(0, 0, w, h);
    ctx2d.drawImage(img, 0, 0, w, h);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    const koma = dataUrl.indexOf(",");
    return {
      dataBase64: dataUrl.slice(koma + 1),
      mimeType: "image/jpeg",
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Unduh teks sebagai berkas (untuk ekspor CSV). */
export function unduhTeks(namaFile: string, isi: string) {
  const blob = new Blob([isi], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = namaFile;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Unduh berkas biner dari base64 (untuk ekspor Excel .xlsx dan PDF). */
export function unduhBase64(namaFile: string, base64: string, mimeType: string) {
  const mentah = window.atob(base64);
  const bytes = new Uint8Array(mentah.length);
  for (let i = 0; i < mentah.length; i++) {
    bytes[i] = mentah.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = namaFile;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// ---------- Tema terang / gelap ----------
//
// Pilihan tema disimpan di localStorage perangkat ini (`catetamu_tema`)
// dan diterapkan lewat atribut `data-tema` pada <html>, sehingga
// berlaku di semua halaman. Bila belum pernah dipilih, mengikuti
// preferensi sistem (prefers-color-scheme). `terapkanTema` dipanggil
// sekali di main.tsx sebelum aplikasi dirender, supaya tidak ada
// kedipan tema saat halaman pertama kali dibuka.

export type Tema = "terang" | "gelap";

const KUNCI_TEMA = "catetamu_tema";

export function temaSaatIni(): Tema {
  const dariAtribut = document.documentElement.dataset.tema;
  if (dariAtribut === "terang" || dariAtribut === "gelap") return dariAtribut;
  try {
    const tersimpan = window.localStorage.getItem(KUNCI_TEMA);
    if (tersimpan === "terang" || tersimpan === "gelap") return tersimpan;
  } catch {
    // Abaikan: pakai preferensi sistem.
  }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches
    ? "gelap"
    : "terang";
}

export function terapkanTema(tema?: Tema): Tema {
  const pakai = tema ?? temaSaatIni();
  document.documentElement.dataset.tema = pakai;
  return pakai;
}

/** Beralih terang <-> gelap dan simpan pilihan di perangkat ini. */
export function gantiTema(): Tema {
  const berikut: Tema = temaSaatIni() === "gelap" ? "terang" : "gelap";
  try {
    window.localStorage.setItem(KUNCI_TEMA, berikut);
  } catch {
    // Abaikan: tema hanya berlaku selama halaman dibuka.
  }
  terapkanTema(berikut);
  // Beri tahu semua TombolTema yang sedang tampil supaya ikonnya ikut
  // berubah (ada beberapa instance di halaman yang berbeda-beda).
  window.dispatchEvent(
    new CustomEvent("catetamu:tema", { detail: berikut }),
  );
  return berikut;
}

// ---------- Ajakan instal PWA ----------
//
// Peramban yang mendukung pemasangan menembakkan `beforeinstallprompt`
// sekali saat halaman dimuat. Ditangkap di sini (lib.ts diimpor main.tsx
// sebelum render) supaya TombolPasangAplikasi di Pengaturan bisa
// menampilkannya saat pengguna memintanya — bukan otomatis. Bila
// peramban tidak menembakkan event ini (tidak didukung / sudah
// terpasang), tombol tidak pernah tampil dan tidak ada yang berubah.
export interface PromptInstal {
  prompt: () => Promise<void>;
}

let promptInstal: PromptInstal | null = null;
const pendengarInstal = new Set<(p: PromptInstal | null) => void>();

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    promptInstal = e as unknown as PromptInstal;
    pendengarInstal.forEach((f) => f(promptInstal));
  });
}

/** Ajakan instal yang sedang ditahan, bila ada. */
export function ambilPromptInstal(): PromptInstal | null {
  return promptInstal;
}

/** Berlangganan perubahan ajakan instal; kembalikan fungsi berhenti. */
export function langgananPromptInstal(
  f: (p: PromptInstal | null) => void,
): () => void {
  pendengarInstal.add(f);
  return () => {
    pendengarInstal.delete(f);
  };
}

/** Buang ajakan instal yang ditahan (dipanggil setelah prompt dipakai). */
export function habiskanPromptInstal(): void {
  promptInstal = null;
  pendengarInstal.forEach((f) => f(null));
}

/**
 * Hasil percobaan membuka mode pemilik: "ok" bila cookie pemilik
 * tersetel dan halaman dimuat ulang; "tidak-cocok" bila kunci ditolak;
 * "terlalu-banyak" bila server membatasi laju percobaan (429);
 * "jaringan" bila permintaan gagal total (mis. server tidak terjangkau).
 */
export type HasilBukaModePemilik =
  | "ok"
  | "tidak-cocok"
  | "terlalu-banyak"
  | "jaringan";

/**
 * Buka mode pemilik aplikasi di peramban ini (server mandiri).
 * Kunci dikirim lewat POST body ke /pemilik — TIDAK PERNAH lewat URL,
 * agar tidak tercatat di riwayat browser atau log server. Server
 * memasang cookie pemilik lalu mengarahkan kembali ke aplikasi.
 */
export async function bukaModePemilik(
  kunciPemilik: string,
): Promise<HasilBukaModePemilik> {
  const kunci = kunciPemilik.trim();
  if (!kunci) return "tidak-cocok";
  // redirect manual: jangan ikuti 302 ke "/" di dalam fetch — cookie
  // pemilik dari respons 302 harus tersimpan dulu sebelum halaman
  // dimuat ulang; mengikuti redirect di dalam fetch membuat cookie
  // belum tentu terbaca gerbang sesi pada pemuatan pertama.
  // Perhatian: dengan redirect manual, respons 302 sampai sebagai
  // "opaqueredirect" yang statusnya 0, bukan 302 — jadi yang diperiksa
  // tipenya, bukan statusnya. Mengecek status membuat kunci yang benar
  // pun dilaporkan "tidak cocok" padahal cookie sudah tersetel.
  // Pengecualian: 429 dari pembatas laju dibaca dari statusnya, supaya
  // tidak dilaporkan sebagai kunci yang salah.
  let resp: Response;
  try {
    resp = await fetch("/pemilik", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kunci }),
      redirect: "manual",
    });
  } catch {
    return "jaringan";
  }
  if (resp.status === 429) return "terlalu-banyak";
  if (resp.type !== "opaqueredirect") return "tidak-cocok";
  window.location.assign("/");
  return "ok";
}

export interface TamuTempel {
  nama: string;
  alamat: string;
}

export interface HasilUraiDaftarTamu {
  tamu: TamuTempel[];
  /** Baris yang dilewati apa adanya (nama kosong atau melebihi batas server). */
  dilewati: string[];
}

/**
 * Urai daftar tamu yang ditempel, satu tamu per baris:
 * "Nama — Alamat", "Nama - Alamat", "Nama, Alamat", nama saja, atau
 * tempelan Excel (tab memisahkan Nama dan Alamat). Baris kosong
 * dilewati diam-diam; baris tanpa nama masuk `dilewati`, tidak ditebak.
 * Baris tanpa pemisah apa pun dibaca sebagai nama saja.
 */
export function uraiDaftarTamu(teks: string): HasilUraiDaftarTamu {
  const tamu: TamuTempel[] = [];
  const dilewati: string[] = [];
  for (const mentah of teks.split(/\r?\n/)) {
    const baris = mentah.trim();
    if (!baris) continue;
    let nama = "";
    let alamat = "";
    const kolom = baris.split("\t").map((k) => k.trim());
    if (kolom.length > 1) {
      nama = kolom[0] ?? "";
      alamat = kolom.slice(1).filter(Boolean).join(" ");
    } else {
      const pisah = baris.match(/^(.*?)\s*(?:—|–|\s+-\s+|,)\s*(.*)$/);
      if (pisah) {
        nama = (pisah[1] ?? "").trim();
        alamat = (pisah[2] ?? "").trim();
      } else {
        nama = baris;
      }
    }
    // Batas sama dengan validasi server addInvitationGuest.
    // Baris tanpa satu pun huruf/angka ("---", "***", "...") bukan nama.
    if (
      !nama ||
      !/[A-Za-z0-9]/.test(nama) ||
      nama.length > 120 ||
      alamat.length > 200
    ) {
      dilewati.push(baris);
      continue;
    }
    tamu.push({ nama, alamat });
  }
  return { tamu, dilewati };
}
