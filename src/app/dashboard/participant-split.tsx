import { Check, Plus } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { formatAmountInput, formatCurrency } from "@/features/household/calculations";
import type { Member } from "@/features/household/types";
import { personClass } from "../_components/person";
import { useBandFits } from "../_components/share-band";
import AmountInput from "./amount-input";

/** Who shares the expense. Equal parts are one band to tap; own amounts, or too many names for the width, are rows. */
export default function ParticipantSplit({ members, options, participantIds, shares, custom, formula, onToggle, onShareChange }: {
  /** Everyone in the household, for the colours. */
  members: Member[];
  options: Member[];
  participantIds: string[];
  shares: Map<string, number> | null;
  /** Set while people enter their own amounts. */
  custom: { manualShares: Record<string, string>; saved: boolean } | null;
  formula: boolean;
  onToggle: (memberId: string) => void;
  onShareChange: (memberId: string, value: string) => void;
}) {
  const [band, fits] = useBandFits<HTMLDivElement>();
  const root = useRef<HTMLDivElement>(null);
  const lastToggled = useRef("");
  const name = (member: Member) => <span>{member.name}{!member.active && " (ayrıldı)"}</span>;

  // One more person can turn the band into rows. The tapped box is then another element.
  useLayoutEffect(() => {
    if (!lastToggled.current || root.current?.contains(document.activeElement) === false && document.activeElement !== document.body) return;
    const boxes = root.current?.querySelectorAll<HTMLInputElement>(fits ? ".share-band input" : ".split-rows input[type=checkbox]") ?? [];
    [...boxes].find((box) => box.value === lastToggled.current)?.focus({ preventScroll: true });
  }, [fits]);

  const checkbox = (member: Member) => (
    <input checked={participantIds.includes(member.id)} onChange={() => { lastToggled.current = member.id; onToggle(member.id); }} type="checkbox" value={member.id} />
  );

  return (
    <div ref={root}>
      {!custom && (
        <div className={`share-band split-band${fits ? "" : " is-too-narrow"}`} ref={band}>
          {options.map((member) => participantIds.includes(member.id) ? (
            <label className={personClass(members, member.id)} key={member.id}>
              {checkbox(member)}
              <span className="split-band__check" aria-hidden="true"><Check size={14} strokeWidth={3} /></span>
              {name(member)}
              <strong>{formatAmountInput(shares?.get(member.id) ?? 0)}</strong>
            </label>
          ) : (
            <label className="split-band__out" key={member.id}>
              {checkbox(member)}
              <Plus aria-hidden="true" size={18} />
              {name(member)}
            </label>
          ))}
        </div>
      )}
      {(custom || !fits) && (
        <div className="split-rows">
          {options.map((member) => {
            const included = participantIds.includes(member.id);
            const manual = custom && Object.hasOwn(custom.manualShares, member.id);
            const shareCents = shares?.get(member.id);
            return (
              <div className={`share-amount-row ${personClass(members, member.id)}`} key={member.id}>
                <label>
                  {checkbox(member)}
                  <span className="split-rows__check" aria-hidden="true">{included ? <Check size={18} strokeWidth={2.5} /> : <Plus size={18} />}</span>
                  <span>
                    {name(member)}
                    {!included ? <small>paylaşmıyor</small> : custom && !manual && <small>{custom.saved ? "kayıtlı pay" : "otomatik"}</small>}
                  </span>
                </label>
                {included && (custom ? (
                  <AmountInput
                    allowZero
                    formula={formula}
                    name={`share-${member.id}`}
                    aria-label={`${member.name} payı`}
                    onValueChange={(value) => onShareChange(member.id, value)}
                    value={manual ? custom.manualShares[member.id] : shareCents === undefined ? "" : formatAmountInput(shareCents)}
                  />
                ) : <strong>{formatCurrency(shareCents ?? 0)}</strong>)}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
