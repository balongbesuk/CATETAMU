import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ChangeEvent } from "react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import { SeksiBantuanPengguna } from "./Bantuan";
import { PesanGagal } from "./components";
import { PanelPemilikLanjutan } from "./Pemilik";
import {
fileKeJpegBase64,
formatKetikNominal,
formatRupiah,
formatTanggalWaktu,
parseNominal,
} from "./lib";

const FIELDS = actionFields<typeof Actions>();

type PengaturanData = ApiResponse<typeof api, "getSettings">;
type Paket = PengaturanData["paket"][number];
type Langganan = PengaturanData["langganan"][number];
type Permintaan = ApiResponse<
  typeof api,
  "listPurchaseRequests"
>["permintaan"][number];
type AcaraPilihan = ApiResponse<typeof api, "getDashboard">["acara"][number];

const LABEL_JENIS_PAKET: Record<Paket["jenis"], string> = {
  sekali_pakai: "Sekali pakai per acara",
  bulanan: "Bulanan",
  tahunan: "Tahunan",
};

const LABEL_STATUS: Record<Permintaan["status"], string> = {
  menunggu: "Menunggu verifikasi",
  disetujui: "Disetujui",
  ditolak: "Ditolak",
  dibatalkan: "Dibatalkan",
};

const PANDUAN_KEY: Record<string, string> = {
  datalab:
    "Buat akun di Datalab, buka halaman API Keys, buat key baru, lalu tempel di sini. Datalab memberi jatah halaman gratis untuk pemakaian awal.",
  gemini:
    "Buka Google AI Studio, masuk dengan akun Google, buat API key pada proyekmu, lalu tempel di sini.",
  google_vision:
    "Buka Google Cloud Console, aktifkan Vision API pada proyekmu, buat API key di menu Credentials, lalu tempel di sini.",
};

