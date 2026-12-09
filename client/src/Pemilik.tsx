import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import { DaftarTiket } from "./Bantuan";
import {
  AturPaketPemilik,
  KunciApiPemilik,
  PengaturanServer,
} from "./Pengaturan";
import { TemplateUndanganPemilik } from "./Undangan";
import { PesanGagal } from "./components";
import {
  BarisVerifikasi,
  ChipStatus,
  RincianPermintaan,
} from "./Verifikasi";
import { formatRupiah, formatTanggalWaktu } from "./lib";
import { LogOut } from "lucide-react";

// Kode tindakan log (mis. hapus_keluarga) ditampilkan sebagai label yang
// bisa dibaca, bukan kode teknis.
function labelTindakan(kode: string): string {
  const kata = kode.replaceAll("_", " ");
  return kata.charAt(0).toUpperCase() + kata.slice(1);
}

const FIELDS = actionFields<typeof Actions>();

type KeluargaItem = ApiResponse<typeof api, "listFamilies">["keluarga"][number];
type LanggananAktifItem = ApiResponse<
  typeof api,
  "listActiveSubscriptions"
>["langganan"][number];
type PengumumanItem = ApiResponse<
  typeof api,
  "listAnnouncements"
>["pengumuman"][number];

// ---------- 5.16.1 Dashboard pemilik ----------

function DashboardPemilik() {
  const dash = useQuery({
    queryKey: ["ownerDashboard"],
    queryFn: () => api.getOwnerDashboard({}),
  });
  if (dash.isPending) return <p role="status">Memuat dashboard pemilik…</p>;
  if (dash.error || !dash.data) {
    return <PesanGagal pesan="Dashboard pemilik belum dapat dimuat." />;
  }
  const d = dash.data;
  const kartu: [string, string][] = [
    ["Keluarga terdaftar", String(d.totalKeluarga)],
    ["Keluarga baru bulan ini", String(d.keluargaBaruBulanIni)],
    ["Keluarga aktif", String(d.keluargaAktif)],
    ["Keluarga dinonaktifkan", String(d.keluargaDinonaktifkan)],
    ["Paket aktif", String(d.paketAktif)],
    ["Paket hampir habis (≤ 7 hari)", String(d.paketHampirHabis)],
    ["Paket sudah berakhir", String(d.paketBerakhir)],
    ["Pembayaran menunggu verifikasi", String(d.pembayaranMenunggu)],
    ["Scan bulan ini", String(d.scanBulanIni)],
  ];
  return (
    <div className="mt-4">
      <h4 className="font-serif text-lg font-bold">Dashboard Pemilik</h4>
      <p className="mt-1 text-sm text-redup">
        Agregat metadata layanan saja — tanpa isi data keluarga mana pun.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {kartu.map(([label, nilai]) => (
          <div
            key={label}
            className="rounded-xl border border-garis bg-lembar p-3"
          >
            <p className="text-xs text-redup">
              {label}
            </p>
            <p className="mt-1 font-serif text-xl font-bold">{nilai}</p>
          </div>
        ))}
      </div>
      <p className="mt-2 text-sm text-redup">
        Rincian scan bulan ini: {d.scanBulanIniBerbayar} halaman dari
        keluarga berpaket berbayar (jalur key server) dan{" "}
        {d.scanBulanIniGratis} halaman dari keluarga gratis (jalur key
        pengguna sendiri / mesin bawaan).
      </p>
      <p className="mt-1 text-sm text-redup">
        Key OCR server:{" "}
        {d.keyServer
          .map(
            (k) =>
              `${k.label} ${k.tersimpan ? `tersimpan (${k.samaran})` : "belum diatur"}`,
          )
          .join(" · ")}
        .
      </p>
    </div>
  );
}

// ---------- 5.16.2 Kelola keluarga ----------

