import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent, type PointerEvent, type ReactNode } from "react";
import { X } from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import { SeksiUndanganAcara } from "./Akun";
import { LABEL_RSVP, SeksiUndanganDigital } from "./Undangan";
import { PesanGagal, PilihanKandidat, type Kandidat } from "./components";
import { ScanFlow } from "./ScanFlow";
import {
LABEL_JENIS,
formatKetikNominal,
formatRupiah,
formatTanggal,
formatTanggalWaktu,
NOMINAL_BAWAAN,
parseNominal,
unduhBase64,
unduhTeks,
} from "./lib";

const FIELDS = actionFields<typeof Actions>();

type AcaraRingkas = ApiResponse<typeof api, "getDashboard">["acara"][number];
type Catatan = ApiResponse<typeof api, "getEventDetail">["catatan"][number];

const JENIS_LIST = [
  "hajatan",
  "khitanan",
  "pernikahan",
  "ulang_tahun",
  "lainnya",
] as const;
type Jenis = (typeof JENIS_LIST)[number];

// ---------- Formulir acara ----------

export function FormulirAcara({
  awal,
  onSelesai,
  onBatal,
}: {
  awal?: {
    id: number;
    nama: string;
    jenis: Jenis;
    tanggal: string;
    lokasi: string | null;
    catatan: string | null;
  };
  onSelesai: (id: number) => void;
  onBatal: () => void;
}) {
  const [nama, setNama] = useState(awal?.nama ?? "");
  const [jenis, setJenis] = useState<Jenis>(awal?.jenis ?? "hajatan");
  const [tanggal, setTanggal] = useState(awal?.tanggal ?? "");
  const [lokasi, setLokasi] = useState(awal?.lokasi ?? "");
  const [catatan, setCatatan] = useState(awal?.catatan ?? "");
  const [galat, setGalat] = useState("");

  const buat = useMutation({
    mutationFn: api.createEvent,
    onSuccess: (d) => onSelesai(d.id),
    onError: (e) =>
      setGalat(e instanceof Error ? e.message : "Acara gagal disimpan."),
  });
  const ubah = useMutation({
    mutationFn: api.updateEvent,
    onSuccess: () => awal && onSelesai(awal.id),
    onError: (e) =>
      setGalat(e instanceof Error ? e.message : "Acara gagal disimpan."),
  });

  function kirim(e: FormEvent) {
    e.preventDefault();
    const kesalahan =
      nama.trim().length === 0
        ? "Nama acara wajib diisi."
        : tanggal.length === 0
          ? "Tanggal acara wajib diisi."
          : "";
    setGalat(kesalahan);
    if (kesalahan) return;
    const payload = {
      nama: nama.trim(),
      jenis,
      tanggal,
      lokasi: lokasi.trim() || undefined,
      catatan: catatan.trim() || undefined,
    };
    if (awal) ubah.mutate({ id: awal.id, ...payload });
    else buat.mutate(payload);
  }

  return (
    <form
      onSubmit={kirim}
      className="rounded-xl border border-garis bg-lembar p-4"
      aria-label={awal ? "Ubah acara" : "Buat acara baru"}
    >
      <h3 className="font-serif text-xl font-bold">
        {awal ? "Ubah Acara" : "Acara Baru"}
      </h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="block text-sm sm:col-span-2">
          Nama acara
          <input
            {...FIELDS.createEvent.nama}
            aria-label="Nama acara"
            value={nama}
            onChange={(e) => setNama(e.target.value)}
            placeholder="mis. Khitanan Rizki, Pernikahan Sari & Budi"
            className="mt-1 w-full rounded-md border border-garis bg-lembar px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          Jenis acara
          <select
            aria-label="Jenis acara"
            value={jenis}
            onChange={(e) => setJenis(e.target.value as Jenis)}
            className="mt-1 w-full rounded-md border border-garis bg-lembar px-3 py-2"
          >
            {JENIS_LIST.map((j) => (
              <option key={j} value={j}>
                {LABEL_JENIS[j]}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          Tanggal acara
          <input
            type="date"
            aria-label="Tanggal acara"
            value={tanggal}
            onChange={(e) => setTanggal(e.target.value)}
            className="mt-1 w-full rounded-md border border-garis bg-lembar px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          Lokasi <span className="text-redup">(boleh kosong)</span>
          <input
            {...FIELDS.createEvent.lokasi}
            aria-label="Lokasi acara"
            value={lokasi}
            onChange={(e) => setLokasi(e.target.value)}
            className="mt-1 w-full rounded-md border border-garis bg-lembar px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          Catatan <span className="text-redup">(boleh kosong)</span>
          <input
            {...FIELDS.createEvent.catatan}
            aria-label="Catatan acara"
            value={catatan}
            onChange={(e) => setCatatan(e.target.value)}
            className="mt-1 w-full rounded-md border border-garis bg-lembar px-3 py-2"
          />
        </label>
      </div>
      {galat && <PesanGagal pesan={galat} />}
      <div className="mt-4 flex gap-2">
        <button
          type="submit"
          disabled={buat.isPending || ubah.isPending}
          className="rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-di-atas-aksen disabled:opacity-50"
        >
          Simpan Acara
        </button>
        <button
          type="button"
          onClick={onBatal}
          className="rounded-lg border border-garis px-4 py-2"
        >
          Batal
        </button>
      </div>
    </form>
  );
}

// ---------- Daftar acara ----------

export function KartuAcara({
  acara,
  onBuka,
}: {
  acara: AcaraRingkas;
  onBuka: (id: number) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onBuka(acara.id)}
      className="w-full rounded-xl border border-garis bg-lembar p-4 text-left"
    >
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-lg font-bold">{acara.nama}</span>
        <span className="text-sm whitespace-nowrap text-redup">
          {formatTanggal(acara.tanggal)}
        </span>
      </span>
      <span className="mt-1 block text-sm text-redup">
        {LABEL_JENIS[acara.jenis]}
        {acara.lokasi ? ` · ${acara.lokasi}` : ""} · {acara.jumlahTamu} tamu
        tercatat
      </span>
      <span className="mt-1 block text-base font-semibold text-emas">
        {formatRupiah(acara.totalNominal)}
      </span>
    </button>
  );
}

// ---------- Detail acara ----------

// Popup (modal) untuk panel Pindai Foto / Tambah Manual: pola yang sama
// dengan popup "Belum ada acara" di App.tsx — backdrop gelap, di bawah
// sm jadi lembar dari bawah, di atasnya jadi modal tengah. Isi yang
// panjang di-scroll di dalam popup, bukan halaman; tombol × di header
// selalu terlihat. Tombol × / backdrop memanggil onTutup yang sama
// dengan tombol Tutup di dalam isi.
export function PopupPanel({
  label,
  onTutup,
  children,
}: {
  label: string;
  onTutup: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const tekanLuar = useRef(false);

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg || dlg.open) return;
    dlg.showModal();
    return () => {
      if (dlg.open) dlg.close();
    };
  }, []);

  function diLuar(e: PointerEvent<HTMLDialogElement>): boolean {
    const r = e.currentTarget.getBoundingClientRect();
    return (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    );
  }

  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        onTutup();
      }}
      onPointerDown={(e) => {
        tekanLuar.current = diLuar(e);
      }}
      onPointerUp={(e) => {
        if (tekanLuar.current && diLuar(e)) onTutup();
        tekanLuar.current = false;
      }}
      className="m-auto mt-auto mb-0 w-full max-w-3xl rounded-t-3xl border border-garis bg-lembar p-0 text-tinta shadow-lg sm:my-auto sm:rounded-2xl open:flex open:max-h-[92dvh] open:flex-col"
    >
      <div className="flex shrink-0 justify-end px-4 pt-4">
        <button
          type="button"
          aria-label="Tutup"
          onClick={onTutup}
          className="flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-garis"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4">
        {children}
      </div>
    </dialog>
  );
}

