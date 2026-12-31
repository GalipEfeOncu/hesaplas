import { Check, Plus } from "lucide-react";
import { formatAmountInput, formatCurrency } from "@/features/household/calculations";
import type { Member } from "@/features/household/types";
import { personClass } from "../_components/person";
import AmountInput from "./amount-input";

/** Who shares the expense. One row per person, with an equal part or an own amount. */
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
  const name = (member: Member) => <span>{member.name}{!member.active && " (ayrıldı)"}</span>;

  const checkbox = (member: Member) => (
    <input checked={participantIds.includes(member.id)} onChange={() => onToggle(member.id)} type="checkbox" value={member.id} />
  );

  return (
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
  );
}
