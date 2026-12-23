import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import {
  Banknote,
  BarChart3,
  CalendarDays,
  Clock,
  Ellipsis,
  FileText,
  House,
  Inbox,
  KeyRound,
  LayoutDashboard,
  LayoutTemplate,
  LifeBuoy,
  LogOut,
  Megaphone,
  PenLine,
  Plus,
  ScanLine,
  Search,
  Settings,
  Tag,
  UserRound,
  Users,
  X,
} from "lucide-react";
import type { Actions } from "../../server/src/actions";
import {
  ambilSudahMasuk,
  ambilTokenSesi,
  api,
  cekModePemilik,
  cekModeServer,
  EVENT_SESI_BERAKHIR,
  hapusSudahMasuk,
  simpanKeluargaAktif,
  simpanSudahMasuk,
  simpanTokenSesi,
} from "./api";
import { DetailAcara, FormulirAcara, KartuAcara, PopupPanel } from "./Acara";
import {
  BannerPengumuman,
  HalamanAkun,
  HalamanResetSandi,
  NotifikasiUndangan,
} from "./Akun";
import { HalamanDepan, HalamanMasuk } from "./Beranda";
import { HalamanCari, HalamanRangkuman } from "./CariRangkuman";
import { HalamanPengaturan } from "./Pengaturan";
import {
  HalamanPanelPemilik,
  type BagianPemilik,
} from "./Pemilik";
import { HalamanUndanganPublik } from "./Undangan";
import {
  InisialNama,
  LogoCatetamu,
  PesanGagal,
  TombolTema,
} from "./components";
import {
  formatRupiah,
  formatTanggal,
  formatTanggalWaktu,
} from "./lib";

const FIELDS = actionFields<typeof Actions>();

type Tab = "dashboard" | "acara" | "cari" | "rangkuman" | "akun" | "pengaturan" | "pemilik";

type ItemMenuPemilik = BagianPemilik;

// Menu pemilik: hanya ini yang tampil saat peramban sudah membuka mode
// pemilik (cookie pemilik). Menu keluarga disembunyikan seluruhnya —
// pemilik tidak memindai foto, tidak menambah tamu, dan tidak melihat
// rangkuman keluarga. Setiap item adalah seksi sungguhan di Panel
// Pemilik (bukan lompatan ke halaman lain).
const MENU_PEMILIK: {
  id: ItemMenuPemilik;
  label: string;
  labelPonsel: string;
  ikon: ReactNode;
}[] = [
  { id: "dashboard", label: "Dashboard Pemilik", labelPonsel: "Pemilik", ikon: <LayoutDashboard className="h-5 w-5" /> },
  { id: "permohonan", label: "Permohonan Langganan", labelPonsel: "Permohonan", ikon: <Inbox className="h-5 w-5" /> },
  { id: "pelanggan", label: "Kelola Pelanggan", labelPonsel: "Pelanggan", ikon: <Users className="h-5 w-5" /> },
  { id: "paket", label: "Paket & Harga", labelPonsel: "Paket", ikon: <Tag className="h-5 w-5" /> },
  { id: "kunci", label: "Kunci API OCR Server", labelPonsel: "Kunci API", ikon: <KeyRound className="h-5 w-5" /> },
  { id: "template", label: "Template Undangan", labelPonsel: "Template", ikon: <LayoutTemplate className="h-5 w-5" /> },
  { id: "pengumuman", label: "Pengumuman", labelPonsel: "Pengumuman", ikon: <Megaphone className="h-5 w-5" /> },
  { id: "laporan", label: "Laporan Pemilik", labelPonsel: "Laporan", ikon: <FileText className="h-5 w-5" /> },
  { id: "bantuan", label: "Bantuan / Dukungan", labelPonsel: "Bantuan", ikon: <LifeBuoy className="h-5 w-5" /> },
  { id: "pengaturan", label: "Pengaturan Server", labelPonsel: "Pengaturan", ikon: <Settings className="h-5 w-5" /> },
];

// Menu bawah ponsel (mode pemilik): 4 yang paling sering dipakai +
// tombol "Lainnya" — total 5 kolom supaya label muat di 390px.
const MENU_PONSEL_PEMILIK = MENU_PEMILIK.filter((m) =>
  ["dashboard", "permohonan", "pelanggan", "paket"].includes(m.id),
);
// Menu pemilik yang tidak tampil di nav bawah ponsel — dijangkau lewat
// tombol "Lainnya" (sheet), bukan dihilangkan. Tema ikut di sheet ini
// sebagai baris tersendiri, bukan sebagai kolom nav.
const MENU_PONSEL_PEMILIK_LAINNYA = MENU_PEMILIK.filter((m) =>
  ["kunci", "template", "pengumuman", "laporan", "bantuan", "pengaturan"].includes(m.id),
);
type Tampilan = "depan" | "masuk" | "aplikasi";

interface TujuanDetail {
  acaraId: number;
  bukaScan: boolean;
  bukaManual: boolean;
  scanId: number | null;
}

const MENU: { id: Tab; label: string; labelPonsel: string; ikon: ReactNode }[] = [
  { id: "dashboard", label: "Dashboard", labelPonsel: "Beranda", ikon: <LayoutDashboard className="h-5 w-5" /> },
  { id: "acara", label: "Acara", labelPonsel: "Acara", ikon: <CalendarDays className="h-5 w-5" /> },
  { id: "cari", label: "Cari Tamu", labelPonsel: "Cari", ikon: <Search className="h-5 w-5" /> },
  { id: "rangkuman", label: "Rangkuman", labelPonsel: "Rangkuman", ikon: <BarChart3 className="h-5 w-5" /> },
  { id: "akun", label: "Akun", labelPonsel: "Akun", ikon: <UserRound className="h-5 w-5" /> },
  { id: "pengaturan", label: "Pengaturan", labelPonsel: "Atur", ikon: <Settings className="h-5 w-5" /> },
];

/** Satu tombol di nav bawah ponsel (ikon + label pendek). Dipakai
 * pemilik maupun keluarga supaya tampilannya tidak menyimpang —
 * sebelumnya markup yang sama disalin tiga kali. `aktif` sudah
 * termasuk syarat `!detail` dari pemanggil. */
function TombolNavPonsel({
  label,
  labelPonsel,
  ikon,
  aktif,
  onPilih,
}: {
  label: string;
  labelPonsel: string;
  ikon: ReactNode;
  aktif: boolean;
  onPilih: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-current={aktif ? "page" : undefined}
      onClick={onPilih}
      className={`flex min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 py-2 text-[11px] leading-tight font-semibold whitespace-nowrap ${
        aktif ? "bg-zamrud-gelap text-di-atas-aksen" : "text-tinta"
      }`}
    >
      {ikon}
      {labelPonsel}
    </button>
  );
}

const BULAN_SINGKAT = [
  "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
  "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
];

/** "2026-09-20" -> "20 Sep 2026" untuk kartu ringkas ala mockup. */
function formatTanggalSingkat(iso: string): string {
  const [yStr, mStr, dStr] = iso.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!y || !m || !d || m < 1 || m > 12) return iso;
  return `${d} ${BULAN_SINGKAT[m - 1]} ${y}`;
}

/** Selisih hari tanggal acara (YYYY-MM-DD) terhadap hari ini setempat. */
function labelSisaHari(tanggal: string): { teks: string; sudahLewat: boolean } {
  const target = new Date(`${tanggal}T00:00:00`);
  const kini = new Date();
  kini.setHours(0, 0, 0, 0);
  const selisih = Math.round((target.getTime() - kini.getTime()) / 86_400_000);
  if (Number.isNaN(selisih)) return { teks: "", sudahLewat: false };
  if (selisih === 0) return { teks: "Hari ini", sudahLewat: false };
  if (selisih === 1) return { teks: "Besok", sudahLewat: false };
  if (selisih > 1) return { teks: `${selisih} hari lagi`, sudahLewat: false };
  if (selisih === -1) return { teks: "Kemarin", sudahLewat: true };
  return { teks: `${-selisih} hari lalu`, sudahLewat: true };
}

