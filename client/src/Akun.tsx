import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import {
ambilKeluargaAktif,
ambilTokenSesi,
api,
hapusSudahMasuk,
simpanKeluargaAktif,
simpanTokenSesi,
type ApiResponse,
} from "./api";
import { PesanGagal } from "./components";
import { formatTanggal, formatTanggalWaktu, PESAN_DAFTAR_GENERIK } from "./lib";

const FIELDS = actionFields<typeof Actions>();

type AkunData = ApiResponse<typeof api, "getMyAccount">;
type Keanggotaan = AkunData["keanggotaan"][number];

// ---------- Banner pengumuman (PRD 5.16.5) ----------

export function BannerPengumuman() {
  const queryClient = useQueryClient();
  const pengumuman = useQuery({
    queryKey: ["pengumumanAktif"],
    queryFn: () => api.getAnnouncements({}),
  });
  const tutup = useMutation({
    mutationFn: (id: number) => api.dismissAnnouncement({ pengumumanId: id }),
    onSuccess: () =>
      void queryClient.invalidateQueries({ queryKey: ["pengumumanAktif"] }),
  });
  const daftar = pengumuman.data?.pengumuman ?? [];
  if (daftar.length === 0) return null;
  return (
    <div className="mb-4 flex flex-col gap-2">
      {daftar.map((p) => (
        <section
          key={p.id}
          aria-label={`Pengumuman: ${p.judul}`}
          className="rounded-xl border border-zamrud-gelap/40 bg-zamrud-lembut p-4"
        >
          <div className="flex items-start justify-between gap-3">
            <h2 className="font-serif text-lg font-bold">{p.judul}</h2>
            <button
              type="button"
              aria-label={`Tutup pengumuman ${p.judul}`}
              onClick={() => tutup.mutate(p.id)}
              className="shrink-0 rounded-lg border border-garis bg-lembar px-3 py-2.5 text-sm"
            >
              Tutup
            </button>
          </div>
          <p className="mt-1 text-sm leading-relaxed whitespace-pre-line">
            {p.isi}
          </p>
        </section>
      ))}
    </div>
  );
}

// ---------- Notifikasi undangan menunggu (PRD 5.14) ----------

function KartuUndangan({
  anggota,
  onSelesai,
}: {
  anggota: Keanggotaan;
  onSelesai: () => void;
}) {
  const [pesanError, setPesanError] = useState("");
  const putuskan = useMutation({
    mutationFn: api.respondInvitation,
    onSuccess: onSelesai,
    onError: (e) =>
      setPesanError(e instanceof Error ? e.message : "Keputusan gagal disimpan."),
  });
  return (
    <div className="rounded-xl border border-emas/60 bg-emas-lembut p-4">
      <p className="leading-relaxed">
        Anda terundang sebagai anggota keluarga{" "}
        <strong>{anggota.keluargaNama}</strong> untuk acara{" "}
        <strong>{anggota.acaraNama}</strong> (
        {formatTanggal(anggota.acaraTanggal)}).
      </p>
      <p className="mt-1 text-sm text-redup">
        Setelah menekan Gabung, data acara tersebut tampil untukmu dengan
        peran anggota: kamu dapat menambah data, dan hanya dapat mengubah
        data yang kamu input sendiri.
      </p>
      {pesanError && <PesanGagal pesan={pesanError} />}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={putuskan.isPending}
          onClick={() =>
            putuskan.mutate({ anggotaId: anggota.anggotaId, keputusan: "gabung" })
          }
          className="rounded-lg bg-zamrud-gelap px-5 py-2.5 font-semibold text-di-atas-aksen disabled:opacity-50"
        >
          Gabung
        </button>
        <button
          type="button"
          disabled={putuskan.isPending}
          onClick={() =>
            putuskan.mutate({ anggotaId: anggota.anggotaId, keputusan: "tolak" })
          }
          className="rounded-lg border border-garis bg-lembar px-5 py-2.5 font-semibold disabled:opacity-50"
        >
          Tolak
        </button>
      </div>
    </div>
  );
}

