import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, urlBerkas, type ApiResponse } from "./api";
import { PesanGagal, PilihanKandidat, type Kandidat } from "./components";
import { Camera, Image as IkonGambar, TriangleAlert } from "lucide-react";
import {
fileKeJpegBase64,
formatKetikNominal,
formatRupiah,
formatTanggal,
formatTanggalWaktu,
parseNominal,
} from "./lib";

const FIELDS = actionFields<typeof Actions>();

type BarisDariServer = ApiResponse<
  typeof api,
  "scanPhoto"
>["baris"][number];

type DuplikatFoto = NonNullable<
  ApiResponse<typeof api, "scanPhoto">["duplikatFoto"]
>;

type DuplikatBaris = ApiResponse<
  typeof api,
  "checkScanDuplicates"
>["duplikat"][number];

type PeringatanIsiSama = ApiResponse<
  typeof api,
  "checkDraftContentSimilarity"
>;

interface BarisBersih {
  nama: string;
  alamat: string;
  nominal: number;
  orangId: number | null;
}

interface BarisDraf {
  nama: string;
  alamat: string;
  nominalTeks: string;
  yakin: boolean;
  kandidat: Kandidat[];
  tautan: number | null;
}

function keBarisDraf(baris: BarisDariServer[]): BarisDraf[] {
  return baris.map((b) => ({
    nama: b.nama,
    alamat: b.alamat,
    nominalTeks: b.nominal === null ? "" : b.nominal.toLocaleString("id-ID"),
    yakin: b.yakin,
    kandidat: b.kandidat,
    tautan:
      b.kandidat[0] && b.kandidat[0].skor >= 60 ? b.kandidat[0].orangId : null,
  }));
}

// Galat gate kuota scan dari server (scanPhoto dan reextractDraft)
// selalu diawali frasa ini: hanya untuk galat itu tombol "Lihat Paket"
// ditampilkan — galat OCR lain tidak ada hubungannya dengan paket.
const adalahGalatKuota = (pesan: string) =>
  pesan.includes("Batas halaman scan gratis") &&
  pesan.includes("sudah tercapai");

