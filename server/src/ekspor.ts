// Pembangun berkas ekspor CATETAMU (PRD 5.13): Excel (.xlsx) dan PDF.
// Kedua format dibangun dari data yang sama yang dikumpulkan aksi
// ekspor, selalu hanya berisi data keluarga yang aktif — dan untuk
// anggota, hanya acara yang mengundangnya dan diizinkan pemiliknya.

import ExcelJS from "exceljs";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export interface EksporCatatan {
  nama: string;
  alamat: string;
  nominal: number;
}

export interface EksporAcara {
  nama: string;
  jenisLabel: string;
  tanggalLabel: string;
  lokasi: string | null;
  catatan: EksporCatatan[];
  total: number;
}

export interface EksporOrang {
  nama: string;
  alamat: string;
  jumlahAcara: number;
  totalNominal: number;
}

export interface DataEkspor {
  keluargaNama: string;
  dibuatPadaLabel: string;
  acara: EksporAcara[];
  // Diisi hanya pada ekspor seluruh data (bukan satu acara).
  rangkumanOrang: EksporOrang[] | null;
}

export function formatRp(n: number): string {
  return `Rp ${n.toLocaleString("id-ID")}`;
}

function namaSheet(nama: string, dipakai: Set<string>): string {
  let dasar = nama.replace(/[\\/*?:[\]]/g, " ").trim().slice(0, 28) || "Acara";
  let kandidat = dasar;
  let i = 2;
  while (dipakai.has(kandidat.toLowerCase())) {
    kandidat = `${dasar.slice(0, 25)} (${i})`;
    i += 1;
  }
  dipakai.add(kandidat.toLowerCase());
  return kandidat;
}

/** Membangun berkas .xlsx: satu sheet per acara + sheet rangkuman. */
export async function bangunXlsx(data: DataEkspor): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "CATETAMU";
  wb.created = new Date();
  const dipakai = new Set<string>();

  for (const ac of data.acara) {
    const ws = wb.addWorksheet(namaSheet(ac.nama, dipakai));
    ws.columns = [
      { width: 6 },
      { width: 34 },
      { width: 40 },
      { width: 18 },
    ];
    const judul = ws.addRow([ac.nama]);
    judul.font = { bold: true, size: 14 };
    ws.addRow([
      `${ac.jenisLabel} · ${ac.tanggalLabel}${ac.lokasi ? ` · ${ac.lokasi}` : ""}`,
    ]);
    ws.addRow([`Keluarga: ${data.keluargaNama} · Diekspor: ${data.dibuatPadaLabel}`]);
    ws.addRow([]);
    const kepala = ws.addRow(["No", "Nama", "Alamat", "Nominal"]);
    kepala.font = { bold: true };
    kepala.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFDCE9DC" },
    };
    ac.catatan.forEach((c, i) => {
      const baris = ws.addRow([i + 1, c.nama, c.alamat, c.nominal]);
      const selNominal = baris.getCell(4);
      selNominal.numFmt = '#,##0';
    });
    const total = ws.addRow(["", "", "Total", ac.total]);
    total.font = { bold: true };
    total.getCell(4).numFmt = '#,##0';
  }

  if (data.rangkumanOrang) {
    const ws = wb.addWorksheet(namaSheet("Rangkuman per Orang", dipakai));
    ws.columns = [{ width: 34 }, { width: 40 }, { width: 14 }, { width: 18 }];
    const judul = ws.addRow(["Rangkuman per Orang — Seluruh Acara"]);
    judul.font = { bold: true, size: 14 };
    ws.addRow([`Keluarga: ${data.keluargaNama} · Diekspor: ${data.dibuatPadaLabel}`]);
    ws.addRow([]);
    const kepala = ws.addRow(["Nama", "Alamat", "Jumlah Acara", "Total Nominal"]);
    kepala.font = { bold: true };
    kepala.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFDCE9DC" },
    };
    for (const o of data.rangkumanOrang) {
      const baris = ws.addRow([o.nama, o.alamat, o.jumlahAcara, o.totalNominal]);
      baris.getCell(4).numFmt = '#,##0';
    }
  }

  if (data.acara.length === 0 && !data.rangkumanOrang) {
    const ws = wb.addWorksheet("CATETAMU");
    ws.addRow(["Belum ada data untuk diekspor."]);
  }

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf as unknown as Uint8Array);
}

// ---------- PDF ----------

/** Teks aman untuk font standar PDF (WinAnsi): petakan tanda baca umum. */
function teksPdf(teks: string): string {
  return teks
    .replace(/—/g, "-")
    .replace(/[""]/g, '"')
    .replace(/['']/g, "'")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "");
}

