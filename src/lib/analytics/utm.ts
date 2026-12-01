// Facebook versi browser HP (m.facebook.com) kadang mengirim parameter iklan yang ter-encode dua kali,
// mis. "NV+%7C+Leads+-+Website" untuk "NV | Leads - Website". Dirapikan supaya satu kampanye = satu baris.
// "+" hanya diubah jadi spasi bila nilainya memang masih ter-encode (nama seperti "Adv+" tetap utuh).
export function cleanUtm(v: string | null | undefined): string | null {
  if (!v) return null;
  if (!/%[0-9a-f]{2}/i.test(v)) return v;
  try {
    return decodeURIComponent(v.replace(/\+/g, " ")).trim() || null;
  } catch {
    return v;
  }
}
