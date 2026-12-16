/** Akun OLX milik showroom (ID profil penjual). Hanya iklan akun ini yang boleh diimpor/disinkronkan. */
export const olxSellerIds = () =>
  (process.env.OLX_SELLER_IDS ?? "44649495")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
