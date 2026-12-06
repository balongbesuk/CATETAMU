// Komponen antrean verifikasi pembelian paket — dipakai di Pengaturan
// (daftar permintaan saya + verifikasi pemilik) dan di Panel Pemilik
// (antrean permohonan langganan). Dipisah ke berkas sendiri supaya
// Pemilik.tsx dan Pengaturan.tsx tidak saling mengimpor.

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import { PesanGagal } from "./components";
import { formatRupiah, formatTanggalWaktu } from "./lib";

const FIELDS = actionFields<typeof Actions>();

export type Permintaan = ApiResponse<
  typeof api,
  "listPurchaseRequests"
>["permintaan"][number];

const LABEL_JENIS_PAKET: Record<Permintaan["jenis"], string> = {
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

export function ChipStatus({ status }: { status: Permintaan["status"] }) {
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

export function RincianPermintaan({ item }: { item: Permintaan }) {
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
export function BarisVerifikasi({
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
