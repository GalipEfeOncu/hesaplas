const DAY = 86_400_000;

function utcDate(value: string) {
  return new Date(`${value}T00:00:00Z`);
}

/** When the area is next due. A date in the past is stated without a delay count, so nobody is blamed. */
export function rotaDueLabel(dueOn: string, today: string) {
  const days = Math.round((utcDate(dueOn).getTime() - utcDate(today).getTime()) / DAY);
  if (days === 0) return "Bugün";
  if (days === 1) return "Yarın";
  const date = utcDate(dueOn).toLocaleDateString("tr-TR", {
    day: "numeric", month: "long", timeZone: "UTC",
    year: dueOn.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric",
  });
  return days < 0 ? `Zamanı geldi (${date})` : `${date}, ${days} gün sonra`;
}

export function rotaFrequencyLabel(everyDays: number) {
  return everyDays === 1 ? "Her gün" : `${everyDays} günde bir`;
}

/** Moves a chosen member one place up (-1) or down (1). At either end the order stays the same. */
export function moveMember(memberIds: string[], memberId: string, step: -1 | 1) {
  const from = memberIds.indexOf(memberId);
  const to = from + step;
  if (from < 0 || to < 0 || to >= memberIds.length) return memberIds;
  const next = [...memberIds];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}
