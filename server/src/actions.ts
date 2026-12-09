// Aksi server CATETAMU — digabungkan dari modul per domain.
import type { ActionsModule } from "@hatch/space-sdk";
import { aksiTamu } from "./aksi-tamu";
import { aksiPaket } from "./aksi-paket";
import { aksiAkun } from "./aksi-akun";
import { aksiPemilik } from "./aksi-pemilik";
import { aksiUndangan } from "./aksi-undangan";

export { bukaKunciTersimpan, cariSesi, hashTokenSesi } from "./inti";

export const Actions = {
  ...aksiTamu,
  ...aksiPaket,
  ...aksiAkun,
  ...aksiPemilik,
  ...aksiUndangan,
} satisfies ActionsModule;
