import { useLayoutEffect, useRef, useState } from "react";
import { formatAmountInput, formatCurrency } from "@/features/household/calculations";
import type { Member } from "@/features/household/types";
import { personClass, PersonTile } from "./person";

/** Tells whether the content of a band fits its width. Attach the ref to the band, which must stay in the page either way. */
export function useBandFits<T extends HTMLElement>() {
  const band = useRef<T>(null);
  const [fits, setFits] = useState(true);
  useLayoutEffect(() => {
    const element = band.current;
    if (!element) return;
    const measure = () => { if (element.clientWidth) setFits(element.scrollWidth <= element.clientWidth); };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    // The parts grow when the font arrives, although the band keeps its size.
    void document.fonts.ready.then(measure);
    return () => observer.disconnect();
  });
  return [band, fits] as const;
}

/** Amounts of several people as one band in their colours. Turns into rows where the names do not fit. */
export default function ShareBand({ shares, members, label }: {
  shares: { memberId: string; amountCents: number }[];
  members: Member[];
  label?: string;
}) {
  const [band, fits] = useBandFits<HTMLUListElement>();
  const nameOf = (id: string) => members.find((member) => member.id === id)?.name ?? "Bilinmeyen";
  // Four amounts next to each other need the room that the sign would take.
  const format = shares.length > 3 ? formatAmountInput : formatCurrency;
  return (
    <>
      <ul className={`share-band${fits ? "" : " is-too-narrow"}`} aria-label={label} ref={band}>
        {shares.map(({ memberId, amountCents }) => (
          <li className={personClass(members, memberId)} key={memberId} style={{ "--share": Math.max(1, amountCents) } as React.CSSProperties}>
            <span>{nameOf(memberId)}</span>
            <strong>{format(amountCents)}</strong>
          </li>
        ))}
      </ul>
      {!fits && (
        <ul className="share-rows" aria-label={label}>
          {shares.map(({ memberId, amountCents }) => (
            <li key={memberId}>
              <PersonTile members={members} memberId={memberId} small />
              <span>{nameOf(memberId)}</span>
              <strong>{formatCurrency(amountCents)}</strong>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
