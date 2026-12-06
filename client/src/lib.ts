// Pembantu tampilan bersama CATETAMU.

export const LABEL_JENIS: Record<string, string> = {
  hajatan: "Hajatan",
  khitanan: "Khitanan",
  pernikahan: "Pernikahan",
  ulang_tahun: "Ulang Tahun",
  lainnya: "Lainnya",
};

export function formatRupiah(n: number): string {
  return `Rp${n.toLocaleString("id-ID")}`;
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
  return berikut;
}

// ---------- Galat "perlu masuk" (server publik) ----------
//
// Di server publik, aksi data (dashboard, acara, rangkuman, ...) hanya
// boleh dipanggil dengan sesi login yang sah atau cookie pemilik
// aplikasi. Tanpa itu server menjawab 401: "Silakan masuk terlebih
// dahulu. Mode tanpa login (pemilik perangkat) tidak berlaku pada
// server publik." Galat seperti itu harus ditampilkan sebagai ajakan
// masuk yang jelas — bukan sekadar "belum dapat dimuat".
export function perluMasuk(galat: unknown): boolean {
  if (!galat || typeof galat !== "object") return false;
  const status = (galat as { status?: unknown }).status;
  if (status === 401 || status === 403) return true;
  const pesan = galat instanceof Error ? galat.message : "";
  return (
    pesan.includes("masuk terlebih dahulu") ||
    pesan.includes("pemilik perangkat") ||
    pesan.includes("Silakan masuk")
  );
}

/** Buka mode pemilik aplikasi di peramban ini (server mandiri). */
export function bukaModePemilik(kunciPemilik: string) {
  const kunci = kunciPemilik.trim();
  if (!kunci) return;
  window.location.href = `/pemilik?kunci=${encodeURIComponent(kunci)}`;
}
