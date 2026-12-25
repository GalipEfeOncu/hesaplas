/** Returns the IBAN without spaces, or null unless it is a valid Turkish one. Mirrors `is_turkish_iban` in SQL. */
export function parseIban(value: string) {
  const iban = value.replace(/\s/g, "").toUpperCase();
  if (!/^TR\d{24}$/.test(iban)) return null;
  // The country code moves to the end as numbers: T is 29 and R is 27.
  return BigInt(`${iban.slice(4)}2927${iban.slice(2, 4)}`) % BigInt(97) === BigInt(1) ? iban : null;
}

export const formatIban = (iban: string) => iban.replace(/(.{4})(?=.)/g, "$1 ");