function BarisCatatan({
  catatan,
  onUbah,
}: {
  catatan: Catatan;
  onUbah: () => void;
}) {
  const queryClient = useQueryClient();
  const [sedangUbah, setSedangUbah] = useState(false);
  const [nama, setNama] = useState(catatan.nama);
  const [alamat, setAlamat] = useState(catatan.alamat);
  const [nominalTeks, setNominalTeks] = useState(
    catatan.nominal.toLocaleString("id-ID"),
  );
  const [yakinHapus, setYakinHapus] = useState(false);
  const [galat, setGalat] = useState("");

  const simpan = useMutation({
    mutationFn: api.updateEntry,
    onSuccess: () => {
      setSedangUbah(false);
      onUbah();
      void queryClient.invalidateQueries();
    },
    onError: (e) =>
      setGalat(e instanceof Error ? e.message : "Perubahan gagal disimpan."),
  });
  const hapus = useMutation({
    mutationFn: (id: number) => api.deleteEntry({ id }),
    onSuccess: () => {
      onUbah();
      void queryClient.invalidateQueries();
    },
    onError: (e) =>
      setGalat(e instanceof Error ? e.message : "Catatan gagal dihapus."),
  });

  if (!sedangUbah) {
    return (
      <li className="flex items-start justify-between gap-3 py-3">
        <div className="min-w-0">
          <p className="font-medium break-words">{catatan.nama}</p>
          <p className="text-sm break-words text-redup">{catatan.alamat}</p>
          <p className="text-xs text-redup">
            Diinput oleh {catatan.penginputNama ?? "pemilik acara"}
          </p>
          {catatan.rsvpStatus && (
            <p className="text-xs font-medium text-zamrud">
              Tamu undangan digital · RSVP:{" "}
              {LABEL_RSVP[catatan.rsvpStatus] ?? catatan.rsvpStatus}
            </p>
          )}
          {galat && <PesanGagal pesan={galat} />}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="font-semibold whitespace-nowrap">
            {formatRupiah(catatan.nominal)}
          </span>
          {!catatan.bolehUbah && (
            <span className="text-xs text-redup">
              Hanya penginputnya yang dapat mengubah
            </span>
          )}
          {catatan.bolehUbah && (
          <span className="flex gap-1">
            <button
              type="button"
              aria-label={`Ubah catatan ${catatan.nama}`}
              onClick={() => {
                setNama(catatan.nama);
                setAlamat(catatan.alamat);
                setNominalTeks(catatan.nominal.toLocaleString("id-ID"));
                setGalat("");
                setSedangUbah(true);
              }}
              className="rounded-md border border-garis px-3 py-2.5 text-sm"
            >
              Ubah
            </button>
            {yakinHapus ? (
              <button
                type="button"
                aria-label={`Yakin hapus catatan ${catatan.nama}`}
                onClick={() => hapus.mutate(catatan.id)}
                className="rounded-md border border-bahaya px-3 py-2.5 text-sm font-semibold text-bahaya"
              >
                Yakin hapus?
              </button>
            ) : (
              <button
                type="button"
                aria-label={`Hapus catatan ${catatan.nama}`}
                onClick={() => setYakinHapus(true)}
                className="rounded-md border border-garis px-3 py-2.5 text-sm text-bahaya"
              >
                Hapus
              </button>
            )}
          </span>
          )}
        </div>
      </li>
    );
  }

  return (
    <li className="py-3">
      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_150px]">
        <label className="block text-sm">
          Nama
          <input
            {...FIELDS.updateEntry.nama}
            aria-label={`Nama untuk catatan ${catatan.nama}`}
            value={nama}
            onChange={(e) => setNama(e.target.value)}
            className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
          />
        </label>
        <label className="block text-sm">
          Alamat
          <input
            {...FIELDS.updateEntry.alamat}
            aria-label={`Alamat untuk catatan ${catatan.nama}`}
            value={alamat}
            onChange={(e) => setAlamat(e.target.value)}
            className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
          />
        </label>
        <label className="block text-sm">
          Nominal (Rp)
          <input
            inputMode="numeric"
            aria-label={`Nominal untuk catatan ${catatan.nama}`}
            value={nominalTeks}
            onChange={(e) => setNominalTeks(formatKetikNominal(e.target.value))}
            className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
          />
        </label>
      </div>
      {galat && <PesanGagal pesan={galat} />}
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          onClick={() => {
            const nominal = parseNominal(nominalTeks);
            const kesalahan =
              nama.trim().length === 0 || alamat.trim().length === 0
                ? "Nama dan alamat wajib diisi."
                : nominal === null
                  ? "Nominal harus berupa angka."
                  : "";
            setGalat(kesalahan);
            if (kesalahan || nominal === null) return;
            simpan.mutate({
              id: catatan.id,
              nama: nama.trim(),
              alamat: alamat.trim(),
              nominal,
            });
          }}
          disabled={simpan.isPending}
          className="rounded-lg bg-zamrud-gelap px-3 py-2 text-sm font-semibold text-di-atas-aksen disabled:opacity-50"
        >
          Simpan perubahan
        </button>
        <button
          type="button"
          onClick={() => setSedangUbah(false)}
          className="rounded-lg border border-garis px-3 py-2 text-sm"
        >
          Batal
        </button>
      </div>
    </li>
  );
}

