import { Leaf, Moon, Sun } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import type { ApiResponse } from "./api";
import type { api } from "./api";
import { bukaModePemilik, formatRupiah, formatTanggal } from "./lib";
import {
  ambilPromptInstal,
  gantiTema,
  habiskanPromptInstal,
  langgananPromptInstal,
  temaSaatIni,
  type PromptInstal,
  type Tema,
} from "./lib";

/** Logo CATETAMU: tanda daun hijau dalam kotak membulat + nama aplikasi. */
export function LogoCatetamu({ ringkas = false }: { ringkas?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <span
        aria-hidden="true"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-zamrud-gelap text-di-atas-aksen"
      >
        <Leaf className="h-6 w-6" strokeWidth={2.2} />
      </span>
      {!ringkas && (
        <span className="leading-tight">
          <span className="block text-xl font-bold tracking-tight">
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
  "bg-avatar-biru-latar text-avatar-biru-teks",
  "bg-avatar-merah-latar text-avatar-merah-teks",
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
    <fieldset className="mt-2 rounded-lg border border-emas/50 bg-emas-lembut p-3">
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

export function PesanGagal({
  pesan,
  onCobaLagi,
}: {
  pesan: string;
  /** Bila diisi, tampil tombol "Muat ulang" yang memanggilnya. */
  onCobaLagi?: () => void;
}) {
  return (
    <div>
      <p role="alert" className="mt-2 text-sm font-medium text-bahaya">
        {pesan}
      </p>
      {onCobaLagi && (
        <button
          type="button"
          onClick={onCobaLagi}
          className="mt-2 rounded-lg border border-garis px-3 py-2 text-sm font-semibold"
        >
          Muat ulang
        </button>
      )}
    </div>
  );
}

/** Tombol "Pasang aplikasi" (PWA): hanya tampil bila peramban memberi
 * ajakan instal (`beforeinstallprompt`, ditangkap di lib.ts). Bila
 * tidak didukung / sudah terpasang, komponen ini tidak merender apa pun. */
export function TombolPasangAplikasi() {
  const [promptInstal, setPromptInstal] = useState<PromptInstal | null>(() =>
    ambilPromptInstal(),
  );
  useEffect(
    () => langgananPromptInstal((p) => setPromptInstal(p)),
    [],
  );
  if (!promptInstal) return null;
  return (
    <section aria-label="Pasang aplikasi" className="mt-6">
      <h3 className="font-serif text-xl font-bold">Pasang Aplikasi</h3>
      <p className="mt-1 text-sm text-redup">
        Pasang CATETAMU ke layar utama supaya bisa dibuka seperti aplikasi.
        Tetap bisa dipakai dari peramban bila tidak dipasang.
      </p>
      <button
        type="button"
        onClick={() => {
          const p = promptInstal;
          habiskanPromptInstal();
          setPromptInstal(null);
          void p.prompt();
        }}
        className="mt-2 rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-di-atas-aksen"
      >
        Pasang aplikasi
      </button>
    </section>
  );
}

/** Tombol ganti tema terang/gelap. Pilihan tersimpan di perangkat ini.
 * `ringkas`: ikon + label pendek "Tema". `ikonSaja`: hanya ikon
 * (untuk header yang sempit, mis. header landing di ponsel). */
export function TombolTema({
  ringkas = false,
  ikonSaja = false,
}: {
  ringkas?: boolean;
  ikonSaja?: boolean;
}) {
  const [tema, setTema] = useState<Tema>(() => temaSaatIni());
  useEffect(() => {
    const perbarui = (e: Event) => {
      const berikut = (e as CustomEvent<Tema>).detail;
      if (berikut === "terang" || berikut === "gelap") setTema(berikut);
    };
    window.addEventListener("catetamu:tema", perbarui);
    return () => window.removeEventListener("catetamu:tema", perbarui);
  }, []);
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
        ikonSaja
          ? "flex shrink-0 items-center justify-center rounded-lg px-2.5 py-2 text-tinta hover:bg-paper"
          : ringkas
            ? "flex items-center justify-center rounded-lg px-3 py-2 text-sm font-semibold text-tinta hover:bg-paper"
            : "flex w-full min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-left font-medium text-tinta hover:bg-paper"
      }
    >
      {tema === "gelap" ? (
        <Sun className="h-5 w-5" />
      ) : (
        <Moon className="h-5 w-5" />
      )}
      {!ikonSaja &&
        (ringkas
          ? "Tema"
          : tema === "gelap"
            ? "Tampilan terang"
            : "Tampilan gelap")}
    </button>
  );
}

/**
 * Formulir sekali-pakai untuk membuka mode pemilik aplikasi di
 * peramban ini (server mandiri). Kunci dikirim lewat POST body ke
 * /pemilik — tidak pernah lewat URL. Kunci TIDAK disimpan di
 * localStorage dan tidak dikirim ke aksi mana pun.
 */
export function FormulirKunciPemilik() {
  const [kunci, setKunci] = useState("");
  const [galat, setGalat] = useState("");

  async function kirim(e: FormEvent) {
    e.preventDefault();
    if (kunci.trim().length === 0) {
      setGalat("Isi kunci pemilik terlebih dahulu.");
      return;
    }
    const hasil = await bukaModePemilik(kunci);
    if (hasil === "terlalu-banyak")
      setGalat("Terlalu banyak percobaan, coba lagi sebentar.");
    else if (hasil === "jaringan") setGalat("Jaringan bermasalah, coba lagi");
    else if (hasil !== "ok") setGalat("Kunci pemilik tidak cocok.");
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
        className="mt-2 w-full rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-di-atas-aksen"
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