export function NotifikasiUndangan() {
  const queryClient = useQueryClient();
  const akun = useQuery({
    queryKey: ["akunSaya"],
    queryFn: () => api.getMyAccount({}),
  });
  const menunggu =
    akun.data?.keanggotaan.filter((k) => k.status === "menunggu") ?? [];
  if (!akun.data?.masuk || menunggu.length === 0) return null;
  return (
    <section aria-label="Undangan untukmu" className="mb-4 flex flex-col gap-2">
      <h2 className="font-serif text-xl font-bold">Undangan Untukmu</h2>
      {menunggu.map((k) => (
        <KartuUndangan
          key={k.anggotaId}
          anggota={k}
          onSelesai={() => void queryClient.invalidateQueries()}
        />
      ))}
    </section>
  );
}

// ---------- Lupa kata sandi lewat email ----------

export const PESAN_LUPA_SANDI =
  "Bila email terdaftar, tautan reset sudah dikirim. Periksa kotak masuk dan spam.";

export function FormulirLupaSandi({
  emailAwal = "",
  kelasInput = "mt-1 w-full rounded-md border border-garis bg-lembar px-3 py-2",
  onKembali,
}: {
  emailAwal?: string;
  kelasInput?: string;
  onKembali: () => void;
}) {
  const [email, setEmail] = useState(emailAwal);
  const [terkirim, setTerkirim] = useState(false);
  const [pesanError, setPesanError] = useState("");
  const minta = useMutation({
    mutationFn: api.mintaResetSandi,
    onSuccess: () => setTerkirim(true),
    // Galat jaringan pun dijawab pesan generik yang sama agar tidak
    // membedakan email terdaftar/tidak.
    onError: () => setTerkirim(true),
  });
  function kirim(e: FormEvent) {
    e.preventDefault();
    setPesanError("");
    if (!email.trim()) {
      setPesanError("Email wajib diisi.");
      return;
    }
    minta.mutate({ email: email.trim(), asal: window.location.origin });
  }
  return (
    <form onSubmit={kirim} aria-label="Lupa kata sandi" className="mt-3">
      <p className="text-sm leading-relaxed text-redup">
        Isi email akunmu — tautan untuk membuat kata sandi baru akan
        dikirim ke email itu (berlaku 60 menit).
      </p>
      <label className="mt-3 block text-sm">
        Email
        <input
          type="email"
          aria-label="Email untuk reset kata sandi"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={kelasInput}
        />
      </label>
      {pesanError && <PesanGagal pesan={pesanError} />}
      {terkirim && (
        <p role="status" className="mt-3 text-sm font-medium text-zamrud">
          {PESAN_LUPA_SANDI}
        </p>
      )}
      <button
        type="submit"
        disabled={minta.isPending}
        className="mt-4 w-full rounded-lg bg-zamrud-gelap px-4 py-3 font-semibold text-di-atas-aksen disabled:opacity-50"
      >
        Kirim Tautan Reset
      </button>
      <button
        type="button"
        onClick={onKembali}
        className="mt-2 w-full rounded-lg border border-garis px-4 py-2.5 font-semibold"
      >
        Kembali Masuk
      </button>
    </form>
  );
}