function FormulirManual({
  acaraId,
  nilaiAwal,
  onUbahNilai,
  onTersimpan,
}: {
  acaraId: number;
  /** Ketikan terakhir (dari induk) — dipulihkan saat popup dibuka lagi. */
  nilaiAwal: { nama: string; alamat: string; nominalTeks: string };
  /** Dipanggil tiap ketikan berubah, supaya induk menyimpan drafnya. */
  onUbahNilai: (v: { nama: string; alamat: string; nominalTeks: string }) => void;
  onTersimpan: () => void;
}) {
  const [nama, setNama] = useState(nilaiAwal.nama);
  const [alamat, setAlamat] = useState(nilaiAwal.alamat);
  const [nominalTeks, setNominalTeks] = useState(nilaiAwal.nominalTeks);
  const [kandidat, setKandidat] = useState<Kandidat[] | null>(null);
  const [tautan, setTautan] = useState<number | null>(null);
  const [galat, setGalat] = useState("");
  const [sukses, setSukses] = useState("");

  const cekCocok = useMutation({
    mutationFn: api.findMatches,
    onError: (e) =>
      setGalat(e instanceof Error ? e.message : "Pemeriksaan gagal."),
  });
  const simpan = useMutation({
    mutationFn: api.createEntry,
    onSuccess: () => {
      setNama("");
      setAlamat("");
      setNominalTeks("");
      setKandidat(null);
      setTautan(null);
      setSukses("Tersimpan. Silakan isi lagi bila masih ada data berikutnya.");
      onTersimpan();
    },
    onError: (e) =>
      setGalat(e instanceof Error ? e.message : "Data gagal disimpan."),
  });

  async function kirim(e: FormEvent) {
    e.preventDefault();
    setGalat("");
    setSukses("");
    // Nominal kosong berarti Rp 50.000 (keputusan pemilik 2026-12-09).
    const nominal = parseNominal(nominalTeks) ?? NOMINAL_BAWAAN;
    const kesalahan =
      nama.trim().length === 0 || alamat.trim().length === 0
        ? "Nama dan alamat wajib diisi."
        : "";
    setGalat(kesalahan);
    if (kesalahan) return;
    // Bila kandidat sudah ditampilkan, ini penekanan Simpan kedua.
    if (kandidat !== null) {
      simpan.mutate({
        acaraId,
        nama: nama.trim(),
        alamat: alamat.trim(),
        nominal,
        orangId: tautan,
      });
      return;
    }
    try {
      const hasil = await cekCocok.mutateAsync({
        nama: nama.trim(),
        alamat: alamat.trim(),
      });
      if (hasil.kandidat.length > 0) {
        setKandidat(hasil.kandidat);
        setTautan(
          hasil.kandidat[0] && hasil.kandidat[0].skor >= 60
            ? hasil.kandidat[0].orangId
            : null,
        );
        return;
      }
    } catch {
      return;
    }
    simpan.mutate({
      acaraId,
      nama: nama.trim(),
      alamat: alamat.trim(),
      nominal,
      orangId: null,
    });
  }

  return (
    <form
      onSubmit={kirim}
      className="rounded-xl border border-garis bg-lembar p-4"
      aria-label="Tambah data manual"
    >
      <h3 className="font-serif text-xl font-bold">Tambah Data Manual</h3>
      <p className="mt-1 text-sm text-redup">
        Untuk pemberian yang tidak tertulis di buku tamu — misalnya yang
        dikirim lewat transfer bank. Cukup ketik Nama, Alamat, dan Nominal;
        bukti transfernya tersimpan di bank.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_170px]">
        <label className="block text-sm">
          Nama
          <input
            {...FIELDS.createEntry.nama}
            id="manual-nama"
            name="nama"
            autoComplete="name"
            aria-label="Nama tamu"
            value={nama}
            onChange={(e) => {
              setNama(e.target.value);
              setKandidat(null);
              onUbahNilai({
                nama: e.target.value,
                alamat,
                nominalTeks,
              });
            }}
            className="mt-1 w-full rounded-md border border-garis bg-lembar px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          Alamat
          <input
            {...FIELDS.createEntry.alamat}
            id="manual-alamat"
            name="alamat"
            autoComplete="street-address"
            aria-label="Alamat tamu"
            value={alamat}
            onChange={(e) => {
              setAlamat(e.target.value);
              setKandidat(null);
              onUbahNilai({
                nama,
                alamat: e.target.value,
                nominalTeks,
              });
            }}
            className="mt-1 w-full rounded-md border border-garis bg-lembar px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          Nominal (Rp){" "}
          <span className="text-redup">(kosong = Rp 50.000)</span>
          <input
            id="manual-nominal"
            name="nominal"
            inputMode="numeric"
            aria-label="Nominal Rupiah"
            value={nominalTeks}
            onChange={(e) => {
              const berikut = formatKetikNominal(e.target.value);
              setNominalTeks(berikut);
              onUbahNilai({ nama, alamat, nominalTeks: berikut });
            }}
            placeholder="50.000"
            className="mt-1 w-full rounded-md border border-garis bg-lembar px-3 py-2"
          />
        </label>
      </div>
      {kandidat !== null && (
        <PilihanKandidat
          kandidat={kandidat}
          terpilih={tautan}
          onPilih={setTautan}
          namaGrup="manual-kandidat"
        />
      )}
      {galat && <PesanGagal pesan={galat} />}
      {sukses && (
        <p role="status" className="mt-2 text-sm font-medium text-zamrud">
          {sukses}
        </p>
      )}
      <button
        type="submit"
        disabled={simpan.isPending || cekCocok.isPending}
        className="mt-3 rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-di-atas-aksen disabled:opacity-50"
      >
        {kandidat !== null ? "Simpan dengan pilihan di atas" : "Simpan"}
      </button>
    </form>
  );
}