function ChipStatus({ status }: { status: Permintaan["status"] }) {
  const warna =
    status === "disetujui"
      ? "bg-zamrud-gelap text-white dark:text-[#10240f]"
      : status === "menunggu"
        ? "bg-[#fdf6e9] text-emas dark:bg-[#2a2113]"
        : status === "ditolak"
          ? "bg-[#fdecec] text-bahaya dark:bg-[#2b1512]"
          : "bg-paper text-redup";
  return (
    <span
      className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${warna}`}
    >
      {LABEL_STATUS[status]}
    </span>
  );
}

function RincianPermintaan({ item }: { item: Permintaan }) {
  return (
    <div className="text-sm">
      <p>
        <strong>{item.paketNama}</strong> · {LABEL_JENIS_PAKET[item.jenis]}
        {item.acaraNama ? ` · untuk acara ${item.acaraNama}` : " · semua acara"}
      </p>
      <p className="text-redup">
        Pembeli: {item.namaPembeli} ·{" "}
        {item.harga === null
          ? "Harga belum diatur"
          : formatRupiah(item.harga)}
        {item.masaHari ? ` · berlaku ${item.masaHari} hari` : ""} · diajukan{" "}
        {formatTanggalWaktu(item.dibuatPada)}
      </p>
      {item.status === "ditolak" && item.catatan && (
        <p className="mt-1 text-bahaya">Alasan ditolak: {item.catatan}</p>
      )}
      {item.buktiUrl && (
        <p className="mt-1">
          <a
            href={item.buktiUrl}
            target="_blank"
            rel="noreferrer"
            className="font-medium text-zamrud underline"
          >
            Lihat bukti transfer
          </a>
        </p>
      )}
    </div>
  );
}

/** Satu baris antrean verifikasi pemilik: setujui / tolak satu permintaan. */
function BarisVerifikasi({
  item,
  onSelesai,
}: {
  item: Permintaan;
  onSelesai: () => void;
}) {
  const [masaTeks, setMasaTeks] = useState(
    item.masaHari === null ? "" : String(item.masaHari),
  );
  const [catatan, setCatatan] = useState("");
  const [galat, setGalat] = useState("");

  const setujui = useMutation({
    mutationFn: api.approvePurchaseRequest,
    onSuccess: onSelesai,
    onError: (e) =>
      setGalat(e instanceof Error ? e.message : "Persetujuan gagal."),
  });
  const tolak = useMutation({
    mutationFn: api.rejectPurchaseRequest,
    onSuccess: onSelesai,
    onError: (e) =>
      setGalat(e instanceof Error ? e.message : "Penolakan gagal."),
  });

  function klikSetujui() {
    setGalat("");
    const bersih = masaTeks.replace(/[^0-9]/g, "");
    const masa = bersih === "" ? null : Number.parseInt(bersih, 10);
    if (masa !== null && (!Number.isFinite(masa) || masa < 1)) {
      setGalat("Masa berlaku harus berupa angka hari 1 atau lebih.");
      return;
    }
    setujui.mutate({ id: item.id, masaHari: masa });
  }

  return (
    <div className="rounded-lg border border-garis bg-lembar p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <RincianPermintaan item={item} />
        <ChipStatus status={item.status} />
      </div>
      {item.buktiUrl && (
        <img
          src={item.buktiUrl}
          alt={`Bukti transfer pembelian paket ${item.paketNama} oleh ${item.namaPembeli}`}
          className="mt-2 max-h-56 rounded-md border border-garis object-contain"
        />
      )}
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="block text-sm">
          Masa berlaku (hari)
          <input
            inputMode="numeric"
            aria-label={`Masa berlaku persetujuan paket ${item.paketNama}`}
            value={masaTeks}
            onChange={(e) => setMasaTeks(e.target.value)}
            placeholder="dari definisi paket"
            className="mt-1 w-36 rounded-md border border-garis bg-lembar px-2 py-2"
          />
        </label>
        <button
          type="button"
          disabled={setujui.isPending || tolak.isPending}
          onClick={klikSetujui}
          className="rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-white disabled:opacity-50 dark:text-[#10240f]"
        >
          Setujui & Aktifkan
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <label className="block min-w-0 flex-1 text-sm">
          Alasan bila ditolak
          <input
            {...FIELDS.rejectPurchaseRequest.catatan}
            aria-label={`Alasan penolakan paket ${item.paketNama}`}
            value={catatan}
            onChange={(e) => setCatatan(e.target.value)}
            placeholder="mis. transfer belum masuk"
            className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
          />
        </label>
        <button
          type="button"
          disabled={setujui.isPending || tolak.isPending}
          onClick={() => {
            setGalat("");
            tolak.mutate({ id: item.id, catatan: catatan.trim() });
          }}
          className="rounded-lg border border-bahaya px-4 py-2 font-semibold text-bahaya disabled:opacity-50"
        >
          Tolak
        </button>
      </div>
      {galat && <PesanGagal pesan={galat} />}
    </div>
  );
}

/** Formulir pemilik: beri / perpanjang paket secara manual (PRD 5.16.4). */
function FormulirBeriPaket({
  paketList,
  acaraList,
}: {
  paketList: Paket[];
  acaraList: AcaraPilihan[];
}) {
  const queryClient = useQueryClient();
  const [namaPaket, setNamaPaket] = useState("");
  const [keluargaId, setKeluargaId] = useState("1");
  const [acaraId, setAcaraId] = useState("");
  const [masaTeks, setMasaTeks] = useState("");
  const [alasan, setAlasan] = useState("");
  const [galat, setGalat] = useState("");
  const [sukses, setSukses] = useState("");

  const terpilih = paketList.find((p) => p.nama === namaPaket) ?? null;

  const keluargaQ = useQuery({
    queryKey: ["keluargaPemilik"],
    queryFn: () => api.listFamilies({}),
  });
  const acaraKeluargaQ = useQuery({
    queryKey: ["acaraKeluargaPemilik", keluargaId],
    queryFn: () => api.listFamilyEvents({ keluargaId: Number(keluargaId) }),
    enabled: keluargaId !== "1",
  });
  const acaraPilihan: { id: number; nama: string }[] =
    keluargaId === "1"
      ? acaraList
      : (acaraKeluargaQ.data?.acara ?? []);

  const beri = useMutation({
    mutationFn: api.grantPlan,
    onSuccess: (d) => {
      setSukses(
        `Paket aktif sampai ${formatTanggalWaktu(d.aktifSampai)}.`,
      );
      void queryClient.invalidateQueries({ queryKey: ["settings"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["permintaan"] });
      void queryClient.invalidateQueries({ queryKey: ["keluargaPemilik"] });
    },
    onError: (e) =>
      setGalat(e instanceof Error ? e.message : "Pemberian paket gagal."),
  });

  function kirim() {
    setGalat("");
    setSukses("");
    if (!terpilih) {
      setGalat("Pilih paket yang akan diberikan.");
      return;
    }
    if (terpilih.jenis === "sekali_pakai" && acaraId === "") {
      setGalat("Paket sekali pakai harus dipilih untuk acara mana.");
      return;
    }
    const bersih = masaTeks.replace(/[^0-9]/g, "");
    const masa = bersih === "" ? null : Number.parseInt(bersih, 10);
    if (masa !== null && (!Number.isFinite(masa) || masa < 1)) {
      setGalat("Masa berlaku harus berupa angka hari 1 atau lebih.");
      return;
    }
    beri.mutate({
      paketNama: terpilih.nama,
      masaHari: masa,
      acaraId: acaraId === "" ? null : Number(acaraId),
      keluargaId: Number(keluargaId),
      alasan: alasan.trim(),
    });
  }

  return (
    <div className="mt-4 rounded-lg border border-garis bg-lembar p-3">
      <h4 className="font-semibold">Beri / Perpanjang Paket Manual</h4>
      <p className="mt-1 text-sm text-redup">
        Untuk paket gratis percobaan, pembayaran di luar aplikasi, atau
        perpanjangan khusus. Pilih keluarga sasaran; tindakan dan
        alasannya tercatat pada catatan tindakan pemilik. Bila paket pada
        cakupan yang sama masih aktif, masa berlakunya ditambah dari akhir
        masa aktif berjalan.
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <label className="block text-sm">
          Keluarga sasaran
          <select
            aria-label="Keluarga sasaran pemberian paket manual"
            value={keluargaId}
            onChange={(e) => {
              setKeluargaId(e.target.value);
              setAcaraId("");
            }}
            className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
          >
            {(keluargaQ.data?.keluarga ?? [{ id: 1, nama: "Keluarga Utama" }]).map(
              (k) => (
                <option key={k.id} value={k.id}>
                  {k.nama}
                </option>
              ),
            )}
          </select>
        </label>
        <label className="block text-sm">
          Paket
          <select
            aria-label="Paket yang diberikan manual"
            value={namaPaket}
            onChange={(e) => {
              setNamaPaket(e.target.value);
              const p = paketList.find((x) => x.nama === e.target.value);
              setMasaTeks(p?.masaHari ? String(p.masaHari) : "");
            }}
            className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
          >
            <option value="">— Pilih paket —</option>
            {paketList.map((p) => (
              <option key={p.nama} value={p.nama}>
                {p.nama}
              </option>
            ))}
          </select>
        </label>
        {terpilih?.jenis === "sekali_pakai" && (
          <label className="block text-sm">
            Untuk acara
            <select
              aria-label="Acara untuk paket sekali pakai yang diberikan manual"
              value={acaraId}
              onChange={(e) => setAcaraId(e.target.value)}
              className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
            >
              <option value="">— Pilih acara —</option>
              {acaraPilihan.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nama}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="block text-sm">
          Masa berlaku (hari)
          <input
            inputMode="numeric"
            aria-label="Masa berlaku paket yang diberikan manual dalam hari"
            value={masaTeks}
            onChange={(e) => setMasaTeks(e.target.value)}
            placeholder="dari definisi paket"
            className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
          />
        </label>
        <label className="block text-sm sm:col-span-2">
          Alasan pemberian / perpanjangan
          <input
            {...FIELDS.grantPlan.alasan}
            aria-label="Alasan pemberian paket manual"
            value={alasan}
            onChange={(e) => setAlasan(e.target.value)}
            placeholder="mis. paket percobaan keluarga baru"
            className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
          />
        </label>
      </div>
      {galat && <PesanGagal pesan={galat} />}
      {sukses && (
        <p role="status" className="mt-2 text-sm font-medium text-zamrud">
          {sukses}
        </p>
      )}
      <button
        type="button"
        onClick={kirim}
        disabled={beri.isPending}
        className="mt-3 rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-white disabled:opacity-50 dark:text-[#10240f]"
      >
        Berikan Paket
      </button>
    </div>
  );
}

/** Formulir pengajuan pembelian satu paket setelah transfer bank. */
function FormulirBeli({
  paket,
  acaraList,
  rekening,
  onBatal,
  onTerkirim,
}: {
  paket: Paket;
  acaraList: AcaraPilihan[];
  rekening: PengaturanData["rekening"];
  onBatal: () => void;
  onTerkirim: () => void;
}) {
  const [namaPembeli, setNamaPembeli] = useState("");
  const [acaraId, setAcaraId] = useState("");
  const [bukti, setBukti] = useState<{
    dataBase64: string;
    mimeType: string;
  } | null>(null);
  const [namaBukti, setNamaBukti] = useState("");
  const [error, setError] = useState("");

  const ajukan = useMutation({
    mutationFn: api.createPurchaseRequest,
    onSuccess: onTerkirim,
    onError: (e) =>
      setError(e instanceof Error ? e.message : "Pengajuan gagal dikirim."),
  });

  async function pilihBukti(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const hasil = await fileKeJpegBase64(file);
      setBukti(hasil);
      setNamaBukti(file.name);
      setError("");
    } catch {
      setError("Foto bukti transfer tidak dapat dibuka. Coba foto lain.");
    }
  }

  function kirim() {
    if (!namaPembeli.trim()) {
      setError("Isi nama pembeli sesuai nama pada bukti transfer.");
      return;
    }
    if (paket.jenis === "sekali_pakai" && acaraId === "") {
      setError("Pilih acara untuk paket sekali pakai ini.");
      return;
    }
    setError("");
    ajukan.mutate({
      paketNama: paket.nama,
      namaPembeli: namaPembeli.trim(),
      acaraId: acaraId === "" ? null : Number(acaraId),
      bukti,
    });
  }

  return (
    <div className="mt-3 rounded-xl border-2 border-zamrud-gelap bg-lembar p-4">
      <h4 className="font-serif text-lg font-bold">
        Ajukan Pembelian — {paket.nama}
      </h4>
      <p className="mt-1 text-sm text-redup">
        {LABEL_JENIS_PAKET[paket.jenis]}
        {paket.masaHari ? ` · berlaku ${paket.masaHari} hari` : ""} ·{" "}
        {paket.harga === null
          ? "Harga belum diatur oleh pemilik aplikasi — pengajuan tetap dapat dikirim, pemilik yang memastikan nominalnya."
          : formatRupiah(paket.harga)}
      </p>
      {rekening.nomor ? (
        <p className="mt-2 rounded-lg bg-paper p-3 text-sm">
          Transfer ke: <strong>{rekening.bank}</strong> ·{" "}
          <strong>{rekening.nomor}</strong> a.n.{" "}
          <strong>{rekening.atasNama}</strong>
        </p>
      ) : (
        <p className="mt-2 text-sm text-redup">
          Rekening tujuan transfer belum diatur oleh pemilik aplikasi.
        </p>
      )}
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <label className="block text-sm">
          Nama pembeli (sesuai bukti transfer)
          <input
            {...FIELDS.createPurchaseRequest.namaPembeli}
            aria-label="Nama pembeli sesuai bukti transfer"
            value={namaPembeli}
            onChange={(e) => setNamaPembeli(e.target.value)}
            className="mt-1 w-full rounded-md border border-garis bg-lembar px-3 py-2"
          />
        </label>
        {paket.jenis === "sekali_pakai" && (
          <label className="block text-sm">
            Untuk acara
            <select
              aria-label="Acara untuk paket sekali pakai yang dibeli"
              value={acaraId}
              onChange={(e) => setAcaraId(e.target.value)}
              className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
            >
              <option value="">— Pilih acara —</option>
              {acaraList.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nama}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="mt-3">
        <label className="block text-sm">
          Bukti transfer (foto, opsional)
          <input
            type="file"
            accept="image/*"
            aria-label="Foto bukti transfer"
            onChange={(e) => void pilihBukti(e)}
            className="mt-1 block w-full text-sm"
          />
        </label>
        {bukti && (
          <p className="mt-1 text-sm text-redup">
            Bukti terlampir: {namaBukti || "foto bukti transfer"}
          </p>
        )}
      </div>
      {error && <PesanGagal pesan={error} />}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={kirim}
          disabled={ajukan.isPending}
          className="rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-white disabled:opacity-50 dark:text-[#10240f]"
        >
          Kirim Pengajuan
        </button>
        <button
          type="button"
          onClick={onBatal}
          className="rounded-lg border border-garis px-4 py-2"
        >
          Batal
        </button>
      </div>
      <p className="mt-2 text-sm text-redup">
        Setelah dikirim, pengajuan menunggu verifikasi pemilik aplikasi.
        Paket aktif begitu pemilik menyetujui transfermu.
      </p>
    </div>
  );
}

function BagianApiKey({
  item,
}: {
  item: PengaturanData["apiKeys"][number];
}) {
  const queryClient = useQueryClient();
  const [kunciBaru, setKunciBaru] = useState("");
  const [galat, setGalat] = useState("");
  const [sukses, setSukses] = useState("");

  const simpan = useMutation({
    mutationFn: api.saveApiKey,
    onSuccess: (d) => {
      setKunciBaru("");
      setSukses(`Key tersimpan (${d.samaran}).`);
      void queryClient.invalidateQueries({ queryKey: ["settings"] });
    },
    onError: (e) =>
      setGalat(e instanceof Error ? e.message : "Key gagal disimpan."),
  });
  const hapus = useMutation({
    mutationFn: api.deleteApiKey,
    onSuccess: () => {
      setSukses("Key dihapus.");
      void queryClient.invalidateQueries({ queryKey: ["settings"] });
    },
    onError: (e) =>
      setGalat(e instanceof Error ? e.message : "Key gagal dihapus."),
  });

  return (
    <div className="rounded-xl border border-garis bg-lembar p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h4 className="font-semibold">{item.label}</h4>
        <span className="text-sm text-redup">
          {item.tersimpan ? `Tersimpan · ${item.samaran}` : "Belum diisi"}
        </span>
      </div>
      <p className="mt-1 text-sm text-redup">{PANDUAN_KEY[item.penyedia]}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <input
          {...FIELDS.saveApiKey.kunci}
          type="password"
          value={kunciBaru}
          onChange={(e) => setKunciBaru(e.target.value)}
          placeholder="Tempel API key milikmu"
          aria-label={`API key baru untuk ${item.label}`}
          className="min-w-0 flex-1 rounded-md border border-garis bg-lembar px-3 py-2"
        />
        <button
          type="button"
          disabled={simpan.isPending || kunciBaru.trim().length < 8}
          onClick={() => {
            setGalat("");
            setSukses("");
            simpan.mutate({
              penyedia: item.penyedia,
              kunci: kunciBaru.trim(),
            });
          }}
          className="rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-white disabled:opacity-50 dark:text-[#10240f]"
        >
          Simpan Key
        </button>
        {item.tersimpan && (
          <button
            type="button"
            disabled={hapus.isPending}
            onClick={() => {
              setGalat("");
              setSukses("");
              hapus.mutate({ penyedia: item.penyedia });
            }}
            className="rounded-lg border border-garis px-4 py-2 text-bahaya"
          >
            Hapus
          </button>
        )}
      </div>
      {galat && <PesanGagal pesan={galat} />}
      {sukses && (
        <p role="status" className="mt-2 text-sm font-medium text-zamrud">
          {sukses}
        </p>
      )}
    </div>
  );
}

export function HalamanPengaturan() {
  const queryClient = useQueryClient();
  const pengaturan = useQuery({
    queryKey: ["settings"],
    queryFn: () => api.getSettings({}),
  });
  const dash = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api.getDashboard({}),
  });
  const permintaanQ = useQuery({
    queryKey: ["permintaan"],
    queryFn: () => api.listPurchaseRequests({}),
  });

  const [batasTeks, setBatasTeks] = useState("");
  const [paketEdit, setPaketEdit] = useState<Paket[]>([]);
  const [bank, setBank] = useState("");
  const [nomorRek, setNomorRek] = useState("");
  const [atasNama, setAtasNama] = useState("");
  const [galatPaket, setGalatPaket] = useState("");
  const [suksesPaket, setSuksesPaket] = useState("");
  const [paketDibeli, setPaketDibeli] = useState<Paket | null>(null);
  const [suksesBeli, setSuksesBeli] = useState("");
  const [galatBatal, setGalatBatal] = useState("");

  useEffect(() => {
    if (pengaturan.data) {
      setBatasTeks(String(pengaturan.data.batasScanGratis));
      setPaketEdit(pengaturan.data.paket);
      setBank(pengaturan.data.rekening.bank);
      setNomorRek(pengaturan.data.rekening.nomor);
      setAtasNama(pengaturan.data.rekening.atasNama);
    }
  }, [pengaturan.data]);

  const simpanPaket = useMutation({
    mutationFn: api.updatePlanSettings,
    onSuccess: () => {
      setSuksesPaket("Pengaturan paket tersimpan dan langsung berlaku.");
      void queryClient.invalidateQueries({ queryKey: ["settings"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (e) =>
      setGalatPaket(
        e instanceof Error ? e.message : "Pengaturan gagal disimpan.",
      ),
  });

  const batalkan = useMutation({
    mutationFn: api.cancelPurchaseRequest,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["permintaan"] });
    },
    onError: (e) =>
      setGalatBatal(
        e instanceof Error ? e.message : "Permintaan gagal dibatalkan.",
      ),
  });

  function segarkanSetelahVerifikasi() {
    void queryClient.invalidateQueries({ queryKey: ["permintaan"] });
    void queryClient.invalidateQueries({ queryKey: ["settings"] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  }

  if (pengaturan.isPending) return <p role="status">Memuat pengaturan…</p>;
  if (pengaturan.error || !pengaturan.data) {
    return <PesanGagal pesan="Pengaturan belum dapat dimuat. Coba lagi." />;
  }
  const data = pengaturan.data;
  const persen =
    data.batasScanGratis > 0
      ? Math.min(100, Math.round((data.scanTerpakai / data.batasScanGratis) * 100))
      : 100;
  const acaraList = dash.data?.acara ?? [];
  const permintaan = permintaanQ.data?.permintaan ?? [];
  const antrean = permintaan.filter((p) => p.status === "menunggu");
  const langgananAktif = data.langganan.filter((l) => l.masihAktif);

  function ubahPaket(idx: number, patch: Partial<Paket>) {
    setPaketEdit((prev) =>
      prev.map((p, i) => (i === idx ? { ...p, ...patch } : p)),
    );
  }

  function kirimPengaturanPaket() {
    setGalatPaket("");
    setSuksesPaket("");
    const batas = parseNominal(batasTeks);
    if (batas === null || batas < 0) {
      setGalatPaket("Batas scan gratis harus berupa angka 0 atau lebih.");
      return;
    }
    simpanPaket.mutate({
      batasScanGratis: batas,
      paket: paketEdit,
      rekening: { bank, nomor: nomorRek, atasNama },
    });
  }

  return (
    <div>
      <h2 className="font-serif text-3xl font-bold">Pengaturan</h2>

      <section
        aria-label="Pemakaian scan"
        className="mt-4 rounded-xl border border-garis bg-lembar p-4"
      >
        <h3 className="font-serif text-xl font-bold">Pemakaian Scan Buku Tamu</h3>
        <p className="mt-1 text-sm">
          {data.scanTerpakai} dari {data.batasScanGratis.toLocaleString("id-ID")}{" "}
          halaman gratis sudah terpakai.
        </p>
        <div
          className="mt-2 h-3 w-full overflow-hidden rounded-full bg-paper"
          role="progressbar"
          aria-valuenow={data.scanTerpakai}
          aria-valuemax={data.batasScanGratis}
          aria-label="Pemakaian halaman scan gratis"
        >
          <div
            className="h-full bg-zamrud"
            style={{ width: `${persen}%` }}
          />
        </div>
        {langgananAktif.length > 0 ? (
          <p className="mt-2 text-sm font-medium text-zamrud">
            Paket berbayar sedang aktif — scan dapat dilanjutkan melampaui
            batas gratis selama masa berlaku paket.
          </p>
        ) : (
          data.scanTerpakai >= data.batasScanGratis && (
            <p className="mt-2 text-sm font-medium text-emas">
              Batas gratis tercapai — scan berikutnya memerlukan paket
              berbayar yang aktif. Tambah data manual, pencarian, rangkuman,
              dan ekspor tetap dapat dipakai, dan seluruh datamu tetap
              tersimpan.
            </p>
          )
        )}
      </section>

      <section aria-label="Paket saya" className="mt-6">
        <h3 className="font-serif text-xl font-bold">Paket Saya</h3>
        {data.langganan.length === 0 ? (
          <p className="mt-1 text-sm text-redup">
            Belum ada paket berbayar yang pernah aktif. Kamu sedang memakai
            paket gratis dengan batas {data.batasScanGratis.toLocaleString("id-ID")}{" "}
            halaman scan.
          </p>
        ) : (
          <div className="mt-2 flex flex-col gap-2">
            {data.langganan.map((l: Langganan) => (
              <div
                key={l.id}
                className="rounded-xl border border-garis bg-lembar p-3 text-sm"
              >
                <p>
                  <strong>{l.paketNama}</strong> ·{" "}
                  {LABEL_JENIS_PAKET[l.jenis]}
                  {l.acaraNama
                    ? ` · untuk acara ${l.acaraNama}`
                    : " · semua acara"}
                </p>
                <p className="text-redup">
                  Berlaku {formatTanggalWaktu(l.aktifDari)} s.d.{" "}
                  {formatTanggalWaktu(l.aktifSampai)} ·{" "}
                  {l.masihAktif ? (
                    <span className="font-semibold text-zamrud">
                      Sedang aktif
                    </span>
                  ) : (
                    <span>Sudah berakhir</span>
                  )}
                </p>
              </div>
            ))}
          </div>
        )}
        <p className="mt-2 text-sm text-redup">
          Setelah masa berlaku paket berakhir, seluruh datamu tetap
          tersimpan dan tidak terhapus — hanya scan baru yang kembali
          mengikuti batas gratis sampai paket diperpanjang atau dibeli lagi.
        </p>
      </section>

      <section aria-label="Paket berbayar" className="mt-6">
        <h3 className="font-serif text-xl font-bold">Paket Berbayar</h3>
        <p className="mt-1 text-sm text-redup">
          Pembayaran dilakukan via transfer bank dan diverifikasi manual
          oleh pemilik aplikasi. Transfer dulu, lalu ajukan pembelian dari
          tombol pada paket — paket aktif setelah pemilik menyetujui.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {data.paket.map((p) => (
            <div
              key={p.nama}
              className="flex flex-col rounded-xl border border-garis bg-lembar p-4"
            >
              <p className="font-serif text-lg font-bold">{p.nama}</p>
              <p className="text-sm text-redup">
                {LABEL_JENIS_PAKET[p.jenis]}
                {p.masaHari ? ` · berlaku ${p.masaHari} hari` : ""}
              </p>
              <p className="mt-2 text-lg font-bold text-emas">
                {p.harga === null
                  ? "Harga belum diatur"
                  : formatRupiah(p.harga)}
              </p>
              <p className="mt-1 flex-1 text-sm">{p.keterangan}</p>
              <button
                type="button"
                onClick={() => {
                  setSuksesBeli("");
                  setPaketDibeli(p);
                }}
                className="mt-3 rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-white dark:text-[#10240f]"
              >
                Beli Paket Ini
              </button>
            </div>
          ))}
        </div>
        {suksesBeli && (
          <p role="status" className="mt-3 text-sm font-medium text-zamrud">
            {suksesBeli}
          </p>
        )}
        {paketDibeli && (
          <FormulirBeli
            key={paketDibeli.nama}
            paket={paketDibeli}
            acaraList={acaraList}
            rekening={data.rekening}
            onBatal={() => setPaketDibeli(null)}
            onTerkirim={() => {
              setPaketDibeli(null);
              setSuksesBeli(
                "Pengajuan pembelian terkirim dan menunggu verifikasi pemilik aplikasi. Statusnya dapat dipantau pada daftar Permintaan Pembelian di bawah.",
              );
              void queryClient.invalidateQueries({
                queryKey: ["permintaan"],
              });
            }}
          />
        )}
        {data.rekening.nomor ? (
          <p className="mt-3 rounded-lg bg-paper p-3 text-sm">
            Transfer ke: <strong>{data.rekening.bank}</strong> ·{" "}
            <strong>{data.rekening.nomor}</strong> a.n.{" "}
            <strong>{data.rekening.atasNama}</strong>
          </p>
        ) : (
          <p className="mt-3 text-sm text-redup">
            Rekening tujuan transfer belum diatur oleh pemilik aplikasi.
          </p>
        )}
      </section>

      <section aria-label="Permintaan pembelian saya" className="mt-6">
        <h3 className="font-serif text-xl font-bold">Permintaan Pembelian</h3>
        {permintaanQ.isPending && (
          <p role="status" className="mt-2 text-sm">
            Memuat permintaan…
          </p>
        )}
        {permintaanQ.data && permintaan.length === 0 && (
          <p className="mt-1 text-sm text-redup">
            Belum ada permintaan pembelian. Ajukan dari tombol Beli pada
            paket di atas setelah transfer.
          </p>
        )}
        {galatBatal && <PesanGagal pesan={galatBatal} />}
        <div className="mt-2 flex flex-col gap-2">
          {permintaan.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-garis bg-lembar p-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <RincianPermintaan item={item} />
                <ChipStatus status={item.status} />
              </div>
              {item.status === "disetujui" && item.diputuskanPada && (
                <p className="mt-1 text-sm text-redup">
                  Disetujui pada {formatTanggalWaktu(item.diputuskanPada)}.
                </p>
              )}
              {item.status === "menunggu" && (
                <button
                  type="button"
                  disabled={batalkan.isPending}
                  onClick={() => {
                    setGalatBatal("");
                    batalkan.mutate({ id: item.id });
                  }}
                  className="mt-2 rounded-lg border border-garis px-3 py-1.5 text-sm disabled:opacity-50"
                >
                  Batalkan permintaan
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      <section
        aria-label="Pengaturan paket oleh pemilik aplikasi"
        className="mt-8 rounded-xl border-2 border-dashed border-garis p-4"
      >
        <h3 className="font-serif text-xl font-bold">
          Panel Pemilik Aplikasi — Atur Paket
        </h3>
        <p className="mt-1 text-sm text-redup">
          Perubahan di sini langsung berlaku tanpa mengubah kode: batas
          gratis, harga, masa berlaku, dan rekening tujuan transfer.
        </p>
        <label className="mt-3 block max-w-xs text-sm">
          Batas halaman scan gratis per keluarga
          <input
            inputMode="numeric"
            aria-label="Batas halaman scan gratis per keluarga"
            value={batasTeks}
            onChange={(e) => setBatasTeks(formatKetikNominal(e.target.value))}
            className="mt-1 w-full rounded-md border border-garis bg-lembar px-3 py-2"
          />
        </label>
        <div className="mt-4 flex flex-col gap-4">
          {paketEdit.map((p, idx) => (
            <div
              key={idx}
              className="grid gap-2 rounded-lg border border-garis bg-lembar p-3 sm:grid-cols-2"
            >
              <label className="block text-sm">
                Nama paket
                <input
                  {...FIELDS.updatePlanSettings.paket.nama}
                  aria-label={`Nama paket ${idx + 1}`}
                  value={p.nama}
                  onChange={(e) => ubahPaket(idx, { nama: e.target.value })}
                  className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
                />
              </label>
              <label className="block text-sm">
                Harga (Rp) — kosongkan bila belum diatur
                <input
                  inputMode="numeric"
                  aria-label={`Harga paket ${p.nama}`}
                  value={p.harga === null ? "" : p.harga.toLocaleString("id-ID")}
                  onChange={(e) =>
                    ubahPaket(idx, {
                      harga:
                        e.target.value.trim() === ""
                          ? null
                          : parseNominal(e.target.value),
                    })
                  }
                  className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
                />
              </label>
              <label className="block text-sm">
                Masa berlaku (hari)
                <input
                  inputMode="numeric"
                  aria-label={`Masa berlaku paket ${p.nama} dalam hari`}
                  value={p.masaHari === null ? "" : String(p.masaHari)}
                  onChange={(e) => {
                    const n = Number.parseInt(
                      e.target.value.replace(/[^0-9]/g, ""),
                      10,
                    );
                    ubahPaket(idx, {
                      masaHari: Number.isFinite(n) && n > 0 ? n : null,
                    });
                  }}
                  className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
                />
              </label>
              <label className="block text-sm">
                Keterangan
                <input
                  {...FIELDS.updatePlanSettings.paket.keterangan}
                  aria-label={`Keterangan paket ${p.nama}`}
                  value={p.keterangan}
                  onChange={(e) =>
                    ubahPaket(idx, { keterangan: e.target.value })
                  }
                  className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
                />
              </label>
            </div>
          ))}
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          <label className="block text-sm">
            Bank tujuan transfer
            <input
              {...FIELDS.updatePlanSettings.rekening.bank}
              aria-label="Bank tujuan transfer"
              value={bank}
              onChange={(e) => setBank(e.target.value)}
              className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
            />
          </label>
          <label className="block text-sm">
            Nomor rekening
            <input
              {...FIELDS.updatePlanSettings.rekening.nomor}
              aria-label="Nomor rekening tujuan transfer"
              value={nomorRek}
              onChange={(e) => setNomorRek(e.target.value)}
              className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
            />
          </label>
          <label className="block text-sm">
            Atas nama
            <input
              {...FIELDS.updatePlanSettings.rekening.atasNama}
              aria-label="Nama pemilik rekening tujuan transfer"
              value={atasNama}
              onChange={(e) => setAtasNama(e.target.value)}
              className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
            />
          </label>
        </div>
        {galatPaket && <PesanGagal pesan={galatPaket} />}
        {suksesPaket && (
          <p role="status" className="mt-2 text-sm font-medium text-zamrud">
            {suksesPaket}
          </p>
        )}
        <button
          type="button"
          onClick={kirimPengaturanPaket}
          disabled={simpanPaket.isPending}
          className="mt-3 rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-white disabled:opacity-50 dark:text-[#10240f]"
        >
          Simpan Pengaturan Paket
        </button>

        <div className="mt-6 border-t border-garis pt-4">
          <h4 className="font-serif text-lg font-bold">
            Verifikasi Pembayaran
          </h4>
          <p className="mt-1 text-sm text-redup">
            Periksa bukti transfer dan mutasi rekeningmu, lalu setujui
            untuk mengaktifkan paket pengaju, atau tolak dengan alasan.
          </p>
          {permintaanQ.isPending && (
            <p role="status" className="mt-2 text-sm">
              Memuat antrean…
            </p>
          )}
          {permintaanQ.data && antrean.length === 0 && (
            <p className="mt-2 text-sm text-redup">
              Tidak ada permintaan yang menunggu verifikasi.
            </p>
          )}
          <div className="mt-3 flex flex-col gap-3">
            {antrean.map((item) => (
              <BarisVerifikasi
                key={item.id}
                item={item}
                onSelesai={segarkanSetelahVerifikasi}
              />
            ))}
          </div>
        </div>

        <FormulirBeriPaket paketList={data.paket} acaraList={acaraList} />

        <PanelPemilikLanjutan paketNamaList={data.paket.map((p) => p.nama)} />
      </section>

      <section aria-label="API key OCR" className="mt-8">
        <h3 className="font-serif text-xl font-bold">API Key OCR</h3>
        <p className="mt-1 text-sm text-redup">
          Pada paket gratis, pengguna mengatur API key penyedia OCR-nya
          sendiri; pada paket berbayar, key diaturkan oleh pemilik aplikasi
          dan tidak perlu diisi. Key tersimpan tersamarkan dan tidak pernah
          ditampilkan utuh kembali.
        </p>
        <div className="mt-3 flex flex-col gap-3">
          {data.apiKeys.map((item) => (
            <BagianApiKey key={item.penyedia} item={item} />
          ))}
        </div>
      </section>

      <SeksiBantuanPengguna />
    </div>
  );
}
