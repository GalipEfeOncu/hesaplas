import type { Member } from "@/features/household/types";
import { balanceState, formatSignedCurrency } from "@/features/household/calculations";

type Balance = { memberId: string; amountCents: number };

/** The viewer's own balance stands above this list, so it is not repeated here. */
export default function MemberBalances({
  members,
  balances,
  currentMemberId,
}: {
  members: Member[];
  balances: Balance[];
  currentMemberId: string;
}) {
  const balanceById = new Map(balances.map((balance) => [balance.memberId, balance.amountCents]));

  const others = members.filter((member) => member.id !== currentMemberId);

  if (others.length === 0) return null;

  return (
    <ul className="member-balance-list" aria-label="Ev arkadaşlarının net bakiyeleri">
      {others.map((member) => {
        const amountCents = balanceById.get(member.id) ?? 0;

        return (
          <li className="member-balance-row" key={member.id}>
            <span className="member-balance-copy">
              <strong>{member.name}</strong>
              <span>{balanceState(amountCents)}{!member.active && " · ayrıldı"}</span>
            </span>
            <b className={amountCents > 0 ? "balance-positive" : amountCents < 0 ? "balance-negative" : "balance-even"}>
              {formatSignedCurrency(amountCents)}
            </b>
          </li>
        );
      })}
    </ul>
  );
}
