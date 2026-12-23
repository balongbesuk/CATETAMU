import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useEffect, useState, type ChangeEvent } from "react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import { SeksiBantuanPengguna } from "./Bantuan";
import { PesanGagal, TombolPasangAplikasi } from "./components";
import { ChipStatus, RincianPermintaan } from "./Verifikasi";
import {
fileKeJpegBase64,
formatKetikNominal,
formatRupiah,
formatTanggalWaktu,
parseNominal,
} from "./lib";

const FIELDS = actionFields<typeof Actions>();

type PengaturanData = ApiResponse<typeof api, "getSettings">;
type Rekening = ApiResponse<typeof api, "getRekeningTujuan">;
type Paket = PengaturanData["paket"][number];
type Langganan = PengaturanData["langganan"][number];
type AcaraPilihan = ApiResponse<typeof api, "getDashboard">["acara"][number];

const LABEL_JENIS_PAKET: Record<Paket["jenis"], string> = {
  sekali_pakai: "Sekali pakai per acara",
  bulanan: "Bulanan",
  tahunan: "Tahunan",
};


const PANDUAN_KEY: Record<string, string> = {
  datalab:
    "Buat akun di Datalab, buka halaman API Keys, buat key baru, lalu tempel di sini. Datalab memberi jatah halaman gratis untuk pemakaian awal.",
  gemini:
    "Buka Google AI Studio, masuk dengan akun Google, buat API key pada proyekmu, lalu tempel di sini.",
  google_vision:
    "Buka Google Cloud Console, aktifkan Vision API pada proyekmu, buat API key di menu Credentials, lalu tempel di sini.",
};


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
      <h4 className="font-serif font-semibold">Beri / Perpanjang Paket Manual</h4>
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
        className="mt-3 rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-di-atas-aksen disabled:opacity-50"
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
  rekening: Rekening;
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
          ? "Harga paket ini belum diatur — kirim pengajuan dan pemilik akan menghubungimu dengan nominalnya sebelum kamu transfer."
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
          className="rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-di-atas-aksen disabled:opacity-50"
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
        Paket aktif begitu pemilik menyetujui.
      </p>
    </div>
  );
}

type HasilCekModel = ApiResponse<typeof api, "checkGeminiModels">;