function BarisKeluarga({ item }: { item: KeluargaItem }) {
  const queryClient = useQueryClient();
  const [alasan, setAlasan] = useState("");
  const [namaKonfirmasi, setNamaKonfirmasi] = useState("");
  const [pesanError, setPesanError] = useState("");
  const [info, setInfo] = useState("");
  const [tampilKonfirmasiHapus, setTampilKonfirmasiHapus] = useState(false);

  function segarkan() {
    void queryClient.invalidateQueries({ queryKey: ["keluargaPemilik"] });
    void queryClient.invalidateQueries({ queryKey: ["ownerDashboard"] });
  }
  const ubahStatus = useMutation({
    mutationFn: api.setFamilyStatus,
    onSuccess: () => {
      setInfo("Status keluarga diperbarui dan tercatat.");
      setAlasan("");
      segarkan();
    },
    onError: (e) =>
      setPesanError(e instanceof Error ? e.message : "Status gagal diubah."),
  });
  const aturUlang = useMutation({
    mutationFn: api.resetFamilyAccess,
    onSuccess: (d) => {
      setInfo(`${d.sesiDicabut} sesi login dicabut; akun keluarga ini harus masuk kembali.`);
      setAlasan("");
      segarkan();
    },
    onError: (e) =>
      setPesanError(e instanceof Error ? e.message : "Atur ulang akses gagal."),
  });
  const hapus = useMutation({
    mutationFn: api.hapusKeluarga,
    onSuccess: (d) => {
      setInfo(
        `Keluarga "${item.nama}" dihapus permanen (${d.acaraDihapus} acara, ${d.tamuDihapus} tamu, ${d.scanDihapus} scan).`,
      );
      setAlasan("");
      setNamaKonfirmasi("");
      setTampilKonfirmasiHapus(false);
      segarkan();
    },
    onError: (e) =>
      setPesanError(e instanceof Error ? e.message : "Keluarga gagal dihapus."),
  });

  return (
    <div className="rounded-lg border border-garis bg-lembar p-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p>
          <strong>{item.nama}</strong> · pemilik: {item.pemilikNama ?? "-"}
          {item.pemilikEmail ? ` (${item.pemilikEmail})` : ""}
        </p>
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
            item.status === "aktif"
              ? "bg-zamrud-gelap text-di-atas-aksen"
              : "bg-bahaya-lembut text-bahaya"
          }`}
        >
          {item.status === "aktif" ? "Aktif" : "Dinonaktifkan"}
        </span>
      </div>
      <p className="mt-1 text-redup">
        Terdaftar {formatTanggalWaktu(item.terdaftarPada)} · {item.jumlahAcara}{" "}
        acara · scan terpakai {item.scanTerpakai} (sisa gratis{" "}
        {item.sisaScanGratis.toLocaleString("id-ID")}) · paket:{" "}
        {item.paketNama
          ? `${item.paketNama}${item.paketMasihAktif ? " (aktif)" : " (berakhir)"} s.d. ${item.paketBerakhirPada ? formatTanggalWaktu(item.paketBerakhirPada) : "-"}`
          : "belum pernah berlangganan"}
      </p>
      {item.status === "dinonaktifkan" && item.alasanNonaktif && (
        <p className="mt-1 text-bahaya">
          Alasan nonaktif: {item.alasanNonaktif}
        </p>
      )}
      <div className="mt-2">
        <label className="block text-sm">
          Alasan (wajib untuk menonaktifkan / menghapus / tindakan)
          <input
            aria-label={`Alasan tindakan untuk keluarga ${item.nama}`}
            value={alasan}
            onChange={(e) => setAlasan(e.target.value)}
            className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
          />
        </label>
        <div className="mt-2 flex flex-wrap gap-2">
        {item.status === "aktif" ? (
          <button
            type="button"
            disabled={ubahStatus.isPending}
            onClick={() => {
              setPesanError("");
              setInfo("");
              ubahStatus.mutate({
                keluargaId: item.id,
                status: "dinonaktifkan",
                alasan: alasan.trim(),
              });
            }}
            className="rounded-lg border border-bahaya px-3 py-2 font-semibold text-bahaya disabled:opacity-50"
          >
            Nonaktifkan sementara
          </button>
        ) : (
          <button
            type="button"
            disabled={ubahStatus.isPending}
            onClick={() => {
              setPesanError("");
              setInfo("");
              ubahStatus.mutate({
                keluargaId: item.id,
                status: "aktif",
                alasan: alasan.trim(),
              });
            }}
            className="rounded-lg bg-zamrud-gelap px-3 py-2 font-semibold text-di-atas-aksen disabled:opacity-50"
          >
            Aktifkan kembali
          </button>
        )}
        <button
          type="button"
          disabled={aturUlang.isPending}
          onClick={() => {
            setPesanError("");
            setInfo("");
            aturUlang.mutate({
              keluargaId: item.id,
              alasan: alasan.trim(),
            });
          }}
          className="rounded-lg border border-garis px-3 py-2 disabled:opacity-50"
        >
          Atur ulang akses (cabut sesi)
        </button>
        {item.id !== 1 ? (
          <button
            type="button"
            disabled={hapus.isPending}
            onClick={() => {
              setPesanError("");
              setInfo("");
              setTampilKonfirmasiHapus(true);
            }}
            className="rounded-lg border border-bahaya px-3 py-2 font-semibold text-bahaya disabled:opacity-50"
          >
            Hapus
          </button>
        ) : (
          <span className="text-xs text-redup">
            Keluarga bawaan tidak dapat dihapus.
          </span>
        )}
        </div>
      </div>
      {tampilKonfirmasiHapus && (
        <div className="mt-3 rounded-lg border border-bahaya bg-bahaya-lembut p-3">
          <p className="font-semibold text-bahaya">
            Hapus keluarga &ldquo;{item.nama}&rdquo; secara permanen?
          </p>
          <p className="mt-1 text-sm">
            Data yang ikut terhapus: {item.jumlahAcara} acara ·{" "}
            {item.jumlahTamu} tamu buku tamu · {item.jumlahScan} scan
            (termasuk draf, undangan, RSVP, dan berkasnya). Data terhapus
            permanen dan tidak bisa dikembalikan. Alasan pada kolom di
            atas akan dicatat.
          </p>
          <label className="mt-2 block text-sm">
            Ketik nama keluarga persis untuk mengonfirmasi penghapusan
            <input
              aria-label={`Ketik ${item.nama} untuk mengonfirmasi penghapusan`}
              value={namaKonfirmasi}
              onChange={(e) => setNamaKonfirmasi(e.target.value)}
              placeholder={item.nama}
              autoComplete="off"
              className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
            />
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={hapus.isPending || namaKonfirmasi !== item.nama}
              onClick={() => {
                setPesanError("");
                setInfo("");
                if (!alasan.trim()) {
                  setPesanError("Alasan penghapusan wajib dicatat.");
                  return;
                }
                hapus.mutate({
                  keluargaId: item.id,
                  alasan: alasan.trim(),
                });
              }}
              className="rounded-lg bg-bahaya px-3 py-2 font-semibold text-di-atas-bahaya disabled:opacity-50"
            >
              Hapus permanen
            </button>
            <button
              type="button"
              onClick={() => {
                setNamaKonfirmasi("");
                setTampilKonfirmasiHapus(false);
              }}
              className="rounded-lg border border-garis px-3 py-2"
            >
              Batal
            </button>
          </div>
        </div>
      )}
      {pesanError && <PesanGagal pesan={pesanError} />}
      {info && (
        <p role="status" className="mt-2 text-sm font-medium text-zamrud">
          {info}
        </p>
      )}
    </div>
  );
}

function KelolaKeluarga() {
  const data = useQuery({
    queryKey: ["keluargaPemilik"],
    queryFn: () => api.listFamilies({}),
  });
  if (data.isPending) return <p role="status" className="mt-4">Memuat keluarga…</p>;
  if (data.error || !data.data) {
    return <PesanGagal pesan="Daftar keluarga belum dapat dimuat." />;
  }
  return (
    <div className="mt-6 border-t border-garis pt-4">
      <h4 className="font-serif text-lg font-bold">Kelola Pengguna / Keluarga</h4>
      <p className="mt-1 text-sm text-redup">
        Hanya metadata akun dan langganan. Menonaktifkan akun tidak
        menghapus datanya; akun dapat diaktifkan kembali kapan saja.
        Tombol Hapus menghapus keluarga beserta seluruh datanya secara
        permanen.
      </p>
      <div className="mt-3 flex flex-col gap-3">
        {data.data.keluarga.map((k) => (
          <BarisKeluarga key={k.id} item={k} />
        ))}
      </div>
      {data.data.log.length > 0 && (
        <div className="mt-4 rounded-lg border border-garis bg-lembar p-3">
          <h5 className="font-semibold">Catatan Tindakan Pemilik</h5>
          <ul className="mt-3 flex flex-col">
            {data.data.log.map((l) => (
              <li
                key={l.id}
                className="border-t border-garis py-3 first:border-t-0 first:pt-0 last:pb-0"
              >
                <p className="text-xs text-redup">
                  {formatTanggalWaktu(l.dibuatPada)}
                </p>
                <p className="mt-0.5 text-sm font-semibold">
                  {labelTindakan(l.tindakan)}
                </p>
                <p className="mt-0.5 text-sm text-redup">{l.rincian}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// ---------- 5.16.4 Batalkan paket & refund ----------

function BarisLanggananAktif({ item }: { item: LanggananAktifItem }) {
  const queryClient = useQueryClient();
  const [jumlah, setJumlah] = useState("");
  const [alasan, setAlasan] = useState("");
  const [pesanError, setPesanError] = useState("");
  const batalkan = useMutation({
    mutationFn: api.cancelSubscription,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["langgananAktifSemua"] });
      void queryClient.invalidateQueries({ queryKey: ["keluargaPemilik"] });
      void queryClient.invalidateQueries({ queryKey: ["laporanPemilik"] });
      void queryClient.invalidateQueries({ queryKey: ["settings"] });
    },
    onError: (e) =>
      setPesanError(e instanceof Error ? e.message : "Pembatalan gagal."),
  });

  function kirimBatalkan() {
    const bersih = jumlah.replace(/[^0-9]/g, "");
    const nilai = bersih === "" ? null : Number.parseInt(bersih, 10);
    if (!alasan.trim()) {
      setPesanError("Alasan pembatalan wajib dicatat.");
      return;
    }
    setPesanError("");
    batalkan.mutate({
      langgananId: item.id,
      jumlahRefund: nilai,
      alasan: alasan.trim(),
    });
  }

  return (
    <div className="rounded-lg border border-garis bg-lembar p-3 text-sm">
      <p>
        <strong>{item.paketNama}</strong> · {item.keluargaNama}
        {item.acaraNama ? ` · acara ${item.acaraNama}` : " · semua acara"} ·
        aktif s.d. {formatTanggalWaktu(item.aktifSampai)}
      </p>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <label className="block text-sm">
          Jumlah refund (Rp, boleh kosong)
          <input
            inputMode="numeric"
            aria-label={`Jumlah refund paket ${item.paketNama} keluarga ${item.keluargaNama}`}
            value={jumlah}
            onChange={(e) => setJumlah(e.target.value)}
            className="mt-1 w-40 rounded-md border border-garis bg-lembar px-2 py-2"
          />
        </label>
        <label className="block min-w-0 flex-1 text-sm">
          Alasan pembatalan
          <input
            {...FIELDS.cancelSubscription.alasan}
            aria-label={`Alasan pembatalan paket ${item.paketNama} keluarga ${item.keluargaNama}`}
            value={alasan}
            onChange={(e) => setAlasan(e.target.value)}
            className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
          />
        </label>
        <button
          type="button"
          disabled={batalkan.isPending}
          onClick={kirimBatalkan}
          className="rounded-lg border border-bahaya px-3 py-2 font-semibold text-bahaya disabled:opacity-50"
        >
          Batalkan paket &amp; catat refund
        </button>
      </div>
      {pesanError && <PesanGagal pesan={pesanError} />}
    </div>
  );
}

function BatalkanPaket() {
  const data = useQuery({
    queryKey: ["langgananAktifSemua"],
    queryFn: () => api.listActiveSubscriptions({}),
  });
  return (
    <div className="mt-6 border-t border-garis pt-4">
      <h4 className="font-serif text-lg font-bold">
        Batalkan Paket &amp; Pengembalian Dana
      </h4>
      <p className="mt-1 text-sm text-redup">
        Membatalkan paket mengakhiri akses premium sekarang; dana
        dikembalikan di luar aplikasi lewat transfer balik dan dicatat di
        sini agar laporan pemilik menampilkan total bersih. Data keluarga
        tetap tersimpan.
      </p>
      {data.isPending && <p role="status" className="mt-2 text-sm">Memuat langganan aktif…</p>}
      {data.data && data.data.langganan.length === 0 && (
        <p className="mt-3 rounded-lg border border-garis bg-lembar p-3 text-sm text-redup">
          Tidak ada paket yang sedang aktif.
        </p>
      )}
      <div className="mt-3 flex flex-col gap-3">
        {data.data?.langganan.map((l) => (
          <BarisLanggananAktif key={l.id} item={l} />
        ))}
      </div>
    </div>
  );
}

// ---------- 5.16.5 Pengumuman ----------

function PengumumanPemilik({
  paketNamaList,
  keluargaList,
}: {
  paketNamaList: string[];
  keluargaList: { id: number; nama: string }[];
}) {
  const queryClient = useQueryClient();
  const daftar = useQuery({
    queryKey: ["pengumumanPemilik"],
    queryFn: () => api.listAnnouncements({}),
  });
  const [judul, setJudul] = useState("");
  const [isi, setIsi] = useState("");
  const [sasaran, setSasaran] = useState<"semua" | "paket" | "keluarga">("semua");
  const [sasaranPaket, setSasaranPaket] = useState("");
  const [sasaranKeluarga, setSasaranKeluarga] = useState("");
  const [mulai, setMulai] = useState("");
  const [berhenti, setBerhenti] = useState("");
  const [pesanError, setPesanError] = useState("");
  const [sukses, setSukses] = useState("");

  const buat = useMutation({
    mutationFn: api.createAnnouncement,
    onSuccess: () => {
      setJudul("");
      setIsi("");
      setSukses("Pengumuman terbit sesuai sasarannya.");
      void queryClient.invalidateQueries({ queryKey: ["pengumumanPemilik"] });
      void queryClient.invalidateQueries({ queryKey: ["pengumumanAktif"] });
    },
    onError: (e) =>
      setPesanError(e instanceof Error ? e.message : "Pengumuman gagal dibuat."),
  });
  const hapus = useMutation({
    mutationFn: api.deleteAnnouncement,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["pengumumanPemilik"] });
      void queryClient.invalidateQueries({ queryKey: ["pengumumanAktif"] });
    },
  });

  function kirim(e: FormEvent) {
    e.preventDefault();
    const kesalahan =
      judul.trim().length === 0 || isi.trim().length === 0
        ? "Judul dan isi pengumuman wajib diisi."
        : sasaran === "paket" && !sasaranPaket
          ? "Pilih paket sasaran."
          : sasaran === "keluarga" && !sasaranKeluarga
            ? "Pilih keluarga sasaran."
            : "";
    setPesanError(kesalahan);
    setSukses("");
    if (kesalahan) return;
    buat.mutate({
      judul: judul.trim(),
      isi: isi.trim(),
      sasaran,
      sasaranPaket: sasaran === "paket" ? sasaranPaket : null,
      sasaranKeluargaId:
        sasaran === "keluarga" ? Number(sasaranKeluarga) : null,
      mulaiPada: mulai ? new Date(mulai).toISOString() : "",
      berhentiPada: berhenti ? new Date(berhenti).toISOString() : "",
    });
  }

  function labelSasaran(p: PengumumanItem): string {
    if (p.sasaran === "semua") return "Semua keluarga";
    if (p.sasaran === "paket") return `Keluarga berpaket ${p.sasaranPaket ?? ""}`;
    const kel = keluargaList.find((k) => k.id === p.sasaranKeluargaId);
    return `Keluarga ${kel?.nama ?? p.sasaranKeluargaId ?? ""}`;
  }

  return (
    <div className="mt-6 border-t border-garis pt-4">
      <h4 className="font-serif text-lg font-bold">Pengumuman ke Pengguna</h4>
      <form
        onSubmit={kirim}
        className="mt-3 rounded-lg border border-garis bg-lembar p-3"
        aria-label="Buat pengumuman baru"
      >
        <label className="block text-sm">
          Judul
          <input
            {...FIELDS.createAnnouncement.judul}
            aria-label="Judul pengumuman"
            value={judul}
            onChange={(e) => setJudul(e.target.value)}
            className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
          />
        </label>
        <label className="mt-2 block text-sm">
          Isi
          <textarea
            {...FIELDS.createAnnouncement.isi}
            aria-label="Isi pengumuman"
            value={isi}
            onChange={(e) => setIsi(e.target.value)}
            rows={3}
            className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
          />
        </label>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <label className="block text-sm">
            Sasaran
            <select
              aria-label="Sasaran pengumuman"
              value={sasaran}
              onChange={(e) =>
                setSasaran(e.target.value as "semua" | "paket" | "keluarga")
              }
              className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
            >
              <option value="semua">Semua keluarga</option>
              <option value="paket">Keluarga pada paket tertentu</option>
              <option value="keluarga">Satu keluarga tertentu</option>
            </select>
          </label>
          {sasaran === "paket" && (
            <label className="block text-sm">
              Paket sasaran
              <select
                aria-label="Paket sasaran pengumuman"
                value={sasaranPaket}
                onChange={(e) => setSasaranPaket(e.target.value)}
                className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
              >
                <option value="">— Pilih paket —</option>
                {paketNamaList.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          )}
          {sasaran === "keluarga" && (
            <label className="block text-sm">
              Keluarga sasaran
              <select
                aria-label="Keluarga sasaran pengumuman"
                value={sasaranKeluarga}
                onChange={(e) => setSasaranKeluarga(e.target.value)}
                className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
              >
                <option value="">— Pilih keluarga —</option>
                {keluargaList.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.nama}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="block text-sm">
            Mulai tampil <span className="text-redup">(kosong = sekarang)</span>
            <input
              type="datetime-local"
              aria-label="Tanggal mulai tampil pengumuman"
              value={mulai}
              onChange={(e) => setMulai(e.target.value)}
              className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
            />
          </label>
          <label className="block text-sm">
            Berhenti tampil <span className="text-redup">(boleh kosong)</span>
            <input
              type="datetime-local"
              aria-label="Tanggal berhenti tampil pengumuman"
              value={berhenti}
              onChange={(e) => setBerhenti(e.target.value)}
              className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
            />
          </label>
        </div>
        {pesanError && <PesanGagal pesan={pesanError} />}
        {sukses && (
          <p role="status" className="mt-2 text-sm font-medium text-zamrud">
            {sukses}
          </p>
        )}
        <button
          type="submit"
          disabled={buat.isPending}
          className="mt-3 rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-di-atas-aksen disabled:opacity-50"
        >
          Terbitkan Pengumuman
        </button>
      </form>
      <div className="mt-3 flex flex-col gap-2">
        {daftar.data?.pengumuman.map((p) => (
          <div
            key={p.id}
            className="rounded-lg border border-garis bg-lembar p-3 text-sm"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p>
                <strong>{p.judul}</strong> · {labelSasaran(p)}
              </p>
              <button
                type="button"
                disabled={hapus.isPending}
                onClick={() => hapus.mutate({ id: p.id })}
                className="rounded-lg border border-garis px-3 py-2.5 text-sm text-bahaya disabled:opacity-50"
              >
                Hapus
              </button>
            </div>
            <p className="mt-1 whitespace-pre-line">{p.isi}</p>
            <p className="mt-1 text-redup">
              Tampil {formatTanggalWaktu(p.mulaiPada)}
              {p.berhentiPada
                ? ` s.d. ${formatTanggalWaktu(p.berhentiPada)}`
                : " tanpa batas akhir"}
            </p>
          </div>
        ))}
        {daftar.data && daftar.data.pengumuman.length === 0 && (
          <p className="mt-3 rounded-lg border border-garis bg-lembar p-3 text-sm text-redup">
            Belum ada pengumuman.
          </p>
        )}
      </div>
    </div>
  );
}

// ---------- 5.16.6 Laporan pemilik ----------

function LaporanPemilik({ onKePaket }: { onKePaket?: () => void }) {
  const laporan = useQuery({
    queryKey: ["laporanPemilik"],
    queryFn: () => api.getOwnerReport({}),
  });
  if (laporan.isPending) return <p role="status" className="mt-4">Memuat laporan…</p>;
  if (laporan.error || !laporan.data) {
    return <PesanGagal pesan="Laporan pemilik belum dapat dimuat." />;
  }
  const d = laporan.data;
  const maksBulan = Math.max(1, ...d.perBulan.map((b) => b.pemasukan));
  const bulanPertama = d.perBulan[0]?.label ?? "";
  const bulanTerakhir = d.perBulan[d.perBulan.length - 1]?.label ?? "";
  const kartu: { label: string; nilai: string; sub: string }[] = [
    {
      label: "Pemasukan terverifikasi",
      nilai: formatRupiah(d.totalPemasukan),
      sub: `${d.jumlahTerverifikasi} pembayaran terverifikasi`,
    },
    {
      label: "Pembayaran ditolak",
      nilai: `${d.jumlahDitolak} pembayaran`,
      sub: `${formatRupiah(d.totalDitolak)} ditolak`,
    },
    {
      label: "Pengembalian dana",
      nilai: formatRupiah(d.totalRefund),
      sub:
        d.totalRefund > 0
          ? "dikembalikan ke pengguna"
          : "belum ada pengembalian",
    },
    {
      label: "Pemasukan bersih",
      nilai: formatRupiah(d.pemasukanBersih),
      sub: "terverifikasi dikurangi pengembalian",
    },
  ];
  return (
    <div className="mt-6 border-t border-garis pt-4">
      <h4 className="font-serif text-lg font-bold">Laporan Pemilik</h4>
      <p className="mt-1 text-sm text-redup">
        Angka rekap layanan dan keuangan pemilik saja — nominal di sini
        adalah harga paket yang dibayar pengguna, bukan nominal pemberian
        tamu.
      </p>
      {/* Ringkasan layanan di atas angka keuangan: supaya laporan tidak
          hanya menampilkan nol saat belum ada pemasukan. */}
      <div className="mt-3 grid grid-cols-3 gap-3">
        {[
          ["Keluarga terdaftar", String(d.totalKeluarga)],
          ["Paket aktif", String(d.paketAktif)],
          ["Permohonan menunggu", String(d.permohonanMenunggu)],
        ].map(([label, nilai]) => (
          <div
            key={label}
            className="rounded-xl border border-garis bg-paper p-3"
          >
            <p className="text-xs leading-snug text-redup">{label}</p>
            <p className="mt-1 text-xl font-bold">{nilai}</p>
          </div>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {kartu.map(({ label, nilai, sub }) => (
          <div
            key={label}
            className="min-w-0 rounded-xl border border-garis bg-lembar p-3"
          >
            <p className="text-xs leading-snug text-redup">
              {label}
            </p>
            <p className="mt-1 break-words font-serif text-base font-bold sm:text-lg">
              {nilai}
            </p>
            <p className="mt-0.5 text-xs text-redup">{sub}</p>
          </div>
        ))}
      </div>
      {d.totalPemasukan === 0 && (
        <p className="mt-3 rounded-xl bg-paper p-3 text-sm">
          {d.adaHargaPaket ? (
            <>Belum ada pemasukan: belum ada pembayaran paket yang terverifikasi.</>
          ) : (
            <>
              Belum ada pemasukan: belum ada pembayaran paket yang
              terverifikasi. Harga paket saat ini masih kosong, jadi pengguna
              belum bisa membeli paket.{" "}
              {onKePaket ? (
                <button
                  type="button"
                  onClick={onKePaket}
                  className="font-semibold text-zamrud-gelap underline underline-offset-2"
                >
                  Isi harga paket di Paket &amp; Harga
                </button>
              ) : (
                <>Isi harga paket di menu Paket &amp; Harga.</>
              )}
            </>
          )}
        </p>
      )}

      <h5 className="mt-4 font-semibold">Pemasukan per Bulan</h5>
      <p className="mt-0.5 text-xs text-redup">
        6 bulan terakhir
        {bulanPertama && bulanTerakhir
          ? ` (${bulanPertama} – ${bulanTerakhir})`
          : ""}
        . Bulan tanpa pemasukan tetap ditampilkan dengan Rp 0.
      </p>
      <div className="mt-2 rounded-lg border border-garis bg-lembar p-3">
        <div className="flex flex-col">
          {d.perBulan.map((b) => (
            <div
              key={b.bulan}
              className="flex items-center gap-2 border-t border-garis py-2 text-sm first:border-t-0 first:pt-0 last:pb-0"
            >
            <span className="w-28 shrink-0 sm:w-36">{b.label}</span>
            <span className="h-4 min-w-0 flex-1 rounded bg-paper">
              <span
                className="block h-4 rounded bg-zamrud"
                style={{
                  width: `${Math.round((b.pemasukan / maksBulan) * 100)}%`,
                }}
              />
            </span>
            <span className="w-24 shrink-0 text-right text-xs font-medium sm:w-32 sm:text-sm">
              {formatRupiah(b.pemasukan)}
            </span>
          </div>
        ))}
        </div>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <h5 className="font-semibold">Pemasukan per Paket</h5>
          <div className="mt-2 rounded-lg border border-garis bg-lembar p-3">
            {d.perPaket.length === 0 ? (
              <p className="text-sm text-redup">
                Belum ada pembayaran terverifikasi, jadi belum ada pemasukan
                per paket. Begitu ada pembelian yang disetujui, rinciannya
                muncul di sini.
              </p>
            ) : (
              <ul className="flex flex-col">
                {d.perPaket.map((p) => (
                  <li
                    key={p.paketNama}
                    className="flex justify-between gap-2 border-t border-garis py-2 text-sm first:border-t-0 first:pt-0 last:pb-0"
                  >
                    <span>
                      {p.paketNama} · {p.jumlah} pembelian
                    </span>
                    <strong>{formatRupiah(p.total)}</strong>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <h5 className="mt-4 font-semibold">Paket Paling Laku (aktivasi)</h5>
          <div className="mt-2 rounded-lg border border-garis bg-lembar p-3">
            {d.paketTerlaris.length === 0 ? (
              <p className="text-sm text-redup">
                Belum ada aktivasi paket — belum ada langganan yang aktif.
                Paket yang diaktifkan (termasuk pemberian manual) akan
                diurutkan di sini.
              </p>
            ) : (
              <ul className="flex flex-col">
                {d.paketTerlaris.map((p) => (
                  <li
                    key={p.paketNama}
                    className="flex justify-between gap-2 border-t border-garis py-2 text-sm first:border-t-0 first:pt-0 last:pb-0"
                  >
                    <span>{p.paketNama}</span>
                    <strong>{p.jumlahAktivasi} aktivasi</strong>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <div>
          <h5 className="font-semibold">Keluarga Aktif &amp; Baru per Bulan</h5>
          <p className="mt-0.5 text-xs text-redup">
            Aktif = keluarga yang membuat acara, mencatat tamu, atau
            memindai di bulan itu. Baru = keluarga yang terdaftar di bulan
            itu.
          </p>
          <div className="mt-2 rounded-lg border border-garis bg-lembar p-3">
            <ul className="flex flex-col">
              {d.perBulan.map((b) => (
                <li
                  key={b.bulan}
                  className="flex justify-between gap-2 border-t border-garis py-2 text-sm first:border-t-0 first:pt-0 last:pb-0"
                >
                  <span>{b.label}</span>
                  <span>
                    {b.keluargaAktif} aktif · {b.keluargaBaru} baru
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------- 5.16.3 Antrean permohonan langganan ----------
//
// Sebelumnya antrean verifikasi pembelian hanya ada di Pengaturan.
// Di Panel Pemilik, pemilik melihatnya bersama daftar keluarga &
// paket aktif, supaya permohonan pelanggan tidak terlewat.

function AntreanVerifikasiPembayaran() {
  const queryClient = useQueryClient();
  const permintaanQ = useQuery({
    queryKey: ["permintaan"],
    queryFn: () => api.listPurchaseRequests({}),
  });
  const antrean =
    permintaanQ.data?.permintaan.filter((p) => p.status === "menunggu") ?? [];
  const sudahDiputus =
    permintaanQ.data?.permintaan.filter((p) => p.status !== "menunggu") ?? [];
  return (
    <div className="mt-6 border-t border-garis pt-4">
      <h4 className="font-serif text-lg font-bold">
        Permohonan Langganan — Antrean Verifikasi
      </h4>
      <p className="mt-1 text-sm text-redup">
        Permintaan beli paket lewat transfer bank. Periksa bukti transfer
        dan mutasi rekeningmu, lalu setujui untuk mengaktifkan paketnya,
        atau tolak dengan alasan. Permintaan yang sudah diputus ada di
        bawah antrean.
      </p>
      {permintaanQ.isPending && (
        <p role="status" className="mt-2 text-sm">
          Memuat antrean…
        </p>
      )}
      {permintaanQ.error && (
        <PesanGagal pesan="Antrean permohonan belum dapat dimuat. Coba lagi." />
      )}
      {permintaanQ.data && antrean.length === 0 && (
        <p className="mt-3 rounded-lg border border-garis bg-lembar p-3 text-sm text-redup">
          Tidak ada permohonan yang menunggu verifikasi.
        </p>
      )}
      <div className="mt-3 flex flex-col gap-3">
        {antrean.map((item) => (
          <BarisVerifikasi
            key={item.id}
            item={item}
            onSelesai={() => {
              void queryClient.invalidateQueries({ queryKey: ["permintaan"] });
              void queryClient.invalidateQueries({
                queryKey: ["ownerDashboard"],
              });
              void queryClient.invalidateQueries({
                queryKey: ["keluargaPemilik"],
              });
            }}
          />
        ))}
      </div>
      {sudahDiputus.length > 0 && (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-semibold text-zamrud-gelap">
            Permohonan yang sudah diputus ({sudahDiputus.length})
          </summary>
          <div className="mt-3 flex flex-col gap-3">
            {sudahDiputus.slice(0, 10).map((item) => (
              <div
                key={item.id}
                className="rounded-lg border border-garis bg-lembar p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <RincianPermintaan item={item} />
                  <ChipStatus status={item.status} />
                </div>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

// ---------- Halaman Panel Pemilik (mode pemilik) ----------
//
// Saat peramban sudah membuka mode pemilik, yang tampil HANYA menu
// pemilik — menu keluarga (dashboard keluarga, acara, cari tamu,
// rangkuman, pindai foto, tambah manual) disembunyikan. Sebaliknya,
// pengguna keluarga biasa tidak pernah melihat halaman ini.

export type BagianPemilik =
  | "dashboard"
  | "permohonan"
  | "pelanggan"
  | "paket"
  | "kunci"
  | "template"
  | "pengumuman"
  | "laporan"
  | "bantuan"
  | "pengaturan";

export function HalamanPanelPemilik({
  bagian,
  onKeluar,
  onKeBagian,
}: {
  bagian: BagianPemilik;
  onKeluar: () => void;
  onKeBagian?: (bagian: BagianPemilik) => void;
}) {
  const pengaturanQ = useQuery({
    queryKey: ["settings"],
    queryFn: () => api.getSettings({}),
  });
  const keluargaQ = useQuery({
    queryKey: ["keluargaPemilik"],
    queryFn: () => api.listFamilies({}),
  });
  const keluargaList =
    keluargaQ.data?.keluarga.map((k) => ({ id: k.id, nama: k.nama })) ?? [];
  const paketNamaList =
    pengaturanQ.data?.paket.map((p) => p.nama) ?? [];
  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-3xl font-bold">Panel Pemilik</h2>
          <p className="mt-1 text-redup">
            Kelola pelanggan, permohonan langganan, dan layanan CATETAMU.
          </p>
        </div>
        <button
          type="button"
          onClick={onKeluar}
          className="flex shrink-0 items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-redup hover:bg-paper hover:text-tinta"
        >
          <LogOut className="h-5 w-5" />
          Keluar
        </button>
      </div>
      {/* Satu lapis navigasi saja: sidebar (desktop) / nav atas (tablet) /
          nav bawah (ponsel) di App sudah cukup — nav pil di dalam panel
          ini dihapus supaya pemilik tidak melihat menu yang sama tiga
          kali. Halaman cukup menampilkan judul bagiannya. */}
      <div className="mt-2">
        {bagian === "dashboard" && <DashboardPemilik />}
        {bagian === "permohonan" && <AntreanVerifikasiPembayaran />}
        {bagian === "pelanggan" && (
          <>
            <KelolaKeluarga />
            <BatalkanPaket />
          </>
        )}
        {bagian === "paket" && <AturPaketPemilik />}
        {bagian === "kunci" && <KunciApiPemilik />}
        {bagian === "template" && <TemplateUndanganPemilik />}
        {bagian === "pengumuman" && (
          <div className="mt-4">
            <PengumumanPemilik
              paketNamaList={paketNamaList}
              keluargaList={keluargaList}
            />
          </div>
        )}
        {bagian === "laporan" && (
          <LaporanPemilik
            onKePaket={
              onKeBagian ? () => onKeBagian("paket") : undefined
            }
          />
        )}
        {bagian === "pengaturan" && <PengaturanServer />}
        {bagian === "bantuan" && (
          <div className="mt-6 border-t border-garis pt-4">
            <h4 className="font-serif text-lg font-bold">
              Antrean Bantuan / Dukungan
            </h4>
            <p className="mt-1 text-sm text-redup">
              Balas tiket, ubah statusnya, dan — hanya bila benar-benar
              diperlukan — minta persetujuan pemilik akun untuk melihat
              data keluarganya. Tanpa persetujuan, bantuan diberikan dari
              keterangan pengguna dan metadata layanan saja.
            </p>
            <div className="mt-3">
              <DaftarTiket untukPemilik={true} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
