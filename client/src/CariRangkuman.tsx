import { useMutation, useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api } from "./api";
import {
  PesanGagal,
  PesanPerluMasuk,
  RiwayatOrang,
  type RingkasanOrang,
} from "./components";
import { formatRupiah, perluMasuk, unduhBase64, unduhTeks } from "./lib";

const FIELDS = actionFields<typeof Actions>();

function KartuHasilOrang({ orang }: { orang: RingkasanOrang }) {
  const [terbuka, setTerbuka] = useState(false);
  return (
    <div className="rounded-xl border border-garis bg-lembar p-4">
      <button
        type="button"
        onClick={() => setTerbuka((v) => !v)}
        aria-expanded={terbuka}
        className="w-full text-left"
      >
        <span className="flex items-baseline justify-between gap-3">
          <span className="font-serif text-lg font-bold">{orang.nama}</span>
          <span className="font-bold whitespace-nowrap text-emas">
            {formatRupiah(orang.totalNominal)}
          </span>
        </span>
        <span className="mt-0.5 block text-sm text-redup">
          {orang.alamat} · memberi di {orang.jumlahAcara} acara ·{" "}
          {terbuka ? "tutup rincian" : "lihat rincian per acara"}
        </span>
      </button>
      {terbuka && (
        <div className="mt-2 border-t border-garis pt-1">
          <RiwayatOrang orang={orang} />
        </div>
      )}
    </div>
  );
}

export function HalamanCari({ kataAwal }: { kataAwal?: string }) {
  const [kata, setKata] = useState(kataAwal ?? "");
  const [dicari, setDicari] = useState(kataAwal ?? "");
  const hasil = useQuery({
    queryKey: ["search", dicari],
    queryFn: () => api.searchGuests({ query: dicari }),
    enabled: dicari.trim().length > 0,
  });

  function kirim(e: FormEvent) {
    e.preventDefault();
    setDicari(kata.trim());
  }

  return (
    <div>
      <h2 className="font-serif text-3xl font-bold">Cari Tamu</h2>
      <p className="mt-1 text-redup">
        Ketik nama atau alamat — hasilnya menampilkan riwayat pemberian orang
        tersebut di semua acaramu, agar nominal balasan tidak lagi ditebak.
      </p>
      <form onSubmit={kirim} className="mt-4 flex gap-2">
        <input
          {...FIELDS.searchGuests.query}
          value={kata}
          onChange={(e) => setKata(e.target.value)}
          placeholder="mis. Ahmad, atau Jl. Melati"
          aria-label="Kata kunci pencarian nama atau alamat"
          className="min-w-0 flex-1 rounded-lg border border-garis bg-lembar px-3 py-3 text-base"
        />
        <button
          type="submit"
          className="rounded-lg bg-zamrud-gelap px-5 py-3 font-semibold text-white dark:text-[#10240f]"
        >
          Cari
        </button>
      </form>
      <div className="mt-4 flex flex-col gap-3">
        {dicari.trim() === "" && (
          <p className="text-redup">Belum ada pencarian.</p>
        )}
        {hasil.isPending && dicari.trim() !== "" && (
          <p role="status">Mencari…</p>
        )}
        {hasil.error && <PesanGagal pesan="Pencarian gagal. Coba lagi." />}
        {hasil.data && hasil.data.hasil.length === 0 && (
          <p className="text-redup">
            Tidak ditemukan tamu yang cocok dengan “{dicari}”.
          </p>
        )}
        {hasil.data?.hasil.map((o) => (
          <KartuHasilOrang key={o.orangId} orang={o} />
        ))}
      </div>
    </div>
  );
}