function Dashboard({
  onBukaAcara,
  onCari,
  onAksiCepat,
  onAksiCepatTanpaAcara,
  onBuatAcara,
  onBukaDraf,
  onBukaDibantu,
}: {
  onBukaAcara: (id: number) => void;
  onCari: (kata: string) => void;
  onAksiCepat: (acaraId: number, mode: "scan" | "manual") => void;
  // Dipanggil saat tombol Pindai Foto / Tambah Manual ditekan padahal
  // belum ada acara: tombol TIDAK di-disable — pemanggil menampilkan
  // popup peringatan "Belum ada acara" dengan tombol Buat Acara.
  onAksiCepatTanpaAcara: (mode: "scan" | "manual") => void;
  onBuatAcara: () => void;
  onBukaDraf: (acaraId: number, scanId: number) => void;
  onBukaDibantu: (keluargaId: number, acaraId: number) => void;
}) {
  const [kata, setKata] = useState("");
  const dash = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api.getDashboard({}),
  });

  function kirimCari(e: FormEvent) {
    e.preventDefault();
    if (kata.trim()) onCari(kata.trim());
  }

  if (dash.isPending) return <p role="status">Memuat dashboard…</p>;
  // Diambil di sini: di cabang `!dash.data` di bawah, TypeScript sudah
  // mempersempit `dash` sehingga `dash.refetch` tidak lagi terlihat.
  const muatUlang = () => void dash.refetch();
  // Gerbang login tunggal di App() sudah memastikan sesi ada sebelum
  // shell ini dirender — galat di sini berarti data memang gagal
  // dimuat, bukan ajakan masuk kedua.
  if (dash.error) {
    return (
      <PesanGagal
        pesan="Dashboard belum dapat dimuat. Coba lagi."
        onCobaLagi={muatUlang}
      />
    );
  }
  if (!dash.data) {
    return (
      <PesanGagal
        pesan="Dashboard belum dapat dimuat. Coba lagi."
        onCobaLagi={muatUlang}
      />
    );
  }
  const d = dash.data;
  const acaraUtama = d.acaraTerdekat ?? d.acara[0] ?? null;
  const sisaUtama = acaraUtama ? labelSisaHari(acaraUtama.tanggal) : null;

  const kartuStatistik: {
    label: string;
    nilai: string;
    ikon: ReactNode;
    sorot?: boolean;
    chip?: string;
  }[] = [
    {
      label: "Total Acara",
      nilai: String(d.totalAcara),
      ikon: <CalendarDays className="h-6 w-6" />,
      sorot: true,
    },
    {
      label: "Total Tamu",
      nilai: String(d.totalCatatan),
      ikon: <Users className="h-6 w-6" />,
    },
    {
      label: "Total Nominal",
      nilai: formatRupiah(d.totalNominal),
      ikon: <Banknote className="h-6 w-6" />,
    },
    {
      label: "Acara Terdekat",
      nilai: acaraUtama ? formatTanggalSingkat(acaraUtama.tanggal) : "—",
      ikon: <Clock className="h-6 w-6" />,
      chip: sisaUtama?.teks || undefined,
    },
  ];

  return (
    <div>
      <BannerPengumuman />
      <NotifikasiUndangan />
      <h1 className="font-serif text-3xl font-bold tracking-tight sm:text-4xl">
        Dashboard
      </h1>
      <p className="mt-1 text-redup">
        Selamat datang kembali, berikut ringkasan kegiatan acara{" "}
        {d.peran === "anggota" ? "yang mengundangmu" : "keluargamu"} hari ini.
      </p>
      {d.peran === "anggota" && (
        <p className="mt-3 rounded-lg bg-paper p-3 text-sm leading-relaxed">
          Kamu sedang membuka keluarga <strong>{d.keluargaAktifNama}</strong>{" "}
          sebagai anggota — yang tampil hanya acara yang mengundangmu di
          keluarga ini. Acara milikmu sendiri ada di keluargamu; beralih
          lewat menu Akun.
        </p>
      )}
      <form onSubmit={kirimCari} className="mt-4 flex gap-2" role="search">
        <input
          {...FIELDS.searchGuests.query}
          value={kata}
          onChange={(e) => setKata(e.target.value)}
          id="dashboard-cari"
          name="q"
          placeholder="Cari nama, alamat, atau nominal…"
          aria-label="Cari nama, alamat, atau nominal tamu"
          className="min-w-0 flex-1 rounded-xl border border-garis bg-lembar px-4 py-3 text-base shadow-sm"
        />
        <button
          type="submit"
          className="rounded-xl bg-zamrud-gelap px-5 py-3 font-semibold text-di-atas-aksen"
        >
          Cari
        </button>
      </form>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() =>
            acaraUtama
              ? onAksiCepat(acaraUtama.id, "scan")
              : onAksiCepatTanpaAcara("scan")
          }
          className="rounded-xl bg-zamrud-gelap px-4 py-4 text-lg font-bold text-di-atas-aksen"
        >
          Pindai Foto
        </button>
        <button
          type="button"
          onClick={() =>
            acaraUtama
              ? onAksiCepat(acaraUtama.id, "manual")
              : onAksiCepatTanpaAcara("manual")
          }
          className="rounded-xl border-2 border-zamrud-gelap bg-lembar px-4 py-4 text-lg font-bold text-zamrud-gelap"
        >
          Tambah Manual
        </button>
      </div>
      {!acaraUtama && (
        <p className="mt-2 text-sm text-redup">
          {d.peran === "anggota"
            ? "Belum ada acara yang mengundangmu di keluarga ini. Acara yang kamu bantu tampil di sini setelah kamu menekan Gabung pada undangannya."
            : "Buat acaramu yang pertama dulu — setelah itu tombol Pindai Foto dan Tambah Manual langsung dapat dipakai untuk acara tersebut."}
        </p>
      )}
      {acaraUtama && (
        <p className="mt-2 text-sm text-redup">
          Tombol di atas membuka acara: <strong>{acaraUtama.nama}</strong> (
          {formatTanggal(acaraUtama.tanggal)}). Untuk acara lain, pilih dari
          daftar di bawah.
        </p>
      )}

      <div className="mt-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {kartuStatistik.map((k) => (
          <div
            key={k.label}
            className={`flex flex-col items-center rounded-2xl border p-4 text-center shadow-sm ${
              k.sorot
                ? "border-zamrud-gelap/25 bg-zamrud-lembut"
                : "border-garis bg-lembar"
            }`}
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-zamrud-gelap text-di-atas-aksen">
              {k.ikon}
            </span>
            <p className="mt-2 text-sm text-redup">{k.label}</p>
            <p className="mt-0.5 text-xl font-bold tracking-tight tabular-nums">
              {k.nilai}
            </p>
            {k.chip && (
              <span className="mt-1.5 rounded-full bg-emas-lembut px-2.5 py-0.5 text-xs font-bold text-emas">
                {k.chip}
              </span>
            )}
          </div>
        ))}
      </div>
      <p className="mt-2 text-sm text-redup">
        Orang terdata: {d.totalOrang} orang · Halaman scan terpakai:{" "}
        {d.scanTerpakai} dari {d.batasScanGratis.toLocaleString("id-ID")}{" "}
        halaman gratis (total).
      </p>
      {d.paketAktif && (
        <p className="mt-1 text-sm font-medium text-zamrud">
          Paket aktif: {d.paketAktif.paketNama}
          {d.paketAktif.acaraNama
            ? ` — khusus acara ${d.paketAktif.acaraNama}`
            : " — semua acara"}{" "}
          · berlaku s.d. {formatTanggalWaktu(d.paketAktif.aktifSampai)}.
          Scan dapat dilanjutkan melampaui batas gratis.
        </p>
      )}

      {d.drafScan.length > 0 && (
        <section
          aria-label="Draf scan belum dikonfirmasi"
          className="mt-5 rounded-xl border border-emas/60 bg-emas-lembut p-4"
        >
          <h2 className="font-serif text-xl font-bold">
            Draf Scan Belum Dikonfirmasi
          </h2>
          <div className="mt-2 flex flex-col gap-2">
            {d.drafScan.map((dr) => (
              <div
                key={dr.scanId}
                className="flex flex-wrap items-center justify-between gap-2"
              >
                <span className="text-sm">
                  <strong>{dr.acaraNama}</strong> · {dr.jumlahBaris} baris ·
                  dibuat {formatTanggalWaktu(dr.dibuatPada)}
                </span>
                <button
                  type="button"
                  onClick={() => onBukaDraf(dr.acaraId, dr.scanId)}
                  className="rounded-lg bg-zamrud-gelap px-3 py-2 text-sm font-semibold text-di-atas-aksen"
                >
                  Lanjutkan periksa
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="mt-6 grid items-start gap-4 lg:grid-cols-5">
        <section
          aria-label="Acara terdekat"
          className="rounded-2xl border border-garis border-l-4 border-l-zamrud-gelap bg-lembar p-5 shadow-sm lg:col-span-2"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-serif text-xl font-bold tracking-tight">
              Acara Terdekat
            </h2>
            {acaraUtama && sisaUtama && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  sisaUtama.sudahLewat
                    ? "bg-paper text-redup"
                    : "bg-zamrud-gelap text-di-atas-aksen"
                }`}
              >
                {sisaUtama.sudahLewat ? "Selesai" : "Aktif"}
              </span>
            )}
          </div>
          {acaraUtama ? (
            <div className="mt-3">
              <p className="text-2xl leading-snug font-bold">
                {acaraUtama.nama}
              </p>
              <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-redup">
                <span className="flex items-center gap-1.5">
                  <CalendarDays className="h-4 w-4" />
                  {formatTanggal(acaraUtama.tanggal)}
                  {acaraUtama.lokasi ? ` · ${acaraUtama.lokasi}` : ""}
                </span>
                {sisaUtama && !sisaUtama.sudahLewat && (
                  <span className="rounded-full bg-emas-lembut px-2.5 py-0.5 text-xs font-bold text-emas">
                    {sisaUtama.teks}
                  </span>
                )}
              </p>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div>
                  <p className="text-sm text-redup">Total Tamu</p>
                  <p className="text-lg font-bold text-zamrud-gelap tabular-nums">
                    {acaraUtama.jumlahTamu} Tamu
                  </p>
                </div>
                <div>
                  <p className="text-sm text-redup">Total Nominal</p>
                  <p className="text-lg font-bold text-zamrud-gelap tabular-nums">
                    {formatRupiah(acaraUtama.totalNominal)}
                  </p>
                </div>
              </div>
              <div className="mt-4 text-right">
                <button
                  type="button"
                  onClick={() => onBukaAcara(acaraUtama.id)}
                  className="rounded-xl border-2 border-zamrud-gelap px-4 py-2 font-semibold text-zamrud-gelap"
                >
                  Lihat Detail
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-3">
              <p className="rounded-lg border border-garis bg-lembar p-3 text-redup">
                Belum ada acara. Buat acara pertamamu — misalnya khitanan atau
                pernikahan — lalu pindai buku tamunya halaman demi halaman.
              </p>
              <button
                type="button"
                onClick={onBuatAcara}
                className="mt-4 rounded-xl bg-zamrud-gelap px-4 py-2.5 font-semibold text-di-atas-aksen"
              >
                + Acara Baru
              </button>
            </div>
          )}
        </section>

        <section
          aria-label="Daftar tamu terbaru"
          className="overflow-hidden rounded-2xl border border-garis bg-lembar shadow-sm lg:col-span-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 p-5 pb-3">
            <div>
              <h2 className="font-serif text-xl font-bold tracking-tight">
                Daftar Tamu
              </h2>
              <p className="text-sm text-redup">
                Manajemen data tamu dan donasi — catatan terbaru
              </p>
            </div>
          </div>
          {d.tamuTerbaru.length === 0 ? (
            <p className="px-5 pb-5 text-redup">
              Belum ada tamu tercatat. Pindai foto buku tamu atau tambah
              manual untuk memulai.
            </p>
          ) : (
            <>
              <div
                aria-hidden="true"
                className="hidden grid-cols-[1fr_1fr_auto] gap-3 bg-zamrud-lembut/70 px-5 py-2 pl-16 text-sm font-semibold sm:grid"
              >
                <span>Nama</span>
                <span>Alamat</span>
                <span>Nominal</span>
              </div>
              <ul className="divide-y divide-garis">
                {d.tamuTerbaru.map((t, i) => (
                  <li key={t.catatanId}>
                    <button
                      type="button"
                      onClick={() => onBukaAcara(t.acaraId)}
                      aria-label={`Buka acara ${t.acaraNama} untuk tamu ${t.nama}`}
                      className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-3 px-5 py-3 text-left sm:grid-cols-[auto_1fr_1fr_auto]"
                    >
                      <InisialNama nama={t.nama} indeks={i} />
                      <span className="min-w-0">
                        <span className="block truncate font-bold">
                          {t.nama}
                        </span>
                        <span className="block truncate text-sm text-redup sm:hidden">
                          {t.alamat}
                        </span>
                        <span className="block truncate text-xs text-redup">
                          {t.acaraNama}
                        </span>
                      </span>
                      <span className="hidden truncate text-sm sm:block">
                        {t.alamat}
                      </span>
                      <span className="font-bold whitespace-nowrap tabular-nums">
                        {formatRupiah(t.nominal)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm text-redup">
                <span>
                  Menampilkan {d.tamuTerbaru.length} catatan terbaru dari{" "}
                  {d.totalCatatan} tamu tercatat.
                </span>
                <button
                  type="button"
                  onClick={() => onCari("")}
                  className="font-semibold text-zamrud-gelap"
                >
                  Cari semua tamu →
                </button>
              </p>
            </>
          )}
        </section>
      </div>

      <div className="mt-6 flex items-center justify-between">
        <h2 className="font-serif text-2xl font-bold">
          {d.peran === "anggota" ? "Acara yang Mengundangmu" : "Acara Kamu"}
        </h2>
        <button
          type="button"
          onClick={onBuatAcara}
          className="rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-di-atas-aksen"
        >
          + Acara Baru
        </button>
      </div>
      {d.acara.length === 0 ? (
        <p className="mt-3 rounded-lg border border-garis bg-lembar p-3 text-redup">
          {d.peran === "anggota"
            ? "Belum ada acara yang mengundangmu di keluarga ini."
            : "Belum ada acara. Buat acara pertamamu — misalnya khitanan atau pernikahan — lalu pindai buku tamunya halaman demi halaman."}
        </p>
      ) : (
        <div className="mt-3 flex flex-col gap-3">
          {d.acara.map((a) => (
            <KartuAcara key={a.id} acara={a} onBuka={onBukaAcara} />
          ))}
        </div>
      )}

      {d.acaraDibantu.length > 0 && (
        <section aria-label="Acara yang kamu bantu" className="mt-6">
          <h2 className="font-serif text-2xl font-bold">
            Acara yang Kamu Bantu
          </h2>
          <p className="mt-1 text-sm text-redup">
            Acara keluarga lain tempat kamu menjadi anggota. Terpisah penuh
            dari acara keluargamu sendiri — tidak tercampur dalam daftar,
            pencarian, maupun rangkuman.
          </p>
          <div className="mt-3 flex flex-col gap-2">
            {d.acaraDibantu.map((k) => (
              <div
                key={k.anggotaId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-garis bg-lembar p-3"
              >
                <span className="text-sm">
                  <strong>{k.acaraNama}</strong> · {k.keluargaNama} ·{" "}
                  {formatTanggal(k.acaraTanggal)}
                </span>
                <button
                  type="button"
                  onClick={() => onBukaDibantu(k.keluargaId, k.acaraId)}
                  className="rounded-lg bg-zamrud-gelap px-3 py-2 text-sm font-semibold text-di-atas-aksen"
                >
                  Buka acara
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function HalamanAcara({
  onBukaAcara,
  tampilForm,
  setTampilForm,
  onDibuat,
}: {
  onBukaAcara: (id: number) => void;
  tampilForm: boolean;
  setTampilForm: (v: boolean) => void;
  onDibuat: (id: number) => void;
}) {
  const dash = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api.getDashboard({}),
  });
  return (
    <div>
      <div className="flex items-center justify-between">
        <h2 className="font-serif text-3xl font-bold">Acara</h2>
        {!tampilForm && (
          <button
            type="button"
            onClick={() => setTampilForm(true)}
            className="rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-di-atas-aksen"
          >
            + Acara Baru
          </button>
        )}
      </div>
      {tampilForm && (
        <div className="mt-4">
          <FormulirAcara
            onSelesai={onDibuat}
            onBatal={() => setTampilForm(false)}
          />
        </div>
      )}
      {dash.isPending && <p role="status" className="mt-4">Memuat acara…</p>}
      {dash.error && (
        <PesanGagal
          pesan="Daftar acara belum dapat dimuat. Coba lagi."
          onCobaLagi={() => void dash.refetch()}
        />
      )}
      {dash.data && dash.data.acara.length === 0 && !tampilForm && (
        <p className="mt-3 rounded-lg border border-garis bg-lembar p-3 text-redup">
          Belum ada acara.
        </p>
      )}
      <div className="mt-4 flex flex-col gap-3">
        {dash.data?.acara.map((a) => (
          <KartuAcara key={a.id} acara={a} onBuka={onBukaAcara} />
        ))}
      </div>
    </div>
  );
}

export function App() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("dashboard");
  const [detail, setDetail] = useState<TujuanDetail | null>(null);
  // Hitungan buka detail: bukaDetail() dengan acara+mode yang sama dari
  // halaman detail itu sendiri (mis. sheet "+") harus me-remount
  // DetailAcara — tanpa ini key-nya identik dan panel yang diminta
  // tidak terbuka, tombol terlihat diam.
  const [bukaKe, setBukaKe] = useState(0);
  const [kataCari, setKataCari] = useState("");
  const [tampilFormAcara, setTampilFormAcara] = useState(false);
  const [tampilAksiTambah, setTampilAksiTambah] = useState(false);
  // Sheet "Lainnya" di nav bawah ponsel: menu yang tidak muat di nav
  // (pemilik: Kunci API, Template, Pengumuman, Laporan, Bantuan,
  // Pengaturan + Tema; keluarga: Rangkuman, Akun, Pengaturan + Tema).
  // Nav bawah kini 5 kolom (4 + Lainnya di pemilik, 3 + "+" + Lainnya
  // di keluarga) supaya label muat di 390px.
  const [tampilMenuLainnya, setTampilMenuLainnya] = useState(false);
  // Popup "Belum ada acara": tampil saat Pindai Foto / Tambah Manual
  // ditekan padahal belum ada acara. Tombol-tombol itu sengaja TIDAK
  // di-disable untuk pengguna baru — tombol yang diam-diam tidak bisa
  // ditekan justru membingungkan. Nilai state ini menyimpan mode yang
  // diminta ("scan" / "manual") supaya judul popup bisa menyebutnya.
  const [peringatanAcara, setPeringatanAcara] = useState<
    "scan" | "manual" | null
  >(null);
  // Mode yang diminta di popup "Belum ada acara" — dibawa ke
  // bukaDetail() begitu acara baru dibuat, supaya panel scan/manual
  // langsung terbuka (dan ter-scroll). Dihapus begitu formulir acara
  // ditutup, baik dibuat maupun dibatalkan.
  const [modeTertunda, setModeTertunda] = useState<"scan" | "manual" | null>(
    null,
  );
  useEffect(() => {
    if (!tampilFormAcara) setModeTertunda(null);
  }, [tampilFormAcara]);
  const [versiSesi, setVersiSesi] = useState(0);
  const [kodeUndangan, setKodeUndangan] = useState("");
  const [bagianPemilik, setBagianPemilik] =
    useState<BagianPemilik>("dashboard");
  // Setelah berhasil masuk dari tombol "Pilih paket ini" di landing,
  // langsung buka Pengaturan → Paket Berbayar (bukan dashboard).
  const [bukaPengaturanSetelahMasuk, setBukaPengaturanSetelahMasuk] =
    useState(false);
  // Minta HalamanPengaturan menggulir ke seksi Paket Berbayar begitu
  // dibuka lewat tombol "Pilih paket ini" (dari landing atau setelah
  // masuk). Dihapus begitu pengguliran dilakukan, supaya kunjungan
  // Pengaturan biasa tetap mulai dari atas.
  const [sorotPaket, setSorotPaket] = useState(false);
  // Pesan yang tampil di halaman Masuk tunggal bila sesi berakhir di
  // tengah jalan (galat 401 dari aksi data).
  const [pesanSesi, setPesanSesi] = useState("");
  // Kode undangan keluarga (#undangan=KODE) yang dibuka sebelum masuk:
  // setelah berhasil masuk, langsung buka menu Akun dengan kodenya.
  const [bukaAkunSetelahMasuk, setBukaAkunSetelahMasuk] = useState(false);
  // Halaman depan (website) adalah titik masuk pengunjung baru.
  // Apakah pengunjung boleh masuk ke aplikasi diputuskan oleh gerbang
  // sesi di bawah — bukan oleh penanda localStorage.
  const [tampilan, setTampilan] = useState<Tampilan>("depan");
  const [modeMasuk, setModeMasuk] = useState<"masuk" | "daftar">("masuk");
  // Kode undangan digital publik: tamu acara membuka undangan dan
  // mengisi RSVP tanpa login — halaman publik mengambil alih layar.
  // Dibuka lewat tautan langsung /u/<KODE> (tautan yang dibagikan), atau
  // lewat pagar lokasi lama #u=KODE yang masih didukung. null = bukan
  // mode publik; "" = mode publik tanpa kode (tautan tidak lengkap).
  const [tokenPublik, setTokenPublik] = useState<string | null>(null);
  // Token reset kata sandi dari tautan email (#reset-sandi=TOKEN).
  const [tokenReset, setTokenReset] = useState<string | null>(null);

  // ---------- Gerbang login tunggal ----------
  //
  // Satu pemeriksaan di titik masuk, sebelum shell/menu/data apa pun
  // dirender. Tiga hasil yang mungkin:
  //   "pemilik"    -> cookie pemilik (server mandiri) -> shell pemilik
  //   "keluarga"   -> sesi akun keluarga yang sah -> shell keluarga
  //   "tanpa-sesi" -> server publik tanpa sesi apa pun -> satu halaman
  //                   Masuk (bukan kartu login di tiap menu)
  //   "perangkat"  -> bukan server publik (prototipe Muse / pemakaian
  //                   lokal): data keluarga bawaan perangkat tetap
  //                   dapat dibuka tanpa akun, seperti sebelumnya.
  // Pemeriksaan ini berjalan paralel (mode pemilik + mode server +
  // profil akun) dan hasilnya dipakai juga untuk memilih menu — jadi
  // shell keluarga tidak pernah dirender sedetik pun untuk pemilik.
  const gerbangQ = useQuery({
    queryKey: ["gerbangSesi", versiSesi],
    queryFn: async () => {
      // Tangkap token SEBELUM pemeriksaan: satu panggilan getMyAccount
      // yang dikirim sebelum login (tanpa token) bisa merespons
      // masuk:false SESUDAH login berhasil — respons basi itu tidak
      // boleh menghapus token segar. Hanya token yang sama persis
      // dengan yang dibawa pemeriksaan ini yang boleh dibuang.
      const tokenSaatPeriksa = ambilTokenSesi();
      const [pemilik, publik, akun] = await Promise.all([
        cekModePemilik(),
        cekModeServer(),
        api.getMyAccount({}),
      ]);
      if (pemilik) return "pemilik" as const;
      if (akun.masuk) {
        // Sesi terverifikasi server: pulihkan penanda "pernah masuk"
        // bila sempat terhapus (mis. gerbang basi yang membaca sesi
        // sebagai belum masuk saat login) — tanpanya landing kehilangan
        // tombol Buka Dashboard padahal token masih berlaku.
        simpanSudahMasuk();
        return "keluarga" as const;
      }
      if (publik) {
        // Token tersimpan tapi server menjawab tidak masuk = sesi sudah
        // kedaluwarsa (atau dicabut) — dan token itu masih token yang
        // sama dengan yang diperiksa di atas, bukan token segar dari
        // login yang terjadi selama pemeriksaan berjalan. Buang token
        // matinya dan tampilkan pesan sesi-berakhir di halaman Masuk —
        // jangan diam-diam menampilkan landing seperti pengunjung yang
        // belum pernah masuk.
        if (
          tokenSaatPeriksa &&
          ambilTokenSesi() === tokenSaatPeriksa
        ) {
          simpanTokenSesi(null);
          setPesanSesi("Sesi berakhir, silakan masuk lagi.");
        }
        // Penanda "pernah masuk" yang yatim dibersihkan di sini.
        // Di server publik, penanda localStorage saja tidak memberi
        // akses apa pun — yang berlaku hanya token sesi keluarga atau
        // cookie pemilik, dan keduanya sudah terbukti tidak ada (hasil
        // gerbang "tanpa-sesi"). Jadi kalau penanda masih ada, ia pasti
        // sisa dari keluar di bawah kode lama yang tidak pernah
        // menghapusnya, dan kalau dibiarkan ia akan terus membuat
        // landing menampilkan "Buka Dashboard" serta tombol "Pilih
        // paket ini" membuka tab Masuk, bukan Daftar. Membersihkannya
        // di pemeriksaan gerbang (sebelum hasil gerbang dipakai untuk
        // render) membuat penanda yatim itu terbuang begitu halaman
        // dimuat, tanpa menunggu pengguna masuk-keluar lagi. Masuk
        // berikutnya akan menyimpan penanda baru (setelahMasuk).
        //
        // Sengaja TIDAK dibersihkan pada hasil "perangkat": di luar
        // server publik data perangkat dapat dibuka tanpa akun, dan
        // penanda di sana adalah cadangan bukti masuk (dipakai
        // bukaPembelian() dan pengarahan awal) — bukan penanda yatim.
        hapusSudahMasuk();
        return "tanpa-sesi" as const;
      }
      return "perangkat" as const;
    },
  });
  const gerbang = gerbangQ.data ?? null;
  const modePemilik = gerbang === "pemilik";

  // Bila sesi berakhir di tengah jalan (galat 401 dari aksi data,
  // dikirim lewat event oleh klien api), bersihkan sesi dan buka satu
  // halaman Masuk dengan pesan — jangan tampilkan kartu login di dalam
  // halaman yang sedang dibuka.
  useEffect(() => {
    function saatSesiBerakhir() {
      simpanTokenSesi(null);
      simpanKeluargaAktif(null);
      // Penanda "pernah masuk" ikut dihapus: kalau tidak, tombol
      // "Pilih paket ini" di landing tetap mengira pengguna sudah masuk
      // (lihat hapusSudahMasuk).
      hapusSudahMasuk();
      setPesanSesi("Sesi berakhir, silakan masuk lagi.");
      setModeMasuk("masuk");
      setVersiSesi((v) => v + 1);
      void queryClient.invalidateQueries();
      setTampilan("masuk");
    }
    window.addEventListener(EVENT_SESI_BERAKHIR, saatSesiBerakhir);
    return () =>
      window.removeEventListener(EVENT_SESI_BERAKHIR, saatSesiBerakhir);
  }, [queryClient]);

  // Pengunjung yang sudah punya sesi (atau cookie pemilik) dan pernah
  // masuk di perangkat ini langsung diarahkan ke aplikasi begitu
  // gerbang selesai memeriksa; pengunjung baru tetap di halaman depan.
  //
  // Pengarahan ini HANYA SEKALI, pada pemeriksaan gerbang pertama
  // setelah halaman dimuat — bukan setiap kali tampilan berubah.
  // Sebelumnya efek ini berjalan tiap kali `tampilan` menjadi "depan",
  // sehingga pengguna yang sudah masuk tidak pernah bisa melihat
  // landing lagi: tombol "Halaman Depan" di sidebar langsung
  // memantulkannya kembali ke aplikasi, dan tombol "Pilih paket ini"
  // di landing pun tidak pernah bisa diklik oleh pengguna masuk.
  // Sekarang, setelah pengarahan awal, pengguna masuk boleh membuka
  // landing lewat "Halaman Depan" dan tetap di sana sampai ia menekan
  // "Buka Dashboard" (atau "Pilih paket ini").
  const arahkanAwalSudah = useRef(false);
  useEffect(() => {
    if (
      gerbang &&
      gerbang !== "tanpa-sesi" &&
      tampilan === "depan" &&
      (ambilSudahMasuk() || modePemilik || gerbang === "keluarga") &&
      !arahkanAwalSudah.current
    ) {
      arahkanAwalSudah.current = true;
      setTampilan("aplikasi");
    }
  }, [gerbang, tampilan]);

  // Sesi kedaluwarsa yang ketahuan saat muat segar: gerbang mengembalikan
  // "tanpa-sesi" dengan pesan sesi-berakhir — buka halaman Masuk supaya
  // pesannya terlihat. Tanpa ini, muat segar dengan token mati hanya
  // menampilkan landing polos dan pesan tidak pernah sampai ke layar
  // (HalamanMasuk hanya dirender bila tampilan "masuk").
  useEffect(() => {
    if (gerbang === "tanpa-sesi" && pesanSesi) setTampilan("masuk");
  }, [gerbang, pesanSesi]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [tampilan]);

  const dashSamping = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api.getDashboard({}),
    enabled: tampilan === "aplikasi" && gerbang !== "tanpa-sesi",
  });
  const akunSamping = useQuery({
    queryKey: ["akunSaya"],
    queryFn: () => api.getMyAccount({}),
  });

  // Begitu ketahuan mode pemilik, pindah dari menu keluarga (yang akan
  // gagal dimuat tanpa sesi keluarga) ke Panel Pemilik.
  useEffect(() => {
    if (modePemilik && tab !== "pemilik") {
      setTab("pemilik");
      setBagianPemilik("dashboard");
      setDetail(null);
      setTampilFormAcara(false);
    }
  }, [modePemilik]);

  // Tautan undangan yang dibuka lewat pagar lokasi (#undangan=KODE)
  // diarahkan ke halaman Masuk tunggal dulu (gerbang sesi); setelah
  // berhasil masuk, menu Akun dibuka dengan kodenya terisi.
  useEffect(() => {
    // Tautan undangan digital langsung: /u/<KODE> (tautan yang
    // dibagikan ke tamu). Server mandiri mengembalikan index.html
    // untuk path apa pun, jadi rute ini sampai ke SPA apa adanya.
    // Kode boleh mengandung strip (mis. "KHITAN-VIRZA-7X2K").
    const cocokJalur =
      window.location.pathname.match(/^\/u\/([A-Za-z0-9-]+)\/?$/);
    if (cocokJalur?.[1]) {
      setTokenPublik(cocokJalur[1].toUpperCase());
      return;
    }
    // Tautan lama #u=KODE tetap didukung.
    const cocokReset = window.location.hash.match(
      /#reset-sandi=([A-Za-z0-9]+)/,
    );
    if (cocokReset?.[1]) {
      setTokenReset(cocokReset[1]);
      return;
    }
    const cocokPublik = window.location.hash.match(/#u=([A-Za-z0-9-]*)/);
    if (cocokPublik) {
      setTokenPublik((cocokPublik[1] ?? "").toUpperCase());
      return;
    }
    const cocok = window.location.hash.match(/undangan=([A-Za-z0-9]+)/);
    if (cocok?.[1]) {
      setKodeUndangan(cocok[1].toUpperCase());
      setBukaAkunSetelahMasuk(true);
      setModeMasuk("masuk");
      setTampilan("masuk");
    }
  }, []);

  function bukaDetail(
    acaraId: number,
    mode?: "scan" | "manual",
    scanId?: number,
  ) {
    setBukaKe((v) => v + 1);
    setDetail({
      acaraId,
      bukaScan: mode === "scan" || scanId != null,
      bukaManual: mode === "manual",
      scanId: scanId ?? null,
    });
  }

  // Keluar dari Panel Pemilik: server menghapus cookie pemilik dan
  // mengarahkan ke halaman depan (gerbang login tunggal akan
  // menampilkan satu halaman Masuk). Hanya dipakai saat modePemilik —
  // cookie pemilik hanya ada di server mandiri mode publik.
  function keluarPemilik() {
    window.location.assign("/pemilik/keluar");
  }

  // Aksi cepat dari tombol "+" di nav bawah ponsel: membuka detail
  // acara terdekat langsung ke pindai foto atau tambah manual. Bila
  // belum ada acara, sheet ditutup dan popup "Belum ada acara"
  // ditampilkan — tombolnya tidak di-disable.
  function pilihAksiTambah(mode: "scan" | "manual") {
    setTampilAksiTambah(false);
    if (!acaraSamping) {
      setPeringatanAcara(mode);
      return;
    }
    bukaDetail(acaraSamping.id, mode);
  }

  // Aksi cepat dari tombol mana pun (dashboard, sidebar, sheet "+"):
  // ada acara -> buka detailnya ke mode yang diminta; belum ada acara
  // -> tampilkan popup peringatan, bukan tombol yang diam-diam mati.
  function mintaAksiCepat(
    mode: "scan" | "manual",
    acara: { id: number } | null,
  ) {
    if (acara) {
      bukaDetail(acara.id, mode);
      return;
    }
    setPeringatanAcara(mode);
  }

  // Tombol utama di popup "Belum ada acara". Pemilik / perangkat:
  // buka formulir buat acara (tab Acara) — begitu acara dibuat,
  // onDibuat langsung membuka detailnya, dan pengguna bisa memindai.
  // Anggota yang diundang: ia tidak bisa membuat acara di keluarga
  // pengundang — arahkan ke Akun, tempat undangan Gabung/Tolak dan
  // peralihan keluarga berada.
  function lanjutDariPeringatanAcara() {
    const anggota = dSamping?.peran === "anggota";
    const mode = peringatanAcara;
    setPeringatanAcara(null);
    setDetail(null);
    if (anggota) {
      setTab("akun");
      return;
    }
    setModeTertunda(mode);
    setTab("acara");
    setTampilFormAcara(true);
  }

  function bukaDibantu(keluargaId: number, acaraId: number) {
    simpanKeluargaAktif(keluargaId);
    void queryClient.invalidateQueries();
    setVersiSesi((v) => v + 1);
    bukaDetail(acaraId);
  }

  function pilihTab(id: Tab) {
    setTab(id);
    setDetail(null);
    setTampilFormAcara(false);
  }

  function pilihBagianPemilik(id: ItemMenuPemilik) {
    setBagianPemilik(id);
    setTab("pemilik");
    setDetail(null);
    setTampilFormAcara(false);
  }

  // Item menu yang sedang aktif (untuk aria-current dan sorotan).
  function menuPemilikAktif(id: ItemMenuPemilik): boolean {
    return tab === "pemilik" && bagianPemilik === id;
  }

  // "Lainnya" disorot bila salah satu menu di dalam sheet-nya yang aktif.
  function menuLainnyaAktif(): boolean {
    return MENU_PONSEL_PEMILIK_LAINNYA.some((m) => menuPemilikAktif(m.id));
  }

  // "Lainnya" (keluarga) disorot bila salah satu menu di dalam sheet-nya
  // yang aktif: Rangkuman, Akun, atau Pengaturan.
  function menuLainnyaKeluargaAktif(): boolean {
    return MENU.slice(3).some((m) => m.id === tab);
  }

  // Isi sheet "Lainnya" untuk peran yang sedang aktif — disatukan ke
  // satu bentuk supaya sheet-nya cukup satu (bukan dua salinan markup):
  // tiap butir membawa label + ikon + status aktif + aksinya sendiri.
  const butirLainnya: {
    id: string;
    label: string;
    ikon: ReactNode;
    aktif: boolean;
    pilih: () => void;
  }[] = modePemilik
    ? MENU_PONSEL_PEMILIK_LAINNYA.map((m) => ({
        id: m.id,
        label: m.label,
        ikon: m.ikon,
        aktif: menuPemilikAktif(m.id),
        pilih: () => pilihBagianPemilik(m.id),
      }))
    : MENU.slice(3).map((m) => ({
        id: m.id,
        label: m.label,
        ikon: m.ikon,
        aktif: tab === m.id,
        pilih: () => pilihTab(m.id),
      }));

  // Escape menutup sheet nav bawah ("Lainnya" / "+") — backdrop sudah
  // bisa ditutup dengan ketukan, tapi papan ketik tidak punya jalan itu.
  useEffect(() => {
    if (!tampilMenuLainnya && !tampilAksiTambah) return;
    const tutup = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setTampilMenuLainnya(false);
        setTampilAksiTambah(false);
      }
    };
    window.addEventListener("keydown", tutup);
    return () => window.removeEventListener("keydown", tutup);
  }, [tampilMenuLainnya, tampilAksiTambah]);

  // Tombol "Pilih paket ini" di landing: pengguna yang sudah masuk
  // langsung dibuka Pengaturan → Paket Berbayar; pengunjung baru
  // diarahkan ke Daftar dulu, lalu otomatis ke pembelian setelah
  // berhasil masuk. Pemilik aplikasi diarahkan ke seksi Paket & Harga
  // di Panel Pemilik.
  //
  // "Sudah masuk" di sini diputuskan dari token sesi yang masih
  // tersimpan (bukti sesi sungguhan) — penanda localStorage
  // `catetamu_sudah_masuk` hanya dipakai sebagai cadangan untuk mode
  // perangkat tanpa akun. Sebelum perbaikan ini, cabang masuk hanya
  // membaca penanda itu, dan karena penanda tidak pernah dihapus saat
  // keluar, pengunjung yang baru saja keluar tetap dianggap masuk:
  // tombol membuka Pengaturan alih-alih Daftar, dan redirect ke
  // pembelian tidak pernah dipasang.
  function bukaPembelian() {
    if (modePemilik) {
      setBagianPemilik("paket");
      setTab("pemilik");
      setDetail(null);
      setTampilan("aplikasi");
      return;
    }
    if (ambilTokenSesi() !== null || ambilSudahMasuk()) {
      setSorotPaket(true);
      setTab("pengaturan");
      setDetail(null);
      setTampilan("aplikasi");
      return;
    }
    setBukaPengaturanSetelahMasuk(true);
    setModeMasuk("daftar");
    setTampilan("masuk");
  }

  if (tokenReset !== null) {
    const bersihkanHash = () => {
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
      setTokenReset(null);
    };
    return (
      <HalamanResetSandi
        token={tokenReset}
        onSelesai={() => {
          bersihkanHash();
          simpanTokenSesi(null);
          simpanKeluargaAktif(null);
          hapusSudahMasuk();
          setPesanSesi(
            "Kata sandi berhasil diganti. Masuk dengan kata sandi baru.",
          );
          setModeMasuk("masuk");
          setVersiSesi((v) => v + 1);
          void queryClient.invalidateQueries();
          setTampilan("masuk");
        }}
        onBatal={() => {
          bersihkanHash();
          setTampilan("masuk");
        }}
      />
    );
  }

  if (tokenPublik !== null) {
    return <HalamanUndanganPublik tokenAwal={tokenPublik} />;
  }

  // Gerbang belum selesai memeriksa dan pengguna hendak masuk ke
  // aplikasi: jangan render shell/menu/data apa pun dulu — tunggu
  // hasil gerbang supaya tidak ada kedipan menu keluarga + galat 401.
  if (tampilan === "aplikasi" && gerbang === null) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-paper text-tinta">
        <p role="status">Memeriksa sesi…</p>
      </div>
    );
  }

  // Server publik tanpa sesi: satu halaman Masuk saja. Halaman depan
  // (landing) dan undangan publik tetap bebas gerbang.
  if (tampilan === "masuk" || (tampilan === "aplikasi" && gerbang === "tanpa-sesi")) {
    return (
      <HalamanMasuk
        key={modeMasuk}
        modeAwal={modeMasuk}
        pesanAwal={pesanSesi}
        onBerhasil={() => {
          // Login memakai pengarahan sekali-jalan itu sendiri: tanpa ini,
          // efek pengarahan awal masih menganggap dirinya belum berjalan
          // dan klik pertama "Halaman Depan" setelah login langsung
          // memantul kembali ke dashboard.
          arahkanAwalSudah.current = true;
          setPesanSesi("");
          setVersiSesi((v) => v + 1);
          if (bukaAkunSetelahMasuk) {
            setBukaAkunSetelahMasuk(false);
            setTab("akun");
          } else if (bukaPengaturanSetelahMasuk) {
            setBukaPengaturanSetelahMasuk(false);
            setSorotPaket(true);
            setTab("pengaturan");
          } else {
            setTab("dashboard");
          }
          setDetail(null);
          setTampilan("aplikasi");
        }}
        onKembali={() => setTampilan("depan")}
      />
    );
  }

  if (tampilan === "depan") {
    return (
      <HalamanDepan
        sudahMasuk={ambilSudahMasuk() || modePemilik || gerbang === "keluarga"}
        onMasuk={() => {
          setModeMasuk("masuk");
          setTampilan("masuk");
        }}
        onDaftar={() => {
          setModeMasuk("daftar");
          setTampilan("masuk");
        }}
        onBukaDashboard={() => setTampilan("aplikasi")}
        onBukaPembelian={bukaPembelian}
      />
    );
  }

  const dSamping = dashSamping.data;
  const acaraSamping = dSamping
    ? (dSamping.acaraTerdekat ?? dSamping.acara[0] ?? null)
    : null;
  const namaPengguna = modePemilik
    ? "Pemilik Aplikasi"
    : akunSamping.data?.masuk
      ? (akunSamping.data.profil?.nama ?? "Pengguna")
      : "Pemilik Perangkat";
  const peranPengguna = modePemilik
    ? "Panel Pemilik"
    : akunSamping.data?.masuk
      ? `Pemilik ${akunSamping.data.profil?.keluargaNama ?? "keluarga"}`
      : (dSamping?.keluargaAktifNama ?? "Keluarga bawaan perangkat");

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl bg-paper text-tinta lg:max-w-7xl">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-garis bg-lembar px-4 py-5 lg:flex">
        <LogoCatetamu />
        <p className="mt-7 px-2 text-xs font-semibold tracking-widest text-redup">
          MENU
        </p>
        <nav aria-label="Menu utama" className="mt-2 flex flex-col gap-1">
          {modePemilik
            ? MENU_PEMILIK.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-current={
                    menuPemilikAktif(m.id) && !detail ? "page" : undefined
                  }
                  onClick={() => pilihBagianPemilik(m.id)}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-left font-medium ${
                    menuPemilikAktif(m.id) && !detail
                      ? "bg-zamrud-lembut font-bold text-zamrud-gelap"
                      : "text-tinta hover:bg-paper"
                  }`}
                >
                  {m.ikon}
                  {m.label}
                </button>
              ))
            : MENU.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-current={tab === m.id && !detail ? "page" : undefined}
                  onClick={() => pilihTab(m.id)}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-left font-medium ${
                    tab === m.id && !detail
                      ? "bg-zamrud-lembut font-bold text-zamrud-gelap"
                      : "text-tinta hover:bg-paper"
                  }`}
                >
                  {m.ikon}
                  {m.label}
                </button>
              ))}
          {!modePemilik && (
            <>
              <div className="my-2 border-t border-garis" aria-hidden="true" />
              <button
                type="button"
                onClick={() => mintaAksiCepat("scan", acaraSamping)}
                className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-left font-medium text-tinta hover:bg-paper"
              >
                <ScanLine className="h-5 w-5" />
                Pindai Foto
              </button>
              <button
                type="button"
                onClick={() => mintaAksiCepat("manual", acaraSamping)}
                className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-left font-medium text-tinta hover:bg-paper"
              >
                <PenLine className="h-5 w-5" />
                Tambah Manual
              </button>
            </>
          )}
        </nav>
        <div className="mt-auto">
          <TombolTema />
          {!modePemilik && (
            <button
              type="button"
              onClick={() => setTampilan("depan")}
              className="mt-2 mb-3 flex w-full items-center justify-center gap-2 rounded-xl border border-garis px-3 py-2.5 font-semibold"
            >
              <House className="h-5 w-5" /> Halaman Depan
            </button>
          )}
          {modePemilik && (
            <button
              type="button"
              onClick={keluarPemilik}
              className="mt-2 mb-3 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left font-medium text-redup hover:bg-paper hover:text-tinta"
            >
              <LogOut className="h-5 w-5" />
              Keluar dari Panel Pemilik
            </button>
          )}
          <div className="flex items-center gap-3 rounded-2xl border border-garis bg-paper p-3">
            <InisialNama nama={namaPengguna} indeks={1} />
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-sm font-bold">
                {namaPengguna}
              </span>
              <span className="block truncate text-xs text-redup">
                {peranPengguna}
              </span>
            </span>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <nav
          aria-label="Menu utama"
          className="sticky top-0 z-10 hidden border-b border-garis bg-paper/95 backdrop-blur sm:block lg:hidden"
        >
          <div className="flex items-center gap-1 overflow-x-auto px-3 py-2">
            {modePemilik
              ? MENU_PEMILIK.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-current={
                      menuPemilikAktif(m.id) && !detail ? "page" : undefined
                    }
                    onClick={() => pilihBagianPemilik(m.id)}
                    className={`rounded-lg px-3 py-2 text-sm font-semibold whitespace-nowrap ${
                      menuPemilikAktif(m.id) && !detail
                        ? "bg-zamrud-gelap text-di-atas-aksen"
                        : "text-tinta"
                    }`}
                  >
                    {m.label}
                  </button>
                ))
              : MENU.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-current={tab === m.id && !detail ? "page" : undefined}
                    onClick={() => pilihTab(m.id)}
                    className={`rounded-lg px-3 py-2 text-sm font-semibold whitespace-nowrap ${
                      tab === m.id && !detail
                        ? "bg-zamrud-gelap text-di-atas-aksen"
                        : "text-tinta"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
            <span className="ml-auto shrink-0">
              <TombolTema ringkas />
            </span>
          </div>
        </nav>

        <main key={versiSesi} className="flex-1 px-4 py-5 pb-32 sm:pb-10">
          {detail ? (
            <DetailAcara
              key={`${detail.acaraId}-${detail.bukaScan}-${detail.bukaManual}-${detail.scanId ?? ""}-${bukaKe}`}
              acaraId={detail.acaraId}
              bukaScanAwal={detail.bukaScan}
              bukaManualAwal={detail.bukaManual}
              bukaDrafIdAwal={detail.scanId}
              onKembali={() => setDetail(null)}
              onLihatPaket={bukaPembelian}
            />
          ) : tab === "dashboard" ? (
            <>
              {tampilFormAcara ? (
                <FormulirAcara
                  onSelesai={(id) => {
                    setTampilFormAcara(false);
                    bukaDetail(id, modeTertunda ?? undefined);
                  }}
                  onBatal={() => setTampilFormAcara(false)}
                />
              ) : (
                <Dashboard
                  onBukaAcara={(id) => bukaDetail(id)}
                  onCari={(kata) => {
                    setKataCari(kata);
                    setTab("cari");
                  }}
                  onAksiCepat={(id, mode) => bukaDetail(id, mode)}
                  onAksiCepatTanpaAcara={(mode) =>
                    setPeringatanAcara(mode)
                  }
                  onBuatAcara={() => setTampilFormAcara(true)}
                  onBukaDraf={(acaraId, scanId) =>
                    bukaDetail(acaraId, undefined, scanId)
                  }
                  onBukaDibantu={bukaDibantu}
                />
              )}
            </>
          ) : tab === "acara" ? (
            <HalamanAcara
              onBukaAcara={(id) => bukaDetail(id)}
              tampilForm={tampilFormAcara}
              setTampilForm={setTampilFormAcara}
              onDibuat={(id) => {
                setTampilFormAcara(false);
                bukaDetail(id, modeTertunda ?? undefined);
              }}
            />
          ) : tab === "cari" ? (
            <HalamanCari key={kataCari} kataAwal={kataCari} />
          ) : tab === "rangkuman" ? (
            <HalamanRangkuman />
          ) : tab === "akun" ? (
            <HalamanAkun
              kodeAwal={kodeUndangan}
              onSesiBerubah={() => setVersiSesi((v) => v + 1)}
              onBukaAcara={bukaDibantu}
            />
          ) : tab === "pemilik" ? (
            <HalamanPanelPemilik
              bagian={bagianPemilik}
              onKeluar={keluarPemilik}
              onKeBagian={pilihBagianPemilik}
            />
          ) : (
            <HalamanPengaturan
              sorotPaket={sorotPaket}
              onSorotPaketSelesai={() => setSorotPaket(false)}
            />
          )}
          {!modePemilik && (
            <p className="mt-8 text-center lg:hidden">
              <button
                type="button"
                onClick={() => setTampilan("depan")}
                className="text-sm font-semibold text-zamrud-gelap underline underline-offset-4"
              >
                Lihat halaman depan CATETAMU
              </button>
            </p>
          )}
        </main>
      </div>

      <nav
        aria-label="Menu utama ponsel"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-garis bg-paper/97 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        <div className="mx-auto grid max-w-3xl grid-cols-5">
          {modePemilik
            ? MENU_PONSEL_PEMILIK.map((m) => (
                <TombolNavPonsel
                  key={m.id}
                  label={m.label}
                  labelPonsel={m.labelPonsel}
                  ikon={m.ikon}
                  aktif={menuPemilikAktif(m.id) && !detail}
                  onPilih={() => pilihBagianPemilik(m.id)}
                />
              ))
            : MENU.slice(0, 2).map((m) => (
                <TombolNavPonsel
                  key={m.id}
                  label={m.label}
                  labelPonsel={m.labelPonsel}
                  ikon={m.ikon}
                  aktif={tab === m.id && !detail}
                  onPilih={() => pilihTab(m.id)}
                />
              ))}
          {!modePemilik && (
            <div className="relative flex items-start justify-center">
              <button
                type="button"
                aria-label="Tambah: Pindai Foto atau Tambah Manual"
                aria-expanded={tampilAksiTambah}
                onClick={() => setTampilAksiTambah((v) => !v)}
                className="mt-1 flex h-14 w-14 shrink-0 -translate-y-4 items-center justify-center rounded-full bg-zamrud-gelap text-di-atas-aksen shadow-lg ring-4 ring-paper"
              >
                {tampilAksiTambah ? (
                  <X className="h-6 w-6" />
                ) : (
                  <Plus className="h-6 w-6" />
                )}
              </button>
            </div>
          )}
          {/* "Cari" diletakkan sesudah tombol "+" supaya "+" tepat di
              tengah nav (kolom ke-3 dari 5). */}
          {!modePemilik &&
            MENU.slice(2, 3).map((m) => (
              <TombolNavPonsel
                key={m.id}
                label={m.label}
                labelPonsel={m.labelPonsel}
                ikon={m.ikon}
                aktif={tab === m.id && !detail}
                onPilih={() => pilihTab(m.id)}
              />
            ))}
          {/* Tombol "Lainnya" (kedua peran): membuka sheet berisi menu
              yang tidak tampil di nav bawah + tema. Tema pindah ke
              sini dari nav bawah supaya nav lega — di HP tidak ada
              cara lain mengganti tema dari dalam aplikasi. Disorot
              bila salah satu menu di dalam sheet-nya yang aktif. */}
          <button
            type="button"
            aria-label="Menu lainnya"
            aria-expanded={tampilMenuLainnya}
            aria-current={
              (modePemilik
                ? menuLainnyaAktif()
                : menuLainnyaKeluargaAktif()) && !detail
                ? "page"
                : undefined
            }
            onClick={() => setTampilMenuLainnya((v) => !v)}
            className={`flex min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 py-2 text-[11px] leading-tight font-semibold whitespace-nowrap ${
              (modePemilik
                ? menuLainnyaAktif()
                : menuLainnyaKeluargaAktif()) && !detail
                ? "bg-zamrud-gelap text-di-atas-aksen"
                : "text-tinta"
            }`}
          >
            {tampilMenuLainnya ? (
              <X className="h-5 w-5" />
            ) : (
              <Ellipsis className="h-5 w-5" />
            )}
            Lainnya
          </button>
        </div>
      </nav>

      {!modePemilik && tampilAksiTambah && (
        <div
          className="fixed inset-0 z-30 lg:hidden"
          role="dialog"
          aria-label="Tambah tamu"
        >
          <button
            type="button"
            aria-label="Tutup"
            onClick={() => setTampilAksiTambah(false)}
            className="absolute inset-0 bg-black/40"
          />
          <div className="absolute inset-x-0 bottom-0 mx-auto max-w-3xl rounded-t-3xl border-t border-garis bg-lembar p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <p className="font-serif text-lg font-bold">Tambah tamu</p>
            <p className="mt-1 text-sm text-redup">
              {acaraSamping
                ? `Ke acara ${acaraSamping.nama}.`
                : "Belum ada acara — tekan salah satu opsi untuk membuat acara dulu."}
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => pilihAksiTambah("scan")}
                className="flex min-h-11 items-center gap-3 rounded-xl bg-zamrud-gelap px-3 py-3 text-left font-semibold text-di-atas-aksen"
              >
                <ScanLine className="h-5 w-5 shrink-0" />
                Pindai Foto
              </button>
              <button
                type="button"
                onClick={() => pilihAksiTambah("manual")}
                className="flex min-h-11 items-center gap-3 rounded-xl border border-garis bg-paper px-3 py-3 text-left font-semibold"
              >
                <PenLine className="h-5 w-5 shrink-0" />
                Tambah Manual
              </button>
              <button
                type="button"
                onClick={() => setTampilAksiTambah(false)}
                className="min-h-11 rounded-xl px-3 py-2.5 font-semibold text-redup"
              >
                Batal
              </button>
            </div>
          </div>
        </div>
      )}

      {tampilMenuLainnya && (
        <div
          className="fixed inset-0 z-30 lg:hidden"
          role="dialog"
          aria-label="Menu lainnya"
        >
          <button
            type="button"
            aria-label="Tutup"
            onClick={() => setTampilMenuLainnya(false)}
            className="absolute inset-0 bg-black/40"
          />
          <div className="absolute inset-x-0 bottom-0 mx-auto max-w-3xl rounded-t-3xl border-t border-garis bg-lembar p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <p className="font-serif text-lg font-bold">Menu lainnya</p>
            <div className="mt-4 flex flex-col gap-2">
              {butirLainnya.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-current={m.aktif && !detail ? "page" : undefined}
                  onClick={() => {
                    m.pilih();
                    setTampilMenuLainnya(false);
                  }}
                  className={`flex min-h-11 items-center gap-3 rounded-xl px-3 py-3 text-left font-semibold ${
                    m.aktif && !detail
                      ? "bg-zamrud-lembut font-bold text-zamrud-gelap"
                      : "bg-paper"
                  }`}
                >
                  {m.ikon}
                  {m.label}
                </button>
              ))}
              {/* Tema tinggal di sini (bukan di nav bawah): menekan
                  tombol ini tidak menutup sheet, supaya perubahan
                  tema langsung terlihat. */}
              <div className="flex min-h-11 items-center rounded-xl bg-paper">
                <TombolTema />
              </div>
              <button
                type="button"
                onClick={() => setTampilMenuLainnya(false)}
                className="min-h-11 rounded-xl px-3 py-2.5 font-semibold text-redup"
              >
                Batal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Popup "Belum ada acara" — muncul saat Pindai Foto / Tambah
          Manual ditekan padahal belum ada acara, dari tombol mana pun
          (dashboard, sidebar, sheet "+"). Tombol-tombol itu sengaja
          tidak di-disable supaya pengguna baru tidak bingung menekan
          tombol yang diam-diam tidak bereaksi. */}
      {!modePemilik && peringatanAcara !== null && (
        <PopupPanel
          label="Belum ada acara"
          onTutup={() => setPeringatanAcara(null)}
        >
          <div className="mx-auto max-w-md pb-2">
            <h2 className="font-serif text-xl font-bold">Belum ada acara</h2>
            <p className="mt-2 text-sm leading-relaxed text-redup">
              {peringatanAcara === "scan"
                ? "Pindai Foto butuh satu acara dulu."
                : "Tambah Manual butuh satu acara dulu."}{" "}
              {dSamping?.peran === "anggota"
                ? "Belum ada acara yang mengundangmu di keluarga ini. Acara yang kamu bantu tampil di sini setelah kamu menekan Gabung pada undangannya."
                : "Buat acaramu yang pertama dulu — setelah itu tombol Pindai Foto dan Tambah Manual langsung dapat dipakai untuk acara tersebut."}
            </p>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={lanjutDariPeringatanAcara}
                className="min-h-11 flex-1 rounded-xl bg-zamrud-gelap px-4 py-3 font-semibold text-di-atas-aksen"
              >
                {dSamping?.peran === "anggota" ? "Buka Akun" : "Buat Acara"}
              </button>
              <button
                type="button"
                onClick={() => setPeringatanAcara(null)}
                className="min-h-11 flex-1 rounded-xl border border-garis px-4 py-3 font-semibold text-redup"
              >
                Nanti Saja
              </button>
            </div>
          </div>
        </PopupPanel>
      )}
    </div>
  );
}