function BagianApiKey({
  item,
  modelGemini = null,
}: {
  item: PengaturanData["apiKeys"][number];
  modelGemini?: string | null;
}) {
  const queryClient = useQueryClient();
  const [kunciBaru, setKunciBaru] = useState("");
  const [galat, setGalat] = useState("");
  const [sukses, setSukses] = useState("");
  const [hasilCek, setHasilCek] = useState<HasilCekModel | null>(null);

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
  const toggleAktif = useMutation({
    mutationFn: api.setPenyediaOcrAktif,
    onSuccess: (_d, v) => {
      setSukses(
        v.aktif
          ? `${item.label} diaktifkan.`
          : `${item.label} dinonaktifkan — scan akan memakai penyedia aktif berikutnya.`,
      );
      void queryClient.invalidateQueries({ queryKey: ["settings"] });
    },
    onError: (e) =>
      setGalat(e instanceof Error ? e.message : "Status gagal diubah."),
  });
  const cekModel = useMutation({
    mutationFn: api.checkGeminiModels,
    onSuccess: (d) => setHasilCek(d),
    onError: (e) =>
      setGalat(e instanceof Error ? e.message : "Cek update model gagal."),
  });
  const pakaiModel = useMutation({
    mutationFn: api.setModelGemini,
    onSuccess: (d) => {
      setSukses(
        d.modelGemini
          ? `Model Gemini ditentukan: ${d.modelGemini}.`
          : "Model Gemini kembali otomatis.",
      );
      setHasilCek((prev) =>
        prev ? { ...prev, modelDipakai: d.modelGemini, usang: false } : prev,
      );
      void queryClient.invalidateQueries({ queryKey: ["settings"] });
    },
    onError: (e) =>
      setGalat(e instanceof Error ? e.message : "Model gagal disimpan."),
  });

  return (
    <div
      className={`rounded-xl border border-garis bg-lembar p-4${item.aktif ? "" : " opacity-60"}`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <h4 className="font-serif font-semibold">{item.label}</h4>
        <span className="flex items-baseline gap-2">
          <span className="text-sm text-redup">
            {item.tersimpan ? `Tersimpan · ${item.samaran}` : "Belum diisi"}
            {item.aktif ? "" : " · Nonaktif"}
          </span>
          <button
            type="button"
            disabled={toggleAktif.isPending}
            onClick={() => {
              setGalat("");
              setSukses("");
              toggleAktif.mutate({
                penyedia: item.penyedia,
                aktif: !item.aktif,
              });
            }}
            className="rounded-lg border border-garis px-3 py-1 text-sm disabled:opacity-50"
          >
            {item.aktif ? "Nonaktifkan" : "Aktifkan"}
          </button>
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
          className="rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-di-atas-aksen disabled:opacity-50"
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
      {item.penyedia === "gemini" && (
        <div className="mt-3 rounded-lg border border-garis bg-paper p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm">
              Model dipakai:{" "}
              <strong>{modelGemini ?? "Otomatis"}</strong>
              {modelGemini
                ? " (ditentukan pemilik)"
                : " (dipilih dari daftar Google tiap scan)"}
            </p>
            <button
              type="button"
              disabled={cekModel.isPending}
              onClick={() => {
                setGalat("");
                setSukses("");
                cekModel.mutate({});
              }}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-garis bg-lembar px-3 py-2 text-sm font-semibold disabled:opacity-50"
            >
              <RefreshCw
                size={16}
                aria-hidden
                className={cekModel.isPending ? "animate-spin" : undefined}
              />
              {cekModel.isPending ? "Mengecek ke Google…" : "Cek Update Model"}
            </button>
          </div>
          {hasilCek && (
            <div className="mt-2 text-sm">
              <p>
                Terbaru kelas cepat:{" "}
                <strong>{hasilCek.modelTerbaru ?? "—"}</strong>
              </p>
              {hasilCek.usang && (
                <p className="mt-1 font-semibold text-emas">
                  Model pilihanmu ({hasilCek.modelDipakai}) sudah obsolete —
                  tidak ada lagi di daftar Google. Scan tetap jalan memakai
                  model berikutnya, tapi sebaiknya pilih model lain di bawah.
                </p>
              )}
              <ul className="mt-2 flex flex-col gap-1">
                {hasilCek.daftar.map((m) => (
                  <li
                    key={m}
                    className="flex flex-wrap items-center justify-between gap-2"
                  >
                    <span className="min-w-0 break-all">{m}</span>
                    <button
                      type="button"
                      disabled={pakaiModel.isPending || modelGemini === m}
                      onClick={() => {
                        setGalat("");
                        setSukses("");
                        pakaiModel.mutate({ model: m });
                      }}
                      className="min-h-11 rounded-lg border border-garis bg-lembar px-3 py-1.5 text-sm font-semibold disabled:opacity-50"
                    >
                      {modelGemini === m ? "Dipakai" : `Pakai ${m}`}
                    </button>
                  </li>
                ))}
              </ul>
              {modelGemini && (
                <button
                  type="button"
                  disabled={pakaiModel.isPending}
                  onClick={() => {
                    setGalat("");
                    setSukses("");
                    pakaiModel.mutate({ model: null });
                  }}
                  className="mt-2 min-h-11 rounded-lg border border-garis bg-lembar px-3 py-1.5 text-sm disabled:opacity-50"
                >
                  Kembali Otomatis
                </button>
              )}
              <p className="mt-2 text-redup">
                Cek update membaca daftar model resmi Google. Model baru bisa
                beda harga/kuota, jadi hanya dipakai bila kamu menekan tombol
                Pakai.
              </p>
            </div>
          )}
        </div>
      )}
      {galat && <PesanGagal pesan={galat} />}
      {sukses && (
        <p role="status" className="mt-2 text-sm font-medium text-zamrud">
          {sukses}
        </p>
      )}
    </div>
  );
}

// ---------- Bagian pemilik sungguhan (dipakai Panel Pemilik) ----------
//
// Dulu ketiga menu ini hanya melompat ke halaman Pengaturan — sekarang
// masing-masing adalah seksi sendiri di Panel Pemilik, dengan datanya
// diambil sendiri supaya tidak bergantung pada halaman Pengaturan.

export function AturPaketPemilik() {
  const queryClient = useQueryClient();
  const pengaturan = useQuery({
    queryKey: ["settings"],
    queryFn: () => api.getSettings({}),
  });
  // Rekening tidak lagi ada di getSettings (publik) — diambil lewat aksi
  // khusus yang butuh login/cookie pemilik, supaya tidak terbaca publik.
  const rekeningQ = useQuery({
    queryKey: ["rekening"],
    queryFn: () => api.getRekeningTujuan({}),
  });
  const dash = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api.getDashboard({}),
  });
  const [batasTeks, setBatasTeks] = useState("");
  const [paketEdit, setPaketEdit] = useState<Paket[]>([]);
  const [bank, setBank] = useState("");
  const [nomorRek, setNomorRek] = useState("");
  const [atasNama, setAtasNama] = useState("");
  const [galatPaket, setGalatPaket] = useState("");
  const [suksesPaket, setSuksesPaket] = useState("");

  useEffect(() => {
    if (rekeningQ.data) {
      setBank(rekeningQ.data.bank);
      setNomorRek(rekeningQ.data.nomor);
      setAtasNama(rekeningQ.data.atasNama);
    }
  }, [rekeningQ.data]);

  useEffect(() => {
    if (pengaturan.data) {
      setBatasTeks(String(pengaturan.data.batasScanGratis));
      setPaketEdit(pengaturan.data.paket);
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

  // Jangan render formulir sebelum rekening termuat: menyimpan dengan
  // kolom rekening kosong akan menghapus rekening yang sudah tersimpan.
  if (pengaturan.isPending || rekeningQ.isPending)
    return <p role="status">Memuat pengaturan paket…</p>;
  if (pengaturan.error || !pengaturan.data || rekeningQ.error || !rekeningQ.data) {
    return <PesanGagal pesan="Pengaturan paket belum dapat dimuat. Coba lagi." />;
  }
  const data = pengaturan.data;
  const acaraList = dash.data?.acara ?? [];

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
    <div className="mt-4">
      <h4 className="font-serif text-lg font-bold">Paket &amp; Harga</h4>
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
              <textarea
                {...FIELDS.updatePlanSettings.paket.keterangan}
                aria-label={`Keterangan paket ${p.nama}`}
                value={p.keterangan}
                onChange={(e) =>
                  ubahPaket(idx, { keterangan: e.target.value })
                }
                rows={2}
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
        className="mt-3 rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-di-atas-aksen disabled:opacity-50"
      >
        Simpan Pengaturan Paket
      </button>

      <FormulirBeriPaket paketList={data.paket} acaraList={acaraList} />
    </div>
  );
}

export function KunciApiPemilik({ judul = "Kunci API OCR Server" }: { judul?: string }) {
  const pengaturan = useQuery({
    queryKey: ["settings"],
    queryFn: () => api.getSettings({}),
  });
  if (pengaturan.isPending) return <p role="status">Memuat API key OCR…</p>;
  if (pengaturan.error || !pengaturan.data) {
    return <PesanGagal pesan="API key OCR belum dapat dimuat. Coba lagi." />;
  }
  return (
    <div className="mt-4">
      <h4 className="font-serif text-lg font-bold">{judul}</h4>
      <p className="mt-1 text-sm text-redup">
        Pada paket gratis, pengguna mengatur API key penyedia OCR-nya
        sendiri; pada paket berbayar, key diaturkan oleh pemilik aplikasi
        dan tidak perlu diisi. Key tersimpan tersamarkan dan tidak pernah
        ditampilkan utuh kembali.
      </p>
      <div className="mt-3 flex flex-col gap-3">
        {pengaturan.data.apiKeys.map((item) => (
          <BagianApiKey
            key={item.penyedia}
            item={item}
            modelGemini={pengaturan.data.modelGemini}
          />
        ))}
      </div>
    </div>
  );
}

export function PengaturanServer() {
  const pengaturan = useQuery({
    queryKey: ["settings"],
    queryFn: () => api.getSettings({}),
  });
  const rekeningQ = useQuery({
    queryKey: ["rekening"],
    queryFn: () => api.getRekeningTujuan({}),
  });
  if (pengaturan.isPending) return <p role="status">Memuat pengaturan server…</p>;
  if (pengaturan.error || !pengaturan.data) {
    return <PesanGagal pesan="Pengaturan server belum dapat dimuat. Coba lagi." />;
  }
  const data = pengaturan.data;
  const rekening = rekeningQ.data;
  const persen =
    data.batasScanGratis > 0
      ? Math.min(100, Math.round((data.scanTerpakai / data.batasScanGratis) * 100))
      : 100;
  return (
    <div className="mt-4">
      <h4 className="font-serif text-lg font-bold">Pengaturan Server</h4>
      <p className="mt-1 text-sm text-redup">
        Ringkasan pengaturan layanan: batas scan gratis, rekening tujuan
        transfer, dan pemakaian scan.
      </p>
      <section
        aria-label="Pemakaian scan"
        className="mt-3 rounded-xl border border-garis bg-lembar p-4"
      >
        <h5 className="font-serif text-lg font-bold">Pemakaian Scan Buku Tamu</h5>
        <p className="mt-1 text-sm">
          {data.scanTerpakai} dari {data.batasScanGratis.toLocaleString("id-ID")}{" "}
          halaman gratis (total) sudah terpakai.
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
      </section>
      {rekeningQ.isPending ? (
        <p className="mt-3 text-sm text-redup">
          Memuat rekening tujuan transfer…
        </p>
      ) : rekeningQ.error || !rekening ? (
        <p className="mt-3 text-sm text-redup">
          Rekening tujuan transfer belum dapat dimuat.
        </p>
      ) : rekening.nomor ? (
        <p className="mt-3 rounded-lg bg-paper p-3 text-sm">
          Transfer ke: <strong>{rekening.bank}</strong> ·{" "}
          <strong>{rekening.nomor}</strong> a.n.{" "}
          <strong>{rekening.atasNama}</strong>
        </p>
      ) : (
        <p className="mt-3 text-sm text-redup">
          Rekening tujuan transfer belum diatur — atur dari bagian Paket
          &amp; Harga.
        </p>
      )}
      <KartuSmtpPemilik />
      <p className="mt-3 text-sm text-redup">
        Batas halaman scan gratis dan rekening diatur dari bagian Paket
        &amp; Harga. Setelah masa berlaku paket berakhir, seluruh data
        keluarga tetap tersimpan dan tidak terhapus.
      </p>
    </div>
  );
}


export function KartuSmtpPemilik() {
  const queryClient = useQueryClient();
  const smtpQ = useQuery({
    queryKey: ["smtpPemilik"],
    queryFn: () => api.ambilPengaturanSmtp({}),
  });
  const [host, setHost] = useState("");
  const [port, setPort] = useState("587");
  const [pengguna, setPengguna] = useState("");
  const [kataSandi, setKataSandi] = useState("");
  const [pengirim, setPengirim] = useState("");
  const [keamanan, setKeamanan] = useState<"starttls" | "ssl" | "tanpa">(
    "starttls",
  );
  const [emailTes, setEmailTes] = useState("");
  const [pesan, setPesan] = useState("");
  const [galat, setGalat] = useState("");
  useEffect(() => {
    const d = smtpQ.data;
    if (!d) return;
    setHost(d.host);
    setPort(String(d.port));
    setPengguna(d.pengguna);
    setPengirim(d.pengirim);
    setKeamanan(d.keamanan);
  }, [smtpQ.data]);
  const simpan = useMutation({
    mutationFn: api.simpanPengaturanSmtp,
    onSuccess: (d) => {
      setKataSandi("");
      setGalat("");
      setPesan(
        d.host
          ? "Pengaturan SMTP tersimpan."
          : "Pengaturan SMTP dikosongkan — reset kata sandi lewat email nonaktif.",
      );
      void queryClient.invalidateQueries({ queryKey: ["smtpPemilik"] });
    },
    onError: (e) =>
      setGalat(e instanceof Error ? e.message : "Gagal menyimpan SMTP."),
  });
  const tes = useMutation({
    mutationFn: api.tesKirimEmail,
    onSuccess: (d) => {
      if (d.ok) {
        setGalat("");
        setPesan(d.pesan);
      } else {
        setPesan("");
        setGalat(d.pesan);
      }
    },
    onError: (e) =>
      setGalat(e instanceof Error ? e.message : "Email tes gagal dikirim."),
  });
  const kelasInput =
    "mt-1 w-full rounded-md border border-garis bg-lembar px-3 py-2";
  return (
    <section
      aria-label="Email SMTP untuk reset kata sandi"
      className="mt-3 rounded-xl border border-garis bg-lembar p-4"
    >
      <h5 className="font-serif text-lg font-bold">
        Email (SMTP) untuk Reset Kata Sandi
      </h5>
      <p className="mt-1 text-sm text-redup">
        Dipakai mengirim tautan lupa kata sandi ke pengguna. Kata sandi
        SMTP tersimpan terenkripsi dan tidak pernah ditampilkan kembali
        {smtpQ.data?.kataSandiTersimpan
          ? " (saat ini: tersimpan)"
          : " (saat ini: belum diisi)"}
        . Contoh Gmail: host smtp.gmail.com, port 587, keamanan
        STARTTLS, pengguna alamat Gmail, kata sandi aplikasi (bukan kata
        sandi akun), pengirim alamat Gmail yang sama.
      </p>
      {smtpQ.isPending ? (
        <p className="mt-3 text-sm text-redup">Memuat pengaturan SMTP…</p>
      ) : smtpQ.error ? (
        <PesanGagal pesan="Pengaturan SMTP belum dapat dimuat. Coba lagi." />
      ) : (
        <form
          className="mt-3"
          aria-label="Pengaturan SMTP"
          onSubmit={(e) => {
            e.preventDefault();
            setPesan("");
            setGalat("");
            simpan.mutate({
              host: host.trim(),
              port: Number.parseInt(port, 10) || 587,
              pengguna: pengguna.trim(),
              kataSandi,
              pengirim: pengirim.trim(),
              keamanan,
            });
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              Host SMTP
              <input
                aria-label="Host SMTP"
                value={host}
                onChange={(e) => setHost(e.target.value)}
                placeholder="mis. smtp.gmail.com"
                className={kelasInput}
              />
            </label>
            <label className="block text-sm">
              Port
              <input
                aria-label="Port SMTP"
                inputMode="numeric"
                value={port}
                onChange={(e) => setPort(e.target.value)}
                className={kelasInput}
              />
            </label>
            <label className="block text-sm">
              Pengguna SMTP
              <input
                aria-label="Pengguna SMTP"
                autoComplete="off"
                value={pengguna}
                onChange={(e) => setPengguna(e.target.value)}
                className={kelasInput}
              />
            </label>
            <label className="block text-sm">
              Kata sandi SMTP
              <input
                type="password"
                aria-label="Kata sandi SMTP"
                autoComplete="new-password"
                value={kataSandi}
                onChange={(e) => setKataSandi(e.target.value)}
                placeholder={
                  smtpQ.data?.kataSandiTersimpan
                    ? "Kosongkan bila tidak diganti"
                    : "Kata sandi aplikasi email"
                }
                className={kelasInput}
              />
            </label>
            <label className="block text-sm">
              Pengirim (From)
              <input
                aria-label="Pengirim email"
                value={pengirim}
                onChange={(e) => setPengirim(e.target.value)}
                placeholder="mis. nama@domainmu.id"
                className={kelasInput}
              />
            </label>
            <label className="block text-sm">
              Keamanan
              <select
                aria-label="Keamanan SMTP"
                value={keamanan}
                onChange={(e) =>
                  setKeamanan(e.target.value as "starttls" | "ssl" | "tanpa")
                }
                className={kelasInput}
              >
                <option value="starttls">STARTTLS</option>
                <option value="ssl">SSL</option>
                <option value="tanpa">Tanpa enkripsi</option>
              </select>
            </label>
          </div>
          {galat && <PesanGagal pesan={galat} />}
          {pesan && (
            <p role="status" className="mt-2 text-sm font-medium text-zamrud">
              {pesan}
            </p>
          )}
          <button
            type="submit"
            disabled={simpan.isPending}
            className="mt-4 rounded-lg bg-zamrud-gelap px-5 py-2.5 font-semibold text-di-atas-aksen disabled:opacity-50"
          >
            Simpan SMTP
          </button>
          <div className="mt-4 flex flex-wrap gap-2 border-t border-garis pt-4">
            <input
              type="email"
              aria-label="Email tujuan tes"
              value={emailTes}
              onChange={(e) => setEmailTes(e.target.value)}
              placeholder="Email tujuan tes"
              className="min-w-0 flex-1 rounded-md border border-garis bg-lembar px-3 py-2"
            />
            <button
              type="button"
              disabled={tes.isPending || !emailTes.trim()}
              onClick={() => {
                setPesan("");
                setGalat("");
                tes.mutate({ ke: emailTes.trim() });
              }}
              className="rounded-lg border border-garis px-4 py-2 font-semibold disabled:opacity-50"
            >
              Kirim Email Tes
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

export function HalamanPengaturan({
  sorotPaket = false,
  onSorotPaketSelesai,
}: {
  // Dari tombol "Pilih paket ini": begitu halaman ini dibuka, gulir
  // langsung ke seksi Paket Berbayar supaya pengguna tidak harus
  // mencari tombol "Beli Paket Ini" di bawah.
  sorotPaket?: boolean;
  onSorotPaketSelesai?: () => void;
}) {
  const queryClient = useQueryClient();
  const pengaturan = useQuery({
    queryKey: ["settings"],
    queryFn: () => api.getSettings({}),
  });
  // Rekening tidak lagi ada di getSettings (publik) — diambil lewat aksi
  // khusus yang butuh login, untuk ditampilkan di formulir pembelian.
  const rekeningQ = useQuery({
    queryKey: ["rekening"],
    queryFn: () => api.getRekeningTujuan({}),
  });
  const dash = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api.getDashboard({}),
  });
  const permintaanQ = useQuery({
    queryKey: ["permintaan"],
    queryFn: () => api.listPurchaseRequests({}),
  });

  const [paketDibeli, setPaketDibeli] = useState<Paket | null>(null);
  const [suksesBeli, setSuksesBeli] = useState("");
  const [galatBatal, setGalatBatal] = useState("");

  // Datang dari tombol "Pilih paket ini": gulir ke seksi Paket
  // Berbayar begitu datanya termuat (efek menunggu `pengaturan.data`
  // supaya seksi sudah ada di DOM), lalu beri tahu App supaya
  // kunjungan Pengaturan berikutnya mulai dari atas lagi.
  useEffect(() => {
    if (!sorotPaket || pengaturan.isPending || !pengaturan.data) return;
    document
      .getElementById("bagian-paket")
      ?.scrollIntoView({ behavior: "auto", block: "start" });
    onSorotPaketSelesai?.();
  }, [sorotPaket, pengaturan.isPending, pengaturan.data, onSorotPaketSelesai]);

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
  const langgananAktif = data.langganan.filter((l) => l.masihAktif);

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
          halaman gratis (total) sudah terpakai.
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
            <div>
              <p className="mt-2 text-sm font-semibold text-emas">
                Batas gratis tercapai — scan berikutnya memerlukan paket
                berbayar yang aktif. Tambah data manual, pencarian, rangkuman,
                dan ekspor tetap dapat dipakai, dan seluruh datamu tetap
                tersimpan.
              </p>
              <button
                type="button"
                onClick={() =>
                  document
                    .getElementById("bagian-paket")
                    ?.scrollIntoView({ behavior: "smooth", block: "start" })
                }
                className="mt-2 rounded-lg bg-zamrud-gelap px-4 py-2 text-sm font-semibold text-di-atas-aksen"
              >
                Lihat Paket
              </button>
            </div>
          )
        )}
      </section>

      {/* Pasang aplikasi (PWA): hanya tampil bila peramban menawarkan
          pemasangan; bila tidak, tidak merender apa pun. */}
      <TombolPasangAplikasi />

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

      <section aria-label="Paket berbayar" id="bagian-paket" className="mt-6">
        <h3 className="font-serif text-xl font-bold">Paket Berbayar</h3>
        <p className="mt-1 text-sm text-redup">
          Pembayaran dilakukan via transfer bank dan diverifikasi manual
          oleh pemilik aplikasi. Ajukan pembelian dari tombol pada paket —
          bila harga belum diatur, pemilik akan menghubungimu dengan
          nominalnya sebelum kamu transfer. Paket aktif setelah pemilik
          menyetujui.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {data.paket.map((p) => (
            <div
              key={p.nama}
              className="flex flex-col rounded-xl border border-garis bg-lembar p-4"
            >
              <p className="text-lg font-bold">{p.nama}</p>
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
                className="mt-3 rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-di-atas-aksen"
              >
                {p.harga === null ? "Ajukan pembelian" : "Beli Paket Ini"}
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
            rekening={rekeningQ.data ?? { bank: "", nomor: "", atasNama: "" }}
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
        {rekeningQ.isPending ? (
          <p className="mt-3 text-sm text-redup">
            Memuat rekening tujuan transfer…
          </p>
        ) : rekeningQ.error || !rekeningQ.data ? (
          <p className="mt-3 text-sm text-redup">
            Rekening tujuan transfer belum dapat dimuat.
          </p>
        ) : rekeningQ.data.nomor ? (
          <p className="mt-3 rounded-lg bg-paper p-3 text-sm">
            Transfer ke: <strong>{rekeningQ.data.bank}</strong> ·{" "}
            <strong>{rekeningQ.data.nomor}</strong> a.n.{" "}
            <strong>{rekeningQ.data.atasNama}</strong>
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
            Belum ada permintaan pembelian. Ajukan dari tombol pada paket
            di atas.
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

      <SeksiBantuanPengguna />
    </div>
  );
}
