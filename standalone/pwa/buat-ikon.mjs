// Membuat ikon PNG CATETAMU (daun putih di atas kotak membulat zamrud
// gelap, sama dengan LogoCatetamu) pada saat build.
//
// Ikon PNG adalah berkas biner dan tidak bisa di-push lewat konektor
// GitHub (hanya teks UTF-8), jadi ikon dibuat ulang di sini dari kode
// — bukan disimpan di repo. Encoder PNG-nya minimal (RGBA, filter 0
// per baris, zlib/deflate + CRC32 dari pustaka standar Node/Bun).

import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const HIJAU = [20, 83, 45, 255];
const PUTIH = [255, 255, 255, 255];

function crc32(buf) {
  let table = crc32.tabel;
  if (!table) {
    table = crc32.tabel = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
  }
  let c = 0xffffffff;
  for (const b of buf) c = table[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function potongan(nama, data) {
  const panjang = Buffer.alloc(4);
  panjang.writeUInt32BE(data.length);
  const tipe = Buffer.from(nama, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([tipe, data])));
  return Buffer.concat([panjang, tipe, data, crc]);
}

function kePng(lebar, tinggi, piksel) {
  const mentah = Buffer.alloc(tinggi * (1 + lebar * 4));
  for (let y = 0; y < tinggi; y++) {
    mentah[y * (1 + lebar * 4)] = 0;
    mentah.set(
      piksel.subarray(y * lebar * 4, (y + 1) * lebar * 4),
      y * (1 + lebar * 4) + 1,
    );
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(lebar, 0);
  ihdr.writeUInt32BE(tinggi, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    potongan("IHDR", ihdr),
    potongan("IDAT", deflateSync(mentah)),
    potongan("IEND", Buffer.alloc(0)),
  ]);
}

// Titik poligon daun: sumbu diagonal dari ujung bawah-kiri ke
// ujung atas-kanan, lebar mengikuti sin(pi*t) supaya meruncing di
// kedua ujung (sama seperti daun pada logo).
function titikDaun(ukuran) {
  const cx = ukuran / 2;
  const cy = ukuran / 2;
  const k = Math.SQRT1_2;
  const ax = k;
  const ay = -k;
  const px = k;
  const py = k;
  const L = ukuran * 0.36;
  const W = ukuran * 0.21;
  const titik = [];
  const N = 40;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const s = -L + 2 * L * t;
    const w = W * Math.pow(Math.sin(Math.PI * t), 0.8);
    titik.push([cx + ax * s + px * w, cy + ay * s + py * w]);
  }
  for (let i = N; i >= 0; i--) {
    const t = i / N;
    const s = -L + 2 * L * t;
    const w = W * Math.pow(Math.sin(Math.PI * t), 0.8);
    titik.push([cx + ax * s - px * w, cy + ay * s - py * w]);
  }
  return titik;
}

function diDalamPoligon(x, y, poligon) {
  let diDalam = false;
  for (let i = 0, j = poligon.length - 1; i < poligon.length; j = i++) {
    const [xi, yi] = poligon[i];
    const [xj, yj] = poligon[j];
    if (
      yi > y !== yj > y &&
      x < ((xj - xi) * (y - yi)) / (yj - yi) + xi
    ) {
      diDalam = !diDalam;
    }
  }
  return diDalam;
}

function jarakKeSegmen(x, y, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const panjang2 = dx * dx + dy * dy;
  let t = panjang2 === 0 ? 0 : ((x - x1) * dx + (y - y1) * dy) / panjang2;
  t = Math.max(0, Math.min(1, t));
  const jx = x1 + t * dx;
  const jy = y1 + t * dy;
  return Math.hypot(x - jx, y - jy);
}

export function buatIkon(dirTujuan) {
  mkdirSync(dirTujuan, { recursive: true });
  const daun = titikDaun(512);
  for (const ukuran of [192, 512, 180]) {
    const skala = ukuran / 512;
    const piksel = new Uint8Array(ukuran * ukuran * 4);
    const radius = ukuran * 0.22;
    const cx = ukuran / 2;
    const cy = ukuran / 2;
    const k = Math.SQRT1_2;
    const urat = ukuran / 36;
    for (let y = 0; y < ukuran; y++) {
      for (let x = 0; x < ukuran; x++) {
        // Kotak membulat: di luar radius sudut -> transparan.
        const qx = Math.min(Math.max(x, radius), ukuran - radius);
        const qy = Math.min(Math.max(y, radius), ukuran - radius);
        const idx = (y * ukuran + x) * 4;
        if (Math.hypot(x - qx, y - qy) > radius) {
          piksel[idx + 3] = 0;
          continue;
        }
        let warna = HIJAU;
        // Daun: uji titik pada poligon yang diskalakan dari ukuran 512.
        if (
          diDalamPoligon(x / skala, y / skala, daun) &&
          jarakKeSegmen(
            x,
            y,
            cx - k * ukuran * 0.36 * 0.95,
            cy + k * ukuran * 0.36 * 0.95,
            cx + k * ukuran * 0.36 * 0.95,
            cy - k * ukuran * 0.36 * 0.95,
          ) > urat / 2
        ) {
          warna = PUTIH;
        }
        piksel[idx] = warna[0];
        piksel[idx + 1] = warna[1];
        piksel[idx + 2] = warna[2];
        piksel[idx + 3] = 255;
      }
    }
    writeFileSync(
      join(dirTujuan, `ikon-${ukuran}.png`),
      kePng(ukuran, ukuran, piksel),
    );
  }
}

if (import.meta.main) {
  buatIkon(process.argv[2] ?? ".");
  console.log("Ikon PWA dibuat: ikon-192.png, ikon-512.png, ikon-180.png.");
}
