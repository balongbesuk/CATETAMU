import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import { PesanGagal } from "./components";
import { formatTanggalWaktu } from "./lib";

const FIELDS = actionFields<typeof Actions>();

type Tiket = ApiResponse<typeof api, "listMyTickets">["tiket"][number];

export const LABEL_KATEGORI_TIKET: Record<Tiket["kategori"], string> = {
  akun: "Akun / akses",
  paket: "Paket / pembayaran",
  scan: "Scan / OCR",
  fitur: "Penggunaan fitur",
  lainnya: "Lainnya",
};

export const LABEL_STATUS_TIKET: Record<Tiket["status"], string> = {
  baru: "Baru",
  ditangani: "Sedang ditangani",
  menunggu_pengguna: "Menunggu balasanmu",
  selesai: "Selesai",
};

function KartuTiket({
  tiket,
  untukPemilik,
  onSegarkan,
}: {
  tiket: Tiket;
  untukPemilik: boolean;
  onSegarkan: () => void;
}) {
  const [isiBalasan, setIsiBalasan] = useState("");
  const [pesanError, setPesanError] = useState("");
  const [dataDukungan, setDataDukungan] = useState<ApiResponse<
    typeof api,
    "viewTicketFamilyData"
  > | null>(null);

  const balas = useMutation({
    mutationFn: api.replyTicket,
    onSuccess: () => {
      setIsiBalasan("");
      onSegarkan();
    },
    onError: (e) =>
      setPesanError(e instanceof Error ? e.message : "Balasan gagal terkirim."),
  });
  const ubahStatus = useMutation({
    mutationFn: api.setTicketStatus,
    onSuccess: onSegarkan,
    onError: (e) =>
      setPesanError(e instanceof Error ? e.message : "Status gagal diubah."),
  });
  const mintaIzin = useMutation({
    mutationFn: api.requestDataConsent,
    onSuccess: onSegarkan,
    onError: (e) =>
      setPesanError(e instanceof Error ? e.message : "Permintaan gagal dikirim."),
  });
  const jawabIzin = useMutation({
    mutationFn: api.respondDataConsent,
    onSuccess: onSegarkan,
    onError: (e) =>
      setPesanError(e instanceof Error ? e.message : "Keputusan gagal disimpan."),
  });
  const lihatData = useMutation({
    mutationFn: api.viewTicketFamilyData,
    onSuccess: (d) => setDataDukungan(d),
    onError: (e) =>
      setPesanError(e instanceof Error ? e.message : "Data belum dapat dibuka."),
  });

  function kirimBalasan(e: FormEvent) {
    e.preventDefault();
    if (!isiBalasan.trim()) {
      setPesanError("Isi balasan dulu sebelum mengirim.");
      return;
    }
    setPesanError("");
    balas.mutate({
      tiketId: tiket.id,
      isi: isiBalasan.trim(),
      penulis: untukPemilik ? "pemilik" : "pengguna",
    });
  }

  return (
    <div className="rounded-xl border border-garis bg-lembar p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-serif text-lg font-bold">{tiket.judul}</p>
          <p className="text-sm text-redup">
            {LABEL_KATEGORI_TIKET[tiket.kategori]} · oleh {tiket.namaPengaju}
            {untukPemilik ? ` · ${tiket.keluargaNama}` : ""} · dibuat{" "}
            {formatTanggalWaktu(tiket.dibuatPada)}
          </p>
        </div>
        <span className="rounded-full bg-paper px-2 py-0.5 text-xs font-semibold">
          {LABEL_STATUS_TIKET[tiket.status]}
        </span>
      </div>
      <p className="mt-2 text-sm leading-relaxed whitespace-pre-line">
        {tiket.uraian}
      </p>

      {tiket.balasan.length > 0 && (
        <ul className="mt-3 flex flex-col gap-2 border-t border-garis pt-3">
          {tiket.balasan.map((b) => (
            <li key={b.id} className="text-sm">
              <span className="font-semibold">
                {b.penulis === "pemilik" ? "Pemilik aplikasi" : tiket.namaPengaju}
              </span>{" "}
              <span className="text-redup">
                · {formatTanggalWaktu(b.dibuatPada)}
              </span>
              <p className="mt-0.5 leading-relaxed whitespace-pre-line">
                {b.isi}
              </p>
            </li>
          ))}
        </ul>
      )}

      {/* Persetujuan melihat data (PRD 5.16.7) */}
      {!untukPemilik && tiket.persetujuan === "diminta" && (
        <div
          role="alert"
          className="mt-3 rounded-lg border border-emas/60 bg-[#fdf6e9] p-3 dark:bg-[#2a2113]"
        >
          <p className="text-sm leading-relaxed">
            Pemilik aplikasi meminta persetujuanmu untuk melihat isi data
            keluargamu selama <strong>{tiket.durasiAksesJam ?? 24} jam</strong>{" "}
            sejak disetujui, khusus untuk menyelesaikan tiket ini. Tanpa
            persetujuanmu, pemilik tidak melihat isi datamu dan tetap
            membantu dari keteranganmu.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={jawabIzin.isPending}
              onClick={() =>
                jawabIzin.mutate({ tiketId: tiket.id, setuju: true })
              }
              className="rounded-lg bg-zamrud-gelap px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 dark:text-[#10240f]"
            >
              Setujui
            </button>
            <button
              type="button"
              disabled={jawabIzin.isPending}
              onClick={() =>
                jawabIzin.mutate({ tiketId: tiket.id, setuju: false })
              }
              className="rounded-lg border border-garis bg-lembar px-4 py-2 text-sm font-semibold disabled:opacity-50"
            >
              Tolak
            </button>
          </div>
        </div>
      )}
      {!untukPemilik && tiket.persetujuan === "disetujui" && (
        <p className="mt-2 text-sm text-zamrud">
          Kamu menyetujui akses dukungan untuk tiket ini
          {tiket.aksesBerakhirPada
            ? ` sampai ${formatTanggalWaktu(tiket.aksesBerakhirPada)}`
            : ""}
          .
        </p>
      )}
      {!untukPemilik && tiket.persetujuan === "ditolak" && (
        <p className="mt-2 text-sm text-redup">
          Kamu menolak permintaan melihat data untuk tiket ini. Bantuan
          tetap berjalan dari keterangan dan metadata layanan.
        </p>
      )}

      {untukPemilik && (
        <div className="mt-3 flex flex-col gap-2 border-t border-garis pt-3">
          <div className="flex flex-wrap items-end gap-2">
            <label className="block text-sm">
              Status tiket
              <select
                aria-label={`Status tiket ${tiket.judul}`}
                value={tiket.status}
                onChange={(e) =>
                  ubahStatus.mutate({
                    tiketId: tiket.id,
                    status: e.target.value as Tiket["status"],
                  })
                }
                className="mt-1 rounded-md border border-garis bg-lembar px-2 py-2"
              >
                <option value="baru">Baru</option>
                <option value="ditangani">Sedang ditangani</option>
                <option value="menunggu_pengguna">Menunggu balasan pengguna</option>
                <option value="selesai">Selesai</option>
              </select>
            </label>
            {tiket.persetujuan !== "diminta" && !tiket.aksesDukunganAktif && (
              <button
                type="button"
                disabled={mintaIzin.isPending}
                onClick={() => mintaIzin.mutate({ tiketId: tiket.id, durasiJam: 24 })}
                className="rounded-lg border border-garis px-3 py-2 text-sm disabled:opacity-50"
              >
                Minta persetujuan lihat data (24 jam)
              </button>
            )}
            {tiket.aksesDukunganAktif && (
              <button
                type="button"
                disabled={lihatData.isPending}
                onClick={() => lihatData.mutate({ tiketId: tiket.id })}
                className="rounded-lg bg-zamrud-gelap px-3 py-2 text-sm font-semibold text-white disabled:opacity-50 dark:text-[#10240f]"
              >
                Lihat data keluarga (akses disetujui s.d.{" "}
                {tiket.aksesBerakhirPada
                  ? formatTanggalWaktu(tiket.aksesBerakhirPada)
                  : "-"}
                )
              </button>
            )}
          </div>
          <p className="text-sm text-redup">
            Persetujuan melihat data: {tiket.persetujuan}
            {tiket.persetujuan === "diminta"
              ? " — menunggu keputusan pemilik akun."
              : ""}
          </p>
          {dataDukungan && (
            <div className="rounded-lg bg-paper p-3 text-sm">
              <p className="font-semibold">
                Data dukungan — {dataDukungan.keluargaNama} (akses s.d.{" "}
                {formatTanggalWaktu(dataDukungan.aksesBerakhirPada)})
              </p>
              {dataDukungan.acara.length === 0 ? (
                <p className="mt-1 text-redup">Belum ada acara.</p>
              ) : (
                <ul className="mt-1 flex flex-col gap-2">
                  {dataDukungan.acara.map((a) => (
                    <li key={a.id}>
                      <span className="font-medium">{a.nama}</span> ·{" "}
                      {a.jumlahTamu} tamu · total Rp
                      {a.totalNominal.toLocaleString("id-ID")}
                      {a.catatanTerbaru.length > 0 && (
                        <span className="block text-redup">
                          Terbaru:{" "}
                          {a.catatanTerbaru
                            .map(
                              (c) =>
                                `${c.nama} (${c.alamat}) Rp${c.nominal.toLocaleString("id-ID")}`,
                            )
                            .join("; ")}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {pesanError && <PesanGagal pesan={pesanError} />}
      <form className="mt-3 flex gap-2" onSubmit={kirimBalasan}>
        <input
          {...FIELDS.replyTicket.isi}
          aria-label={`Balasan untuk tiket ${tiket.judul}`}
          value={isiBalasan}
          onChange={(e) => setIsiBalasan(e.target.value)}
          placeholder="Tulis balasan…"
          className="min-w-0 flex-1 rounded-md border border-garis bg-lembar px-3 py-2"
        />
        <button
          type="submit"
          disabled={balas.isPending}
          className="rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-white disabled:opacity-50 dark:text-[#10240f]"
        >
          Balas
        </button>
      </form>
    </div>
  );
}

export function DaftarTiket({
  untukPemilik,
}: {
  untukPemilik: boolean;
}) {
  const queryClient = useQueryClient();
  const tiketQ = useQuery({
    queryKey: untukPemilik ? ["tiketSemua"] : ["tiketSaya"],
    queryFn: () =>
      untukPemilik ? api.listAllTickets({}) : api.listMyTickets({}),
  });
  function segarkan() {
    void queryClient.invalidateQueries({
      queryKey: untukPemilik ? ["tiketSemua"] : ["tiketSaya"],
    });
  }
  if (tiketQ.isPending) return <p role="status">Memuat tiket…</p>;
  if (tiketQ.error || !tiketQ.data) {
    return <PesanGagal pesan="Tiket bantuan belum dapat dimuat. Coba lagi." />;
  }
  if (tiketQ.data.tiket.length === 0) {
    return (
      <p className="text-sm text-redup">
        {untukPemilik
          ? "Belum ada tiket bantuan yang masuk."
          : "Belum ada tiket bantuan. Buat tiket baru di bawah bila ada yang perlu dibantu."}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {tiketQ.data.tiket.map((t) => (
        <KartuTiket
          key={t.id}
          tiket={t}
          untukPemilik={untukPemilik}
          onSegarkan={segarkan}
        />
      ))}
    </div>
  );
}

/** Seksi bantuan untuk pengguna: buat tiket + daftar tiket keluarga aktif. */
export function SeksiBantuanPengguna() {
  const queryClient = useQueryClient();
  const [judul, setJudul] = useState("");
  const [kategori, setKategori] = useState<Tiket["kategori"]>("fitur");
  const [uraian, setUraian] = useState("");
  const [namaPengaju, setNamaPengaju] = useState("");
  const [pesanError, setPesanError] = useState("");
  const [sukses, setSukses] = useState("");

  const buat = useMutation({
    mutationFn: api.createTicket,
    onSuccess: () => {
      setJudul("");
      setUraian("");
      setSukses("Tiket terkirim. Pemilik aplikasi akan membalas di sini.");
      void queryClient.invalidateQueries({ queryKey: ["tiketSaya"] });
    },
    onError: (e) =>
      setPesanError(e instanceof Error ? e.message : "Tiket gagal dibuat."),
  });

  function kirim(e: FormEvent) {
    e.preventDefault();
    const kesalahan =
      judul.trim().length === 0
        ? "Judul tiket wajib diisi."
        : uraian.trim().length === 0
          ? "Ceritakan masalahnya pada kolom uraian."
          : "";
    setPesanError(kesalahan);
    setSukses("");
    if (kesalahan) return;
    buat.mutate({
      judul: judul.trim(),
      kategori,
      uraian: uraian.trim(),
      namaPengaju: namaPengaju.trim(),
    });
  }

  return (
    <section aria-label="Bantuan dan dukungan" className="mt-8">
      <h3 className="font-serif text-xl font-bold">Bantuan &amp; Dukungan</h3>
      <p className="mt-1 text-sm text-redup leading-relaxed">
        Buat tiket bila ada masalah akun, paket, scan, atau penggunaan
        fitur. Pemilik aplikasi membalas di dalam tiket ini. Pemilik tidak
        dapat melihat isi data keluargamu kecuali kamu menyetujui
        permintaan persetujuan di dalam tiket.
      </p>
      <form
        onSubmit={kirim}
        className="mt-3 rounded-xl border border-garis bg-lembar p-4"
        aria-label="Buat tiket bantuan"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            Judul
            <input
              {...FIELDS.createTicket.judul}
              aria-label="Judul tiket bantuan"
              value={judul}
              onChange={(e) => setJudul(e.target.value)}
              placeholder="mis. Hasil scan kurang akurat"
              className="mt-1 w-full rounded-md border border-garis bg-lembar px-3 py-2"
            />
          </label>
          <label className="block text-sm">
            Kategori
            <select
              aria-label="Kategori tiket bantuan"
              value={kategori}
              onChange={(e) => setKategori(e.target.value as Tiket["kategori"])}
              className="mt-1 w-full rounded-md border border-garis bg-lembar px-3 py-2"
            >
              <option value="akun">Akun / akses</option>
              <option value="paket">Paket / pembayaran</option>
              <option value="scan">Scan / OCR</option>
              <option value="fitur">Penggunaan fitur</option>
              <option value="lainnya">Lainnya</option>
            </select>
          </label>
        </div>
        <label className="mt-3 block text-sm">
          Uraian masalah
          <textarea
            {...FIELDS.createTicket.uraian}
            aria-label="Uraian masalah tiket bantuan"
            value={uraian}
            onChange={(e) => setUraian(e.target.value)}
            rows={3}
            className="mt-1 w-full rounded-md border border-garis bg-lembar px-3 py-2"
          />
        </label>
        <label className="mt-3 block text-sm">
          Nama pengaju <span className="text-redup">(terisi otomatis bila sudah masuk)</span>
          <input
            {...FIELDS.createTicket.namaPengaju}
            aria-label="Nama pengaju tiket"
            value={namaPengaju}
            onChange={(e) => setNamaPengaju(e.target.value)}
            className="mt-1 w-full rounded-md border border-garis bg-lembar px-3 py-2"
          />
        </label>
        {pesanError && <PesanGagal pesan={pesanError} />}
        {sukses && (
          <p role="status" className="mt-2 text-sm font-medium text-zamrud">
            {sukses}
          </p>
        )}
        <button
          type="submit"
          disabled={buat.isPending}
          className="mt-3 rounded-lg bg-zamrud-gelap px-4 py-2 font-semibold text-white disabled:opacity-50 dark:text-[#10240f]"
        >
          Kirim Tiket
        </button>
      </form>
      <div className="mt-4">
        <DaftarTiket untukPemilik={false} />
      </div>
    </section>
  );
}