export function HalamanRangkuman({
  onMasuk,
  onDaftar,
}: {
  onMasuk: () => void;
  onDaftar: () => void;
}) {
  const [urut, setUrut] = useState<"total" | "nama" | "kehadiran">("total");
  const rangkuman = useQuery({
    queryKey: ["summary", urut],
    queryFn: () => api.getSummary({ urut }),
  });
  const ekspor = useMutation({
    mutationFn: () => api.exportCsv({ acaraId: null }),
    onSuccess: (d) => unduhTeks(d.namaFile, d.isiCsv),
  });
  const eksporXlsx = useMutation({
    mutationFn: () => api.exportXlsx({ acaraId: null }),
    onSuccess: (d) => unduhBase64(d.namaFile, d.base64, d.mimeType),
  });
  const eksporPdf = useMutation({
    mutationFn: () => api.exportPdf({ acaraId: null }),
    onSuccess: (d) => unduhBase64(d.namaFile, d.base64, d.mimeType),
  });
  const galatEkspor =
    ekspor.error ?? eksporXlsx.error ?? eksporPdf.error ?? null;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-serif text-3xl font-bold">Rangkuman</h2>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => eksporXlsx.mutate()}
            disabled={eksporXlsx.isPending}
            className="rounded-lg border border-garis px-4 py-2"
          >
            Ekspor Excel
          </button>
          <button
            type="button"
            onClick={() => eksporPdf.mutate()}
            disabled={eksporPdf.isPending}
            className="rounded-lg border border-garis px-4 py-2"
          >
            Ekspor PDF
          </button>
          <button
            type="button"
            onClick={() => ekspor.mutate()}
            disabled={ekspor.isPending}
            className="rounded-lg border border-garis px-4 py-2"
          >
            Ekspor CSV
          </button>
        </div>
      </div>
      {galatEkspor && (
        <PesanGagal
          pesan={
            galatEkspor instanceof Error
              ? galatEkspor.message
              : "Ekspor gagal dibuat. Coba lagi."
          }
        />
      )}
      {rangkuman.isPending && <p role="status" className="mt-4">Memuat rangkuman…</p>}
      {rangkuman.error && perluMasuk(rangkuman.error) && (
        <PesanPerluMasuk onMasuk={onMasuk} onDaftar={onDaftar} />
      )}
      {rangkuman.error && !perluMasuk(rangkuman.error) && (
        <PesanGagal pesan="Rangkuman belum dapat dimuat. Coba lagi." />
      )}
      {rangkuman.data && (
        <>
          <p className="mt-2 text-lg">
            Total seluruh acara:{" "}
            <strong className="text-emas">
              {formatRupiah(rangkuman.data.grandTotal)}
            </strong>{" "}
            dari {rangkuman.data.perOrang.length} orang.
          </p>

          <section aria-label="Rangkuman per orang" className="mt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-serif text-xl font-bold">Per Orang</h3>
              <label className="text-sm">
                Urutkan:{" "}
                <select
                  value={urut}
                  onChange={(e) =>
                    setUrut(e.target.value as "total" | "nama" | "kehadiran")
                  }
                  className="rounded-md border border-garis bg-lembar px-2 py-1"
                >
                  <option value="total">Total terbesar</option>
                  <option value="nama">Nama (A–Z)</option>
                  <option value="kehadiran">Paling sering memberi</option>
                </select>
              </label>
            </div>
            {rangkuman.data.perOrang.length === 0 ? (
              <p className="mt-2 text-redup">
                Belum ada data. Rangkuman terisi setelah ada catatan tamu
                tersimpan.
              </p>
            ) : (
              <div className="mt-3 flex flex-col gap-3">
                {rangkuman.data.perOrang.map((o) => (
                  <KartuHasilOrang key={o.orangId} orang={o} />
                ))}
              </div>
            )}
          </section>

          <section aria-label="Rangkuman per acara" className="mt-8">
            <h3 className="font-serif text-xl font-bold">Per Acara</h3>
            <div className="mt-3 flex flex-col gap-3">
              {rangkuman.data.perAcara.map((a) => (
                <div
                  key={a.id}
                  className="rounded-xl border border-garis bg-lembar p-4"
                >
                  <p className="font-serif text-lg font-bold">{a.nama}</p>
                  <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-5">
                    <div>
                      <dt className="text-redup">Tamu</dt>
                      <dd className="font-semibold">{a.jumlahTamu}</dd>
                    </div>
                    <div>
                      <dt className="text-redup">Total</dt>
                      <dd className="font-semibold">
                        {formatRupiah(a.totalNominal)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-redup">Rata-rata</dt>
                      <dd className="font-semibold">
                        {formatRupiah(a.rataRata)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-redup">Tertinggi</dt>
                      <dd className="font-semibold">
                        {a.jumlahTamu > 0 ? formatRupiah(a.tertinggi) : "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-redup">Terendah</dt>
                      <dd className="font-semibold">
                        {a.jumlahTamu > 0 ? formatRupiah(a.terendah) : "—"}
                      </dd>
                    </div>
                  </dl>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
