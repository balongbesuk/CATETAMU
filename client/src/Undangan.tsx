// Undangan digital CATETAMU (Versi 2.0, PRD 5.11).
//
// Berisi tiga permukaan:
// - KartuUndangan: tampilan isi undangan menurut gaya template pilihan
//   (dipakai halaman publik tamu dan pratinjau pemilik acara).
// - HalamanUndanganPublik: halaman yang dibuka tamu lewat tautan
//   undangan — TANPA login dan tanpa akun CATETAMU — untuk melihat
//   undangan dan memberi RSVP.
// - SeksiUndanganDigital: panel pemilik acara pada detail acara untuk
//   membuat undangan, mengelola daftar tamu undangan, membagikan
//   tautan lewat WhatsApp, memantau RSVP, dan menautkan tamu ke
//   catatan buku tamu setelah acara.
// - TemplateUndanganPemilik: pengelolaan template global oleh pemilik
//   aplikasi (panel pemilik).

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import { PesanGagal } from "./components";
import {
LABEL_JENIS,
fileKeJpegBase64,
formatRupiah,
formatTanggal,
formatTanggalWaktu,
uraiDaftarTamu,
} from "./lib";

const FIELDS = actionFields<typeof Actions>();

type UndanganPublik = NonNullable<
  ApiResponse<typeof api, "getPublicInvitation">["undangan"]
>;
type DetailUndanganDigital = ApiResponse<typeof api, "getDigitalInvitation">;
type TamuUndangan = DetailUndanganDigital["tamu"][number];
type TemplateUndangan = ApiResponse<
  typeof api,
  "listInvitationTemplates"
>["template"][number];
type StatusRsvp = TamuUndangan["rsvpStatus"];
type Gaya = TemplateUndangan["gaya"];

export const LABEL_RSVP: Record<string, string> = {
  belum: "Belum menjawab",
  hadir: "Hadir",
  tidak_hadir: "Tidak hadir",
  belum_pasti: "Belum pasti",
};

// ---------- Gaya tampilan template ----------

interface TampilanGaya {
  latar: string;
  kartu: string;
  teks: string;
  redup: string;
  aksen: string;
  bingkai: string;
  gelap: boolean;
}

const GAYA_TAMPILAN: Record<Gaya, TampilanGaya> = {
  klasik_hijau: {
    latar: "#ecefe3",
    kartu: "#fffef9",
    teks: "#1c2420",
    redup: "#5d6a62",
    aksen: "#14532d",
    bingkai: "#b45309",
    gelap: false,
  },
  modern: {
    latar: "#f0f0f1",
    kartu: "#ffffff",
    teks: "#18181b",
    redup: "#62666b",
    aksen: "#18181b",
    bingkai: "#c9c9cd",
    gelap: false,
  },
  floral: {
    latar: "#fbeeea",
    kartu: "#fffaf6",
    teks: "#43302c",
    redup: "#97756c",
    aksen: "#a34a63",
    bingkai: "#dfa08c",
    gelap: false,
  },
  emas: {
    latar: "#16130f",
    kartu: "#221d16",
    teks: "#f3ead8",
    redup: "#b3a284",
    aksen: "#d9a92c",
    bingkai: "#d9a92c",
    gelap: true,
  },
  marun: {
    latar: "#f6eae6",
    kartu: "#fffaf4",
    teks: "#33181a",
    redup: "#8a5a56",
    aksen: "#7f1d1d",
    bingkai: "#b45309",
    gelap: false,
  },
};

export const LABEL_GAYA: Record<Gaya, string> = {
  klasik_hijau: "Klasik Hijau",
  modern: "Modern",
  floral: "Floral",
  emas: "Emas",
  marun: "Marun",
};

const GAYA_LIST: Gaya[] = ["klasik_hijau", "modern", "floral", "emas", "marun"];

// ---------- Kartu undangan (isi yang dibagikan ke tamu) ----------

