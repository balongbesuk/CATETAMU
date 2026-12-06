import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, simpanKeluargaAktif } from "./api";
import { DetailAcara, FormulirAcara, KartuAcara } from "./Acara";
import { BannerPengumuman, HalamanAkun, NotifikasiUndangan } from "./Akun";
import { HalamanCari, HalamanRangkuman } from "./CariRangkuman";
import { HalamanPengaturan } from "./Pengaturan";
import { HalamanUndanganPublik } from "./Undangan";
import { PesanGagal } from "./components";
import { formatRupiah, formatTanggal, formatTanggalWaktu } from "./lib";

const FIELDS = actionFields<typeof Actions>();

type Tab = "dashboard" | "acara" | "cari" | "rangkuman" | "akun" | "pengaturan";

interface TujuanDetail {
  acaraId: number;
  bukaScan: boolean;
  bukaManual: boolean;
  scanId: number | null;
}

const MENU: { id: Tab; label: string }[] = [
  { id: "dashboard", label: "Dashboard" },
  { id: "acara", label: "Acara" },
  { id: "cari", label: "Cari Tamu" },
  { id: "rangkuman", label: "Rangkuman" },
  { id: "akun", label: "Akun" },
  { id: "pengaturan", label: "Pengaturan" },
];

function Dashboard({
  onBukaAcara,
  onCari,
  onAksiCepat,
  onBuatAcara,
  onBukaDraf,
  onBukaDibantu,
}: {
  onBukaAcara: (id: number) => void;
  onCari: (kata: string) => void;
  onAksiCepat: (acaraId: number, mode: "scan" | "manual") => void;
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
  if (dash.error || !dash.data) {
    return <PesanGagal pesan="Dashboard belum dapat dimuat. Coba lagi." />;
  }
  const d = dash.data;
  const acaraUtama = d.acaraTerdekat ?? d.acara[0] ?? null;

  return (
    <div>
      <BannerPengumuman />
      <NotifikasiUndangan />
      {d.peran === "anggota" && (
        <p className="mb-3 rounded-lg bg-paper p-3 text-sm leading-relaxed">
          Kamu sedang membuka keluarga <strong>{d.keluargaAktifNama}</strong>{" "}
          sebagai anggota — yang tampil hanya acara yang mengundangmu di
          keluarga ini. Acara milikmu sendiri ada di keluargamu; beralih
          lewat menu Akun.
        </p>
      )}
      <form onSubmit={kirimCari} className="flex gap-2" role="search">
        <input
          {...FIELDS.searchGuests.query}
          value={kata}
          onChange={(e) => setKata(e.target.value)}
          placeholder="Cari nama atau alamat tamu…"
          aria-label="Cari nama atau alamat tamu"
          className="min-w-0 flex-1 rounded-xl border border-garis bg-lembar px-4 py-3 text-base shadow-sm"
        />
        <button
          type="submit"
          className="rounded-xl bg-zamrud-gelap px-5 py-3 font-semibold text-white dark:text-[#10240f]"
        >
          Cari
        </button>
      </form>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={!acaraUtama}
          onClick={() => acaraUtama && onAksiCepat(acaraUtama.id, "scan")}
          className="rounded-xl bg-zamrud-gelap px-4 py-4 text-lg font-bold text-white disabled:opacity-40 dark:text-[#10240f]"
        >
          Pindai Foto
        </button>
        <button
          type="button"
          disabled={!acaraUtama}
          onClick={() => acaraUtama && onAksiCepat(acaraUtama.id, "manual")}
          className="rounded-xl border-2 border-zamrud-gelap bg-lembar px-4 py-4 text-lg font-bold text-zamrud-gelap disabled:opacity-40"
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

      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Total acara", String(d.totalAcara)],
          ["Tamu tercatat", String(d.totalCatatan)],
          ["Orang terdata", String(d.totalOrang)],
          ["Total nominal", formatRupiah(d.totalNominal)],
        ].map(([label, nilai]) => (
          <div
            key={label}
            className="rounded-xl border border-garis bg-lembar p-3"
          >
            <p className="text-xs tracking-wide text-redup uppercase">{label}</p>
            <p className="mt-1 font-serif text-xl font-bold">{nilai}</p>
          </div>
        ))}
      </div>

      <p className="mt-3 text-sm text-redup">
        Halaman scan terpakai: {d.scanTerpakai} dari{" "}
        {d.batasScanGratis.toLocaleString("id-ID")} halaman gratis.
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
          className="mt-5 rounded-xl border border-emas/60 bg-[#fdf6e9] p-4 dark:bg-[#2a2113]"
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
                  className="rounded-lg bg-zamrud-gelap px-3 py-2 text-sm font-semibold text-white dark:text-[#10240f]"
                >
                  Lanjutkan periksa
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="mt-6 flex items-center justify-between">
        <h2 className="font-serif text-2xl font-bold">
          {d.peran === "anggota" ? "Acara yang Mengundangmu" : "Acara Kamu"}
        </h2>
        <button
          type="button"
          onClick={onBuatAcara}
          className="rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-white dark:text-[#10240f]"
        >
          + Acara Baru
        </button>
      </div>
      {d.acara.length === 0 ? (
        <p className="mt-3 text-redup">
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
                  className="rounded-lg bg-zamrud-gelap px-3 py-2 text-sm font-semibold text-white dark:text-[#10240f]"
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
            className="rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-white dark:text-[#10240f]"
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
        <PesanGagal pesan="Daftar acara belum dapat dimuat. Coba lagi." />
      )}
      {dash.data && dash.data.acara.length === 0 && !tampilForm && (
        <p className="mt-3 text-redup">Belum ada acara.</p>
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
  const [kataCari, setKataCari] = useState("");
  const [tampilFormAcara, setTampilFormAcara] = useState(false);
  const [versiSesi, setVersiSesi] = useState(0);
  const [kodeUndangan, setKodeUndangan] = useState("");
  // Kode undangan digital publik (#u=KODE): tamu acara membuka undangan
  // dan mengisi RSVP tanpa login — halaman publik mengambil alih layar.
  // null = bukan mode publik; "" = mode publik tanpa kode (form kode).
  const [tokenPublik, setTokenPublik] = useState<string | null>(null);

  // Tautan undangan yang dibuka lewat pagar lokasi (#undangan=KODE)
  // diarahkan ke menu Akun dengan kodenya terisi.
  useEffect(() => {
    const cocokPublik = window.location.hash.match(/#u=([A-Za-z0-9]*)/);
    if (cocokPublik) {
      setTokenPublik((cocokPublik[1] ?? "").toUpperCase());
      return;
    }
    const cocok = window.location.hash.match(/undangan=([A-Za-z0-9]+)/);
    if (cocok?.[1]) {
      setKodeUndangan(cocok[1].toUpperCase());
      setTab("akun");
    }
  }, []);

  function bukaDetail(
    acaraId: number,
    mode?: "scan" | "manual",
    scanId?: number,
  ) {
    setDetail({
      acaraId,
      bukaScan: mode === "scan" || scanId != null,
      bukaManual: mode === "manual",
      scanId: scanId ?? null,
    });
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

  if (tokenPublik !== null) {
    return <HalamanUndanganPublik tokenAwal={tokenPublik} />;
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col bg-paper text-tinta">
      <nav
        aria-label="Menu utama"
        className="sticky top-0 z-10 hidden border-b border-garis bg-paper/95 backdrop-blur sm:block"
      >
        <div className="flex gap-1 px-3 py-2">
          {MENU.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-current={tab === m.id && !detail ? "page" : undefined}
              onClick={() => pilihTab(m.id)}
              className={`rounded-lg px-3 py-2 text-sm font-semibold whitespace-nowrap ${
                tab === m.id && !detail
                  ? "bg-zamrud-gelap text-white dark:text-[#10240f]"
                  : "text-tinta"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </nav>

      <main key={versiSesi} className="flex-1 px-4 py-5 pb-28 sm:pb-10">
        {detail ? (
          <DetailAcara
            key={`${detail.acaraId}-${detail.bukaScan}-${detail.bukaManual}-${detail.scanId ?? ""}`}
            acaraId={detail.acaraId}
            bukaScanAwal={detail.bukaScan}
            bukaManualAwal={detail.bukaManual}
            bukaDrafIdAwal={detail.scanId}
            onKembali={() => setDetail(null)}
          />
        ) : tab === "dashboard" ? (
          <>
            {tampilFormAcara ? (
              <FormulirAcara
                onSelesai={(id) => {
                  setTampilFormAcara(false);
                  bukaDetail(id);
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
              bukaDetail(id);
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
        ) : (
          <HalamanPengaturan />
        )}
      </main>

      <nav
        aria-label="Menu utama ponsel"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-garis bg-paper/97 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden"
      >
        <div className="mx-auto grid max-w-3xl grid-cols-6">
          {MENU.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-current={tab === m.id && !detail ? "page" : undefined}
              onClick={() => pilihTab(m.id)}
              className={`px-0.5 py-2.5 text-[11px] leading-tight font-semibold ${
                tab === m.id && !detail
                  ? "bg-zamrud-gelap text-white dark:text-[#10240f]"
                  : "text-tinta"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