export function HalamanResetSandi({
  token,
  onSelesai,
  onBatal,
}: {
  token: string;
  onSelesai: () => void;
  onBatal: () => void;
}) {
  const [kataSandiBaru, setKataSandiBaru] = useState("");
  const [ulangi, setUlangi] = useState("");
  const [pesanError, setPesanError] = useState("");
  const reset = useMutation({
    mutationFn: api.resetSandi,
    onSuccess: onSelesai,
    onError: (e) =>
      setPesanError(
        e instanceof Error
          ? e.message
          : "Tautan reset tidak berlaku atau sudah kedaluwarsa. Minta tautan baru.",
      ),
  });
  function kirim(e: FormEvent) {
    e.preventDefault();
    setPesanError("");
    if (kataSandiBaru.length < 6) {
      setPesanError("Kata sandi baru minimal 6 karakter.");
      return;
    }
    if (kataSandiBaru !== ulangi) {
      setPesanError("Ulangan kata sandi tidak sama.");
      return;
    }
    reset.mutate({ token, kataSandiBaru });
  }
  const kelasInput =
    "mt-1 w-full rounded-xl border border-garis bg-paper px-4 py-3 text-base";
  return (
    <div className="flex min-h-dvh flex-col bg-zamrud-lembut/40 text-tinta">
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
        <div className="rounded-3xl border border-garis bg-lembar p-6 shadow-xl sm:p-8">
          <h1 className="text-center text-3xl font-extrabold tracking-tight">
            Buat Kata Sandi Baru
          </h1>
          <p className="mt-2 text-center leading-relaxed text-redup">
            Setelah disimpan, semua sesi masuk lamamu dicabut — masuk
            lagi dengan kata sandi baru ini.
          </p>
          <form onSubmit={kirim} aria-label="Reset kata sandi" className="mt-4">
            <label className="block text-sm font-medium">
              Kata sandi baru
              <input
                type="password"
                aria-label="Kata sandi baru"
                autoComplete="new-password"
                value={kataSandiBaru}
                onChange={(e) => setKataSandiBaru(e.target.value)}
                className={kelasInput}
              />
            </label>
            <label className="mt-3 block text-sm font-medium">
              Ulangi kata sandi baru
              <input
                type="password"
                aria-label="Ulangi kata sandi baru"
                autoComplete="new-password"
                value={ulangi}
                onChange={(e) => setUlangi(e.target.value)}
                className={kelasInput}
              />
            </label>
            {pesanError && <PesanGagal pesan={pesanError} />}
            <button
              type="submit"
              disabled={reset.isPending}
              className="mt-5 w-full rounded-xl bg-zamrud-gelap px-4 py-3.5 text-lg font-bold text-di-atas-aksen disabled:opacity-50"
            >
              Simpan Kata Sandi Baru
            </button>
            <button
              type="button"
              onClick={onBatal}
              className="mt-2 w-full rounded-xl border border-garis px-4 py-2.5 font-semibold"
            >
              Batal
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}

// ---------- Halaman Akun ----------

export function HalamanAkun({
  kodeAwal,
  onSesiBerubah,
  onBukaAcara,
}: {
  kodeAwal?: string;
  onSesiBerubah: () => void;
  onBukaAcara: (keluargaId: number, acaraId: number) => void;
}) {
  const queryClient = useQueryClient();
  const akun = useQuery({
    queryKey: ["akunSaya"],
    queryFn: () => api.getMyAccount({}),
  });

  const [mode, setMode] = useState<"masuk" | "daftar" | "lupa">("masuk");
  const [nama, setNama] = useState("");
  const [email, setEmail] = useState("");
  const [kataSandi, setKataSandi] = useState("");
  const [namaKeluarga, setNamaKeluarga] = useState("");
  const [pesanError, setPesanError] = useState("");
  const [kode, setKode] = useState(kodeAwal ?? "");
  const [infoUndangan, setInfoUndangan] = useState("");

  useEffect(() => {
    if (kodeAwal) setKode(kodeAwal);
  }, [kodeAwal]);

  function setelahMasuk(token: string) {
    simpanTokenSesi(token);
    simpanKeluargaAktif(null);
    setPesanError("");
    void queryClient.invalidateQueries();
    onSesiBerubah();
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
    mutationFn: () =>
      api.logoutAccount({ tokenSesi: ambilTokenSesi() ?? "" }),
    onSettled: () => {
      simpanTokenSesi(null);
      simpanKeluargaAktif(null);
      // Penanda "pernah masuk" ikut dihapus: kalau tidak, kunjungan
      // berikutnya masih dianggap sudah masuk (lihat hapusSudahMasuk).
      hapusSudahMasuk();
      void queryClient.invalidateQueries();
      onSesiBerubah();
    },
  });
  const [yakinKeluarSemua, setYakinKeluarSemua] = useState(false);
  const [infoKeluarSemua, setInfoKeluarSemua] = useState("");
  const keluarSemua = useMutation({
    mutationFn: () =>
      api.logoutAllDevices({ tokenSesi: ambilTokenSesi() ?? "" }),
    onSuccess: (d) => {
      setInfoKeluarSemua(
        d.dicabut > 0
          ? `Semua perangkat lain sudah dikeluarkan (${d.dicabut} sesi dicabut). Perangkat ini tetap masuk.`
          : "Tidak ada sesi lain yang aktif — hanya perangkat ini yang sedang masuk.",
      );
      setYakinKeluarSemua(false);
    },
    onError: (e) =>
      setPesanError(
        e instanceof Error
          ? e.message
          : "Gagal mengeluarkan perangkat lain.",
      ),
  });
  const bukaUndangan = useMutation({
    mutationFn: api.openInvitation,
    onSuccess: (d) => {
      setInfoUndangan(
        d.status === "aktif"
          ? `Kamu sudah menjadi anggota acara ${d.acaraNama} (${d.keluargaNama}).`
          : `Undangan dari keluarga ${d.keluargaNama} untuk acara ${d.acaraNama} sudah masuk sebagai notifikasi di atas — tekan Gabung untuk mulai membantu.`,
      );
      void queryClient.invalidateQueries();
    },
    onError: (e) =>
      setPesanError(e instanceof Error ? e.message : "Undangan gagal dibuka."),
  });

  function kirimAuth(e: FormEvent) {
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

  if (akun.isPending) return <p role="status">Memuat akun…</p>;
  const data = akun.data;

  return (
    <div>
      <h2 className="font-serif text-3xl font-bold">Akun</h2>

      {!data?.masuk ? (
        <div className="mt-4">
          <p className="text-redup leading-relaxed">
            Tanpa masuk, aplikasi ini berjalan sebagai pemilik perangkat
            atas keluarga bawaan. Masuk atau mendaftar diperlukan untuk
            menerima undangan anggota keluarga dari keluarga lain: setiap
            akun memiliki keluarganya sendiri, dan acara milikmu tetap
            terpisah dari acara yang kamu bantu.
          </p>
          <div className="mt-4 flex gap-2" role="tablist" aria-label="Masuk atau daftar">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "masuk"}
              onClick={() => setMode("masuk")}
              className={`rounded-lg px-4 py-2 font-semibold ${
                mode === "masuk"
                  ? "bg-zamrud-gelap text-di-atas-aksen"
                  : "border border-garis"
              }`}
            >
              Masuk
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "daftar"}
              onClick={() => setMode("daftar")}
              className={`rounded-lg px-4 py-2 font-semibold ${
                mode === "daftar"
                  ? "bg-zamrud-gelap text-di-atas-aksen"
                  : "border border-garis"
              }`}
            >
              Daftar
            </button>
          </div>
          {mode === "lupa" ? (
            <div className="mt-3 rounded-xl border border-garis bg-lembar p-4">
              <FormulirLupaSandi
                emailAwal={email}
                onKembali={() => setMode("masuk")}
              />
            </div>
          ) : (
          <form
            onSubmit={kirimAuth}
            className="mt-3 rounded-xl border border-garis bg-lembar p-4"
            aria-label={mode === "masuk" ? "Masuk akun" : "Daftar akun baru"}
          >
            {mode === "daftar" && (
              <>
                <label className="block text-sm">
                  Nama kamu
                  <input
                    {...FIELDS.registerAccount.nama}
                    aria-label="Nama kamu"
                    value={nama}
                    onChange={(e) => setNama(e.target.value)}
                    className="mt-1 w-full rounded-md border border-garis bg-lembar px-3 py-2"
                  />
                </label>
                <label className="mt-3 block text-sm">
                  Nama keluargamu
                  <input
                    {...FIELDS.registerAccount.namaKeluarga}
                    aria-label="Nama keluargamu"
                    value={namaKeluarga}
                    onChange={(e) => setNamaKeluarga(e.target.value)}
                    placeholder="mis. Keluarga Budi"
                    className="mt-1 w-full rounded-md border border-garis bg-lembar px-3 py-2"
                  />
                </label>
              </>
            )}
            <label className="mt-3 block text-sm">
              Email
              <input
                type="email"
                aria-label="Email akun"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-md border border-garis bg-lembar px-3 py-2"
              />
            </label>
            <label className="mt-3 block text-sm">
              Kata sandi
              <input
                type="password"
                aria-label="Kata sandi akun"
                value={kataSandi}
                onChange={(e) => setKataSandi(e.target.value)}
                className="mt-1 w-full rounded-md border border-garis bg-lembar px-3 py-2"
              />
            </label>
            {pesanError && <PesanGagal pesan={pesanError} />}
            <button
              type="submit"
              disabled={masuk.isPending || daftar.isPending}
              className="mt-4 w-full rounded-lg bg-zamrud-gelap px-4 py-3 font-semibold text-di-atas-aksen disabled:opacity-50"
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
          )}
          {kodeAwal && (
            <p className="mt-3 rounded-lg bg-paper p-3 text-sm leading-relaxed">
              Kamu membuka tautan undangan dengan kode{" "}
              <strong>{kodeAwal}</strong>. Masuk atau daftar dulu di atas —
              setelah itu undanganmu muncul sebagai notifikasi dan kamu
              tinggal menekan Gabung.
            </p>
          )}
        </div>
      ) : (
        <div className="mt-4 flex flex-col gap-4">
          <section
            aria-label="Profil akun"
            className="rounded-xl border border-garis bg-lembar p-4"
          >
            <p className="text-lg font-bold">{data.profil?.nama}</p>
            <p className="text-sm text-redup">
              {data.profil?.email} · pemilik {data.profil?.keluargaNama}
            </p>
            <label className="mt-3 block text-sm">
              Keluarga aktif
              <select
                aria-label="Pilih keluarga aktif"
                value={String(
                  ambilKeluargaAktif() ?? data.profil?.keluargaId ?? "",
                )}
                onChange={(e) => {
                  simpanKeluargaAktif(Number(e.target.value));
                  void queryClient.invalidateQueries();
                  onSesiBerubah();
                }}
                className="mt-1 w-full rounded-md border border-garis bg-lembar px-3 py-2"
              >
                {data.keluargaPilihan.map((k) => (
                  <option key={k.keluargaId} value={k.keluargaId}>
                    {k.keluargaNama}
                    {k.peran === "anggota" ? " — kamu anggota di sini" : " — milikmu"}
                  </option>
                ))}
              </select>
            </label>
            <p className="mt-1 text-sm text-redup">
              Seluruh tampilan, pencarian, dan rangkuman mengikuti keluarga
              aktif. Acara milikmu sendiri tidak pernah tercampur dengan
              acara keluarga yang kamu bantu.
            </p>
            <button
              type="button"
              disabled={keluar.isPending}
              onClick={() => keluar.mutate()}
              className="mt-3 rounded-lg border border-garis px-4 py-2 font-semibold disabled:opacity-50"
            >
              Keluar
            </button>
            <button
              type="button"
              disabled={keluarSemua.isPending}
              onClick={() => {
                if (yakinKeluarSemua) {
                  keluarSemua.mutate();
                } else {
                  setYakinKeluarSemua(true);
                }
              }}
              className="mt-3 rounded-lg border border-bahaya px-4 py-2 font-semibold text-bahaya disabled:opacity-50"
            >
              {yakinKeluarSemua
                ? "Yakin keluarkan semua perangkat lain?"
                : "Keluar dari semua perangkat lain"}
            </button>
            {yakinKeluarSemua && (
              <button
                type="button"
                onClick={() => setYakinKeluarSemua(false)}
                className="mt-2 text-sm text-redup underline"
              >
                Batal
              </button>
            )}
            {infoKeluarSemua && (
              <p role="status" className="mt-2 text-sm font-medium text-zamrud">
                {infoKeluarSemua}
              </p>
            )}
          </section>

          <NotifikasiUndangan />

          <section
            aria-label="Gabung dengan kode undangan"
            className="rounded-xl border border-garis bg-lembar p-4"
          >
            <h3 className="font-serif text-lg font-bold">
              Gabung dengan Kode Undangan
            </h3>
            <p className="mt-1 text-sm text-redup">
              Pemilik acara membagikan kode undangan khusus untuk satu
              acara. Tempel kodenya di sini untuk membuka undangannya.
            </p>
            <div className="mt-2 flex gap-2">
              <input
                {...FIELDS.openInvitation.tokenUndangan}
                aria-label="Kode undangan acara"
                value={kode}
                onChange={(e) => setKode(e.target.value.toUpperCase())}
                placeholder="mis. K7QX2M9"
                className="min-w-0 flex-1 rounded-md border border-garis bg-lembar px-3 py-2 uppercase"
              />
              <button
                type="button"
                disabled={bukaUndangan.isPending || kode.trim().length < 4}
                onClick={() => {
                  setPesanError("");
                  setInfoUndangan("");
                  bukaUndangan.mutate({ tokenUndangan: kode.trim() });
                }}
                className="rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-di-atas-aksen disabled:opacity-50"
              >
                Buka Undangan
              </button>
            </div>
            {pesanError && <PesanGagal pesan={pesanError} />}
            {infoUndangan && (
              <p role="status" className="mt-2 text-sm font-medium text-zamrud">
                {infoUndangan}
              </p>
            )}
          </section>

          <section aria-label="Keanggotaan saya">
            <h3 className="font-serif text-lg font-bold">Keanggotaan Saya</h3>
            {data.keanggotaan.length === 0 ? (
              <p className="mt-1 rounded-lg border border-garis bg-lembar p-3 text-sm text-redup">
                Belum ada keanggotaan. Bila keluarga lain mengundangmu
                membantu acaranya, keanggotaanmu tampil di sini.
              </p>
            ) : (
              <div className="mt-2 flex flex-col gap-2">
                {data.keanggotaan.map((k) => (
                  <div
                    key={k.anggotaId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-garis bg-lembar p-3"
                  >
                    <span className="text-sm">
                      <strong>{k.acaraNama}</strong> · {k.keluargaNama} ·{" "}
                      {formatTanggal(k.acaraTanggal)} · status: {k.status}
                    </span>
                    {k.status === "aktif" && (
                      <button
                        type="button"
                        onClick={() => onBukaAcara(k.keluargaId, k.acaraId)}
                        className="rounded-lg bg-zamrud-gelap px-3 py-2 text-sm font-semibold text-di-atas-aksen"
                      >
                        Buka acara
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

// ---------- Kelola undangan & anggota pada detail acara ----------

const LABEL_STATUS_ANGGOTA: Record<string, string> = {
  menunggu: "Menunggu keputusan",
  aktif: "Aktif",
  ditolak: "Ditolak",
  dicabut: "Dicabut",
};

export function SeksiUndanganAcara({ acaraId }: { acaraId: number }) {
  const queryClient = useQueryClient();
  const [pesanError, setPesanError] = useState("");
  const [tersalin, setTersalin] = useState(false);
  const undangan = useQuery({
    queryKey: ["undanganAcara", acaraId],
    queryFn: () => api.getEventInvitation({ acaraId }),
  });

  function segarkan() {
    void queryClient.invalidateQueries({
      queryKey: ["undanganAcara", acaraId],
    });
    void queryClient.invalidateQueries({ queryKey: ["eventDetail", acaraId] });
  }

  const buat = useMutation({
    mutationFn: api.createInvitationLink,
    onSuccess: segarkan,
    onError: (e) =>
      setPesanError(e instanceof Error ? e.message : "Tautan gagal dibuat."),
  });
  const nonaktif = useMutation({
    mutationFn: api.disableInvitationLink,
    onSuccess: segarkan,
    onError: (e) =>
      setPesanError(e instanceof Error ? e.message : "Tautan gagal dinonaktifkan."),
  });
  const cabut = useMutation({
    mutationFn: api.revokeMember,
    onSuccess: segarkan,
    onError: (e) =>
      setPesanError(e instanceof Error ? e.message : "Akses gagal dicabut."),
  });
  const izinEkspor = useMutation({
    mutationFn: api.setMemberExportAllowed,
    onSuccess: segarkan,
    onError: (e) =>
      setPesanError(e instanceof Error ? e.message : "Izin ekspor gagal diubah."),
  });

  if (undangan.isPending) {
    return (
      <p role="status" className="mt-4 text-sm">
        Memuat undangan & anggota…
      </p>
    );
  }
  if (undangan.error || !undangan.data) {
    return <PesanGagal pesan="Undangan & anggota belum dapat dimuat." />;
  }
  const d = undangan.data;

  async function salinKode() {
    if (!d.token) return;
    try {
      await navigator.clipboard.writeText(d.token);
      setTersalin(true);
    } catch {
      setTersalin(false);
      setPesanError("Kode tidak dapat disalin otomatis — salin manual dari kolom di atas.");
    }
  }

  return (
    <section
      aria-label="Undang anggota keluarga"
      className="mt-4 rounded-xl border border-garis bg-lembar p-4"
    >
      <h3 className="font-serif text-lg font-bold">Undang Anggota Keluarga</h3>
      <p className="mt-1 text-sm text-redup leading-relaxed">
        Bagikan kode undangan khusus acara ini — misalnya lewat WhatsApp.
        Calon anggota membuka CATETAMU, masuk atau mendaftar di menu Akun,
        lalu memasukkan kode ini dan menekan Gabung. Anggota hanya dapat
        mengubah data yang dia input sendiri, dan acara miliknya sendiri
        tetap terpisah dari acara ini.
      </p>
      {d.token ? (
        <div className="mt-3">
          <div className="flex flex-wrap gap-2">
            <input
              readOnly
              aria-label="Kode undangan acara ini"
              value={d.token}
              onFocus={(e) => e.target.select()}
              className="min-w-0 flex-1 rounded-md border border-garis bg-paper px-3 py-2 font-mono text-base tracking-widest"
            />
            <button
              type="button"
              onClick={() => void salinKode()}
              className="rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-di-atas-aksen"
            >
              {tersalin ? "Tersalin" : "Salin Kode"}
            </button>
          </div>
          <p className="mt-1 text-sm text-redup">
            Tautan aktif sejak{" "}
            {d.dibuatPada ? formatTanggalWaktu(d.dibuatPada) : "-"}.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={buat.isPending}
              onClick={() => buat.mutate({ acaraId })}
              className="rounded-lg border border-garis px-3 py-2 text-sm disabled:opacity-50"
            >
              Buat ulang kode (kode lama mati)
            </button>
            <button
              type="button"
              disabled={nonaktif.isPending}
              onClick={() => nonaktif.mutate({ acaraId })}
              className="rounded-lg border border-bahaya px-3 py-2 text-sm font-semibold text-bahaya disabled:opacity-50"
            >
              Nonaktifkan kode
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={buat.isPending}
          onClick={() => buat.mutate({ acaraId })}
          className="mt-3 rounded-lg bg-zamrud-gelap px-4 py-2.5 font-semibold text-di-atas-aksen disabled:opacity-50"
        >
          Buat Kode Undangan
        </button>
      )}
      {pesanError && <PesanGagal pesan={pesanError} />}

      <label className="mt-4 flex cursor-pointer items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          checked={d.anggotaBolehEkspor}
          onChange={(e) =>
            izinEkspor.mutate({ acaraId, boleh: e.target.checked })
          }
        />
        <span>
          Izinkan anggota mengekspor data acara ini (Excel / PDF / CSV).
          Tanpa izin ini, hanya pemilik acara yang dapat mengekspor.
        </span>
      </label>

      <h4 className="mt-4 font-serif font-semibold">Anggota Acara Ini</h4>
      {d.anggota.length === 0 ? (
        <p className="mt-1 rounded-lg border border-garis bg-lembar p-3 text-sm text-redup">
          Belum ada anggota. Anggota tampil di sini setelah membuka kode
          undangan dan menekan Gabung.
        </p>
      ) : (
        <ul className="mt-2 flex flex-col gap-2">
          {d.anggota.map((a) => (
            <li
              key={a.anggotaId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-garis p-3 text-sm"
            >
              <span>
                <strong>{a.nama}</strong>
                {a.email ? ` · ${a.email}` : ""} ·{" "}
                {LABEL_STATUS_ANGGOTA[a.status] ?? a.status} · sejak{" "}
                {formatTanggalWaktu(a.sejak)}
              </span>
              {a.status === "aktif" && (
                <button
                  type="button"
                  disabled={cabut.isPending}
                  onClick={() => cabut.mutate({ anggotaId: a.anggotaId })}
                  className="rounded-lg border border-bahaya px-3 py-1.5 text-sm font-semibold text-bahaya disabled:opacity-50"
                >
                  Cabut akses
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
