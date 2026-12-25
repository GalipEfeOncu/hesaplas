/** Ignores case and accents, so `İ/ı/I/i` are one letter and "sarap" finds "Şarap". */
function searchable(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replaceAll("ı", "i");
}

/** True when the text contains every word of the search. An empty search matches everything. */
export function matchesSearch(text: string, search: string) {
  const target = searchable(text);
  return searchable(search).split(/\s+/).every((word) => target.includes(word));
}
