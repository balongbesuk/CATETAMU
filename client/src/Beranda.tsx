import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import {
  ArrowRight,
  Banknote,
  BarChart3,
  Camera,
  CircleCheck,
  FileDown,
  MailOpen,
  PenLine,
  Play,
  ScanLine,
  Search,
  ShieldCheck,
} from "lucide-react";
import type { Actions } from "../../server/src/actions";
import {
  ambilTokenSesi,
  api,
  hapusSudahMasuk,
  simpanKeluargaAktif,
  simpanSudahMasuk,
  simpanTokenSesi,
} from "./api";
import {
  FormulirKunciPemilik,
  LogoCatetamu,
  PesanGagal,
  TombolTema,
} from "./components";
import { formatRupiah, PESAN_DAFTAR_GENERIK } from "./lib";
import { FormulirLupaSandi } from "./Akun";

const FIELDS = actionFields<typeof Actions>();

const LABEL_JENIS_PAKET: Record<string, string> = {
  sekali_pakai: "Sekali pakai · per acara",
  bulanan: "Bulanan · semua acara",
  tahunan: "Tahunan · semua acara",
};

function gulirKe(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
}

// ---------- Halaman depan / website CATETAMU ----------
//
// Mengikuti mockup website yang menjadi acuan desain: bilah atas
// Beranda / Fitur / Harga / Bantuan dengan tombol Masuk & Daftar, hero
// "Buku Tamu Digital untuk Setiap Acara Keluarga", kartu contoh hasil
// pindai, kartu fitur, daftar harga dari pengaturan paket nyata, dan
// kaki halaman. Tombol Masuk/Daftar membuka HalamanMasuk; di layar kecil
// (di bawah sm) hanya tombol Daftar yang tampil — satu tombol saja —
// pengguna yang sudah punya akun tetap bisa masuk lewat tab Masuk di
// halaman itu. Pengguna yang sudah masuk di perangkat ini mendapat
// tombol Buka Dashboard.

