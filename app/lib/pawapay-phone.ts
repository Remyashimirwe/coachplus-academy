/**
 * Normalises a payer phone number to the MSISDN format PawaPay requires
 * (country code + subscriber number, no leading `+` or local trunk `0`).
 *
 * CoachPlus Academy currently sells lessons in Rwanda (RWF), where a local
 * mobile number is entered as `07XXXXXXXX` or `7XXXXXXXX` and must be sent to
 * PawaPay as `2507XXXXXXXX`.
 */
export function normalizePawaPayPhoneNumber(value: unknown) {
  let phone = typeof value === "string" ? value.replace(/[^\d]/g, "") : "";
  if (phone.startsWith("00")) phone = phone.slice(2);
  if (/^07\d{8}$/.test(phone)) return `250${phone.slice(1)}`;
  if (/^7\d{8}$/.test(phone)) return `250${phone}`;
  return phone;
}