export function KartuUndangan({
  data,
}: {
  data: {
    acaraNama: string;
    acaraJenis: string;
    tanggal: string;
    waktu: string | null;
    lokasi: string | null;
    tautanPeta: string | null;
    pengundang: string;
    pesan: string | null;
    fotoUrl: string | null;
    gaya: Gaya;
    tamuNama?: string | null;
  };
}) {
  const g = GAYA_TAMPILAN[data.gaya];
  return (
    <div
      className="rounded-2xl p-2"
      style={{ background: g.latar, color: g.teks }}
    >
      <div
        className="rounded-xl px-5 py-7 text-center"
        style={{
          background: g.kartu,
          border: `2px solid ${g.bingkai}`,
          outline: `1px solid ${g.bingkai}`,
          outlineOffset: "4px",
        }}
      >
        <p
          className="text-xs font-semibold tracking-[0.25em] uppercase"
          style={{ color: g.aksen }}
        >
          Undangan {LABEL_JENIS[data.acaraJenis] ?? "Acara"}
        </p>
        <h2 className="mt-3 font-serif text-3xl leading-tight font-bold break-words">
          {data.acaraNama}
        </h2>
        <p className="mt-2 text-sm" style={{ color: g.redup }}>
          Dari keluarga
        </p>
        <p className="font-serif text-xl font-bold" style={{ color: g.aksen }}>
          {data.pengundang}
        </p>

        {data.fotoUrl && (
          <img
            src={data.fotoUrl}
            alt={`Foto undangan ${data.acaraNama}`}
            className="mx-auto mt-4 max-h-64 w-full rounded-lg object-cover"
          />
        )}

        <div
          className="mx-auto mt-5 max-w-xs border-t border-b py-3"
          style={{ borderColor: g.bingkai }}
        >
          <p className="font-serif text-lg font-bold">
            {formatTanggal(data.tanggal)}
          </p>
          {data.waktu && <p className="mt-0.5 text-sm">{data.waktu}</p>}
          {data.lokasi && (
            <p className="mt-0.5 text-sm" style={{ color: g.redup }}>
              {data.lokasi}
            </p>
          )}
          {data.tautanPeta && (
            <a
              href={data.tautanPeta}
              target="_blank"
              rel="noreferrer"
              className="mt-1 inline-block text-sm font-semibold underline"
              style={{ color: g.aksen }}
            >
              Lihat lokasi di peta
            </a>
          )}
        </div>

        {data.pesan && (
          <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed whitespace-pre-line">
            {data.pesan}
          </p>
        )}

        {data.tamuNama && (
          <div className="mt-5">
            <p className="text-sm" style={{ color: g.redup }}>
              Kepada Yth.
              <br />
              Bapak/Ibu/Saudara/i
            </p>
            <p className="mt-1 font-serif text-lg font-bold">{data.tamuNama}</p>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- Halaman publik untuk tamu (tanpa login) ----------

// Tamu yang membuka tanpa tautan (atau tautannya sudah tidak berlaku)
// tidak diminta mengetik kode apa pun — ia cukup memakai tautan
// undangan yang dibagikan pengundang.
function PesanTautanBermasalah({ galat }: { galat: string }) {
  return (
    <div className="rounded-xl border border-garis bg-lembar p-4 text-center">
      <h2 className="font-serif text-xl font-bold">
        Undangan Belum Dapat Dibuka
      </h2>
      <p className="mt-1 text-sm text-redup leading-relaxed">{galat}</p>
      <p className="mt-2 text-sm leading-relaxed">
        Ketuk tautan undangan yang dibagikan pengundang — tanpa perlu
        masuk (login), tanpa akun CATETAMU, dan tanpa kode yang harus
        diketik.
      </p>
    </div>
  );
}

// Jawaban RSVP tautan umum disimpan di perangkat tamu sendiri (tanpa
// login, tanpa mengubah server): buka ulang tautan menampilkan jawaban
// yang sudah tercatat, bukan form kosong. Tautan personal tidak memakai
// ini — jawabannya sudah datang dari server lewat `tamu`.
type JawabanRsvpTersimpan = {
  nama: string;
  alamat: string;
  status: "hadir" | "tidak_hadir" | "belum_pasti";
  jumlah: string;
  pesan: string;
};

function kunciJawabanRsvp(token: string) {
  return `catetamu_rsvp_umum_${token}`;
}

function bacaJawabanRsvp(token: string): JawabanRsvpTersimpan | null {
  try {
    const mentah = localStorage.getItem(kunciJawabanRsvp(token));
    if (!mentah) return null;
    const j = JSON.parse(mentah) as Partial<JawabanRsvpTersimpan>;
    if (typeof j.nama !== "string" || !j.nama.trim()) return null;
    if (
      j.status !== "hadir" &&
      j.status !== "tidak_hadir" &&
      j.status !== "belum_pasti"
    )
      return null;
    return {
      nama: j.nama,
      alamat: typeof j.alamat === "string" ? j.alamat : "",
      status: j.status,
      jumlah: typeof j.jumlah === "string" && j.jumlah ? j.jumlah : "1",
      pesan: typeof j.pesan === "string" ? j.pesan : "",
    };
  } catch {
    return null;
  }
}

function simpanJawabanRsvp(token: string, j: JawabanRsvpTersimpan) {
  try {
    localStorage.setItem(kunciJawabanRsvp(token), JSON.stringify(j));
  } catch {
    // Penyimpanan penuh / mode privat: jawaban tetap tercatat di server.
  }
}

function FormulirRsvp({
  token,
  publik,
}: {
  token: string;
  publik: UndanganPublik;
}) {
  const queryClient = useQueryClient();
  const tamu = publik.tamu;
  // Tautan umum saja: jawaban yang pernah terkirim dari perangkat ini.
  const [jawabanTersimpan, setJawabanTersimpan] =
    useState<JawabanRsvpTersimpan | null>(() =>
      tamu ? null : bacaJawabanRsvp(token),
    );
  const [mengubahJawaban, setMengubahJawaban] = useState(false);
  const [status, setStatus] = useState<"hadir" | "tidak_hadir" | "belum_pasti">(
    tamu && tamu.rsvpStatus !== "belum"
      ? tamu.rsvpStatus
      : (jawabanTersimpan?.status ?? "hadir"),
  );
  const [jumlah, setJumlah] = useState(
    tamu?.rsvpJumlah
      ? String(tamu.rsvpJumlah)
      : (jawabanTersimpan?.jumlah ?? "1"),
  );
  const [pesan, setPesan] = useState(
    tamu?.rsvpPesan ?? jawabanTersimpan?.pesan ?? "",
  );
  const [nama, setNama] = useState(jawabanTersimpan?.nama ?? "");
  const [alamat, setAlamat] = useState(jawabanTersimpan?.alamat ?? "");
  const [galat, setGalat] = useState("");
  const [terkirim, setTerkirim] = useState<null | {
    nama: string;
    status: string;
  }>(null);

  const kirimRsvp = useMutation({
    mutationFn: api.submitRsvp,
    onSuccess: (d) => {
      setTerkirim({ nama: d.tamuNama, status: d.status });
      setGalat("");
      if (!tamu) {
        // Ingat jawaban di perangkat ini; nama memakai nama yang
        // dikembalikan server (nama tamu yang dicocokkan), supaya
        // pengiriman ulang mengubah jawaban yang sama, bukan duplikat.
        const jawaban: JawabanRsvpTersimpan = {
          nama: d.tamuNama,
          alamat: alamat.trim(),
          status: d.status,
          jumlah,
          pesan: pesan.trim(),
        };
        simpanJawabanRsvp(token, jawaban);
        setJawabanTersimpan(jawaban);
      }
      void queryClient.invalidateQueries({
        queryKey: ["undanganPublik", token],
      });
    },
    onError: (e) =>
      setGalat(e instanceof Error ? e.message : "RSVP gagal terkirim."),
  });

  function kirim(e: FormEvent) {
    e.preventDefault();
    const kesalahan =
      !tamu && nama.trim().length === 0
        ? "Isi namamu terlebih dahulu agar pengundang dapat mencatat konfirmasi kehadiranmu."
        : "";
    setGalat(kesalahan);
    if (kesalahan) return;
    const jumlahAngka = Number.parseInt(jumlah, 10);
    kirimRsvp.mutate({
      token,
      status,
      jumlahOrang:
        status === "hadir" && Number.isFinite(jumlahAngka)
          ? jumlahAngka
          : null,
      pesan: pesan.trim() ? pesan.trim() : null,
      nama: tamu ? undefined : nama.trim(),
      alamat: tamu ? undefined : alamat.trim() || undefined,
    });
  }

  if (terkirim) {
    return (
      <section
        aria-label="RSVP terkirim"
        className="mt-4 rounded-xl border border-garis bg-lembar p-4 text-center"
      >
        <p className="font-serif text-xl font-bold">Terima kasih, {terkirim.nama}</p>
        <p className="mt-1 text-sm leading-relaxed">
          Konfirmasi kehadiranmu sudah tercatat:{" "}
          <strong>{LABEL_RSVP[terkirim.status] ?? terkirim.status}</strong>.
          Bila rencanamu berubah, kamu dapat memperbarui jawabanmu lewat
          tautan undangan yang sama, kapan pun.
        </p>
        <button
          type="button"
          onClick={() => setTerkirim(null)}
          className="mt-3 rounded-lg border border-garis px-4 py-2 font-semibold"
        >
          Ubah jawaban
        </button>
      </section>
    );
  }

  if (!tamu && jawabanTersimpan && !mengubahJawaban) {
    return (
      <section
        aria-label="Jawaban RSVP tersimpan"
        className="mt-4 rounded-xl border border-garis bg-lembar p-4 text-center"
      >
        <p className="font-serif text-xl font-bold">
          Kamu sudah menjawab sebagai {jawabanTersimpan.nama}
        </p>
        <p className="mt-1 text-sm leading-relaxed">
          Jawabanmu:{" "}
          <strong>
            {LABEL_RSVP[jawabanTersimpan.status] ?? jawabanTersimpan.status}
          </strong>
          {jawabanTersimpan.status === "hadir" &&
            ` · ${jawabanTersimpan.jumlah} orang`}
          {jawabanTersimpan.pesan ? ` · “${jawabanTersimpan.pesan}”` : ""}
        </p>
        <button
          type="button"
          onClick={() => {
            // Isi form dengan jawaban tersimpan, bukan form kosong.
            setNama(jawabanTersimpan.nama);
            setAlamat(jawabanTersimpan.alamat);
            setStatus(jawabanTersimpan.status);
            setJumlah(jawabanTersimpan.jumlah);
            setPesan(jawabanTersimpan.pesan);
            setMengubahJawaban(true);
          }}
          className="mt-3 rounded-lg border border-garis px-4 py-2 font-semibold"
        >
          Ubah jawaban
        </button>
        <p className="mt-2 text-xs text-redup">
          Jawaban ini tersimpan di perangkat ini saja.
        </p>
      </section>
    );
  }

  const pilihan: { nilai: typeof status; label: string }[] = [
    { nilai: "hadir", label: "Hadir, insya Allah" },
    { nilai: "belum_pasti", label: "Belum pasti" },
    { nilai: "tidak_hadir", label: "Tidak dapat hadir" },
  ];

  return (
    <form
      onSubmit={kirim}
      className="mt-4 rounded-xl border border-garis bg-lembar p-4"
      aria-label="Konfirmasi kehadiran (RSVP)"
    >
      <h3 className="font-serif text-xl font-bold">Konfirmasi Kehadiran</h3>
      {tamu ? (
        <p className="mt-1 text-sm text-redup">
          Undangan ini khusus untuk <strong>{tamu.nama}</strong>
          {tamu.rsvpStatus !== "belum" && (
            <>
              {" "}
              — jawabanmu saat ini:{" "}
              <strong>{LABEL_RSVP[tamu.rsvpStatus]}</strong>. Kamu dapat
              mengubahnya di bawah ini.
            </>
          )}
        </p>
      ) : (
        <>
          <label className="mt-3 block text-sm">
            Namamu
            <input
              {...FIELDS.submitRsvp.nama}
              aria-label="Namamu"
              value={nama}
              onChange={(e) => setNama(e.target.value)}
              placeholder="mis. Bapak Ahmad"
              className="mt-1 w-full rounded-md border border-garis bg-paper px-3 py-2"
            />
          </label>
          <label className="mt-2 block text-sm">
            Alamat / instansi (boleh kosong)
            <input
              {...FIELDS.submitRsvp.alamat}
              aria-label="Alamat atau instansi"
              value={alamat}
              onChange={(e) => setAlamat(e.target.value)}
              className="mt-1 w-full rounded-md border border-garis bg-paper px-3 py-2"
            />
          </label>
        </>
      )}
      <fieldset className="mt-3">
        <legend className="text-sm font-medium">Apakah kamu akan hadir?</legend>
        <div className="mt-2 flex flex-col gap-2">
          {pilihan.map((p) => (
            <label
              key={p.nilai}
              className="flex cursor-pointer items-center gap-2 rounded-lg border border-garis px-3 py-2.5"
            >
              <input
                type="radio"
                name="rsvp-status"
                checked={status === p.nilai}
                onChange={() => setStatus(p.nilai)}
              />
              <span className="font-medium">{p.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {status === "hadir" && (
        <label className="mt-3 block text-sm">
          Jumlah orang yang ikut (termasuk kamu)
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={50}
            aria-label="Jumlah orang yang ikut"
            value={jumlah}
            onChange={(e) => setJumlah(e.target.value)}
            className="mt-1 w-28 rounded-md border border-garis bg-paper px-3 py-2"
          />
        </label>
      )}
      <label className="mt-3 block text-sm">
        Pesan / ucapan untuk pengundang (boleh kosong)
        <textarea
          {...FIELDS.submitRsvp.pesan}
          aria-label="Pesan atau ucapan untuk pengundang"
          value={pesan}
          onChange={(e) => setPesan(e.target.value)}
          rows={3}
          className="mt-1 w-full rounded-md border border-garis bg-paper px-3 py-2"
        />
      </label>
      {galat && <PesanGagal pesan={galat} />}
      <button
        type="submit"
        disabled={kirimRsvp.isPending}
        className="mt-4 w-full rounded-lg bg-zamrud-gelap px-4 py-3 font-semibold text-di-atas-aksen disabled:opacity-50"
      >
        Kirim Konfirmasi
      </button>
      <p className="mt-2 text-center text-xs text-redup">
        Tanpa login, tanpa akun — jawabanmu langsung tercatat pada daftar
        tamu pengundang.
      </p>
    </form>
  );
}

export function HalamanUndanganPublik({ tokenAwal }: { tokenAwal: string }) {
  const token = tokenAwal.toUpperCase();
  const publik = useQuery({
    queryKey: ["undanganPublik", token],
    queryFn: () => api.getPublicInvitation({ token }),
    enabled: token.trim().length > 0,
  });

  return (
    <div className="mx-auto min-h-dvh w-full max-w-xl bg-paper px-4 py-6 text-tinta">
      {token.trim() === "" ? (
        <PesanTautanBermasalah galat="Tautan undangan ini tidak lengkap. Minta tautan undangan yang baru dari pengundang." />
      ) : publik.isPending ? (
        <p role="status">Membuka undangan…</p>
      ) : publik.error ? (
        <PesanTautanBermasalah galat="Undangan belum dapat dibuka. Coba lagi sebentar, atau minta tautan undangan yang baru dari pengundang." />
      ) : publik.data?.status === "tidak_ditemukan" ? (
        <PesanTautanBermasalah galat="Tautan undangan ini tidak ditemukan. Mungkin tautannya sudah dibuat ulang — minta tautan yang baru dari pengundang." />
      ) : publik.data?.status === "nonaktif" ? (
        <div className="rounded-xl border border-garis bg-lembar p-4 text-center">
          <h2 className="font-serif text-xl font-bold">
            Undangan Sudah Dinonaktifkan
          </h2>
          <p className="mt-1 text-sm text-redup leading-relaxed">
            Pengundang telah menonaktifkan undangan ini, sehingga isinya
            tidak lagi dapat dibuka dan RSVP tidak lagi diterima.
          </p>
        </div>
      ) : publik.data?.undangan ? (
        <div>
          <KartuUndangan
            data={{
              acaraNama: publik.data.undangan.acaraNama,
              acaraJenis: publik.data.undangan.acaraJenis,
              tanggal: publik.data.undangan.tanggal,
              waktu: publik.data.undangan.waktu,
              lokasi: publik.data.undangan.lokasi,
              tautanPeta: publik.data.undangan.tautanPeta,
              pengundang: publik.data.undangan.pengundang,
              pesan: publik.data.undangan.pesan,
              fotoUrl: publik.data.undangan.fotoUrl,
              gaya: publik.data.undangan.gaya,
              tamuNama: publik.data.undangan.tamu?.nama ?? null,
            }}
          />
          <FormulirRsvp token={token} publik={publik.data.undangan} />
        </div>
      ) : null}
    </div>
  );
}

// ---------- Panel pemilik acara: undangan digital ----------

// Tautan langsung yang dibagikan ke tamu: diketuk, undangan langsung
// terbuka — tamu tidak pernah diminta mengetik kode.
function tautanUndangan(token: string): string {
  return `${window.location.origin}/u/${token}`;
}

function pesanUndangan(namaTamu: string | null, token: string): string {
  return [
    "Assalamu'alaikum warahmatullahi wabarakatuh.",
    "",
    namaTamu
      ? `Yth. ${namaTamu},`
      : "Bapak/Ibu/Saudara/i yang kami hormati,",
    "Kami mengundang kehadiran Bapak/Ibu/Saudara/i pada acara kami.",
    "",
    "Ketuk tautan berikut untuk membuka undangan dan mengisi konfirmasi kehadiran (RSVP) — tanpa perlu login dan tanpa perlu akun:",
    "",
    tautanUndangan(token),
    "",
    "Terima kasih atas perhatian dan doa restunya.",
  ].join("\n");
}

function tautanWhatsApp(pesan: string): string {
  return `https://wa.me/?text=${encodeURIComponent(pesan)}`;
}

function TombolSalinKode({
  kode,
  label = "Salin Tautan",
}: {
  kode: string;
  label?: string;
}) {
  const [tersalin, setTersalin] = useState(false);
  const [gagal, setGagal] = useState(false);
  async function salin() {
    try {
      await navigator.clipboard.writeText(kode);
      setTersalin(true);
      setGagal(false);
    } catch {
      setTersalin(false);
      setGagal(true);
    }
  }
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={() => void salin()}
        className="rounded-lg bg-zamrud-gelap px-3 py-2 text-sm font-semibold text-di-atas-aksen"
      >
        {tersalin ? "Tersalin" : label}
      </button>
      {gagal && (
        <span className="text-xs text-bahaya">
          Tidak dapat menyalin otomatis — salin manual dari kolom di atas.
        </span>
      )}
    </span>
  );
}

function ChipRsvp({ status }: { status: StatusRsvp }) {
  const warna =
    status === "hadir"
      ? "bg-zamrud-gelap text-di-atas-aksen"
      : status === "tidak_hadir"
        ? "border border-bahaya text-bahaya"
        : status === "belum_pasti"
          ? "border border-emas text-emas"
          : "border border-garis text-redup";
  return (
    <span
      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${warna}`}
    >
      RSVP: {LABEL_RSVP[status] ?? status}
    </span>
  );
}

interface CatatanBebas {
  id: number;
  nama: string;
  alamat: string;
  nominal: number;
}

function BarisTamuUndangan({
  tamu,
  acaraId,
  catatanBebas,
}: {
  tamu: TamuUndangan;
  acaraId: number;
  catatanBebas: CatatanBebas[];
}) {
  const queryClient = useQueryClient();
  const [sedangUbah, setSedangUbah] = useState(false);
  const [nama, setNama] = useState(tamu.nama);
  const [alamat, setAlamat] = useState(tamu.alamat);
  const [rsvp, setRsvp] = useState<StatusRsvp>(tamu.rsvpStatus);
  const [pilihanCatatan, setPilihanCatatan] = useState("");
  const [yakinHapus, setYakinHapus] = useState(false);
  const [galat, setGalat] = useState("");

  function segarkan() {
    void queryClient.invalidateQueries({
      queryKey: ["undanganDigital", acaraId],
    });
    void queryClient.invalidateQueries({ queryKey: ["eventDetail", acaraId] });
  }

  const ubah = useMutation({
    mutationFn: api.updateInvitationGuest,
    onSuccess: () => {
      setSedangUbah(false);
      segarkan();
    },
    onError: (e) =>
      setGalat(e instanceof Error ? e.message : "Perubahan gagal disimpan."),
  });
  const hapus = useMutation({
    mutationFn: api.deleteInvitationGuest,
    onSuccess: segarkan,
    onError: (e) =>
      setGalat(e instanceof Error ? e.message : "Tamu gagal dihapus."),
  });
  const buatUlang = useMutation({
    mutationFn: api.regenerateGuestLink,
    onSuccess: segarkan,
    onError: (e) =>
      setGalat(e instanceof Error ? e.message : "Tautan gagal dibuat ulang."),
  });
  const tautkan = useMutation({
    mutationFn: api.linkInvitationGuest,
    onSuccess: segarkan,
    onError: (e) =>
      setGalat(e instanceof Error ? e.message : "Penautan gagal disimpan."),
  });

  return (
    <li className="rounded-lg border border-garis p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium break-words">{tamu.nama}</p>
          {tamu.alamat && (
            <p className="text-sm break-words text-redup">{tamu.alamat}</p>
          )}
        </div>
        <ChipRsvp status={tamu.rsvpStatus} />
      </div>
      {(tamu.rsvpJumlah !== null || tamu.rsvpPesan || tamu.rsvpPada) && (
        <p className="mt-1 text-sm text-redup">
          {tamu.rsvpJumlah !== null && <>Ikut {tamu.rsvpJumlah} orang. </>}
          {tamu.rsvpPesan && <>“{tamu.rsvpPesan}” </>}
          {tamu.rsvpPada && (
            <>· dijawab {formatTanggalWaktu(tamu.rsvpPada)}</>
          )}
        </p>
      )}

      {/* Keterhubungan dengan buku tamu setelah acara */}
      {tamu.catatan ? (
        <p className="mt-2 rounded-lg bg-paper px-3 py-2 text-sm">
          Tercatat di buku tamu: memberi{" "}
          <strong>{formatRupiah(tamu.catatan.nominal)}</strong>{" "}
          <button
            type="button"
            disabled={tautkan.isPending}
            onClick={() =>
              tautkan.mutate({ tamuId: tamu.id, catatanId: null })
            }
            className="font-semibold text-bahaya underline disabled:opacity-50"
          >
            Lepas tautan
          </button>
        </p>
      ) : tamu.saranCatatan ? (
        <div className="mt-2 rounded-lg border border-emas/60 bg-emas-lembut px-3 py-2 text-sm">
          <p>
            Pencocokan nama pintar menemukan catatan yang mirip di buku
            tamu acara ini: <strong>{tamu.saranCatatan.nama}</strong>
            {tamu.saranCatatan.alamat
              ? ` · ${tamu.saranCatatan.alamat}`
              : ""}{" "}
            · {formatRupiah(tamu.saranCatatan.nominal)} (kemiripan{" "}
            {tamu.saranCatatan.skor}%).
          </p>
          <button
            type="button"
            disabled={tautkan.isPending}
            onClick={() =>
              tautkan.mutate({
                tamuId: tamu.id,
                catatanId: tamu.saranCatatan?.catatanId ?? null,
              })
            }
            className="mt-1 rounded-lg bg-zamrud-gelap px-3 py-1.5 font-semibold text-di-atas-aksen disabled:opacity-50"
          >
            Tautkan ke catatan ini
          </button>
        </div>
      ) : catatanBebas.length > 0 ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <label className="sr-only" htmlFor={`taut-${tamu.id}`}>
            Tautkan ke catatan buku tamu
          </label>
          <select
            id={`taut-${tamu.id}`}
            value={pilihanCatatan}
            onChange={(e) => setPilihanCatatan(e.target.value)}
            className="min-w-0 flex-1 rounded-md border border-garis bg-paper px-2 py-2"
          >
            <option value="">Tautkan ke catatan buku tamu…</option>
            {catatanBebas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nama}
                {c.alamat ? ` · ${c.alamat}` : ""} · {formatRupiah(c.nominal)}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!pilihanCatatan || tautkan.isPending}
            onClick={() =>
              tautkan.mutate({
                tamuId: tamu.id,
                catatanId: Number(pilihanCatatan),
              })
            }
            className="rounded-lg border border-garis px-3 py-2 font-semibold disabled:opacity-50"
          >
            Tautkan
          </button>
        </div>
      ) : null}

      {/* Tautan personal + WhatsApp */}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          readOnly
          aria-label={`Tautan undangan personal ${tamu.nama}`}
          value={tautanUndangan(tamu.token)}
          onFocus={(e) => e.target.select()}
          className="w-full rounded-md border border-garis bg-paper px-2 py-1.5 font-mono text-xs sm:w-auto sm:min-w-0 sm:flex-1"
        />
        <TombolSalinKode kode={tautanUndangan(tamu.token)} label="Salin Tautan" />
        <a
          href={tautanWhatsApp(pesanUndangan(tamu.nama, tamu.token))}
          target="_blank"
          rel="noreferrer"
          className="rounded-lg border-2 border-zamrud-gelap px-3 py-1.5 text-sm font-semibold text-zamrud-gelap"
        >
          Kirim via WhatsApp
        </a>
      </div>

      {sedangUbah ? (
        <div className="mt-3 border-t border-garis pt-3">
          <label className="block text-sm">
            Nama tamu
            <input
              {...FIELDS.updateInvitationGuest.nama}
              aria-label="Nama tamu undangan"
              value={nama}
              onChange={(e) => setNama(e.target.value)}
              className="mt-1 w-full rounded-md border border-garis bg-paper px-3 py-2"
            />
          </label>
          <label className="mt-2 block text-sm">
            Alamat
            <input
              {...FIELDS.updateInvitationGuest.alamat}
              aria-label="Alamat tamu undangan"
              value={alamat}
              onChange={(e) => setAlamat(e.target.value)}
              className="mt-1 w-full rounded-md border border-garis bg-paper px-3 py-2"
            />
          </label>
          <label className="mt-2 block text-sm">
            Jawaban RSVP (dapat diubah pemilik acara)
            <select
              aria-label="Jawaban RSVP tamu"
              value={rsvp}
              onChange={(e) => setRsvp(e.target.value as StatusRsvp)}
              className="mt-1 w-full rounded-md border border-garis bg-paper px-3 py-2"
            >
              <option value="belum">Belum menjawab</option>
              <option value="hadir">Hadir</option>
              <option value="tidak_hadir">Tidak hadir</option>
              <option value="belum_pasti">Belum pasti</option>
            </select>
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={ubah.isPending || !nama.trim()}
              onClick={() =>
                ubah.mutate({
                  tamuId: tamu.id,
                  nama: nama.trim(),
                  alamat: alamat.trim(),
                  rsvpStatus: rsvp,
                })
              }
              className="rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-di-atas-aksen disabled:opacity-50"
            >
              Simpan
            </button>
            <button
              type="button"
              onClick={() => setSedangUbah(false)}
              className="rounded-lg border border-garis px-4 py-2"
            >
              Batal
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap gap-2 text-sm">
          <button
            type="button"
            onClick={() => {
              setNama(tamu.nama);
              setAlamat(tamu.alamat);
              setRsvp(tamu.rsvpStatus);
              setSedangUbah(true);
            }}
            className="rounded-lg border border-garis px-3 py-1.5"
          >
            Ubah
          </button>
          <button
            type="button"
            disabled={buatUlang.isPending}
            onClick={() => buatUlang.mutate({ tamuId: tamu.id })}
            className="rounded-lg border border-garis px-3 py-1.5 disabled:opacity-50"
          >
            Buat ulang tautan personal
          </button>
          {yakinHapus ? (
            <button
              type="button"
              disabled={hapus.isPending}
              onClick={() => hapus.mutate({ tamuId: tamu.id })}
              className="rounded-lg border border-bahaya px-3 py-1.5 font-semibold text-bahaya disabled:opacity-50"
            >
              Yakin hapus tamu ini?
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setYakinHapus(true)}
              className="rounded-lg px-3 py-1.5 text-bahaya"
            >
              Hapus
            </button>
          )}
        </div>
      )}
      {galat && <PesanGagal pesan={galat} />}
    </li>
  );
}

function PilihDariTamuLama({
  acaraId,
  onSelesai,
}: {
  acaraId: number;
  onSelesai: (pesan: string) => void;
}) {
  const queryClient = useQueryClient();
  const [terpilih, setTerpilih] = useState<Set<number>>(new Set());
  const [galat, setGalat] = useState("");
  const orangQ = useQuery({
    queryKey: ["orangUntukUndangan", acaraId],
    queryFn: () => api.listPeopleForInvitation({ acaraId }),
  });

  const tambahMassal = useMutation({
    mutationFn: api.addInvitationGuestsBulk,
    onSuccess: (d) => {
      setTerpilih(new Set());
      void queryClient.invalidateQueries({
        queryKey: ["undanganDigital", acaraId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["orangUntukUndangan", acaraId],
      });
      const bagian = [`${d.ditambahkan} tamu ditambahkan`];
      if (d.dilewatiSudahAda > 0) {
        bagian.push(`${d.dilewatiSudahAda} dilewati (sudah diundang)`);
      }
      if (d.dilewatiKuota > 0) {
        bagian.push(
          `${d.dilewatiKuota} dilewati (batas tamu opsi gratis tercapai — aktifkan paket berbayar untuk menambah tanpa batas)`,
        );
      }
      onSelesai(bagian.join("; ") + ".");
    },
    onError: (e) =>
      setGalat(e instanceof Error ? e.message : "Penambahan gagal."),
  });

  if (orangQ.isPending) return <p role="status">Memuat data tamu lama…</p>;
  if (orangQ.error || !orangQ.data) {
    return <PesanGagal pesan="Data tamu lama belum dapat dimuat." />;
  }
  const orang = orangQ.data.orang;
  if (orang.length === 0) {
    return (
      <p className="rounded-lg border border-garis bg-lembar p-3 text-sm text-redup">
        Belum ada data tamu lama pada keluargamu. Tamu dari acara-acara
        sebelumnya akan tampil di sini lengkap dengan riwayat pemberiannya.
      </p>
    );
  }
  return (
    <div>
      <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto">
        {orang.map((o) => (
          <li key={o.orangId}>
            <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-garis px-3 py-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                disabled={o.sudahDiundang}
                checked={o.sudahDiundang || terpilih.has(o.orangId)}
                onChange={(e) => {
                  setTerpilih((prev) => {
                    const baru = new Set(prev);
                    if (e.target.checked) baru.add(o.orangId);
                    else baru.delete(o.orangId);
                    return baru;
                  });
                }}
              />
              <span className="min-w-0">
                <strong>{o.nama}</strong>
                {o.alamat ? ` · ${o.alamat}` : ""}
                <span className="block text-xs text-redup">
                  {o.sudahDiundang
                    ? "Sudah ada di daftar tamu undangan acara ini"
                    : o.jumlahAcara > 0
                      ? `Riwayat: total memberi ${formatRupiah(o.totalNominal)} pada ${o.jumlahAcara} acara`
                      : "Belum ada riwayat pemberian tercatat"}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      {galat && <PesanGagal pesan={galat} />}
      <button
        type="button"
        disabled={terpilih.size === 0 || tambahMassal.isPending}
        onClick={() =>
          tambahMassal.mutate({ acaraId, orangIds: [...terpilih] })
        }
        className="mt-3 rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-di-atas-aksen disabled:opacity-50"
      >
        Tambahkan {terpilih.size > 0 ? `${terpilih.size} ` : ""}tamu terpilih
      </button>
    </div>
  );
}

export function SeksiUndanganDigital({ acaraId }: { acaraId: number }) {
  const queryClient = useQueryClient();
  const detail = useQuery({
    queryKey: ["undanganDigital", acaraId],
    queryFn: () => api.getDigitalInvitation({ acaraId }),
  });
  const templatesQ = useQuery({
    queryKey: ["templateUndangan"],
    queryFn: () => api.listInvitationTemplates({}),
  });
  const detailAcaraQ = useQuery({
    queryKey: ["eventDetail", acaraId],
    queryFn: () => api.getEventDetail({ id: acaraId }),
  });

  const [templateId, setTemplateId] = useState("");
  const [pengundang, setPengundang] = useState("");
  const [waktu, setWaktu] = useState("");
  const [tautanPeta, setTautanPeta] = useState("");
  const [pesan, setPesan] = useState("");
  const [fotoBaru, setFotoBaru] = useState<{
    dataBase64: string;
    mimeType: string;
  } | null>(null);
  const [hapusFoto, setHapusFoto] = useState(false);
  const [galat, setGalat] = useState("");
  const [info, setInfo] = useState("");
  const [namaTamuBaru, setNamaTamuBaru] = useState("");
  const [alamatTamuBaru, setAlamatTamuBaru] = useState("");
  const [tampilPilihLama, setTampilPilihLama] = useState(false);
  const [tampilTempel, setTampilTempel] = useState(false);
  const [teksTempel, setTeksTempel] = useState("");
  const [tempelBerjalan, setTempelBerjalan] = useState(false);
  const [ringkasanTempel, setRingkasanTempel] = useState("");
  const [galatTempel, setGalatTempel] = useState("");
  const [dilewatiTempel, setDilewatiTempel] = useState<string[]>([]);
  const [tersinkron, setTersinkron] = useState<number | null>(null);

  const undanganAda = detail.data?.undangan ?? null;

  useEffect(() => {
    if (undanganAda && tersinkron !== undanganAda.id) {
      setTemplateId(undanganAda.templateId);
      setPengundang(undanganAda.pengundang);
      setWaktu(undanganAda.waktu ?? "");
      setTautanPeta(undanganAda.tautanPeta ?? "");
      setPesan(undanganAda.pesan ?? "");
      setFotoBaru(null);
      setHapusFoto(false);
      setTersinkron(undanganAda.id);
    }
  }, [undanganAda, tersinkron]);

  // Undangan baru belum punya template: pilih template gratis pertama
  // begitu daftar termuat, supaya pengguna tidak wajib memilih dulu.
  useEffect(() => {
    if (!undanganAda && templateId === "" && templatesQ.data) {
      const gratis = templatesQ.data.template.find(
        (t) => t.tingkat === "gratis",
      );
      if (gratis) setTemplateId(gratis.id);
    }
  }, [undanganAda, templateId, templatesQ.data]);

  function segarkan() {
    void queryClient.invalidateQueries({
      queryKey: ["undanganDigital", acaraId],
    });
  }

  const simpan = useMutation({
    mutationFn: api.saveDigitalInvitation,
    onSuccess: () => {
      setInfo("Undangan digital tersimpan.");
      setGalat("");
      setFotoBaru(null);
      setHapusFoto(false);
      segarkan();
    },
    onError: (e) =>
      setGalat(e instanceof Error ? e.message : "Undangan gagal disimpan."),
  });
  const ubahAktif = useMutation({
    mutationFn: api.setDigitalInvitationActive,
    onSuccess: segarkan,
    onError: (e) =>
      setGalat(e instanceof Error ? e.message : "Status gagal diubah."),
  });
  const buatUlangUmum = useMutation({
    mutationFn: api.regenerateDigitalInvitationLink,
    onSuccess: () => {
      setInfo("Tautan undangan umum dibuat ulang — tautan lama tidak berlaku lagi.");
      segarkan();
    },
    onError: (e) =>
      setGalat(e instanceof Error ? e.message : "Kode gagal dibuat ulang."),
  });
  const tambahTamu = useMutation({
    mutationFn: api.addInvitationGuest,
    onSuccess: () => {
      setNamaTamuBaru("");
      setAlamatTamuBaru("");
      setGalat("");
      segarkan();
    },
    onError: (e) =>
      setGalat(e instanceof Error ? e.message : "Tamu gagal ditambahkan."),
  });

  // Tempel daftar tamu: pakai aksi tambah-satu yang sama dengan "+ Tamu",
  // dipanggil berurutan supaya tiap tamu tetap melewati cek kuota dan
  // token personalnya dibuat seperti biasa. addInvitationGuestsBulk
  // tidak bisa dipakai di sini: ia hanya menerima orangIds yang sudah
  // ada, bukan nama/alamat baru.
  async function tambahDariDaftar() {
    const { tamu, dilewati } = uraiDaftarTamu(teksTempel);
    setGalatTempel("");
    setRingkasanTempel("");
    setDilewatiTempel([]);
    if (tamu.length === 0) {
      setDilewatiTempel(dilewati);
      setGalatTempel(
        dilewati.length > 0
          ? "Tidak ada baris yang bisa ditambahkan — periksa format daftarnya."
          : "Tempel dulu daftar tamunya.",
      );
      return;
    }
    setTempelBerjalan(true);
    let ditambahkan = 0;
    let dilewatiKuota = 0;
    const gagal: string[] = [];
    for (const t of tamu) {
      try {
        await api.addInvitationGuest({
          acaraId,
          nama: t.nama,
          alamat: t.alamat,
        });
        ditambahkan += 1;
      } catch (e) {
        const pesan = e instanceof Error ? e.message : "Gagal.";
        if (pesan.includes("dibatasi")) {
          // Kuota opsi gratis habis: sisanya pasti gagal juga.
          dilewatiKuota = tamu.length - ditambahkan - gagal.length;
          break;
        }
        gagal.push(`${t.nama}${t.alamat ? ` — ${t.alamat}` : ""}`);
      }
    }
    setTempelBerjalan(false);
    setTeksTempel("");
    segarkan();
    const lewati = [...dilewati, ...gagal];
    const bagian = [`${ditambahkan} tamu ditambahkan`];
    if (dilewatiKuota > 0) {
      bagian.push(
        `${dilewatiKuota} dilewati (batas tamu opsi gratis tercapai — aktifkan paket berbayar untuk menambah tanpa batas)`,
      );
    }
    if (lewati.length > 0) bagian.push(`${lewati.length} baris dilewati`);
    setRingkasanTempel(bagian.join("; ") + ".");
    setDilewatiTempel(lewati);
  }

  async function pilihFoto(file: File | null) {
    if (!file) return;
    try {
      const hasil = await fileKeJpegBase64(file);
      setFotoBaru(hasil);
      setHapusFoto(false);
      setGalat("");
    } catch {
      setGalat("Foto sampul gagal dibaca. Coba foto lain.");
    }
  }

  function kirimSimpan() {
    setInfo("");
    const kesalahan =
      templateId.length === 0
        ? "Pilih template undangan terlebih dahulu."
        : pengundang.trim().length === 0
          ? "Isi nama pengundang / yang berhajat terlebih dahulu."
          : "";
    setGalat(kesalahan);
    if (kesalahan) return;
    simpan.mutate({
      acaraId,
      templateId,
      pengundang: pengundang.trim(),
      waktu: waktu.trim() ? waktu.trim() : null,
      tautanPeta: tautanPeta.trim() ? tautanPeta.trim() : null,
      pesan: pesan.trim() ? pesan.trim() : null,
      foto: fotoBaru,
      hapusFoto,
    });
  }

  if (detail.isPending || templatesQ.isPending) {
    return (
      <p role="status" className="mt-4 text-sm">
        Memuat undangan digital…
      </p>
    );
  }
  if (detail.error || !detail.data || templatesQ.error || !templatesQ.data) {
    return (
      <section
        aria-label="Undangan digital"
        className="mt-4 rounded-xl border border-garis bg-lembar p-4"
      >
        <PesanGagal pesan="Undangan digital belum dapat dimuat. Coba lagi." />
      </section>
    );
  }
  const d = detail.data;
  const templates = templatesQ.data.template;
  const templateTerpilih =
    templates.find((t) => t.id === templateId) ?? templates[0];
  const acaraNama = detailAcaraQ.data?.acara.nama ?? "acara kami";
  const tertautIds = new Set(
    d.tamu
      .map((t) => t.catatan?.catatanId)
      .filter((x): x is number => typeof x === "number"),
  );
  const catatanBebas: CatatanBebas[] = (detailAcaraQ.data?.catatan ?? [])
    .filter((c) => !tertautIds.has(c.id))
    .map((c) => ({
      id: c.id,
      nama: c.nama,
      alamat: c.alamat,
      nominal: c.nominal,
    }));
  const r = d.ringkasanRsvp;

  return (
    <section
      aria-label="Undangan digital"
      className="mt-4 rounded-xl border border-garis bg-lembar p-4"
    >
      <h3 className="font-serif text-lg font-bold">Undangan Digital</h3>
      <p className="mt-1 text-sm text-redup leading-relaxed">
        Buat undangan dari template pilihan, bagikan tautannya lewat
        WhatsApp, dan terima konfirmasi kehadiran (RSVP) dari tamu — tamu
        membuka undangan dan menjawab <strong>tanpa login</strong> dan
        tanpa akun CATETAMU. Setelah acara, tamu undangan dapat ditautkan
        ke catatan buku tamu hasil scan / entri manual pada acara ini.
      </p>
      {!d.premiumAktif && (
        <p className="mt-2 rounded-lg bg-paper p-3 text-sm leading-relaxed">
          Kamu memakai <strong>opsi gratis</strong>: template gratis dan
          sampai {d.batasTamuGratis.toLocaleString("id-ID")} tamu per
          acara. Template premium, foto sampul, dan tamu tanpa batas
          terbuka bila ada paket berbayar aktif untuk acara ini (menu
          Pengaturan → Paket Berbayar).
        </p>
      )}

      {/* Pilihan template */}
      <fieldset className="mt-4">
        <legend className="text-sm font-semibold">Template undangan</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {templates.map((t) => {
            const terkunci =
              t.tingkat === "premium" &&
              !d.premiumAktif &&
              undanganAda?.templateId !== t.id;
            const g = GAYA_TAMPILAN[t.gaya];
            return (
              <label
                key={t.id}
                className={`flex cursor-pointer gap-3 rounded-lg border p-3 ${
                  templateId === t.id
                    ? "border-zamrud-gelap"
                    : "border-garis"
                } ${terkunci ? "opacity-60" : ""}`}
              >
                <input
                  type="radio"
                  name="template-undangan"
                  className="mt-1"
                  checked={templateId === t.id}
                  disabled={terkunci}
                  onChange={() => setTemplateId(t.id)}
                />
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2">
                    <span
                      aria-hidden
                      className="inline-block h-4 w-4 rounded-full border"
                      style={{ background: g.aksen, borderColor: g.bingkai }}
                    />
                    <strong>{t.nama}</strong>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        t.tingkat === "premium"
                          ? "border border-emas text-emas"
                          : "border border-garis text-redup"
                      }`}
                    >
                      {t.tingkat === "premium" ? "Premium" : "Gratis"}
                    </span>
                  </span>
                  <span className="mt-0.5 block text-sm text-redup">
                    {t.deskripsi}
                  </span>
                  {terkunci && (
                    <span className="mt-0.5 block text-xs text-bahaya">
                      Perlu paket berbayar aktif untuk acara ini.
                    </span>
                  )}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {/* Isi undangan */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          Nama pengundang / yang berhajat
          <input
            {...FIELDS.saveDigitalInvitation.pengundang}
            aria-label="Nama pengundang atau yang berhajat"
            value={pengundang}
            onChange={(e) => setPengundang(e.target.value)}
            placeholder="mis. Keluarga Besar Bapak H. Ahmad"
            className="mt-1 w-full rounded-md border border-garis bg-paper px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          Waktu acara (teks bebas, boleh kosong)
          <input
            {...FIELDS.saveDigitalInvitation.waktu}
            aria-label="Waktu acara"
            value={waktu}
            onChange={(e) => setWaktu(e.target.value)}
            placeholder="mis. Pukul 09.00 – 12.00 WIB"
            className="mt-1 w-full rounded-md border border-garis bg-paper px-3 py-2"
          />
        </label>
      </div>
      <label className="mt-3 block text-sm">
        Tautan peta lokasi (boleh kosong)
        <input
          {...FIELDS.saveDigitalInvitation.tautanPeta}
          aria-label="Tautan peta lokasi acara"
          value={tautanPeta}
          onChange={(e) => setTautanPeta(e.target.value)}
          placeholder="mis. tautan Google Maps lokasi acara"
          className="mt-1 w-full rounded-md border border-garis bg-paper px-3 py-2"
        />
      </label>
      <label className="mt-3 block text-sm">
        Pesan / sambutan (boleh kosong)
        <textarea
          {...FIELDS.saveDigitalInvitation.pesan}
          aria-label="Pesan atau sambutan undangan"
          value={pesan}
          onChange={(e) => setPesan(e.target.value)}
          rows={3}
          className="mt-1 w-full rounded-md border border-garis bg-paper px-3 py-2"
        />
      </label>

      {/* Foto sampul (premium) */}
      <div className="mt-3 text-sm">
        <span className="font-medium">Foto sampul undangan</span>
        {d.premiumAktif ? (
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <label className="cursor-pointer rounded-lg border border-garis px-3 py-2 font-semibold">
              {undanganAda?.fotoUrl || fotoBaru
                ? "Ganti foto"
                : "Pilih foto"}
              <input
                type="file"
                accept="image/*"
                aria-label="Pilih foto sampul undangan"
                className="sr-only"
                onChange={(e) => void pilihFoto(e.target.files?.[0] ?? null)}
              />
            </label>
            {(undanganAda?.fotoUrl || fotoBaru) && !hapusFoto && (
              <button
                type="button"
                onClick={() => {
                  setFotoBaru(null);
                  setHapusFoto(true);
                }}
                className="rounded-lg border border-bahaya px-3 py-2 font-semibold text-bahaya"
              >
                Hapus foto
              </button>
            )}
            {fotoBaru && (
              <span className="text-redup">
                Foto baru dipilih — tekan Simpan Undangan untuk memasangnya.
              </span>
            )}
          </div>
        ) : (
          <p className="mt-1 text-redup">
            Foto sampul adalah fitur premium — tersedia bila ada paket
            berbayar aktif untuk acara ini.
          </p>
        )}
      </div>

      {galat && <PesanGagal pesan={galat} />}
      {info && (
        <p role="status" className="mt-2 text-sm font-medium text-zamrud">
          {info}
        </p>
      )}
      <button
        type="button"
        disabled={simpan.isPending}
        onClick={kirimSimpan}
        className="mt-3 rounded-lg bg-zamrud-gelap px-4 py-2.5 font-semibold text-di-atas-aksen disabled:opacity-50"
      >
        {undanganAda ? "Simpan Undangan" : "Buat Undangan"}
      </button>

      {undanganAda && (
        <>
          {/* Tautan umum */}
          <div className="mt-5 border-t border-garis pt-4">
            <h4 className="font-serif font-semibold">Tautan Undangan Umum</h4>
            <p className="mt-1 text-sm text-redup leading-relaxed">
              Tautan ini membuka undangan untuk siapa pun yang menerimanya
              (tamu mengisi namanya sendiri saat RSVP). Untuk tamu yang
              sudah terdaftar namanya, pakai tautan personal pada daftar
              tamu di bawah agar undangan menyapa namanya. Tautan hanya
              membuka isi undangan — tidak pernah menampilkan nominal atau
              data buku tamu.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <input
                readOnly
                aria-label="Tautan undangan umum acara ini"
                value={tautanUndangan(undanganAda.token)}
                onFocus={(e) => e.target.select()}
                className="w-full rounded-md border border-garis bg-paper px-3 py-2 font-mono text-sm sm:w-auto sm:min-w-0 sm:flex-1"
              />
              <TombolSalinKode
                kode={tautanUndangan(undanganAda.token)}
                label="Salin Tautan"
              />
              <a
                href={tautanWhatsApp(
                  pesanUndangan(null, undanganAda.token),
                )}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border-2 border-zamrud-gelap px-3 py-2 text-sm font-semibold text-zamrud-gelap"
              >
                Bagikan via WhatsApp
              </a>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <span
                  aria-hidden
                  className={`inline-block h-2.5 w-2.5 rounded-full ${
                    undanganAda.aktif ? "bg-zamrud-gelap" : "bg-bahaya"
                  }`}
                />
                {undanganAda.aktif ? "Tautan aktif" : "Tautan nonaktif"}
              </span>
              <button
                type="button"
                disabled={ubahAktif.isPending}
                onClick={() =>
                  ubahAktif.mutate({
                    acaraId,
                    aktif: !undanganAda.aktif,
                  })
                }
                className="rounded-lg border border-garis px-3 py-1.5 disabled:opacity-50"
              >
                {undanganAda.aktif ? "Nonaktifkan" : "Aktifkan lagi"}
              </button>
              <button
                type="button"
                disabled={buatUlangUmum.isPending}
                onClick={() => buatUlangUmum.mutate({ acaraId })}
                className="rounded-lg border border-garis px-3 py-1.5 disabled:opacity-50"
              >
                Buat ulang tautan (tautan lama mati)
              </button>
            </div>
          </div>

          {/* Pratinjau */}
          <div className="mt-5">
            <h4 className="mb-2 font-serif font-semibold">
              Pratinjau tampilan untuk tamu
            </h4>
            <KartuUndangan
              data={{
                acaraNama,
                acaraJenis: detailAcaraQ.data?.acara.jenis ?? "lainnya",
                tanggal:
                  detailAcaraQ.data?.acara.tanggal ?? undanganAda.dibuatPada.slice(0, 10),
                waktu: waktu || null,
                lokasi: detailAcaraQ.data?.acara.lokasi ?? null,
                tautanPeta: tautanPeta || null,
                pengundang: pengundang || "—",
                pesan: pesan || null,
                fotoUrl: hapusFoto
                  ? null
                  : fotoBaru
                    ? `data:${fotoBaru.mimeType};base64,${fotoBaru.dataBase64}`
                    : undanganAda.fotoUrl,
                gaya: templateTerpilih?.gaya ?? "klasik_hijau",
                tamuNama: "Nama Tamu",
              }}
            />
            <p className="mt-1 text-xs text-redup">
              Template: {templateTerpilih?.nama ?? undanganAda.templateId}.
              Nama acara, tanggal, dan lokasi mengikuti data acara.
            </p>
          </div>

          {/* Ringkasan RSVP */}
          <div className="mt-5 border-t border-garis pt-4">
            <h4 className="font-serif font-semibold">Ringkasan RSVP</h4>
            <div className="mt-2 flex flex-wrap gap-2 text-sm">
              <span className="rounded-lg border border-garis px-3 py-1.5">
                Total tamu: <strong>{r.total}</strong>
              </span>
              <span className="rounded-lg border border-garis px-3 py-1.5">
                Hadir: <strong>{r.hadir}</strong> ({r.totalOrang} orang)
              </span>
              <span className="rounded-lg border border-garis px-3 py-1.5">
                Belum pasti: <strong>{r.belumPasti}</strong>
              </span>
              <span className="rounded-lg border border-garis px-3 py-1.5">
                Tidak hadir: <strong>{r.tidakHadir}</strong>
              </span>
              <span className="rounded-lg border border-garis px-3 py-1.5">
                Belum menjawab: <strong>{r.belum}</strong>
              </span>
            </div>
          </div>

          {/* Daftar tamu undangan */}
          <div className="mt-5 border-t border-garis pt-4">
            <h4 className="font-serif font-semibold">
              Daftar Tamu Undangan ({d.tamu.length}
              {!d.premiumAktif &&
                ` dari maks. ${d.batasTamuGratis.toLocaleString("id-ID")} pada opsi gratis`}
              )
            </h4>
            <form
              className="mt-3 flex flex-col gap-2 sm:flex-row"
              onSubmit={(e) => {
                e.preventDefault();
                const kesalahan =
                  namaTamuBaru.trim().length === 0
                    ? "Isi nama tamu terlebih dahulu."
                    : "";
                setGalat(kesalahan);
                if (kesalahan) return;
                tambahTamu.mutate({
                  acaraId,
                  nama: namaTamuBaru.trim(),
                  alamat: alamatTamuBaru.trim(),
                });
              }}
            >
              <input
                {...FIELDS.addInvitationGuest.nama}
                aria-label="Nama tamu undangan baru"
                value={namaTamuBaru}
                onChange={(e) => setNamaTamuBaru(e.target.value)}
                placeholder="Nama tamu"
                className="min-w-0 flex-1 rounded-md border border-garis bg-paper px-3 py-2"
              />
              <input
                {...FIELDS.addInvitationGuest.alamat}
                aria-label="Alamat tamu undangan baru"
                value={alamatTamuBaru}
                onChange={(e) => setAlamatTamuBaru(e.target.value)}
                placeholder="Alamat"
                className="min-w-0 flex-1 rounded-md border border-garis bg-paper px-3 py-2"
              />
              <button
                type="submit"
                disabled={tambahTamu.isPending}
                className="rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-di-atas-aksen disabled:opacity-50"
              >
                + Tamu
              </button>
            </form>
            <button
              type="button"
              onClick={() => setTampilPilihLama((v) => !v)}
              className="mt-3 rounded-lg border border-garis px-3 py-2 text-sm font-semibold"
            >
              {tampilPilihLama
                ? "Tutup pilihan tamu lama"
                : "Ambil dari data tamu lama (beserta riwayatnya)"}
            </button>
            {tampilPilihLama && (
              <div className="mt-3">
                <PilihDariTamuLama
                  acaraId={acaraId}
                  onSelesai={(pesanInfo) => setInfo(pesanInfo)}
                />
              </div>
            )}
            <button
              type="button"
              onClick={() => setTampilTempel((v) => !v)}
              className="mt-3 rounded-lg border border-garis px-3 py-2 text-sm font-semibold"
            >
              {tampilTempel ? "Tutup tempel daftar tamu" : "Tempel daftar tamu"}
            </button>
            {tampilTempel && (
              <div className="mt-3">
                <label
                  htmlFor="tempel-daftar-tamu"
                  className="text-sm text-redup leading-relaxed"
                >
                  Satu tamu per baris:{" "}
                  <span className="font-mono">Nama — Alamat</span>,{" "}
                  <span className="font-mono">Nama, Alamat</span>, atau nama
                  saja. Tempelan dari Excel (kolom Nama dan Alamat) juga
                  bisa.
                </label>
                <textarea
                  id="tempel-daftar-tamu"
                  aria-label="Tempel daftar tamu, satu tamu per baris"
                  value={teksTempel}
                  onChange={(e) => setTeksTempel(e.target.value)}
                  placeholder={
                    "Budi Santoso — Jl. Merdeka 12\nSiti Aminah, Ds. Balongbesuk\nAhmad Hidayat"
                  }
                  rows={5}
                  className="mt-2 w-full rounded-md border border-garis bg-paper px-3 py-2 text-sm"
                />
                {galatTempel && <PesanGagal pesan={galatTempel} />}
                {ringkasanTempel && (
                  <p
                    role="status"
                    className="mt-2 text-sm font-medium text-zamrud"
                  >
                    {ringkasanTempel}
                  </p>
                )}
                {dilewatiTempel.length > 0 && (
                  <div className="mt-2 rounded-lg border border-garis px-3 py-2 text-sm">
                    <p className="font-semibold">
                      Baris yang dilewati ({dilewatiTempel.length}):
                    </p>
                    <ul className="mt-1 list-disc pl-5 text-redup">
                      {dilewatiTempel.map((b, i) => (
                        <li key={i} className="break-words">
                          {b}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <button
                  type="button"
                  disabled={tempelBerjalan || teksTempel.trim().length === 0}
                  onClick={() => void tambahDariDaftar()}
                  className="mt-3 rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-di-atas-aksen disabled:opacity-50"
                >
                  {tempelBerjalan ? "Menambahkan…" : "Tambah dari daftar"}
                </button>
              </div>
            )}
            {d.tamu.length === 0 ? (
              <p className="mt-3 rounded-lg border border-garis bg-lembar p-3 text-sm text-redup">
                Belum ada tamu undangan. Tambahkan dengan mengetik nama dan
                alamat, tempel daftar tamu, atau ambil dari data tamu lama
                keluargamu.
              </p>
            ) : (
              <ul className="mt-3 flex flex-col gap-2">
                {d.tamu.map((t) => (
                  <BarisTamuUndangan
                    key={t.id}
                    tamu={t}
                    acaraId={acaraId}
                    catatanBebas={catatanBebas}
                  />
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}

// ---------- Pengelolaan template oleh pemilik aplikasi ----------

function slugDariNama(nama: string): string {
  return (
    nama
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "template"
  );
}

export function TemplateUndanganPemilik() {
  const queryClient = useQueryClient();
  const templatesQ = useQuery({
    queryKey: ["templateUndangan"],
    queryFn: () => api.listInvitationTemplates({}),
  });
  const [daftar, setDaftar] = useState<TemplateUndangan[]>([]);
  const [batasTeks, setBatasTeks] = useState("");
  const [galat, setGalat] = useState("");
  const [info, setInfo] = useState("");

  useEffect(() => {
    if (templatesQ.data) {
      setDaftar(templatesQ.data.template);
      setBatasTeks(String(templatesQ.data.batasTamuGratis));
    }
  }, [templatesQ.data]);

  const simpan = useMutation({
    mutationFn: api.updateInvitationSettings,
    onSuccess: () => {
      setInfo("Template undangan & batas tamu gratis tersimpan dan langsung berlaku untuk semua keluarga.");
      setGalat("");
      void queryClient.invalidateQueries({ queryKey: ["templateUndangan"] });
    },
    onError: (e) =>
      setGalat(e instanceof Error ? e.message : "Pengaturan gagal disimpan."),
  });

  function ubah(idx: number, patch: Partial<TemplateUndangan>) {
    setDaftar((prev) =>
      prev.map((t, i) => (i === idx ? { ...t, ...patch } : t)),
    );
  }

  function tambah() {
    const dasar = `Template ${daftar.length + 1}`;
    let id = slugDariNama(dasar);
    let n = 2;
    while (daftar.some((t) => t.id === id)) {
      id = `${slugDariNama(dasar)}-${n}`;
      n += 1;
    }
    setDaftar((prev) => [
      ...prev,
      {
        id,
        nama: dasar,
        gaya: "klasik_hijau",
        tingkat: "gratis",
        deskripsi: "",
      },
    ]);
  }

  function kirim() {
    setGalat("");
    setInfo("");
    const batas = Number.parseInt(batasTeks, 10);
    if (!Number.isFinite(batas) || batas < 0) {
      setGalat("Batas tamu undangan gratis harus berupa angka 0 atau lebih.");
      return;
    }
    if (daftar.length === 0) {
      setGalat("Minimal harus ada satu template undangan.");
      return;
    }
    if (daftar.some((t) => !t.nama.trim())) {
      setGalat("Setiap template harus memiliki nama.");
      return;
    }
    simpan.mutate({ template: daftar, batasTamuGratis: batas });
  }

  return (
    <div className="mt-6 border-t border-garis pt-4">
      <h4 className="font-serif text-lg font-bold">
        Template Undangan Digital (Versi 2.0)
      </h4>
      <p className="mt-1 text-sm text-redup leading-relaxed">
        Template di sini disediakan pemilik server dan berlaku global untuk
        semua keluarga. Pengguna memilih template, lalu mengisi isi
        undangannya sendiri. Template premium hanya dapat dipakai keluarga
        dengan paket berbayar aktif; pada opsi gratis jumlah tamu undangan
        per acara dibatasi angka di bawah ini.
      </p>
      {templatesQ.isPending ? (
        <p role="status" className="mt-2 text-sm">
          Memuat template…
        </p>
      ) : templatesQ.error ? (
        <PesanGagal pesan="Template undangan belum dapat dimuat." />
      ) : (
        <>
          <div className="mt-3 flex flex-col gap-3">
            {daftar.map((t, idx) => {
              const g = GAYA_TAMPILAN[t.gaya];
              return (
                <div
                  key={t.id}
                  className="rounded-lg border border-garis p-3"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      aria-hidden
                      className="inline-block h-4 w-4 shrink-0 rounded-full border"
                      style={{ background: g.aksen, borderColor: g.bingkai }}
                    />
                    <input
                      {...FIELDS.updateInvitationSettings.template.nama}
                      aria-label={`Nama template ${idx + 1}`}
                      value={t.nama}
                      onChange={(e) => ubah(idx, { nama: e.target.value })}
                      className="min-w-0 flex-1 rounded-md border border-garis bg-paper px-2 py-1.5 font-medium"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDaftar((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="rounded-lg border border-bahaya px-3 py-1.5 text-sm font-semibold text-bahaya"
                    >
                      Hapus
                    </button>
                  </div>
                  <div className="mt-2 grid gap-2 sm:grid-cols-3">
                    <label className="block text-sm">
                      Gaya tampilan
                      <select
                        aria-label={`Gaya tampilan template ${t.nama}`}
                        value={t.gaya}
                        onChange={(e) =>
                          ubah(idx, { gaya: e.target.value as Gaya })
                        }
                        className="mt-1 w-full rounded-md border border-garis bg-paper px-2 py-1.5"
                      >
                        {GAYA_LIST.map((gaya) => (
                          <option key={gaya} value={gaya}>
                            {LABEL_GAYA[gaya]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-sm">
                      Tingkat
                      <select
                        aria-label={`Tingkat template ${t.nama}`}
                        value={t.tingkat}
                        onChange={(e) =>
                          ubah(idx, {
                            tingkat: e.target.value as TemplateUndangan["tingkat"],
                          })
                        }
                        className="mt-1 w-full rounded-md border border-garis bg-paper px-2 py-1.5"
                      >
                        <option value="gratis">Gratis</option>
                        <option value="premium">Premium</option>
                      </select>
                    </label>
                    <label className="block text-sm">
                      Id template
                      <input
                        {...FIELDS.updateInvitationSettings.template.id}
                        aria-label={`Id template ${t.nama}`}
                        value={t.id}
                        onChange={(e) => ubah(idx, { id: e.target.value })}
                        className="mt-1 w-full rounded-md border border-garis bg-paper px-2 py-1.5 font-mono text-sm"
                      />
                    </label>
                  </div>
                  <label className="mt-2 block text-sm">
                    Deskripsi
                    <input
                      {...FIELDS.updateInvitationSettings.template.deskripsi}
                      aria-label={`Deskripsi template ${t.nama}`}
                      value={t.deskripsi}
                      onChange={(e) =>
                        ubah(idx, { deskripsi: e.target.value })
                      }
                      className="mt-1 w-full rounded-md border border-garis bg-paper px-2 py-1.5"
                    />
                  </label>
                </div>
              );
            })}
          </div>
          <button
            type="button"
            onClick={tambah}
            className="mt-3 rounded-lg border border-garis px-4 py-2 font-semibold"
          >
            + Template Baru
          </button>
          <label className="mt-4 block max-w-xs text-sm">
            Batas tamu undangan per acara (opsi gratis)
            <input
              type="number"
              inputMode="numeric"
              min={0}
              aria-label="Batas tamu undangan per acara pada opsi gratis"
              value={batasTeks}
              onChange={(e) => setBatasTeks(e.target.value)}
              className="mt-1 w-full rounded-md border border-garis bg-paper px-3 py-2"
            />
          </label>
          {galat && <PesanGagal pesan={galat} />}
          {info && (
            <p role="status" className="mt-2 text-sm font-medium text-zamrud">
              {info}
            </p>
          )}
          <button
            type="button"
            disabled={simpan.isPending}
            onClick={kirim}
            className="mt-3 rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-di-atas-aksen disabled:opacity-50"
          >
            Simpan Template & Batas
          </button>
        </>
      )}
    </div>
  );
}