export function HalamanDepan({
  sudahMasuk,
  onMasuk,
  onDaftar,
  onBukaDashboard,
  onBukaPembelian,
}: {
  sudahMasuk: boolean;
  onMasuk: () => void;
  onDaftar: () => void;
  onBukaDashboard: () => void;
  onBukaPembelian: () => void;
}) {
  const pengaturan = useQuery({
    queryKey: ["pengaturanDepan"],
    queryFn: () => api.getSettings({}),
  });
  const batas = pengaturan.data?.batasScanGratis ?? 1000;
  const paket = pengaturan.data?.paket ?? [];

  const fitur: { ikon: ReactNode; judul: string; isi: string }[] = [
    {
      ikon: <ScanLine className="h-6 w-6" />,
      judul: "Pindai Foto Buku Tamu",
      isi: "Unggah foto buku tamu, sistem otomatis membaca nama, alamat & nominal tulisan tangan. Hasilnya kamu periksa dan koreksi dulu sebelum tersimpan.",
    },
    {
      ikon: <PenLine className="h-6 w-6" />,
      judul: "Tambah Manual",
      isi: "Tambah data tamu secara manual jika diperlukan — untuk tamu transfer bank, undangan digital, atau yang datang tanpa tercatat di buku tamu.",
    },
    {
      ikon: <Search className="h-6 w-6" />,
      judul: "Cari Tamu & Pencocokan Pintar",
      isi: "Cari tamu berdasarkan nama dan alamat. Sistem memberi tahu bila nama mirip dengan data lama, lengkap dengan riwayat pemberiannya.",
    },
    {
      ikon: <BarChart3 className="h-6 w-6" />,
      judul: "Rangkuman Antar Acara",
      isi: "Total pemberian per orang dijumlahkan lintas acara dan tahun — hajatan tahun ini, pernikahan tahun depan — jadi tidak perlu menebak nominal balasan.",
    },
    {
      ikon: <MailOpen className="h-6 w-6" />,
      judul: "Undangan Digital & RSVP",
      isi: "Buat undangan digital dari template, bagikan lewat WhatsApp, dan terima konfirmasi kehadiran (RSVP) dari tamu tanpa mereka perlu login.",
    },
    {
      ikon: <FileDown className="h-6 w-6" />,
      judul: "Ekspor Excel, PDF & CSV",
      isi: "Unduh seluruh data keluargamu — per acara dan rangkuman per orang — sebagai berkas Excel, PDF, atau CSV untuk arsip dan keperluan lain.",
    },
  ];

  return (
    <div className="min-h-dvh bg-paper text-tinta">
      <header className="sticky top-0 z-10 border-b border-garis bg-lembar/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <LogoCatetamu />
          <nav
            aria-label="Menu halaman depan"
            className="order-3 flex w-full gap-1 sm:order-2 sm:w-auto sm:flex-1 sm:justify-center"
          >
            {(
              [
                ["beranda", "Beranda"],
                ["fitur", "Fitur"],
                ["harga", "Harga"],
                ["bantuan", "Bantuan"],
                ["faq", "FAQ"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => gulirKe(id)}
                aria-current={id === "beranda" ? "page" : undefined}
                className={`rounded-lg px-3 py-2 text-sm font-semibold ${
                  id === "beranda"
                    ? "text-zamrud-gelap underline decoration-2 underline-offset-4"
                    : "text-tinta"
                }`}
              >
                {label}
              </button>
            ))}
          </nav>
          <div className="order-2 ml-auto flex items-center gap-1 sm:order-3 sm:ml-0 sm:gap-2">
            <TombolTema ikonSaja />
            {sudahMasuk ? (
              <button
                type="button"
                onClick={onBukaDashboard}
                className="rounded-xl bg-zamrud-gelap px-3 py-2.5 font-semibold text-di-atas-aksen sm:px-5"
              >
                Buka Dashboard
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onMasuk}
                  className="hidden rounded-xl border-2 border-zamrud-gelap px-3 py-2 font-semibold text-zamrud-gelap sm:block sm:px-5"
                >
                  Masuk
                </button>
                <button
                  type="button"
                  onClick={onDaftar}
                  className="rounded-xl bg-zamrud-gelap px-3 py-2 font-semibold text-di-atas-aksen sm:px-5"
                >
                  Daftar
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="beranda" className="mx-auto w-full max-w-6xl px-4">
        {/* Hero */}
        <section className="grid items-center gap-8 py-10 lg:grid-cols-2 lg:py-14">
          <div>
            <h1 className="text-4xl leading-tight font-extrabold tracking-tight sm:text-5xl">
              Buku Tamu Digital untuk Setiap Acara Keluarga
            </h1>
            <p className="mt-4 max-w-xl text-lg leading-relaxed text-redup">
              Pindai foto buku tamu secara otomatis, cari nominal sumbangan,
              dan lihat rangkuman antar acara dalam satu tempat. Mudah, aman,
              dan ramah untuk keluarga Indonesia.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={sudahMasuk ? onBukaDashboard : onDaftar}
                className="flex items-center gap-2 rounded-xl bg-zamrud-gelap px-6 py-3.5 text-lg font-bold text-di-atas-aksen"
              >
                <ArrowRight className="h-5 w-5" />
                {sudahMasuk ? "Buka Dashboard" : "Mulai Gratis"}
              </button>
              <button
                type="button"
                onClick={() => gulirKe("contoh")}
                className="flex items-center gap-2 rounded-xl border-2 border-zamrud-gelap bg-lembar px-6 py-3 text-lg font-bold text-zamrud-gelap"
              >
                <Play className="h-5 w-5" />
                Lihat Contoh
              </button>
            </div>
            <ul className="mt-6 flex flex-col gap-2 text-sm font-medium">
              <li className="flex items-center gap-2">
                <CircleCheck className="h-5 w-5 shrink-0 text-zamrud" />
                Gratis {batas.toLocaleString("id-ID")} halaman pindai pertama
              </li>
              <li className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 shrink-0 text-zamrud" />
                Data tiap keluarga tersimpan terpisah dan tidak tercampur
              </li>
              <li className="flex items-center gap-2">
                <CircleCheck className="h-5 w-5 shrink-0 text-zamrud" />
                Tanpa instal aplikasi — cukup dari peramban HP
              </li>
            </ul>
          </div>

          {/* Kartu contoh hasil pindai, meniru panel pada mockup website. */}
          <div id="contoh" className="rounded-3xl bg-zamrud-lembut/50 p-5 sm:p-8">
            <div className="mx-auto max-w-sm rounded-2xl border border-garis bg-lembar p-5 shadow-lg">
              <div className="flex flex-col items-center gap-2 rounded-xl bg-zamrud-lembut/60 px-4 py-5">
                <Camera className="h-9 w-9 text-zamrud-gelap" />
                <span className="rounded-full bg-zamrud-gelap px-3 py-1 text-xs font-semibold text-di-atas-aksen">
                  Pindai Foto Buku Tamu
                </span>
              </div>
              <ul className="mt-4 flex flex-col gap-3">
                {[
                  ["Hadi Wijaya", "Rp 200.000"],
                  ["Siti & Andi", "Rp 500.000"],
                ].map(([nama, nominal]) => (
                  <li
                    key={nama}
                    className="flex items-baseline justify-between gap-3"
                  >
                    <span>
                      <span className="block font-bold">{nama}</span>
                      <span className="block text-sm text-redup">{nominal}</span>
                    </span>
                    <span className="flex items-center gap-1 text-sm font-medium text-zamrud">
                      <CircleCheck className="h-4 w-4" /> Hadir
                    </span>
                  </li>
                ))}
                <li className="text-sm text-redup">dan 10 tamu lainnya</li>
              </ul>
              <div className="mt-4 rounded-xl bg-zamrud-lembut p-3 text-sm">
                <p className="font-bold">Total Terdeteksi:</p>
                <p>12 Tamu | Total: Rp 2.850.000</p>
              </div>
              <p className="mt-3 text-center text-xs text-redup">
                Contoh tampilan hasil pindai — bukan data asli.
              </p>
            </div>
          </div>
        </section>

        {/* Fitur */}
        <section id="fitur" className="scroll-mt-24 py-8">
          <h2 className="text-center text-2xl font-extrabold tracking-tight sm:text-3xl">
            Fitur Utama untuk Mengelola Buku Tamu Lebih Mudah
          </h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {fitur.map((f) => (
              <article
                key={f.judul}
                className="rounded-2xl border border-garis bg-lembar p-5 shadow-sm"
              >
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-zamrud-lembut text-zamrud-gelap">
                  {f.ikon}
                </span>
                <h3 className="mt-3 text-xl font-bold">{f.judul}</h3>
                <p className="mt-1 leading-relaxed text-redup">{f.isi}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Harga */}
        <section id="harga" className="scroll-mt-24 py-8">
          <h2 className="text-center text-2xl font-extrabold tracking-tight sm:text-3xl">
            Harga — Mulai Gratis, Berbayar Bila Perlu
          </h2>
          <p className="mx-auto mt-2 max-w-2xl text-center leading-relaxed text-redup">
            Pindai buku tamu gratis untuk {batas.toLocaleString("id-ID")}{" "}
            halaman pertama. Lewat dari itu, pilih paket berbayar — pembayaran
            via transfer bank dan diverifikasi manual oleh pemilik aplikasi.
            Datamu tetap tersimpan walau masa paket berakhir.
          </p>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <article className="flex flex-col rounded-2xl border-2 border-zamrud-gelap bg-lembar p-5 shadow-sm">
              <h3 className="text-lg font-bold">Gratis</h3>
              <p className="mt-2 font-serif text-3xl font-extrabold">Rp 0</p>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-redup">
                {batas.toLocaleString("id-ID")} halaman pindai pertama, tambah
                manual, cari tamu, rangkuman, dan ekspor — tanpa batas waktu.
              </p>
              <button
                type="button"
                onClick={sudahMasuk ? onBukaDashboard : onDaftar}
                className="mt-4 w-full rounded-xl bg-zamrud-gelap px-4 py-2.5 font-semibold text-di-atas-aksen"
              >
                {sudahMasuk ? "Buka Dashboard" : "Mulai Gratis"}
              </button>
            </article>
            {paket.map((p) => (
              <article
                key={p.nama}
                className="flex flex-col rounded-2xl border border-garis bg-lembar p-5 shadow-sm"
              >
                <h3 className="text-lg font-bold">{p.nama}</h3>
                {p.harga !== null ? (
                  <p className="mt-2 font-serif text-3xl font-extrabold">
                    {formatRupiah(p.harga)}
                  </p>
                ) : (
                  <p className="mt-2 text-base font-semibold text-redup">
                    Harga menyusul — hubungi pemilik
                  </p>
                )}
                <p className="mt-1 text-sm font-medium text-zamrud">
                  {LABEL_JENIS_PAKET[p.jenis] ?? p.jenis}
                  {p.masaHari ? ` · berlaku ${p.masaHari} hari` : ""}
                </p>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-redup">
                  {p.keterangan}
                </p>
                <button
                  type="button"
                  onClick={onBukaPembelian}
                  className="mt-4 w-full rounded-xl bg-zamrud-gelap px-4 py-2.5 font-semibold text-di-atas-aksen"
                >
                  {p.harga === null ? "Ajukan pembelian" : "Pilih paket ini"}
                </button>
              </article>
            ))}
          </div>
          {pengaturan.isPending && (
            <p role="status" className="mt-3 text-center text-sm text-redup">
              Memuat daftar paket…
            </p>
          )}
        </section>

        {/* Bantuan */}
        <section id="bantuan" className="scroll-mt-24 py-8">
          <h2 className="text-center text-2xl font-extrabold tracking-tight sm:text-3xl">
            Bantuan
          </h2>
          <div className="mx-auto mt-6 grid max-w-4xl gap-4 sm:grid-cols-3">
            {[
              [
                "1. Buat acara & pindai",
                "Buat acaramu, lalu foto halaman buku tamu satu per satu. Periksa hasil bacaan di tabel pratinjau, koreksi bila perlu, lalu konfirmasi.",
              ],
              [
                "2. Cari & rangkum",
                "Kapan pun ada acara baru, cari nama tamu untuk melihat berapa nominal yang pernah ia berikan di acara-acara sebelumnya.",
              ],
              [
                "3. Butuh dibantu?",
                "Di dalam aplikasi, menu Pengaturan → Bantuan & Dukungan membuka tiket ke pemilik aplikasi. Melihat datamu hanya terjadi atas persetujuanmu di dalam tiket.",
              ],
            ].map(([judul, isi]) => (
              <article
                key={judul}
                className="rounded-2xl border border-garis bg-lembar p-5 shadow-sm"
              >
                <h3 className="font-bold">{judul}</h3>
                <p className="mt-1 text-sm leading-relaxed text-redup">{isi}</p>
              </article>
            ))}
          </div>
          <div className="mx-auto max-w-4xl">
            <section
              aria-label="Diundang ke sebuah acara"
              className="mt-4 rounded-xl border border-garis bg-lembar p-4"
            >
              <h3 className="font-serif text-lg font-bold">
                Diundang ke Sebuah Acara?
              </h3>
              <p className="mt-1 text-sm text-redup leading-relaxed">
                Ketuk tautan undangan yang dibagikan pengundang — undangan
                langsung terbuka dan kamu dapat mengisi konfirmasi
                kehadiran (RSVP) tanpa perlu masuk dan tanpa akun
                CATETAMU. Tidak ada kode yang perlu diketik.
              </p>
            </section>
          </div>
        </section>

        {/* Pertanyaan yang sering ditanyakan — jawaban dari copy yang
            sudah ada di halaman ini dan di dalam aplikasi. */}
        <section id="faq" className="scroll-mt-24 py-8">
          <h2 className="text-center text-2xl font-extrabold tracking-tight sm:text-3xl">
            Pertanyaan yang Sering Ditanyakan
          </h2>
          <div className="mx-auto mt-6 flex max-w-3xl flex-col gap-3">
            {[
              [
                "Apakah data keluargaku tercampur dengan keluarga lain?",
                "Tidak. Data tiap keluarga tersimpan terpisah dan tidak tercampur dengan keluarga lain.",
              ],
              [
                "Berapa halaman pindai yang gratis?",
                `Pindai buku tamu gratis untuk ${batas.toLocaleString("id-ID")} halaman pertama. Lewat dari itu, pilih paket berbayar — pembayaran via transfer bank dan diverifikasi manual oleh pemilik aplikasi.`,
              ],
              [
                "Apakah CATETAMU harus diinstal?",
                "Tidak. CATETAMU cukup dibuka dari peramban HP — tanpa instal aplikasi. Bila mau, aplikasi juga bisa dipasang ke layar utama dari Pengaturan → Pasang aplikasi.",
              ],
              [
                "Bagaimana tamu mengisi konfirmasi kehadiran (RSVP)?",
                "Ketuk tautan undangan yang dibagikan pengundang — undangan langsung terbuka dan tamu dapat mengisi konfirmasi kehadiran tanpa perlu masuk dan tanpa akun CATETAMU.",
              ],
              [
                "Bagaimana cara membayar paket berbayar?",
                "Pembayaran dilakukan via transfer bank dan diverifikasi manual oleh pemilik aplikasi. Harga paket yang belum diatur diajukan dulu — pemilik menghubungimu dengan nominalnya sebelum kamu transfer.",
              ],
              [
                "Apakah dataku hilang setelah paket berakhir?",
                "Tidak. Setelah masa berlaku paket berakhir, seluruh datamu tetap tersimpan dan tidak terhapus — hanya scan baru yang kembali mengikuti batas gratis sampai paket diperpanjang atau dibeli lagi.",
              ],
            ].map(([tanya, jawab]) => (
              <details
                key={tanya}
                className="rounded-2xl border border-garis bg-lembar p-4 shadow-sm"
              >
                <summary className="cursor-pointer font-bold">{tanya}</summary>
                <p className="mt-2 text-sm leading-relaxed text-redup">
                  {jawab}
                </p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <footer className="mt-6 border-t border-garis bg-zamrud-lembut/40">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-sm text-redup">
          <span className="flex items-center gap-2 font-semibold text-tinta">
            <Banknote className="h-4 w-4 text-zamrud" />© 2026 CATETAMU —
            buku tamu digital untuk acara keluarga.
          </span>
          <span>Data tiap keluarga terpisah · Ekspor Excel/PDF/CSV tersedia</span>
          <span>
            Butuh bantuan? Di dalam aplikasi, buka Pengaturan → Bantuan
            &amp; Dukungan untuk menghubungi pemilik aplikasi.
          </span>
        </div>
      </footer>
    </div>
  );
}

// ---------- Halaman masuk / daftar ----------
//
// Halaman login penuh mengikuti rujukan mockup website (tombol Masuk /
// Daftar): kartu terpusat berisi formulir masuk atau daftar akun.
// Pemilik perangkat ini juga dapat masuk tanpa akun — mode pemilik
// perangkat yang sama seperti sebelumnya, atas data keluarga bawaan
// di perangkat ini — agar data lama tetap terjangkau.

export function HalamanMasuk({
  modeAwal,
  pesanAwal,
  onBerhasil,
  onKembali,
}: {
  modeAwal: "masuk" | "daftar";
  pesanAwal?: string;
  onBerhasil: () => void;
  onKembali: () => void;
}) {
  const queryClient = useQueryClient();
  const akun = useQuery({
    queryKey: ["akunSaya"],
    queryFn: () => api.getMyAccount({}),
  });
  const [mode, setMode] = useState<"masuk" | "daftar" | "lupa">(modeAwal);
  const [nama, setNama] = useState("");
  const [email, setEmail] = useState("");
  const [kataSandi, setKataSandi] = useState("");
  const [namaKeluarga, setNamaKeluarga] = useState("");
  const [pesanError, setPesanError] = useState(pesanAwal ?? "");

  // Pesan dari gerbang (mis. "Sesi berakhir, silakan masuk lagi.")
  // dapat tiba setelah halaman ini dirender.
  useEffect(() => {
    if (pesanAwal) setPesanError(pesanAwal);
  }, [pesanAwal]);

  function setelahMasuk(token: string) {
    simpanTokenSesi(token);
    simpanKeluargaAktif(null);
    simpanSudahMasuk();
    setPesanError("");
    void queryClient.invalidateQueries();
    onBerhasil();
  }

  const masuk = useMutation({
    mutationFn: api.loginAccount,
    onSuccess: (d) => setelahMasuk(d.token),
    onError: (e) =>
      setPesanError(e instanceof Error ? e.message : "Gagal masuk. Coba lagi."),
  });
  const daftar = useMutation({
    mutationFn: api.registerAccount,
    onSuccess: (d) => {
      // Token null = email sudah terdaftar: server sengaja menjawab
      // 200 seperti pendaftaran berhasil (anti-enumerasi) — tampilkan
      // pesan generik, jangan masuk.
      if (!d.token) {
        setPesanError(PESAN_DAFTAR_GENERIK);
        return;
      }
      setelahMasuk(d.token);
    },
    onError: (e) =>
      setPesanError(e instanceof Error ? e.message : "Pendaftaran gagal."),
  });
  const keluar = useMutation({
    mutationFn: () => api.logoutAccount({ tokenSesi: ambilTokenSesi() ?? "" }),
    onSettled: () => {
      simpanTokenSesi(null);
      simpanKeluargaAktif(null);
      // Penanda "pernah masuk" ikut dihapus: kalau tidak, kunjungan
      // berikutnya masih dianggap sudah masuk (lihat hapusSudahMasuk).
      hapusSudahMasuk();
      void queryClient.invalidateQueries();
    },
  });

  function kirim(e: FormEvent) {
    e.preventDefault();
    setPesanError("");
    if (mode === "masuk") {
      masuk.mutate({ email: email.trim(), kataSandi });
      return;
    }
    if (nama.trim().length === 0) {
      setPesanError("Nama wajib diisi.");
      return;
    }
    if (namaKeluarga.trim().length === 0) {
      setPesanError("Nama keluargamu wajib diisi.");
      return;
    }
    if (kataSandi.length < 6) {
      setPesanError("Kata sandi minimal 6 karakter.");
      return;
    }
    daftar.mutate({
      nama: nama.trim(),
      email: email.trim(),
      kataSandi,
      namaKeluarga: namaKeluarga.trim(),
    });
  }

  // Tombol "Masuk sebagai Pemilik Perangkat" dihapus: di server publik
  // tombol itu menyesatkan — ia hanya menulis penanda di peramban
  // tanpa sesi apa pun, sehingga data tetap tidak bisa dibuka.
  // Satu-satunya jalan masuk di situs publik adalah akun (di atas)
  // atau kunci pemilik aplikasi (di bawah).
  const kelasInput =
    "mt-1 w-full rounded-xl border border-garis bg-paper px-4 py-3 text-base";

  return (
    <div className="flex min-h-dvh flex-col bg-zamrud-lembut/40 text-tinta">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-4">
        <LogoCatetamu />
        <div className="flex items-center gap-2">
          <TombolTema ikonSaja />
          <button
            type="button"
            onClick={onKembali}
            className="rounded-xl border border-garis bg-lembar px-4 py-2 text-sm font-semibold"
          >
            ← Website
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 pb-16">
        <div className="rounded-3xl border border-garis bg-lembar p-6 shadow-xl sm:p-8">
          <h1 className="text-center text-3xl font-extrabold tracking-tight">
            {mode === "masuk" ? "Selamat Datang" : mode === "lupa" ? "Lupa Kata Sandi" : "Buat Akun CATETAMU"}
          </h1>
          <p className="mt-2 text-center leading-relaxed text-redup">
            {mode === "masuk"
              ? "Masuk untuk melanjutkan ke dashboard keluargamu."
              : mode === "lupa"
                ? "Kami kirim tautan reset ke email akunmu."
                : "Daftar gratis — keluargamu mendapat ruang datanya sendiri, terpisah dari keluarga lain."}
          </p>

          {akun.data?.masuk ? (
            <div className="mt-6">
              <p role="status" className="rounded-xl bg-zamrud-lembut/60 p-4 leading-relaxed">
                Kamu sudah masuk sebagai{" "}
                <strong>{akun.data.profil?.nama}</strong> (
                {akun.data.profil?.email}) — pemilik{" "}
                {akun.data.profil?.keluargaNama}.
              </p>
              <button
                type="button"
                onClick={() => {
                  simpanSudahMasuk();
                  onBerhasil();
                }}
                className="mt-4 w-full rounded-xl bg-zamrud-gelap px-4 py-3.5 text-lg font-bold text-di-atas-aksen"
              >
                Buka Dashboard
              </button>
              <button
                type="button"
                disabled={keluar.isPending}
                onClick={() => keluar.mutate()}
                className="mt-2 w-full rounded-xl border border-garis px-4 py-2.5 font-semibold disabled:opacity-50"
              >
                Keluar dari akun ini
              </button>
            </div>
          ) : (
            <>
              {mode === "lupa" ? (
                <FormulirLupaSandi
                  emailAwal={email}
                  kelasInput={kelasInput}
                  onKembali={() => setMode("masuk")}
                />
              ) : (
                <>
              <div
                className="mt-6 grid grid-cols-2 gap-1 rounded-xl bg-paper p-1"
                role="tablist"
                aria-label="Masuk atau daftar"
              >
                {(
                  [
                    ["masuk", "Masuk"],
                    ["daftar", "Daftar"],
                  ] as const
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    role="tab"
                    aria-selected={mode === m}
                    onClick={() => {
                      setMode(m);
                      setPesanError("");
                    }}
                    className={`rounded-lg px-4 py-2.5 font-semibold ${
                      mode === m
                        ? "bg-zamrud-gelap text-di-atas-aksen"
                        : "text-tinta"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <form
                onSubmit={kirim}
                aria-label={
                  mode === "masuk" ? "Formulir masuk" : "Formulir daftar"
                }
                className="mt-4"
              >
                {mode === "daftar" && (
                  <>
                    <label className="block text-sm font-medium">
                      Nama kamu
                      <input
                        {...FIELDS.registerAccount.nama}
                        aria-label="Nama kamu"
                        value={nama}
                        onChange={(e) => setNama(e.target.value)}
                        className={kelasInput}
                      />
                    </label>
                    <label className="mt-3 block text-sm font-medium">
                      Nama keluargamu
                      <input
                        {...FIELDS.registerAccount.namaKeluarga}
                        aria-label="Nama keluargamu"
                        value={namaKeluarga}
                        onChange={(e) => setNamaKeluarga(e.target.value)}
                        placeholder="mis. Keluarga Budi"
                        className={kelasInput}
                      />
                    </label>
                  </>
                )}
                <label className="mt-3 block text-sm font-medium">
                  Email
                  <input
                    type="email"
                    aria-label="Email akun"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={kelasInput}
                  />
                </label>
                <label className="mt-3 block text-sm font-medium">
                  Kata sandi
                  <input
                    type="password"
                    aria-label="Kata sandi akun"
                    autoComplete={
                      mode === "masuk" ? "current-password" : "new-password"
                    }
                    value={kataSandi}
                    onChange={(e) => setKataSandi(e.target.value)}
                    className={kelasInput}
                  />
                </label>
                {pesanError && <PesanGagal pesan={pesanError} />}
                <button
                  type="submit"
                  disabled={masuk.isPending || daftar.isPending}
                  className="mt-5 w-full rounded-xl bg-zamrud-gelap px-4 py-3.5 text-lg font-bold text-di-atas-aksen disabled:opacity-50"
                >
                  {mode === "masuk" ? "Masuk" : "Daftar & Masuk"}
                </button>
                {mode === "masuk" && (
                  <button
                    type="button"
                    onClick={() => setMode("lupa")}
                    className="mt-3 w-full text-center text-sm font-semibold text-zamrud-gelap underline"
                  >
                    Lupa kata sandi?
                  </button>
                )}
              </form>
                </>
              )}

              <div
                className="mt-6 border-t border-garis pt-4"
                aria-label="Masuk sebagai pemilik aplikasi"
              >
                <p className="text-center text-sm leading-relaxed text-redup">
                  Di situs publik ini, data hanya dapat dibuka setelah
                  masuk dengan akun di atas. Tanpa akun, tidak ada data
                  yang dapat dibuka — termasuk data keluarga bawaan
                  perangkat.
                </p>
                <details className="mt-3">
                  <summary className="cursor-pointer text-center text-sm font-semibold text-zamrud-gelap">
                    Saya pemilik aplikasi (server) — buka Panel Pemilik
                  </summary>
                  <FormulirKunciPemilik />
                </details>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