export function ScanFlow({
  acaraId,
  drafScanId,
  tutupRef,
  onSelesai,
  onTutup,
  onLihatPaket,
}: {
  acaraId: number;
  /** Bila diisi, komponen membuka draf scan tersimpan ini, bukan scan baru. */
  drafScanId?: number | null;
  /** Dipakai popup pembungkus agar tombol × / backdrop menutup lewat
      alur tutup() yang sama (simpan draf dulu bila di pratinjau). */
  tutupRef?: { current: (() => void) | null };
  onSelesai: (jumlahTersimpan: number) => void;
  onTutup: () => void;
  /** Bila diisi, galat gate kuota menampilkan tombol "Lihat Paket" yang
      memanggilnya — menutup popup lalu membuka Pengaturan di seksi
      Paket Berbayar. */
  onLihatPaket?: () => void;
}) {
  const membukaDraf = drafScanId != null;
  const [fase, setFase] = useState<"pilih" | "proses" | "pratinjau">(
    membukaDraf ? "proses" : "pilih",
  );
  const [scanId, setScanId] = useState<number | null>(drafScanId ?? null);
  const [fotoUrl, setFotoUrl] = useState<string>("");
  const [baris, setBaris] = useState<BarisDraf[]>([]);
  // Jumlah baris yang tercatat pada draf saat dimuat; dipakai untuk
  // mengenali draf lama yang barisnya belum sempat tersimpan di server.
  const [jumlahTercatat, setJumlahTercatat] = useState<number | null>(null);
  const [hapusFoto, setHapusFoto] = useState(false);
  const [galat, setGalat] = useState<string>("");
  const [galatSimpan, setGalatSimpan] = useState<string>("");
  const [galatBacaUlang, setGalatBacaUlang] = useState<string>("");
  // Deteksi data ganda: foto yang sama persis sudah pernah dipindai.
  const [fotoSama, setFotoSama] = useState<DuplikatFoto | null>(null);
  const [fotoSamaDilewati, setFotoSamaDilewati] = useState(false);
  const fileTerakhirRef = useRef<File | null>(null);
  // Penanda pembatalan scan: reset() mutasi tidak menghentikan janji
  // yang sedang berjalan — bila janji itu selesai belakangan, onSuccess/
  // onError harus diabaikan supaya pratinjau/galat tidak muncul sesudah
  // pengguna membatalkan.
  const batalScanRef = useRef(false);
  // Deteksi data ganda: baris yang sama sudah tersimpan / ganda di draf.
  const [peringatanDuplikat, setPeringatanDuplikat] = useState<{
    duplikat: DuplikatBaris[];
    bersih: BarisBersih[];
  } | null>(null);
  const [infoDilewati, setInfoDilewati] = useState<{
    tersimpan: number;
    dilewati: number;
  } | null>(null);
  // Deteksi isi yang sama walau foto berbeda: isi draf mirip dengan data
  // yang sudah tersimpan (halaman sama difoto ulang oleh pengisi lain).
  const [isiSama, setIsiSama] = useState<PeringatanIsiSama | null>(null);
  const [isiSamaDiabaikan, setIsiSamaDiabaikan] = useState(false);
  // Tanda isi yang sudah diperiksa kemiripannya, agar pemeriksaan tidak
  // berjalan berulang untuk isi yang sama.
  const isiDicekRef = useRef<string>("");
  // Dua input terpisah: satu untuk kamera (capture="environment" membuka
  // kamera belakang langsung di HP), satu untuk galeri (tanpa capture).
  // Keduanya memakai "sr-only", BUKAN "hidden": input file dengan
  // display:none diabaikan browser saat .click() dipanggil secara
  // programatik, sehingga dialog pilih file tidak pernah muncul — itulah
  // bug yang dilaporkan pengguna di desktop (dan HP).
  const inputKameraRef = useRef<HTMLInputElement>(null);
  const inputGaleriRef = useRef<HTMLInputElement>(null);

  const drafQuery = useQuery({
    queryKey: ["scanDraft", drafScanId],
    queryFn: () => api.getScanDraft({ scanId: drafScanId as number }),
    enabled: membukaDraf,
  });

  useEffect(() => {
    if (!drafQuery.data) return;
    setScanId(drafQuery.data.scanId);
    setFotoUrl(drafQuery.data.fotoUrl ?? "");
    setJumlahTercatat(drafQuery.data.jumlahBaris);
    setBaris(keBarisDraf(drafQuery.data.baris));
    setFase("pratinjau");
    periksaIsiSama(drafQuery.data.scanId, drafQuery.data.baris);
    // periksaIsiSama stabil untuk isi yang sama (dijaga isiDicekRef).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drafQuery.data]);

  const scanMutation = useMutation({
    mutationFn: async (args: { file: File; abaikanFotoSama: boolean }) => {
      const { dataBase64, mimeType } = await fileKeJpegBase64(args.file);
      return api.scanPhoto({
        acaraId,
        dataBase64,
        mimeType,
        abaikanFotoSama: args.abaikanFotoSama,
      });
    },
    onSuccess: (data) => {
      if (batalScanRef.current) return;
      if (data.scanId === null) {
        // Foto yang sama persis sudah pernah dipindai: belum dibaca ulang
        // dan tidak memakai kuota. Tawarkan pilihan ke pengguna.
        setFotoSama(data.duplikatFoto);
        setFase("pilih");
        return;
      }
      setScanId(data.scanId);
      setFotoUrl(data.fotoUrl ?? "");
      setJumlahTercatat(data.baris.length);
      setBaris(keBarisDraf(data.baris));
      if (data.duplikatFoto) setFotoSama(data.duplikatFoto);
      setFase("pratinjau");
      periksaIsiSama(data.scanId, data.baris);
    },
    onError: (e) => {
      if (batalScanRef.current) return;
      setGalat(
        e instanceof Error
          ? e.message
          : "Foto belum berhasil dibaca. Silakan coba lagi.",
      );
      setFase("pilih");
    },
  });

  const cocokMutation = useMutation({
    mutationFn: (args: { nama: string; alamat: string }) =>
      api.findMatches(args),
  });

  const konfirmasiMutation = useMutation({
    mutationFn: api.confirmScan,
    onSuccess: (data) => {
      setPeringatanDuplikat(null);
      if (data.dilewati > 0) {
        setInfoDilewati({ tersimpan: data.tersimpan, dilewati: data.dilewati });
      } else {
        onSelesai(data.tersimpan);
      }
    },
    onError: (e) =>
      setGalatSimpan(
        e instanceof Error ? e.message : "Data belum berhasil disimpan.",
      ),
  });

  const cekDuplikatMutation = useMutation({
    mutationFn: api.checkScanDuplicates,
    onError: (e) =>
      setGalatSimpan(
        e instanceof Error
          ? e.message
          : "Pemeriksaan data ganda belum berhasil. Coba lagi.",
      ),
  });

  const cekIsiSamaMutation = useMutation({
    mutationFn: api.checkDraftContentSimilarity,
    onSuccess: (data) => {
      // Peringatan hanya ditampilkan bila baris yang mirip lebih dari 10;
      // di bawah itu, pemeriksaan baris persis saat konfirmasi sudah cukup.
      if (data.melebihiAmbang) setIsiSama(data);
    },
    // Kegagalan pemeriksaan tidak menghalangi pemeriksaan draf oleh
    // pengguna — pemeriksaan baris persis tetap berjalan saat konfirmasi.
    onError: () => {},
  });

  /**
   * Memeriksa kemiripan isi draf terhadap data yang sudah tersimpan,
   * sekali untuk setiap isi draf yang sama.
   */
  function periksaIsiSama(idScan: number, sumber: BarisDariServer[]) {
    const tanda =
      `${idScan}:` +
      sumber.map((b) => `${b.nama}|${b.alamat}|${b.nominal ?? ""}`).join(";");
    if (isiDicekRef.current === tanda) return;
    isiDicekRef.current = tanda;
    cekIsiSamaMutation.mutate({
      scanId: idScan,
      baris: sumber.map((b) => ({
        nama: b.nama,
        alamat: b.alamat,
        nominal: b.nominal,
      })),
    });
  }

  const buangMutation = useMutation({
    mutationFn: (id: number) => api.discardScan({ scanId: id }),
    onSuccess: () => onTutup(),
    onError: () => onTutup(),
  });

  // Buang draf memakai pola dua langkah seperti hapus acara/catatan:
  // klik pertama meminta konfirmasi, klik kedua baru membuang.
  const [yakinBuang, setYakinBuang] = useState(false);
  // Galat simpan draf: ditampilkan, bukan menutup panel diam-diam.
  const [galatSimpanDraf, setGalatSimpanDraf] = useState("");

  const simpanDrafMutation = useMutation({
    mutationFn: api.updateScanDraft,
    onSuccess: () => onTutup(),
    onError: (e) =>
      setGalatSimpanDraf(
        e instanceof Error
          ? e.message
          : "Draf gagal disimpan. Coba lagi.",
      ),
  });

  const bacaUlangMutation = useMutation({
    mutationFn: async () => {
      if (scanId === null || !fotoUrl) {
        throw new Error("Foto tersimpan tidak tersedia.");
      }
      const resp = await fetch(urlBerkas(fotoUrl) ?? fotoUrl);
      if (!resp.ok) throw new Error("Foto tersimpan tidak dapat diambil.");
      const blob = await resp.blob();
      const file = new File([blob], "buku-tamu.jpg", {
        type: blob.type || "image/jpeg",
      });
      const { dataBase64, mimeType } = await fileKeJpegBase64(file);
      return api.reextractDraft({ scanId, dataBase64, mimeType });
    },
    onSuccess: (data) => {
      setGalatBacaUlang("");
      setJumlahTercatat(data.baris.length);
      setBaris(keBarisDraf(data.baris));
      if (scanId !== null) periksaIsiSama(scanId, data.baris);
    },
    onError: (e) =>
      setGalatBacaUlang(
        e instanceof Error
          ? e.message
          : "Foto tersimpan belum berhasil dibaca ulang.",
      ),
  });

  function ubahBaris(idx: number, patch: Partial<BarisDraf>) {
    setBaris((prev) =>
      prev.map((b, i) => (i === idx ? { ...b, ...patch } : b)),
    );
  }

  async function periksaUlangKandidat(idx: number) {
    const b = baris[idx];
    if (!b) return;
    const namaBersih = b.nama.trim();
    try {
      const hasil = await cocokMutation.mutateAsync({
        nama: namaBersih,
        alamat: b.alamat.trim(),
      });
      ubahBaris(idx, {
        kandidat: hasil.kandidat,
        tautan:
          b.tautan !== null &&
          hasil.kandidat.some((k) => k.orangId === b.tautan)
            ? b.tautan
            : null,
      });
    } catch {
      // Nama kosong memang tidak dapat dicocokkan (skema server menolaknya);
      // kosongkan kandidat lama agar tidak menyesatkan. Kegagalan lain
      // diabaikan — pengeditan baris tidak terhalang.
      if (namaBersih.length === 0) {
        ubahBaris(idx, { kandidat: [], tautan: null });
      }
    }
  }

  /** Baris yang layak disimpan sebagai draf (baris kosong penuh dibuang). */
  function barisUntukDraf() {
    return baris
      .map((b) => ({
        nama: b.nama.trim(),
        alamat: b.alamat.trim(),
        nominal: parseNominal(b.nominalTeks),
        yakin: b.yakin,
      }))
      .filter(
        (b) => b.nama !== "" || b.alamat !== "" || b.nominal !== null,
      );
  }

  /** Alur yang sama untuk foto dari kamera maupun galeri. */
  function pilihFoto(f: File | null) {
    if (!f) return;
    setGalat("");
    setFotoSama(null);
    setFotoSamaDilewati(false);
    setIsiSama(null);
    setIsiSamaDiabaikan(false);
    fileTerakhirRef.current = f;
    batalScanRef.current = false;
    setFase("proses");
    scanMutation.mutate({ file: f, abaikanFotoSama: false });
  }

  function tutup() {
    if (scanId !== null && fase === "pratinjau") {
      setGalatSimpanDraf("");
      simpanDrafMutation.mutate({ scanId, baris: barisUntukDraf() });
    } else {
      onTutup();
    }
  }

  // Daftarkan tutup() terbaru ke popup pembungkus setiap render, supaya
  // × / backdrop selalu memakai state draf yang terkini.
  useEffect(() => {
    if (tutupRef) tutupRef.current = tutup;
  });

  function kirimKonfirmasi(bersih: BarisBersih[], lewatiIndeks: number[]) {
    if (scanId === null) return;
    konfirmasiMutation.mutate({
      scanId,
      hapusFotoSetelahSimpan: hapusFoto,
      lewatiIndeks,
      baris: bersih,
    });
  }

  async function simpan() {
    if (scanId === null) return;
    setGalatSimpan("");
    setPeringatanDuplikat(null);
    const bersih: BarisBersih[] = [];
    for (let i = 0; i < baris.length; i++) {
      const b = baris[i];
      if (!b) continue;
      const nominal = parseNominal(b.nominalTeks);
      const kesalahanBaris =
        b.nama.trim().length === 0
          ? `Baris ${i + 1}: nama masih kosong — isi namanya, atau hapus baris ini.`
          : nominal === null
            ? `Baris ${i + 1} (${b.nama}): nominal belum terbaca — isi nominalnya, atau hapus baris ini.`
            : "";
      if (kesalahanBaris || nominal === null) {
        setGalatSimpan(kesalahanBaris);
        return;
      }
      bersih.push({
        nama: b.nama.trim(),
        alamat: b.alamat.trim(),
        nominal,
        orangId: b.tautan,
      });
    }
    if (bersih.length === 0) {
      setGalatSimpan("Tidak ada baris untuk disimpan.");
      return;
    }
    // Periksa dulu apakah ada baris yang sudah tersimpan (di acara ini
    // atau acara lain) atau ganda di dalam draf ini, sebelum menyimpan.
    try {
      const hasil = await cekDuplikatMutation.mutateAsync({
        scanId,
        baris: bersih.map((b) => ({
          nama: b.nama,
          alamat: b.alamat,
          nominal: b.nominal,
        })),
      });
      if (hasil.duplikat.length > 0) {
        setPeringatanDuplikat({ duplikat: hasil.duplikat, bersih });
        return;
      }
    } catch {
      // Pesan galat sudah ditampilkan oleh onError mutasi; jangan simpan
      // sebelum pemeriksaan berhasil.
      return;
    }
    kirimKonfirmasi(bersih, []);
  }

  /** Indeks baris yang dilewati bila pengguna memilih "lewati yang sudah ada". */
  function indeksLewati(duplikat: DuplikatBaris[]): number[] {
    const lewati = new Set<number>();
    for (const d of duplikat) {
      if (d.tersimpanDi.length > 0) lewati.add(d.indeks);
    }
    // Untuk baris yang sama persis di dalam draf ini, simpan kemunculan
    // pertamanya saja (kecuali kemunculan itu sendiri sudah tersimpan).
    const kelompok = new Map<string, number[]>();
    for (const d of duplikat) {
      const anggota = [d.indeks, ...d.samaDenganBaris].sort((a, b) => a - b);
      kelompok.set(anggota.join(","), anggota);
    }
    for (const anggota of kelompok.values()) {
      for (const idx of anggota.slice(1)) lewati.add(idx);
    }
    return [...lewati].sort((a, b) => a - b);
  }

  // Draf lama dari sebelum baris scan tersimpan di server: catatan drafnya
  // ada dan fotonya masih tersimpan, tetapi baris-barisnya kosong.
  const drafLamaKosong =
    fase === "pratinjau" &&
    baris.length === 0 &&
    jumlahTercatat !== null &&
    jumlahTercatat > 0;

  // Setelah pengguna memilih melewati baris yang sudah ada, tampilkan
  // ringkasan hasil simpan sebelum panel ditutup.
  if (infoDilewati) {
    return (
      <section
        aria-label="Hasil simpan scan"
        className="rounded-xl border border-garis bg-lembar p-4"
      >
        <h3 className="font-serif text-xl font-bold">Data Tersimpan</h3>
        <p className="mt-2 text-base leading-relaxed">
          {infoDilewati.tersimpan} catatan tamu tersimpan dari hasil scan
          ini. {infoDilewati.dilewati} baris dilewati karena datanya sudah
          ada sebelumnya, jadi tidak tersimpan ganda.
        </p>
        <button
          type="button"
          onClick={() => onSelesai(infoDilewati.tersimpan)}
          className="mt-4 w-full rounded-lg bg-zamrud-gelap px-4 py-3 text-base font-semibold text-di-atas-aksen"
        >
          Selesai
        </button>
      </section>
    );
  }

  return (
    <section
      aria-label="Pindai foto buku tamu"
      className="rounded-xl border border-garis bg-lembar p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-serif text-xl font-bold">
          {membukaDraf ? "Lanjutkan Draf Scan" : "Pindai Foto Buku Tamu"}
        </h3>
        {/* Saat pratinjau, tombol tutup pindah ke baris aksi sticky di
            bawah (selalu terlihat tanpa menggulung) — di sini
            disembunyikan supaya tidak ganda. */}
        {fase !== "pratinjau" && (
          <button
            type="button"
            onClick={tutup}
            disabled={simpanDrafMutation.isPending}
            className="rounded-lg border border-garis px-4 py-2.5 text-sm disabled:opacity-50"
          >
            {fase === "pratinjau"
              ? simpanDrafMutation.isPending
                ? "Menyimpan draf…"
                : "Simpan draf & tutup"
              : "Tutup"}
          </button>
        )}
      </div>

      {membukaDraf && drafQuery.error && (
        <div className="mt-3">
          <PesanGagal pesan="Draf scan tidak dapat dibuka. Mungkin draf ini sudah dikonfirmasi atau dibuang." />
        </div>
      )}

      {fase === "pilih" && (
        <div className="mt-3">
          <div className="rounded-lg bg-paper p-3 text-sm leading-relaxed">
            <p className="font-semibold">Agar hasil bacaan akurat:</p>
            <ul className="mt-1 list-disc pl-5">
              <li>Foto satu halaman penuh, tegak lurus dari atas.</li>
              <li>Cahaya cukup dan merata, tulisan tidak tertutup bayangan.</li>
              <li>Pastikan seluruh baris masuk ke dalam foto.</li>
            </ul>
          </div>
          <input
            ref={inputKameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            aria-label="Ambil foto buku tamu dengan kamera"
            onChange={(e) => {
              pilihFoto(e.target.files?.[0] ?? null);
              e.target.value = "";
            }}
          />
          <input
            ref={inputGaleriRef}
            type="file"
            accept="image/*"
            className="sr-only"
            aria-label="Pilih foto buku tamu dari galeri"
            onChange={(e) => {
              pilihFoto(e.target.files?.[0] ?? null);
              e.target.value = "";
            }}
          />
          {/* Tombol kamera hanya di layar kecil (HP): di desktop tombol ini
              disembunyikan (sm:hidden) karena desktop tidak punya kamera
              belakang untuk buku tamu — di sana hanya "Pilih dari Galeri". */}
          <button
            type="button"
            onClick={() => inputKameraRef.current?.click()}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-zamrud-gelap px-4 py-3 text-base font-semibold text-di-atas-aksen sm:hidden"
          >
            <Camera className="h-5 w-5" aria-hidden />
            Ambil Foto (Kamera)
          </button>
          <button
            type="button"
            onClick={() => inputGaleriRef.current?.click()}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg border-2 border-zamrud-gelap px-4 py-3 text-base font-semibold text-zamrud-gelap"
          >
            <IkonGambar className="h-5 w-5" aria-hidden />
            Pilih dari Galeri
          </button>
          {galat && <PesanGagal pesan={galat} />}
          {onLihatPaket && adalahGalatKuota(galat) && (
            <button
              type="button"
              onClick={onLihatPaket}
              className="mt-2 rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-di-atas-aksen"
            >
              Lihat Paket
            </button>
          )}
          {fotoSama && (
            <div
              role="alert"
              className="mt-3 rounded-lg border border-emas/60 bg-emas-lembut p-3"
            >
              <p className="font-semibold">
                Foto ini sudah pernah dipindai.
              </p>
              <p className="mt-1 text-sm leading-relaxed">
                Foto yang sama persis sudah diunggah sebelumnya untuk acara{" "}
                <strong>{fotoSama.acaraNama}</strong> pada{" "}
                {formatTanggalWaktu(fotoSama.dibuatPada)}
                {fotoSama.status === "terkonfirmasi"
                  ? " dan hasilnya sudah disimpan sebagai data tamu."
                  : " dan masih berstatus draf yang belum dikonfirmasi — sebaiknya lanjutkan draf tersebut dari daftar draf di halaman acara."}{" "}
                Foto tidak dibaca ulang dan tidak memakai kuota scan, agar
                datanya tidak menjadi ganda.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={scanMutation.isPending}
                  onClick={() => {
                    const f = fileTerakhirRef.current;
                    if (!f) return;
                    setFotoSamaDilewati(true);
                    batalScanRef.current = false;
                    setFase("proses");
                    scanMutation.mutate({ file: f, abaikanFotoSama: true });
                  }}
                  className="rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-di-atas-aksen disabled:opacity-50"
                >
                  Tetap pindai foto ini
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFotoSama(null);
                    fileTerakhirRef.current = null;
                  }}
                  className="rounded-lg border border-garis px-4 py-2 font-semibold"
                >
                  Batalkan
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {fase === "proses" && (
        <div className="mt-4 text-center">
          <p className="text-base" role="status">
            {membukaDraf
              ? "Memuat draf scan…"
              : "Sedang membaca tulisan tangan pada foto… mohon tunggu."}
          </p>
          {!membukaDraf && (
            <button
              type="button"
              onClick={() => {
                // shortcut: SDK tidak mendukung AbortSignal — pembatalan
                // hanya menghentikan penantian di layar; bila server
                // keburu selesai, drafnya tetap tersimpan dan bisa dibuka
                // lagi dari daftar draf di halaman acara.
                batalScanRef.current = true;
                scanMutation.reset();
                setFase("pilih");
              }}
              className="mt-3 rounded-lg border border-garis px-4 py-2 font-semibold"
            >
              Batalkan
            </button>
          )}
        </div>
      )}

      {fase === "pratinjau" && (
        <div className="mt-3">
          <p className="text-sm text-redup">
            Periksa setiap baris di bawah — betulkan yang keliru, hapus yang
            salah, tambahkan yang terlewat. Draf ini tersimpan di server:
            kamu boleh menutup halaman ini dan melanjutkannya lagi nanti
            lewat daftar draf di halaman acara atau dashboard. Data baru
            menjadi final setelah kamu menekan tombol Konfirmasi di bagian
            bawah.
          </p>
          {fotoSamaDilewati && fotoSama && (
            <p
              role="alert"
              className="mt-3 rounded-lg border border-emas/60 bg-emas-lembut p-3 text-sm leading-relaxed"
            >
              Foto ini sama persis dengan foto yang sudah pernah dipindai
              untuk acara <strong>{fotoSama.acaraNama}</strong>
              {fotoSama.status === "terkonfirmasi"
                ? " dan hasilnya sudah disimpan."
                : " (masih berupa draf)."}{" "}
              Periksa baik-baik: sebelum menyimpan, aplikasi akan memeriksa
              baris yang datanya sudah ada agar tidak tersimpan ganda.
            </p>
          )}
          {isiSama && !isiSamaDiabaikan && (
            <div
              role="alert"
              className="mt-3 rounded-lg border-2 border-emas bg-emas-lembut p-3"
            >
              <p className="font-semibold">
                Isi halaman ini sepertinya sudah pernah di-upload.
              </p>
              <p className="mt-1 text-sm leading-relaxed">
                {isiSama.jumlahMirip} dari {isiSama.totalBaris} baris pada
                draf ini sama atau mirip (Nama, Alamat, dan Nominal) dengan
                data yang sudah tersimpan
                {isiSama.perAcara.map((p) => (
                  <span key={p.acaraId}>
                    {" "}
                    — {p.jumlah} baris di{" "}
                    {p.acaraIni
                      ? "acara ini"
                      : `acara ${p.acaraNama} (${formatTanggal(p.tanggal)})`}
                  </span>
                ))}
                . Ini bisa terjadi bila halaman buku tamu yang sama difoto
                ulang oleh pengisi lain dari sudut atau foto yang berbeda.
                Bila memang halaman yang sama, buang draf ini agar datanya
                tidak ganda.
              </p>
              {isiSama.contoh.length > 0 && (
                <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-sm">
                  {isiSama.contoh.map((c, i) => (
                    <li key={i}>
                      {c.nama} — {c.alamat} — {formatRupiah(c.nominal)}{" "}
                      (sudah ada di {c.acaraNama})
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={buangMutation.isPending}
                  onClick={() => {
                    if (scanId === null) return;
                    if (yakinBuang) buangMutation.mutate(scanId);
                    else setYakinBuang(true);
                  }}
                  className="rounded-lg bg-bahaya px-4 py-2 font-semibold text-di-atas-bahaya disabled:opacity-50"
                >
                  {yakinBuang
                    ? "Yakin buang draf ini?"
                    : "Buang draf ini"}
                </button>
                <button
                  type="button"
                  onClick={() => setIsiSamaDiabaikan(true)}
                  className="rounded-lg border-2 border-zamrud-gelap bg-lembar px-4 py-2 font-semibold text-zamrud-gelap"
                >
                  Lanjut periksa
                </button>
              </div>
            </div>
          )}
          {fotoUrl && (
            <img
              src={urlBerkas(fotoUrl) ?? fotoUrl}
              alt="Foto halaman buku tamu yang dipindai"
              className="mt-3 max-h-96 w-full rounded-lg border border-garis object-contain"
            />
          )}
          {drafLamaKosong && (
            <div className="mt-4 rounded-lg border border-emas/60 bg-emas-lembut p-3">
              <p className="text-sm leading-relaxed">
                Draf ini dibuat sebelum baris hasil scan tersimpan di server,
                jadi {jumlahTercatat} baris bacaannya belum ikut tersimpan.
                Foto aslinya masih ada — baca ulang dari foto tersimpan untuk
                mengisi barisnya kembali. Baca ulang tidak menambah hitungan
                kuota, tapi tetap memakai layanan OCR.
              </p>
              <button
                type="button"
                onClick={() => bacaUlangMutation.mutate()}
                disabled={bacaUlangMutation.isPending}
                className="mt-2 rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-di-atas-aksen disabled:opacity-50"
              >
                {bacaUlangMutation.isPending
                  ? "Sedang membaca ulang…"
                  : "Baca ulang dari foto tersimpan"}
              </button>
              {galatBacaUlang && <PesanGagal pesan={galatBacaUlang} />}
              {onLihatPaket && adalahGalatKuota(galatBacaUlang) && (
                <button
                  type="button"
                  onClick={onLihatPaket}
                  className="mt-2 rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-di-atas-aksen"
                >
                  Lihat Paket
                </button>
              )}
            </div>
          )}
          {!drafLamaKosong && baris.length === 0 && (
            <p className="mt-4 text-sm text-redup">
              Belum ada baris pada draf ini. Tambahkan baris secara manual
              dengan tombol di bawah, atau buang draf ini.
            </p>
          )}
          {/* Ringkasan baris kurang yakin: bukan hanya warna — ikon +
              angka, supaya tetap terbaca tanpa mengandalkan warna emas. */}
          {baris.length > 0 &&
            baris.filter((b) => !b.yakin).length > 0 && (
              <div
                role="status"
                className="mt-4 flex items-start gap-2 rounded-lg border border-emas bg-emas-lembut p-3"
              >
                <TriangleAlert
                  className="mt-0.5 h-5 w-5 shrink-0 text-emas"
                  aria-hidden
                />
                <p className="text-sm leading-relaxed">
                  <strong>
                    {baris.filter((b) => !b.yakin).length} dari{" "}
                    {baris.length} baris perlu diperiksa
                  </strong>{" "}
                  — hasil bacaannya kurang yakin. Periksa nama, alamat, dan
                  nominal pada baris bertanda{" "}
                  <TriangleAlert
                    className="inline h-4 w-4 text-emas"
                    aria-hidden
                  />{" "}
                  di bawah sebelum menyimpan.
                </p>
              </div>
            )}
          {/* Baris yang otomatis tertaut ke orang lama: beri tahu pengguna
              supaya ia sadar namanya sudah digabung ke data lama. */}
          {baris.filter((b) => b.tautan !== null).length > 0 && (
            <p role="status" className="mt-4 text-sm leading-relaxed">
              {baris.filter((b) => b.tautan !== null).length} baris otomatis
              ditautkan ke data lama.
            </p>
          )}
          <div className="mt-4 flex flex-col gap-4">
            {baris.map((b, idx) => (
              <div
                key={idx}
                className={`rounded-lg border p-3 ${
                  b.yakin ? "border-garis" : "border-emas bg-emas-lembut"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">
                    Baris {idx + 1}
                    {!b.yakin && (
                      <span className="ml-2 font-normal text-emas">
                        <TriangleAlert
                          className="mr-1 inline h-4 w-4"
                          aria-hidden
                        />
                        Bacaan kurang yakin — periksa baik-baik
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    aria-label={`Hapus baris ${idx + 1}`}
                    onClick={() =>
                      setBaris((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="rounded-md border border-garis px-3 py-2.5 text-sm text-bahaya"
                  >
                    Hapus baris
                  </button>
                </div>
                <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_160px]">
                  <label className="block text-sm">
                    Nama
                    <input
                      {...FIELDS.confirmScan.baris.nama}
                      aria-label={`Nama baris ${idx + 1}`}
                      value={b.nama}
                      onChange={(e) => ubahBaris(idx, { nama: e.target.value })}
                      onBlur={() => void periksaUlangKandidat(idx)}
                      className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
                    />
                  </label>
                  <label className="block text-sm">
                    Alamat
                    <input
                      {...FIELDS.confirmScan.baris.alamat}
                      aria-label={`Alamat baris ${idx + 1}`}
                      value={b.alamat}
                      onChange={(e) =>
                        ubahBaris(idx, { alamat: e.target.value })
                      }
                      onBlur={() => void periksaUlangKandidat(idx)}
                      className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
                    />
                  </label>
                  <label className="block text-sm">
                    Nominal (Rp)
                    <input
                      inputMode="numeric"
                      aria-label={`Nominal baris ${idx + 1}`}
                      value={b.nominalTeks}
                      placeholder="belum terbaca"
                      onChange={(e) =>
                        ubahBaris(idx, {
                          nominalTeks: formatKetikNominal(e.target.value),
                        })
                      }
                      className="mt-1 w-full rounded-md border border-garis bg-lembar px-2 py-2"
                    />
                  </label>
                </div>
                <PilihanKandidat
                  kandidat={b.kandidat}
                  terpilih={b.tautan}
                  onPilih={(id) => ubahBaris(idx, { tautan: id })}
                  namaGrup={`scan-baris-${idx}`}
                />
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() =>
              setBaris((prev) => [
                ...prev,
                {
                  nama: "",
                  alamat: "",
                  nominalTeks: "",
                  yakin: true,
                  kandidat: [],
                  tautan: null,
                },
              ])
            }
            className="mt-3 rounded-lg border border-garis px-3 py-2 text-sm font-medium"
          >
            + Tambah baris yang terlewat
          </button>

          <label className="mt-4 flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              aria-label="Hapus foto asli setelah data disimpan"
              checked={hapusFoto}
              onChange={(e) => setHapusFoto(e.target.checked)}
              className="mt-1 h-4 w-4"
            />
            <span>
              Hapus foto asli setelah data disimpan (hemat penyimpanan dan
              menjaga privasi tamu).
            </span>
          </label>

          {peringatanDuplikat && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-emas/60 bg-emas-lembut p-3"
            >
              <p className="font-semibold">
                Ada baris yang sepertinya sudah tersimpan
              </p>
              <p className="mt-1 text-sm leading-relaxed">
                Baris berikut memiliki Nama, Alamat, dan Nominal yang sama
                dengan data yang sudah ada, atau muncul lebih dari sekali di
                draf ini. Menyimpannya lagi akan membuat data ganda.
              </p>
              <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-sm">
                {peringatanDuplikat.duplikat.map((d) => {
                  const b = peringatanDuplikat.bersih[d.indeks];
                  if (!b) return null;
                  return (
                    <li key={d.indeks}>
                      Baris {d.indeks + 1}: {b.nama} — {b.alamat} —{" "}
                      {formatRupiah(b.nominal)}
                      {d.tersimpanDi.map((t) => (
                        <span key={t.acaraId} className="block pl-2">
                          sudah tersimpan di{" "}
                          {t.acaraIni
                            ? "acara ini"
                            : `acara ${t.acaraNama} (${formatTanggal(t.tanggal)})`}
                        </span>
                      ))}
                      {d.samaDenganBaris.length > 0 && (
                        <span className="block pl-2">
                          baris yang sama juga ada di baris{" "}
                          {d.samaDenganBaris.map((j) => j + 1).join(", ")}{" "}
                          pada draf ini
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
              <div className="mt-3 flex flex-col gap-2">
                <button
                  type="button"
                  disabled={konfirmasiMutation.isPending}
                  onClick={() =>
                    kirimKonfirmasi(
                      peringatanDuplikat.bersih,
                      indeksLewati(peringatanDuplikat.duplikat),
                    )
                  }
                  className="rounded-lg bg-zamrud-gelap px-4 py-3 font-semibold text-di-atas-aksen disabled:opacity-50"
                >
                  Lewati baris yang sudah ada, simpan sisanya
                </button>
                <button
                  type="button"
                  disabled={konfirmasiMutation.isPending}
                  onClick={() => kirimKonfirmasi(peringatanDuplikat.bersih, [])}
                  className="rounded-lg border-2 border-zamrud-gelap bg-lembar px-4 py-3 font-semibold text-zamrud-gelap disabled:opacity-50"
                >
                  Tetap simpan semua baris
                </button>
                <button
                  type="button"
                  disabled={konfirmasiMutation.isPending}
                  onClick={() => setPeringatanDuplikat(null)}
                  className="rounded-lg border border-garis px-4 py-3 font-semibold disabled:opacity-50"
                >
                  Batalkan, periksa lagi
                </button>
              </div>
            </div>
          )}

          {galatSimpan && <PesanGagal pesan={galatSimpan} />}
          {/* Baris aksi menempel di bawah pratinjau (sticky): tombol
              simpan selalu terlihat tanpa menggulung seluruh daftar.
              Menempel di dalam isi popup yang di-scroll, jadi baris
              terakhir tetap bisa digulung sampai terlihat. */}
          <div className="sticky bottom-0 -mx-4 mt-4 border-t border-garis bg-lembar px-4 pt-3 pb-4 shadow-[0_-4px_12px_rgba(0,0,0,0.08)]">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={simpan}
                disabled={
                  konfirmasiMutation.isPending || cekDuplikatMutation.isPending
                }
                className="flex-1 rounded-lg bg-zamrud-gelap px-4 py-3 text-base font-semibold text-di-atas-aksen disabled:opacity-50"
              >
                {konfirmasiMutation.isPending
                  ? "Menyimpan…"
                  : cekDuplikatMutation.isPending
                    ? "Memeriksa data yang sudah ada…"
                    : `Konfirmasi & Simpan ${baris.length} Baris`}
              </button>
              <button
                type="button"
                disabled={buangMutation.isPending}
                onClick={() => {
                  if (scanId === null) return;
                  if (yakinBuang) buangMutation.mutate(scanId);
                  else setYakinBuang(true);
                }}
                className={`rounded-lg border px-4 py-3 text-base disabled:opacity-50 ${
                  yakinBuang
                    ? "border-bahaya font-semibold text-bahaya"
                    : "border-garis"
                }`}
              >
                {yakinBuang ? "Yakin buang draf scan?" : "Buang draf scan"}
              </button>
              <button
                type="button"
                onClick={tutup}
                disabled={simpanDrafMutation.isPending}
                className="rounded-lg border border-garis px-4 py-3 text-base disabled:opacity-50"
              >
                {simpanDrafMutation.isPending
                  ? "Menyimpan draf…"
                  : "Simpan draf & tutup"}
              </button>
            </div>
            {galatSimpanDraf && <PesanGagal pesan={galatSimpanDraf} />}
            <p className="mt-2 text-sm text-redup">
              Total baris ini:{" "}
              {formatRupiah(
                baris.reduce((a, b) => a + (parseNominal(b.nominalTeks) ?? 0), 0),
              )}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
