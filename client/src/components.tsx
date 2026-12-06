import { Leaf, Moon, Sun } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { ApiResponse } from "./api";
import type { api } from "./api";
import { bukaModePemilik, formatRupiah, formatTanggal } from "./lib";
import { gantiTema, temaSaatIni, type Tema } from "./lib";

/** Logo CATETAMU: tanda daun hijau dalam kotak membulat + nama aplikasi. */
export function LogoCatetamu({ ringkas = false }: { ringkas?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <span
        aria-hidden="true"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-zamrud-gelap text-white dark:text-[#10240f]"
      >
        <Leaf className="h-6 w-6" strokeWidth={2.2} />
      </span>
      {!ringkas && (
        <span className="leading-tight">
          <span className="block text-xl font-extrabold tracking-tight">
            CATETAMU
          </span>
          <span className="block text-xs text-redup">Manajemen Acara</span>
        </span>
      )}
    </span>
  );
}

const WARNA_AVATAR = [
  "bg-zamrud-lembut text-zamrud-gelap",
  "bg-emas-lembut text-emas",
  "bg-[#e3e9f7] text-[#34518f] dark:bg-[#232c42] dark:text-[#a9bde8]",
  "bg-[#f7e3e3] text-[#8f3434] dark:bg-[#3a2323] dark:text-[#e8a9a9]",
];

/** Lingkaran inisial nama ala mockup dashboard (maks. 2 huruf). */
export function InisialNama({
  nama,
  indeks = 0,
}: {
  nama: string;
  indeks?: number;
}) {
  const inisial = nama
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((k) => k.charAt(0).toUpperCase())
    .join("");
  const warna = WARNA_AVATAR[Math.abs(indeks) % WARNA_AVATAR.length];
  return (
    <span
      aria-hidden="true"
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${warna}`}
    >
      {inisial || "?"}
    </span>
  );
}

export type Kandidat = ApiResponse<
  typeof api,
  "findMatches"
>["kandidat"][number];

export type RingkasanOrang = ApiResponse<
  typeof api,
  "getSummary"
>["perOrang"][number];

/** Daftar kandidat pencocokan nama pintar; pengguna yang memutuskan. */
export function PilihanKandidat({
  kandidat,
  terpilih,
  onPilih,
  namaGrup,
}: {
  kandidat: Kandidat[];
  terpilih: number | null;
  onPilih: (orangId: number | null) => void;
  namaGrup: string;
}) {
  if (kandidat.length === 0) return null;
  return (
    <fieldset className="mt-2 rounded-lg border border-emas/50 bg-[#fdf6e9] p-3 dark:bg-[#2a2113]">
      <legend className="px-1 text-sm font-semibold text-emas">
        Mirip dengan data yang sudah ada
      </legend>
      <div className="flex flex-col gap-2">
        {kandidat.map((k) => (
          <label
            key={k.orangId}
            className="flex cursor-pointer items-start gap-2 rounded-md bg-lembar p-2 text-sm"
          >
            <input
              type="radio"
              name={namaGrup}
              className="mt-1"
              checked={terpilih === k.orangId}
              onChange={() => onPilih(k.orangId)}
            />
            <span>
              <span className="font-semibold">{k.nama}</span> — {k.alamat}
              <br />
              <span className="text-redup">
                Kemiripan {k.skor}% · total memberi {formatRupiah(k.totalNominal)}{" "}
                di {k.jumlahAcara} acara
                {k.riwayatTerakhir
                  ? ` · terakhir: ${k.riwayatTerakhir.acaraNama} (${formatTanggal(k.riwayatTerakhir.tanggal)}) ${formatRupiah(k.riwayatTerakhir.nominal)}`
                  : ""}
              </span>
            </span>
          </label>
        ))}
        <label className="flex cursor-pointer items-start gap-2 rounded-md bg-lembar p-2 text-sm">
          <input
            type="radio"
            name={namaGrup}
            className="mt-1"
            checked={terpilih === null}
            onChange={() => onPilih(null)}
          />
          <span>Bukan orang di atas — simpan sebagai orang baru.</span>
        </label>
      </div>
    </fieldset>
  );
}

/** Rincian riwayat pemberian satu orang, per acara. */
export function RiwayatOrang({ orang }: { orang: RingkasanOrang }) {
  return (
    <div>
      <ul className="divide-y divide-garis">
        {orang.rincian.map((r) => (
          <li
            key={r.catatanId}
            className="flex items-baseline justify-between gap-3 py-2 text-sm"
          >
            <span>
              <span className="font-medium">{r.acaraNama}</span>
              <span className="text-redup"> · {formatTanggal(r.tanggal)}</span>
            </span>
            <span className="font-semibold whitespace-nowrap">
              {formatRupiah(r.nominal)}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-right text-base font-bold">
        Total: <span className="text-emas">{formatRupiah(orang.totalNominal)}</span>
      </p>
    </div>
  );
}

export function PesanGagal({ pesan }: { pesan: string }) {
  return (
    <p role="alert" className="mt-2 text-sm font-medium text-bahaya">
      {pesan}
    </p>
  );
}

/** Tombol ganti tema terang/gelap. Pilihan tersimpan di perangkat ini. */
export function TombolTema({ ringkas = false }: { ringkas?: boolean }) {
  const [tema, setTema] = useState<Tema>(() => temaSaatIni());
  return (
    <button
      type="button"
      onClick={() => setTema(gantiTema())}
      aria-label={
        tema === "gelap" ? "Ganti ke tampilan terang" : "Ganti ke tampilan gelap"
      }
      title={
        tema === "gelap" ? "Ganti ke tampilan terang" : "Ganti ke tampilan gelap"
      }
      className={
        ringkas
          ? "flex items-center justify-center rounded-lg px-3 py-2 text-sm font-semibold text-tinta hover:bg-paper"
          : "flex items-center gap-3 rounded-xl px-3 py-2.5 text-left font-medium text-tinta hover:bg-paper"
      }
    >
      {tema === "gelap" ? (
        <Sun className="h-5 w-5" />
      ) : (
        <Moon className="h-5 w-5" />
      )}
      {ringkas ? "Tema" : tema === "gelap" ? "Tampilan terang" : "Tampilan gelap"}
    </button>
  );
}

/**
 * Formulir sekali-pakai untuk membuka mode pemilik aplikasi di
 * peramban ini (server mandiri). Kunci dikirim lewat navigasi ke
 * /pemilik?kunci=... — server memasang cookie pemilik lalu mengarahkan
 * kembali ke aplikasi. Kunci TIDAK disimpan di localStorage dan tidak
 * dikirim ke aksi mana pun.
 */
export function FormulirKunciPemilik() {
  const [kunci, setKunci] = useState("");
  const [galat, setGalat] = useState("");

  function kirim(e: FormEvent) {
    e.preventDefault();
    if (kunci.trim().length === 0) {
      setGalat("Isi kunci pemilik terlebih dahulu.");
      return;
    }
    bukaModePemilik(kunci);
  }

  return (
    <form onSubmit={kirim} className="mt-3">
      <label className="block text-sm font-medium">
        Kunci pemilik aplikasi
        <input
          type="password"
          autoComplete="off"
          aria-label="Kunci pemilik aplikasi"
          value={kunci}
          onChange={(e) => setKunci(e.target.value)}
          placeholder="Tempel kunci pemilik dari server"
          className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
        />
      </label>
      {galat && <PesanGagal pesan={galat} />}
      <button
        type="submit"
        className="mt-2 w-full rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-white dark:text-[#10240f]"
      >
        Buka Panel Pemilik
      </button>
      <p className="mt-2 text-xs leading-relaxed text-redup">
        Kunci ini dipasang saat aplikasi dijalankan di server (di berkas
        pengaturan server). Setelah dibuka sekali di peramban ini, Panel
        Pemilik tetap terbuka selama 30 hari.
      </p>
    </form>
  );
}

/**
 * Kartu ajakan masuk yang tampil bila data gagal dimuat karena pengguna
 * belum masuk di server publik (galat 401). Menjelaskan penyebabnya dan
 * memberi jalan keluar: masuk/daftar akun, atau buka mode pemilik.
 */
export function PesanPerluMasuk({
  onMasuk,
  onDaftar,
}: {
  onMasuk: () => void;
  onDaftar: () => void;
}) {
  return (
    <div
      role="alert"
      className="mt-4 rounded-xl border border-garis bg-lembar p-4"
    >
      <p className="font-serif text-lg font-bold">Kamu belum masuk.</p>
      <p className="mt-1 text-sm leading-relaxed text-redup">
        Di server publik, data acara dan tamu hanya dapat dibuka setelah
        masuk. Mode tanpa login (pemilik perangkat) tidak berlaku di sini —
        masuk dengan akunmu, atau buka mode pemilik aplikasi bila kamu
        pemilik server ini.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onMasuk}
          className="rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-white dark:text-[#10240f]"
        >
          Masuk
        </button>
        <button
          type="button"
          onClick={onDaftar}
          className="rounded-lg border border-garis px-4 py-2 font-semibold"
        >
          Daftar gratis
        </button>
      </div>
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-semibold text-zamrud-gelap">
          Saya pemilik aplikasi (server) — buka Panel Pemilik
        </summary>
        <FormulirKunciPemilik />
      </details>
    </div>
  );
}