export async function bangunPdf(data: DataEkspor): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const tebal = await doc.embedFont(StandardFonts.HelveticaBold);
  const LEBAR = 595;
  const TINGGI = 842;
  const MARGIN = 40;
  const kanan = LEBAR - MARGIN;

  let halaman = doc.addPage([LEBAR, TINGGI]);
  let y = TINGGI - MARGIN;

  function halamanBaru() {
    halaman = doc.addPage([LEBAR, TINGGI]);
    y = TINGGI - MARGIN;
  }
  /** Mengembalikan true bila halaman baru dibuat (kepala tabel perlu digambar ulang). */
  function pastikanRuang(tinggi: number): boolean {
    if (y - tinggi < MARGIN) {
      halamanBaru();
      return true;
    }
    return false;
  }
  function tulis(
    teks: string,
    ukuran: number,
    pakaiTebal: boolean,
    x: number = MARGIN,
    warna = rgb(0.1, 0.12, 0.1),
  ) {
    halaman.drawText(teksPdf(teks), {
      x,
      y,
      size: ukuran,
      font: pakaiTebal ? tebal : font,
      color: warna,
    });
  }
  function potong(teks: string, ukuran: number, lebarMaks: number): string {
    let t = teksPdf(teks);
    const f = font;
    while (t.length > 0 && f.widthOfTextAtSize(t, ukuran) > lebarMaks) {
      t = t.slice(0, -1);
    }
    return t.length < teks.length && t.length > 3 ? `${t.slice(0, -3)}...` : t;
  }
  function tulisKanan(teks: string, ukuran: number, pakaiTebal: boolean) {
    const f = pakaiTebal ? tebal : font;
    const lebar = f.widthOfTextAtSize(teksPdf(teks), ukuran);
    tulis(teks, ukuran, pakaiTebal, kanan - lebar);
  }

  // Kolom tabel catatan: No | Nama | Alamat | Nominal (rata kanan).
  const kolNo = MARGIN;
  const kolNama = MARGIN + 28;
  const kolAlamat = MARGIN + 208;
  const kolNominal = kanan;

  function kepalaTabel() {
    pastikanRuang(30);
    halaman.drawRectangle({
      x: MARGIN,
      y: y - 4,
      width: LEBAR - MARGIN * 2,
      height: 18,
      color: rgb(0.86, 0.91, 0.86),
    });
    tulis("No", 10, true, kolNo);
    tulis("Nama", 10, true, kolNama);
    tulis("Alamat", 10, true, kolAlamat);
    const t = "Nominal";
    const lebar = tebal.widthOfTextAtSize(t, 10);
    tulis(t, 10, true, kolNominal - lebar);
    y -= 24;
  }

  tulis("CATETAMU — Buku Tamu Digital", 16, true);
  y -= 20;
  tulis(
    `Keluarga: ${data.keluargaNama} · Diekspor: ${data.dibuatPadaLabel}`,
    10,
    false,
    MARGIN,
    rgb(0.35, 0.4, 0.36),
  );
  y -= 26;

  for (const ac of data.acara) {
    pastikanRuang(70);
    tulis(ac.nama, 13, true);
    y -= 16;
    tulis(
      `${ac.jenisLabel} · ${ac.tanggalLabel}${ac.lokasi ? ` · ${ac.lokasi}` : ""} · ${ac.catatan.length} tamu`,
      10,
      false,
      MARGIN,
      rgb(0.35, 0.4, 0.36),
    );
    y -= 10;
    kepalaTabel();
    ac.catatan.forEach((c, i) => {
      if (pastikanRuang(16)) kepalaTabel();
      tulis(String(i + 1), 10, false, kolNo);
      tulis(potong(c.nama, 10, 172), 10, false, kolNama);
      tulis(potong(c.alamat, 10, 190), 10, false, kolAlamat);
      const nominal = formatRp(c.nominal);
      const lebar = font.widthOfTextAtSize(nominal, 10);
      tulis(nominal, 10, false, kolNominal - lebar);
      y -= 15;
    });
    pastikanRuang(22);
    y -= 2;
    halaman.drawLine({
      start: { x: MARGIN, y: y + 10 },
      end: { x: kanan, y: y + 10 },
      thickness: 0.7,
      color: rgb(0.6, 0.65, 0.6),
    });
    tulis("Total", 11, true, kolAlamat);
    tulisKanan(formatRp(ac.total), 11, true);
    y -= 30;
  }

  if (data.rangkumanOrang) {
    pastikanRuang(60);
    tulis("Rangkuman per Orang — Seluruh Acara", 13, true);
    y -= 22;
    function kepalaTabelOrang() {
      pastikanRuang(30);
      halaman.drawRectangle({
        x: MARGIN,
        y: y - 4,
        width: LEBAR - MARGIN * 2,
        height: 18,
        color: rgb(0.86, 0.91, 0.86),
      });
      tulis("Nama", 10, true, kolNama - 28);
      tulis("Alamat", 10, true, kolAlamat - 40);
      tulis("Acara", 10, true, kolAlamat + 150);
      const t = "Total Nominal";
      const lebar = tebal.widthOfTextAtSize(t, 10);
      tulis(t, 10, true, kolNominal - lebar);
      y -= 24;
    }
    kepalaTabelOrang();
    for (const o of data.rangkumanOrang) {
      if (pastikanRuang(16)) kepalaTabelOrang();
      tulis(potong(o.nama, 10, 150), 10, false, kolNama - 28);
      tulis(potong(o.alamat, 10, 165), 10, false, kolAlamat - 40);
      tulis(String(o.jumlahAcara), 10, false, kolAlamat + 150);
      const nominal = formatRp(o.totalNominal);
      const lebar = font.widthOfTextAtSize(nominal, 10);
      tulis(nominal, 10, false, kolNominal - lebar);
      y -= 15;
    }
  }

  const bytes = await doc.save();
  return Buffer.from(bytes);
}