export function DetailAcara({
  acaraId,
  bukaScanAwal,
  bukaManualAwal,
  bukaDrafIdAwal,
  onKembali,
  onLihatPaket,
}: {
  acaraId: number;
  bukaScanAwal?: boolean;
  bukaManualAwal?: boolean;
  bukaDrafIdAwal?: number | null;
  onKembali: () => void;
  /** Diteruskan ke ScanFlow: tombol "Lihat Paket" saat scan ditolak
      gate kuota — menutup popup lalu membuka Pengaturan di seksi
      Paket Berbayar. */
  onLihatPaket?: () => void;
}) {
  const queryClient = useQueryClient();
  const [tampilScan, setTampilScan] = useState(
    !!bukaScanAwal || bukaDrafIdAwal != null,
  );
  const [drafDibukaId, setDrafDibukaId] = useState<number | null>(
    bukaDrafIdAwal ?? null,
  );
  const [tampilManual, setTampilManual] = useState(!!bukaManualAwal);
  const [tampilUbahAcara, setTampilUbahAcara] = useState(false);
  const [yakinHapusAcara, setYakinHapusAcara] = useState(false);
  const [info, setInfo] = useState("");
  // Ketikan Tambah Manual disimpan di induk, bukan di FormulirManual
  // saja: menutup popup (× / backdrop / Escape) tidak membuangnya —
  // dibuka lagi, ketikan terakhir sudah terisi kembali.
  const [drafManual, setDrafManual] = useState({
    nama: "",
    alamat: "",
    nominalTeks: "",
  });
  // Dipakai PopupPanel scan agar × / backdrop menutup lewat tutup()
  // ScanFlow (simpan draf dulu bila di pratinjau).
  const scanTutupRef = useRef<(() => void) | null>(null);

  const detail = useQuery({
    queryKey: ["eventDetail", acaraId],
    queryFn: () => api.getEventDetail({ id: acaraId }),
  });

  // Selagi popup scan/manual terbuka, halaman di belakangnya tidak
  // ikut ter-scroll.
  const popupTerbuka = tampilScan || tampilManual;
  useEffect(() => {
    if (!popupTerbuka) return;
    const lama = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = lama;
    };
  }, [popupTerbuka]);

  // Scroll ke panel yang baru dibuka (Ubah Acara) atau ke info sukses
  // (sesudah Konfirmasi & Simpan): target disimpan di state, lalu
  // useEffect menggulir SETELAH panel itu dirender — tanpa setTimeout
  // yang menebak-nebak kapan render selesai.
  const [panelGulirId, setPanelGulirId] = useState<string | null>(null);
  useEffect(() => {
    if (!panelGulirId) return;
    document
      .getElementById(panelGulirId)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
    setPanelGulirId(null);
  }, [
    panelGulirId,
    tampilScan,
    tampilManual,
    tampilUbahAcara,
    drafDibukaId,
    info,
  ]);

  const hapusAcara = useMutation({
    mutationFn: (id: number) => api.deleteEvent({ id }),
    onSuccess: () => {
      onKembali();
      queryClient.removeQueries({
        predicate: (q) => q.queryKey.includes(acaraId),
      });
      void queryClient.invalidateQueries({
        predicate: (q) => !q.queryKey.includes(acaraId),
      });
    },
  });
  const ekspor = useMutation({
    mutationFn: (id: number) => api.exportCsv({ acaraId: id }),
    onSuccess: (d) => unduhTeks(d.namaFile, d.isiCsv),
  });
  const eksporXlsx = useMutation({
    mutationFn: (id: number) => api.exportXlsx({ acaraId: id }),
    onSuccess: (d) => unduhBase64(d.namaFile, d.base64, d.mimeType),
  });
  const eksporPdf = useMutation({
    mutationFn: (id: number) => api.exportPdf({ acaraId: id }),
    onSuccess: (d) => unduhBase64(d.namaFile, d.base64, d.mimeType),
  });

  function segarkan() {
    void queryClient.invalidateQueries({ queryKey: ["eventDetail", acaraId] });
  }

  if (detail.isPending) return <p role="status">Memuat acara…</p>;
  if (detail.error || !detail.data) {
    return (
      <div>
        <PesanGagal
          pesan="Acara tidak dapat dimuat."
          onCobaLagi={() => void detail.refetch()}
        />
        <button
          type="button"
          onClick={onKembali}
          className="mt-2 rounded-lg border border-garis px-3 py-2"
        >
          Kembali
        </button>
      </div>
    );
  }
  const { acara, catatan, ringkasan, drafScan, peran, keluargaNama } =
    detail.data;
  const anggotaBolehEkspor = detail.data.anggotaBolehEkspor;
  const bolehEkspor = peran !== "anggota" || anggotaBolehEkspor;

  return (
    <div>
      <button
        type="button"
        onClick={onKembali}
        className="text-sm font-medium text-zamrud"
      >
        ← Kembali ke daftar acara
      </button>
      <header className="mt-2">
        <h2 className="font-serif text-3xl font-bold">{acara.nama}</h2>
        <p className="mt-1 text-redup">
          {LABEL_JENIS[acara.jenis]} · {formatTanggal(acara.tanggal)}
          {acara.lokasi ? ` · ${acara.lokasi}` : ""}
        </p>
        {acara.catatan && <p className="mt-1 text-sm">{acara.catatan}</p>}
        {peran === "anggota" && (
          <p className="mt-2 rounded-lg bg-paper p-3 text-sm leading-relaxed">
            Kamu membantu acara ini sebagai <strong>anggota</strong> dari{" "}
            {keluargaNama}. Kamu dapat menambah data dan hanya dapat
            mengubah data yang kamu input sendiri. Acara milikmu sendiri
            berada di keluargamu dan terpisah dari acara ini.
          </p>
        )}
      </header>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Tamu tercatat", String(ringkasan.jumlahTamu)],
          ["Total nominal", formatRupiah(ringkasan.totalNominal)],
          ["Rata-rata", formatRupiah(ringkasan.rataRata)],
          [
            "Tertinggi / terendah",
            ringkasan.jumlahTamu > 0
              ? `${formatRupiah(ringkasan.tertinggi)} / ${formatRupiah(ringkasan.terendah)}`
              : "—",
          ],
        ].map(([label, nilai]) => (
          <div
            key={label}
            className="rounded-xl border border-garis bg-lembar p-3"
          >
            <p className="text-xs text-redup">{label}</p>
            <p className="mt-1 font-serif text-lg font-bold tabular-nums">{nilai}</p>
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            setDrafDibukaId(null);
            setTampilManual(false);
            setTampilScan(true);
          }}
          className="min-w-[calc(50%-0.25rem)] flex-1 rounded-lg bg-zamrud-gelap px-4 py-3 font-semibold whitespace-nowrap text-di-atas-aksen"
        >
          Pindai Foto
        </button>
        <button
          type="button"
          onClick={() => {
            setTampilScan(false);
            setTampilManual(true);
          }}
          className="min-w-[calc(50%-0.25rem)] flex-1 rounded-lg border-2 border-zamrud-gelap px-4 py-3 font-semibold whitespace-nowrap text-zamrud-gelap"
        >
          Tambah Manual
        </button>
        {bolehEkspor ? (
          <>
            <button
              type="button"
              onClick={() => eksporXlsx.mutate(acaraId)}
              disabled={eksporXlsx.isPending}
              className="rounded-lg border border-garis px-4 py-3"
            >
              Ekspor Excel
            </button>
            <button
              type="button"
              onClick={() => eksporPdf.mutate(acaraId)}
              disabled={eksporPdf.isPending}
              className="rounded-lg border border-garis px-4 py-3"
            >
              Ekspor PDF
            </button>
            <button
              type="button"
              onClick={() => ekspor.mutate(acaraId)}
              disabled={ekspor.isPending}
              className="rounded-lg border border-garis px-4 py-3"
            >
              Ekspor CSV
            </button>
          </>
        ) : (
          <span className="rounded-lg border border-garis px-4 py-3 text-sm text-redup">
            Ekspor untuk anggota belum diizinkan pemilik acara
          </span>
        )}
        {peran !== "anggota" && (
          <button
            type="button"
            onClick={() => {
              if (!tampilUbahAcara) setPanelGulirId("panel-ubah-acara");
              setTampilUbahAcara((v) => !v);
            }}
            className="rounded-lg border border-garis px-4 py-3"
          >
            Ubah Acara
          </button>
        )}
      </div>
      {(eksporXlsx.error || eksporPdf.error || ekspor.error) && (
        <PesanGagal pesan="Ekspor gagal dibuat. Coba lagi." />
      )}

      {info && (
        <p
          id="info-selesai-scan"
          role="status"
          className="mt-3 scroll-mt-20 text-sm font-medium text-zamrud"
        >
          {info}
        </p>
      )}

      {drafScan.length > 0 && (
        <section
          aria-label="Draf scan belum dikonfirmasi"
          className="mt-4 rounded-xl border border-emas/60 bg-emas-lembut p-4"
        >
          <h3 className="font-serif text-lg font-bold">
            Draf Scan Belum Dikonfirmasi
          </h3>
          <ul className="mt-2 flex flex-col gap-2">
            {drafScan.map((dr) => (
              <li
                key={dr.scanId}
                className="flex flex-wrap items-center justify-between gap-2"
              >
                <span className="text-sm">
                  {dr.jumlahBaris} baris · dibuat{" "}
                  {formatTanggalWaktu(dr.dibuatPada)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDrafDibukaId(dr.scanId);
                    setTampilManual(false);
                    setTampilScan(true);
                  }}
                  className="rounded-lg bg-zamrud-gelap px-3 py-2 text-sm font-semibold text-di-atas-aksen"
                >
                  Lanjutkan periksa
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Daftar tamu" className="mt-6">
        <h3 className="font-serif text-xl font-bold">
          Daftar Tamu ({catatan.length})
        </h3>
        {catatan.length === 0 ? (
          <p className="mt-2 rounded-lg border border-garis bg-lembar p-3 text-redup">
            Belum ada catatan tamu pada acara ini. Pindai foto buku tamu atau
            tambah data manual untuk mulai mencatat.
          </p>
        ) : (
          <ul className="mt-1 divide-y divide-garis">
            {catatan.map((c) => (
              <BarisCatatan key={c.id} catatan={c} onUbah={segarkan} />
            ))}
          </ul>
        )}
      </section>

      {peran !== "anggota" && <SeksiUndanganAcara acaraId={acaraId} />}

      {peran !== "anggota" && <SeksiUndanganDigital acaraId={acaraId} />}

      {tampilUbahAcara && (
        <PopupPanel
          label="Ubah Acara"
          onTutup={() => setTampilUbahAcara(false)}
        >
          <div id="panel-ubah-acara" className="scroll-mt-20">
            <FormulirAcara
              awal={{
                id: acara.id,
                nama: acara.nama,
                jenis: acara.jenis,
                tanggal: acara.tanggal,
                lokasi: acara.lokasi,
                catatan: acara.catatan,
              }}
              onSelesai={() => {
                setTampilUbahAcara(false);
                segarkan();
                void queryClient.invalidateQueries();
              }}
              onBatal={() => setTampilUbahAcara(false)}
            />
            <div className="mt-3">
              {yakinHapusAcara ? (
                <button
                  type="button"
                  onClick={() => hapusAcara.mutate(acaraId)}
                  className="rounded-lg border border-bahaya px-4 py-2 font-semibold text-bahaya"
                >
                  Yakin hapus acara ini beserta seluruh catatannya?
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setYakinHapusAcara(true)}
                  className="rounded-lg px-4 py-2 text-sm text-bahaya"
                >
                  Hapus acara ini
                </button>
              )}
            </div>
          </div>
        </PopupPanel>
      )}

      {tampilScan && (
        <PopupPanel
          label="Pindai Foto Buku Tamu"
          onTutup={() => scanTutupRef.current?.()}
        >
          <ScanFlow
            key={drafDibukaId ?? "baru"}
            acaraId={acaraId}
            drafScanId={drafDibukaId}
            tutupRef={scanTutupRef}
            onLihatPaket={onLihatPaket}
            onTutup={() => {
              setTampilScan(false);
              setDrafDibukaId(null);
              segarkan();
            }}
            onSelesai={(n) => {
              setTampilScan(false);
              setDrafDibukaId(null);
              setInfo(`${n} catatan tamu tersimpan dari hasil scan.`);
              setPanelGulirId("info-selesai-scan");
              segarkan();
            }}
          />
        </PopupPanel>
      )}

      {tampilManual && (
        <PopupPanel
          label="Tambah Data Manual"
          onTutup={() => setTampilManual(false)}
        >
          <FormulirManual
            acaraId={acaraId}
            nilaiAwal={drafManual}
            onUbahNilai={setDrafManual}
            onTersimpan={() => {
              setDrafManual({ nama: "", alamat: "", nominalTeks: "" });
              segarkan();
            }}
          />
        </PopupPanel>
      )}
    </div>
  );
}
